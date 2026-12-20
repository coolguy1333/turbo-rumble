import { db, tx } from "@/db";
import { CAR_COLORS } from "@/lib/game/cars";
import {
  ACTIVE_MS,
  MAX_PLAYERS,
  cleanCar,
  cleanColor,
  cleanName,
  dropStale,
  getPlayer,
  getPlayers,
  getRoom,
  lowestFreeSlot,
} from "@/lib/rooms";
import { allow, readJson } from "@/lib/limit";

export const dynamic = "force-dynamic";

/** Everyone in a room gets a distinct paint colour. */
function pickColor(wanted: string, others: { color: string }[]): string {
  const used = new Set(others.map((p) => p.color));
  if (!used.has(wanted)) return wanted;
  return CAR_COLORS.find((c) => !used.has(c)) ?? wanted;
}

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!allow(req, "join", 30, 60_000)) return Response.json({ error: "Slow down and try again." }, { status: 429 });
  const { code: raw } = await params;
  const body = await readJson(req);
  const room = getRoom(raw);
  if (!room) return Response.json({ error: "Room not found. Check the code and try again." }, { status: 404 });

  try {
    return tx(() => {
      const now = Date.now();
      const players = getPlayers(room.code);

      // re-join with an existing token
      if (typeof body.playerId === "string") {
        const me = getPlayer(room.code, body.playerId);
        if (me) {
          const color = pickColor(cleanColor(body.color ?? me.color), players.filter((p) => p.id !== me.id));
          db.prepare("UPDATE room_players SET name = ?, car_id = ?, color = ?, last_seen = ? WHERE id = ?").run(
            cleanName(body.name, me.name),
            cleanCar(body.carId ?? me.carId),
            color,
            now,
            me.id,
          );
          return Response.json({ code: room.code, playerId: me.id, pid: me.pid, color });
        }
      }

      if (room.status !== "lobby") {
        return Response.json({ error: "That race has already started. Try another room!" }, { status: 409 });
      }
      dropStale(room, "", ACTIVE_MS * 3);
      const fresh = getPlayers(room.code);
      if (fresh.length >= MAX_PLAYERS) return Response.json({ error: "Room is full." }, { status: 409 });

      const playerId = crypto.randomUUID();
      const pid = crypto.randomUUID().slice(0, 12);
      const color = pickColor(cleanColor(body.color), fresh);
      db.prepare(
        "INSERT INTO room_players (id, pid, room_code, name, car_id, color, slot, joined_at, last_seen) VALUES (?,?,?,?,?,?,?,?,?)",
      ).run(playerId, pid, room.code, cleanName(body.name), cleanCar(body.carId), color, lowestFreeSlot(fresh), now, now);
      db.prepare("UPDATE rooms SET updated_at = ? WHERE code = ?").run(now, room.code);
      return Response.json({ code: room.code, playerId, pid, color });
    });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Could not join" }, { status: 500 });
  }
}
