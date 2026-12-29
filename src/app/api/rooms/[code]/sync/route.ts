import { db } from "@/db";
import { ACTIVE_MS, LOBBY_TIMEOUT_MS, dropStale, getPlayer, getPlayers, getRoom, handOffHost, publicPlayer, publicRoom } from "@/lib/rooms";
import { allow, readJson } from "@/lib/limit";
import { verifiedFinish } from "@/lib/verify";

export const dynamic = "force-dynamic";

function num(v: unknown, lo: number, hi: number): number | null {
  return typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null;
}

/**
 * Heartbeat + live state exchange. Clients post their car state ~10x / second
 * and receive the state of everybody else in the room.
 */
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  // ~10 posts/s per driver: a classroom of several rooms behind one school address must fit
  if (!allow(req, "sync", 30_000, 60_000)) return Response.json({ error: "Slow down" }, { status: 429 });
  const { code: raw } = await params;
  const body = await readJson(req, 2048);
  try {
    let room = getRoom(raw);
    if (!room) return Response.json({ error: "room-gone" }, { status: 404 });
    const playerId = typeof body.playerId === "string" ? body.playerId : "";
    const now = Date.now();

    const me = getPlayer(room.code, playerId);
    if (!me) return Response.json({ error: "not-in-room" }, { status: 404 });

    let state: string | null = null;
    let total: number | null = null;
    let lap: number | null = null;
    let finishTime: number | null = null;
    let bestLap: number | null = null;
    if (room.status === "racing" && body.state && typeof body.state === "object") {
      const s = body.state as Record<string, unknown>;
      const x = num(s.x, -20000, 20000);
      const y = num(s.y, -20000, 20000);
      const a = num(s.a, -10, 10);
      const vx = num(s.vx, -3000, 3000);
      const vy = num(s.vy, -3000, 3000);
      const f = num(s.f, 0, 15);
      if (x !== null && y !== null && a !== null && vx !== null && vy !== null) {
        state = JSON.stringify({ x, y, a, vx, vy, f: f ?? 0 });
      }
      total = num(body.total, -50, 1000);
      const l = num(body.lap, 1, 20);
      lap = l === null ? null : Math.round(l);
      const ft = num(body.finishTime, 1000, 3_600_000);
      // the race runs on the server clock: a finish time must match the time really passed since the start
      if (me.finishTime === null && ft !== null && room.startAt && now > room.startAt) finishTime = verifiedFinish(ft, room.startAt, now);
      const bl = num(body.bestLap, 1000, 3_600_000);
      bestLap = bl === null ? null : Math.round(bl);
    }
    db.prepare(
      `UPDATE room_players SET last_seen = ?,
         state = COALESCE(?, state), total = COALESCE(?, total), lap = COALESCE(?, lap),
         finish_time = COALESCE(?, finish_time), best_lap = COALESCE(?, best_lap)
       WHERE id = ?`,
    ).run(now, state, total, lap, finishTime, bestLap, me.id);

    if (room.status === "lobby") {
      dropStale(room, me.id, LOBBY_TIMEOUT_MS);
      room = getRoom(room.code) ?? room;
    }

    const players = getPlayers(room.code);
    // racing or finished: a host who is gone hands the room to a driver who is still here
    if (room.status !== "lobby" && handOffHost(room, players, now)) room = getRoom(room.code) ?? room;

    if (room.status === "racing" && room.startAt && now > room.startAt) {
      const active = players.filter((p) => now - p.lastSeen < ACTIVE_MS);
      const allDone = active.length === 0 || active.every((p) => p.finishTime !== null);
      const times = players.map((p) => p.finishTime).filter((t): t is number => t !== null);
      const firstFinish = times.length ? Math.min(...times) : null;
      const timedOut = firstFinish !== null && now > room.startAt + firstFinish + 45000;
      const hardCap = now > room.startAt + 15 * 60 * 1000;
      if (allDone || timedOut || hardCap) {
        db.prepare("UPDATE rooms SET status = 'finished', updated_at = ? WHERE code = ?").run(now, room.code);
        room = { ...room, status: "finished" };
      }
    }

    return Response.json({
      room: publicRoom(room, players),
      players: players.map(publicPlayer),
      serverNow: now,
      you: me.pid,
    });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "server-error" }, { status: 500 });
  }
}
