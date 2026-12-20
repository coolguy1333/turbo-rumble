import { db } from "@/db";
import { roomPlayers, rooms } from "@/db/schema";
import { and, desc, eq, inArray } from "drizzle-orm";
import {
  ACTIVE_MS,
  MAX_PLAYERS,
  cleanCar,
  cleanColor,
  cleanLaps,
  cleanName,
  cleanTrack,
  cleanup,
  genCode,
} from "@/lib/rooms";

export const dynamic = "force-dynamic";

/** Lists public rooms that are waiting in the lobby. */
export async function GET() {
  try {
    await cleanup();
    const list = await db
      .select()
      .from(rooms)
      .where(and(eq(rooms.status, "lobby"), eq(rooms.isPublic, true)))
      .orderBy(desc(rooms.updatedAt))
      .limit(30);
    if (list.length === 0) return Response.json({ rooms: [] });
    const players = await db
      .select()
      .from(roomPlayers)
      .where(
        inArray(
          roomPlayers.roomCode,
          list.map((r) => r.code),
        ),
      );
    const now = Date.now();
    const out = list
      .map((r) => {
        const ps = players.filter((p) => p.roomCode === r.code && now - p.lastSeen < ACTIVE_MS * 2);
        const host = ps.find((p) => p.id === r.hostId);
        return {
          code: r.code,
          trackId: r.trackId,
          laps: r.laps,
          players: ps.length,
          max: MAX_PLAYERS,
          host: host?.name ?? ps[0]?.name ?? "—",
        };
      })
      .filter((r) => r.players > 0 && r.players < MAX_PLAYERS);
    return Response.json({ rooms: out });
  } catch {
    return Response.json({ rooms: [] }, { status: 500 });
  }
}

/** Creates a room and adds the creator as the host. */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    await cleanup();
    const playerId = crypto.randomUUID();
    const now = Date.now();
    let code = genCode();
    for (let i = 0; i < 6; i++) {
      const existing = await db.select({ id: rooms.id }).from(rooms).where(eq(rooms.code, code)).limit(1);
      if (existing.length === 0) break;
      code = genCode();
    }
    await db.insert(rooms).values({
      code,
      hostId: playerId,
      trackId: cleanTrack(body.trackId),
      laps: cleanLaps(body.laps),
      status: "lobby",
      isPublic: body.isPublic !== false,
      updatedAt: now,
    });
    await db.insert(roomPlayers).values({
      id: playerId,
      roomCode: code,
      name: cleanName(body.name),
      carId: cleanCar(body.carId),
      color: cleanColor(body.color),
      slot: 0,
      joinedAt: now,
      lastSeen: now,
    });
    return Response.json({ code, playerId });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Could not create room" }, { status: 500 });
  }
}
