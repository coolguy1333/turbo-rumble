import { db } from "@/db";
import { roomPlayers, rooms } from "@/db/schema";
import { eq } from "drizzle-orm";
import { CAR_COLORS } from "@/lib/game/cars";
import {
  ACTIVE_MS,
  MAX_PLAYERS,
  cleanCar,
  cleanColor,
  cleanName,
  dropStale,
  getPlayers,
  getRoom,
  lowestFreeSlot,
} from "@/lib/rooms";

export const dynamic = "force-dynamic";

/** Everyone in a room gets a distinct paint colour. */
function pickColor(wanted: string, others: { color: string }[]): string {
  const used = new Set(others.map((p) => p.color));
  if (!used.has(wanted)) return wanted;
  return CAR_COLORS.find((c) => !used.has(c)) ?? wanted;
}

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  const body = await req.json().catch(() => ({}));
  const room = await getRoom(raw);
  if (!room) return Response.json({ error: "Room not found. Check the code and try again." }, { status: 404 });

  const now = Date.now();
  const players = await getPlayers(room.code);

  // re-join with an existing id
  if (typeof body.playerId === "string") {
    const me = players.find((p) => p.id === body.playerId);
    if (me) {
      const color = pickColor(cleanColor(body.color ?? me.color), players.filter((p) => p.id !== me.id));
      await db
        .update(roomPlayers)
        .set({
          name: cleanName(body.name, me.name),
          carId: cleanCar(body.carId ?? me.carId),
          color,
          lastSeen: now,
        })
        .where(eq(roomPlayers.id, me.id));
      return Response.json({ code: room.code, playerId: me.id, color });
    }
  }

  if (room.status !== "lobby") {
    return Response.json({ error: "That race has already started. Try another room!" }, { status: 409 });
  }
  await dropStale(room, "", ACTIVE_MS * 3);
  const fresh = await getPlayers(room.code);
  if (fresh.length >= MAX_PLAYERS) {
    return Response.json({ error: "Room is full." }, { status: 409 });
  }

  const playerId = crypto.randomUUID();
  const color = pickColor(cleanColor(body.color), fresh);
  await db.insert(roomPlayers).values({
    id: playerId,
    roomCode: room.code,
    name: cleanName(body.name),
    carId: cleanCar(body.carId),
    color,
    slot: lowestFreeSlot(fresh),
    joinedAt: now,
    lastSeen: now,
  });
  await db.update(rooms).set({ updatedAt: now }).where(eq(rooms.code, room.code));
  return Response.json({ code: room.code, playerId, color });
}
