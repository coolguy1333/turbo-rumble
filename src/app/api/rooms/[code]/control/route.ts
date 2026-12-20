import { db, tx } from "@/db";
import {
  ACTIVE_MS,
  cleanLaps,
  cleanTrack,
  getPlayer,
  getPlayers,
  getRoom,
  removePlayer,
  resetPlayers,
  snapshot,
} from "@/lib/rooms";
import { allow, readJson } from "@/lib/limit";

export const dynamic = "force-dynamic";

/** Host / player actions: settings, start, back to lobby, leave. */
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!allow(req, "control", 120, 60_000)) return Response.json({ error: "Slow down" }, { status: 429 });
  const { code: raw } = await params;
  const body = await readJson(req);
  try {
    return tx(() => {
      const room = getRoom(raw);
      if (!room) return Response.json({ error: "room-gone" }, { status: 404 });
      const playerId = typeof body.playerId === "string" ? body.playerId : "";
      const me = getPlayer(room.code, playerId);
      if (!me) return Response.json({ error: "not-in-room" }, { status: 404 });
      const isHost = room.hostId === me.id;
      const now = Date.now();
      const action = body.action;

      if (action === "leave") {
        removePlayer(room, me.id);
        return Response.json({ ok: true });
      }

      if (!isHost) return Response.json({ error: "Only the host can do that." }, { status: 403 });

      if (action === "settings") {
        if (room.status !== "lobby") return Response.json({ error: "Race already started" }, { status: 409 });
        db.prepare("UPDATE rooms SET track_id = ?, laps = ?, is_public = ?, updated_at = ? WHERE code = ?").run(
          body.trackId ? cleanTrack(body.trackId) : room.trackId,
          body.laps ? cleanLaps(body.laps) : room.laps,
          typeof body.isPublic === "boolean" ? (body.isPublic ? 1 : 0) : room.isPublic ? 1 : 0,
          now,
          room.code,
        );
      } else if (action === "start") {
        if (room.status === "racing") return Response.json({ error: "Race already running" }, { status: 409 });
        const stale = getPlayers(room.code).filter((p) => p.id !== me.id && now - p.lastSeen > ACTIVE_MS * 2);
        for (const p of stale) db.prepare("DELETE FROM room_players WHERE id = ?").run(p.id);
        resetPlayers(room.code);
        db.prepare("UPDATE rooms SET status = 'racing', start_at = ?, race_no = ?, updated_at = ? WHERE code = ?").run(
          now + 7000,
          room.raceNo + 1,
          now,
          room.code,
        );
      } else if (action === "lobby") {
        resetPlayers(room.code);
        db.prepare("UPDATE rooms SET status = 'lobby', start_at = NULL, updated_at = ? WHERE code = ?").run(now, room.code);
      } else {
        return Response.json({ error: "Unknown action" }, { status: 400 });
      }

      return Response.json(snapshot(room.code));
    });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Could not do that" }, { status: 500 });
  }
}
