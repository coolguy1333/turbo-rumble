import { db } from "@/db";
import { roomPlayers, rooms } from "@/db/schema";
import { eq, inArray } from "drizzle-orm";
import {
  ACTIVE_MS,
  cleanLaps,
  cleanTrack,
  getPlayers,
  getRoom,
  removePlayer,
  resetPlayers,
  snapshot,
} from "@/lib/rooms";

export const dynamic = "force-dynamic";

/** Host / player actions: settings, start, back to lobby, leave. */
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  const body = await req.json().catch(() => ({}));
  const room = await getRoom(raw);
  if (!room) return Response.json({ error: "room-gone" }, { status: 404 });
  const playerId = typeof body.playerId === "string" ? body.playerId : "";
  const players = await getPlayers(room.code);
  const me = players.find((p) => p.id === playerId);
  if (!me) return Response.json({ error: "not-in-room" }, { status: 404 });
  const isHost = room.hostId === me.id;
  const now = Date.now();
  const action = body.action as string;

  if (action === "leave") {
    await removePlayer(room, me.id);
    return Response.json({ ok: true });
  }

  if (!isHost) return Response.json({ error: "Only the host can do that." }, { status: 403 });

  if (action === "settings") {
    if (room.status !== "lobby") return Response.json({ error: "Race already started" }, { status: 409 });
    await db
      .update(rooms)
      .set({
        trackId: body.trackId ? cleanTrack(body.trackId) : room.trackId,
        laps: body.laps ? cleanLaps(body.laps) : room.laps,
        isPublic: typeof body.isPublic === "boolean" ? body.isPublic : room.isPublic,
        updatedAt: now,
      })
      .where(eq(rooms.code, room.code));
  } else if (action === "start") {
    if (room.status === "racing") return Response.json({ error: "Race already running" }, { status: 409 });
    const stale = players.filter((p) => p.id !== me.id && now - p.lastSeen > ACTIVE_MS * 2).map((p) => p.id);
    if (stale.length) await db.delete(roomPlayers).where(inArray(roomPlayers.id, stale));
    await resetPlayers(room.code);
    await db
      .update(rooms)
      .set({ status: "racing", startAt: now + 7000, raceNo: room.raceNo + 1, updatedAt: now })
      .where(eq(rooms.code, room.code));
  } else if (action === "lobby") {
    await resetPlayers(room.code);
    await db
      .update(rooms)
      .set({ status: "lobby", startAt: null, updatedAt: now })
      .where(eq(rooms.code, room.code));
  } else {
    return Response.json({ error: "Unknown action" }, { status: 400 });
  }

  return Response.json(await snapshot(room.code));
}
