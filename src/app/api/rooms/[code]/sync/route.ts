import { db } from "@/db";
import { roomPlayers, rooms } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { ACTIVE_MS, LOBBY_TIMEOUT_MS, dropStale, getPlayers, getRoom, publicPlayer, publicRoom } from "@/lib/rooms";

export const dynamic = "force-dynamic";

function num(v: unknown, lo: number, hi: number): number | null {
  return typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null;
}

/**
 * Heartbeat + live state exchange. Clients post their car state ~10x / second
 * and receive the state of everybody else in the room.
 */
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  const body = await req.json().catch(() => ({}));
  let room = await getRoom(raw);
  if (!room) return Response.json({ error: "room-gone" }, { status: 404 });
  const playerId = typeof body.playerId === "string" ? body.playerId : "";
  const now = Date.now();

  const meRows = await db
    .select()
    .from(roomPlayers)
    .where(and(eq(roomPlayers.id, playerId), eq(roomPlayers.roomCode, room.code)))
    .limit(1);
  const me = meRows[0];
  if (!me) return Response.json({ error: "not-in-room" }, { status: 404 });

  const patch: Partial<typeof roomPlayers.$inferInsert> = { lastSeen: now };
  if (room.status === "racing" && body.state && typeof body.state === "object") {
    const s = body.state as Record<string, unknown>;
    const x = num(s.x, -20000, 20000);
    const y = num(s.y, -20000, 20000);
    const a = num(s.a, -10, 10);
    const vx = num(s.vx, -3000, 3000);
    const vy = num(s.vy, -3000, 3000);
    const f = num(s.f, 0, 15);
    if (x !== null && y !== null && a !== null && vx !== null && vy !== null) {
      patch.state = { x, y, a, vx, vy, f: f ?? 0 };
    }
    const total = num(body.total, -50, 1000);
    if (total !== null) patch.total = total;
    const lap = num(body.lap, 1, 20);
    if (lap !== null) patch.lap = Math.round(lap);
    const ft = num(body.finishTime, 1000, 3_600_000);
    if (me.finishTime === null && ft !== null) patch.finishTime = Math.round(ft);
    const bl = num(body.bestLap, 1000, 3_600_000);
    if (bl !== null) patch.bestLap = Math.round(bl);
  }
  await db.update(roomPlayers).set(patch).where(eq(roomPlayers.id, me.id));

  if (room.status === "lobby") {
    await dropStale(room, me.id, LOBBY_TIMEOUT_MS);
    room = (await getRoom(room.code)) ?? room;
  }

  let players = await getPlayers(room.code);

  if (room.status === "racing" && room.startAt && now > room.startAt) {
    const active = players.filter((p) => now - p.lastSeen < ACTIVE_MS);
    const allDone = active.length === 0 || active.every((p) => p.finishTime !== null);
    const times = players.map((p) => p.finishTime).filter((t): t is number => t !== null);
    const firstFinish = times.length ? Math.min(...times) : null;
    const timedOut = firstFinish !== null && now > room.startAt + firstFinish + 45000;
    const hardCap = now > room.startAt + 15 * 60 * 1000;
    if (allDone || timedOut || hardCap) {
      await db.update(rooms).set({ status: "finished", updatedAt: now }).where(eq(rooms.code, room.code));
      room = { ...room, status: "finished" };
    }
  }

  return Response.json({
    room: publicRoom(room),
    players: players.map(publicPlayer),
    serverNow: now,
  });
}
