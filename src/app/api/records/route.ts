import { db, tx } from "@/db";
import { cleanCar, cleanName, cleanTrack, getPlayer, getRoom } from "@/lib/rooms";
import { allow, readJson } from "@/lib/limit";
import { claimOnce, plausible, spendToken, verifiedFinish } from "@/lib/verify";

export const dynamic = "force-dynamic";

const MAX_ROWS = 20000;

interface Entry {
  name: string;
  trackId: string;
  carId: string;
  mode: "solo" | "multi";
  laps: number;
  bots: number;
  difficulty: string | null;
  bestLapMs: number;
  raceTimeMs: number;
  position: number;
}

const rejected = () => Response.json({ error: "Time rejected" }, { status: 422 });

/**
 * Stores a finished race on the leaderboard.
 * - solo: must spend the single-use ticket from /api/records/start; the race (track, laps, bots,
 *   difficulty) comes from the ticket and the time can't be shorter than the time since it was issued.
 * - multi: needs the room code and the player's secret id; track, laps, name, car and finish time
 *   come from the server's room (whose clock the race runs on), and each result counts once.
 */
export async function POST(req: Request) {
  if (!allow(req, "records", 12, 60_000)) return Response.json({ error: "Slow down" }, { status: 429 });
  try {
    const b = await readJson(req);
    const now = Date.now();
    let bestLapMs = Math.round(Number(b.bestLapMs));
    const position = Math.max(1, Math.min(12, Math.round(Number(b.position) || 1)));
    let entry: Entry | null = null;

    if (b.mode === "multi") {
      const res = tx(() => {
        const room = getRoom(typeof b.code === "string" ? b.code : "");
        const me = room && typeof b.playerId === "string" ? getPlayer(room.code, b.playerId) : null;
        if (!room || !me || room.status === "lobby" || !room.startAt || now <= room.startAt) return null;
        let finish = me.finishTime;
        if (finish === null) {
          // the result can arrive before the sync that carries the finish: check it the same way
          const ft = Math.round(Number(b.raceTimeMs));
          if (!Number.isFinite(ft) || ft < 1000) return null;
          finish = verifiedFinish(ft, room.startAt, now);
          db.prepare("UPDATE room_players SET finish_time = ? WHERE id = ? AND finish_time IS NULL").run(finish, me.id);
        }
        if (!claimOnce(`${room.code}:${room.raceNo}:${me.id}`, now)) return "dup";
        return { room, me, finish };
      });
      if (res === "dup") return Response.json({ error: "Already saved" }, { status: 409 });
      if (!res) return rejected();
      entry = {
        name: res.me.name,
        trackId: res.room.trackId,
        carId: res.me.carId,
        mode: "multi",
        laps: res.room.laps,
        bots: 0,
        difficulty: null,
        bestLapMs: res.me.bestLap ?? bestLapMs,
        raceTimeMs: res.finish,
        position,
      };
    } else {
      const t = spendToken(b.token, now);
      if (!t) return rejected();
      const raceTimeMs = Math.round(Number(b.raceTimeMs));
      // the countdown (3.5 s) and any pauses only make the real time longer than the race time
      if (!(raceTimeMs <= now - t.issuedAt)) return rejected();
      entry = {
        name: cleanName(b.name),
        trackId: cleanTrack(t.trackId),
        carId: cleanCar(b.carId),
        mode: "solo",
        laps: t.laps,
        bots: t.bots,
        difficulty: t.difficulty,
        bestLapMs,
        raceTimeMs,
        position,
      };
    }

    bestLapMs = entry.bestLapMs;
    if (!Number.isFinite(bestLapMs) || !plausible(entry.trackId, entry.laps, bestLapMs, entry.raceTimeMs)) return rejected();
    db.prepare(
      `INSERT INTO records (player_name, track_id, car_id, mode, laps, bots, difficulty, best_lap_ms, race_time_ms, position, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(entry.name, entry.trackId, entry.carId, entry.mode, entry.laps, entry.bots, entry.difficulty, bestLapMs, entry.raceTimeMs, entry.position, now);
    // keep the table bounded: drop the oldest rows beyond the cap
    db.prepare(`DELETE FROM records WHERE id IN (SELECT id FROM records ORDER BY id DESC LIMIT -1 OFFSET ?)`).run(MAX_ROWS);
    return Response.json({ ok: true });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Could not save record" }, { status: 500 });
  }
}
