import { db, tx } from "@/db";
import {
  ACTIVE_MS,
  MAX_PLAYERS,
  cleanCar,
  cleanColor,
  cleanLaps,
  cleanName,
  cleanTrack,
  cleanup,
  countRooms,
  genCode,
  getRoom,
  getPlayers,
} from "@/lib/rooms";
import { allow, readJson } from "@/lib/limit";

export const dynamic = "force-dynamic";

const MAX_ROOMS = 300;

/** Lists public rooms that are waiting in the lobby. */
export async function GET(req: Request) {
  if (!allow(req, "rooms-list", 60, 60_000)) return Response.json({ rooms: [] }, { status: 429 });
  try {
    cleanup();
    const list = db
      .prepare("SELECT code, track_id, laps, host_id FROM rooms WHERE status = 'lobby' AND is_public = 1 ORDER BY updated_at DESC LIMIT 30")
      .all() as { code: string; track_id: string; laps: number; host_id: string }[];
    const now = Date.now();
    const out = list
      .map((r) => {
        const ps = getPlayers(r.code).filter((p) => now - p.lastSeen < ACTIVE_MS * 2);
        const host = ps.find((p) => p.id === r.host_id);
        return {
          code: r.code,
          trackId: r.track_id,
          laps: Number(r.laps),
          players: ps.length,
          max: MAX_PLAYERS,
          host: host?.name ?? ps[0]?.name ?? "—",
        };
      })
      .filter((r) => r.players > 0 && r.players < MAX_PLAYERS);
    return Response.json({ rooms: out });
  } catch (e) {
    console.error(e);
    return Response.json({ rooms: [] }, { status: 500 });
  }
}

/** Creates a room and adds the creator as the host. */
export async function POST(req: Request) {
  if (!allow(req, "rooms-create", 8, 60_000)) return Response.json({ error: "Too many rooms, wait a minute." }, { status: 429 });
  try {
    const body = await readJson(req);
    cleanup();
    if (countRooms() >= MAX_ROOMS) return Response.json({ error: "The server is full right now. Try again soon." }, { status: 503 });
    const playerId = crypto.randomUUID();
    const pid = crypto.randomUUID().slice(0, 12);
    const now = Date.now();
    const code = tx(() => {
      let c = genCode();
      for (let i = 0; i < 20 && getRoom(c); i++) c = genCode();
      if (getRoom(c)) throw new Error("no free code");
      db.prepare(
        "INSERT INTO rooms (code, host_id, track_id, laps, status, is_public, created_at, updated_at) VALUES (?,?,?,?, 'lobby', ?, ?, ?)",
      ).run(c, playerId, cleanTrack(body.trackId), cleanLaps(body.laps), body.isPublic === false ? 0 : 1, now, now);
      db.prepare(
        "INSERT INTO room_players (id, pid, room_code, name, car_id, color, slot, joined_at, last_seen) VALUES (?,?,?,?,?,?,0,?,?)",
      ).run(playerId, pid, c, cleanName(body.name), cleanCar(body.carId), cleanColor(body.color), now, now);
      return c;
    });
    return Response.json({ code, playerId, pid });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Could not create room" }, { status: 500 });
  }
}
