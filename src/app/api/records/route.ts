import { db } from "@/db";
import { cleanCar, cleanName, cleanTrack } from "@/lib/rooms";
import { getTrack } from "@/lib/game/track";
import { allow, readJson } from "@/lib/limit";

export const dynamic = "force-dynamic";

const MAX_ROWS = 20000;

/** Stores a finished race on the leaderboard (with plausibility checks and a rate limit). */
export async function POST(req: Request) {
  if (!allow(req, "records", 12, 60_000)) return Response.json({ error: "Slow down" }, { status: 429 });
  try {
    const b = await readJson(req);
    const trackId = cleanTrack(b.trackId);
    const track = getTrack(trackId);
    const laps = Math.round(Number(b.laps));
    const bestLapMs = Math.round(Number(b.bestLapMs));
    const raceTimeMs = Math.round(Number(b.raceTimeMs));
    const position = Math.max(1, Math.min(12, Math.round(Number(b.position) || 1)));
    const bots = Math.max(0, Math.min(7, Math.round(Number(b.bots) || 0)));
    if (!Number.isFinite(laps) || laps < 1 || laps > 10) return Response.json({ error: "bad laps" }, { status: 400 });
    // fastest physically plausible lap: top speed with permanent boost
    const minLap = ((track.length / (600 * 1.45)) * 1000) * 0.9;
    if (
      !(bestLapMs >= minLap) ||
      !(raceTimeMs >= minLap * laps) ||
      bestLapMs > raceTimeMs ||
      raceTimeMs > 3_600_000
    ) {
      return Response.json({ error: "Time rejected" }, { status: 422 });
    }
    const mode = b.mode === "multi" ? "multi" : "solo";
    const difficulty = typeof b.difficulty === "string" ? b.difficulty.slice(0, 10) : null;
    db.prepare(
      `INSERT INTO records (player_name, track_id, car_id, mode, laps, bots, difficulty, best_lap_ms, race_time_ms, position, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(cleanName(b.name), trackId, cleanCar(b.carId), mode, laps, bots, difficulty, bestLapMs, raceTimeMs, position, Date.now());
    // keep the table bounded: drop the oldest slow rows beyond the cap
    db.prepare(
      `DELETE FROM records WHERE id IN (SELECT id FROM records ORDER BY id DESC LIMIT -1 OFFSET ?)`,
    ).run(MAX_ROWS);
    return Response.json({ ok: true });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Could not save record" }, { status: 500 });
  }
}
