import { db } from "@/db";
import { CARS, CAR_COLORS } from "@/lib/game/cars";
import { TRACKS } from "@/lib/game/track";

export const MAX_PLAYERS = 6;
export const ACTIVE_MS = 8000;
export const LOBBY_TIMEOUT_MS = 25000;

export interface RoomRow {
  code: string;
  hostId: string;
  trackId: string;
  laps: number;
  status: "lobby" | "racing" | "finished";
  isPublic: boolean;
  startAt: number | null;
  raceNo: number;
  createdAt: number;
  updatedAt: number;
}
export interface PlayerRow {
  id: string; // secret token, never sent to other players
  pid: string; // public id
  roomCode: string;
  name: string;
  carId: string;
  color: string;
  slot: number;
  joinedAt: number;
  lastSeen: number;
  state: unknown;
  total: number;
  lap: number;
  finishTime: number | null;
  bestLap: number | null;
}

type Raw = Record<string, unknown>;
const roomOf = (r: Raw): RoomRow => ({
  code: r.code as string,
  hostId: r.host_id as string,
  trackId: r.track_id as string,
  laps: Number(r.laps),
  status: r.status as RoomRow["status"],
  isPublic: !!r.is_public,
  startAt: r.start_at === null ? null : Number(r.start_at),
  raceNo: Number(r.race_no),
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
});
const playerOf = (r: Raw): PlayerRow => {
  let state: unknown = null;
  try {
    state = r.state ? JSON.parse(r.state as string) : null;
  } catch {
    /* ignore */
  }
  return {
    id: r.id as string,
    pid: r.pid as string,
    roomCode: r.room_code as string,
    name: r.name as string,
    carId: r.car_id as string,
    color: r.color as string,
    slot: Number(r.slot),
    joinedAt: Number(r.joined_at),
    lastSeen: Number(r.last_seen),
    state,
    total: Number(r.total),
    lap: Number(r.lap),
    finishTime: r.finish_time === null ? null : Number(r.finish_time),
    bestLap: r.best_lap === null ? null : Number(r.best_lap),
  };
};

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function genCode(): string {
  let s = "";
  for (let i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

export function cleanName(v: unknown, fallback = "Racer"): string {
  if (typeof v !== "string") return fallback;
  const s = v.replace(/[^\p{L}\p{N} _\-.!]/gu, "").trim().slice(0, 16);
  return s || fallback;
}

export function cleanCar(v: unknown): string {
  return typeof v === "string" && CARS.some((c) => c.id === v) ? v : CARS[0].id;
}

export function cleanColor(v: unknown): string {
  return typeof v === "string" && CAR_COLORS.includes(v) ? v : CAR_COLORS[0];
}

export function cleanTrack(v: unknown): string {
  return typeof v === "string" && TRACKS.some((t) => t.id === v) ? v : TRACKS[0].id;
}

export function cleanLaps(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(1, Math.min(7, Math.round(n))) : 3;
}

export function publicPlayer(p: PlayerRow) {
  return {
    id: p.pid,
    name: p.name,
    carId: p.carId,
    color: p.color,
    slot: p.slot,
    state: p.state ?? null,
    total: p.total,
    lap: p.lap,
    finishTime: p.finishTime,
    bestLap: p.bestLap,
    lastSeen: p.lastSeen,
  };
}

/** hostId is the host's PUBLIC id: the secret token of a player must never leave the server. */
export function publicRoom(r: RoomRow, players: PlayerRow[]) {
  return {
    code: r.code,
    hostId: players.find((p) => p.id === r.hostId)?.pid ?? "",
    trackId: r.trackId,
    laps: r.laps,
    status: r.status,
    isPublic: r.isPublic,
    startAt: r.startAt,
    raceNo: r.raceNo,
  };
}

export function getRoom(code: string): RoomRow | null {
  if (!/^[A-Za-z0-9]{1,8}$/.test(code)) return null;
  const r = db.prepare("SELECT * FROM rooms WHERE code = ?").get(code.toUpperCase());
  return r ? roomOf(r) : null;
}

export function getPlayers(code: string): PlayerRow[] {
  return db.prepare("SELECT * FROM room_players WHERE room_code = ? ORDER BY slot ASC").all(code).map(playerOf);
}

export function getPlayer(code: string, token: string): PlayerRow | null {
  const r = db.prepare("SELECT * FROM room_players WHERE id = ? AND room_code = ?").get(token, code);
  return r ? playerOf(r) : null;
}

export function snapshot(code: string) {
  const room = getRoom(code);
  if (!room) return null;
  const players = getPlayers(room.code);
  return { room: publicRoom(room, players), players: players.map(publicPlayer), serverNow: Date.now() };
}

export function countRooms(): number {
  return Number((db.prepare("SELECT COUNT(*) AS n FROM rooms").get() as Raw).n);
}

export function setHost(code: string, token: string, now = Date.now()) {
  db.prepare("UPDATE rooms SET host_id = ?, updated_at = ? WHERE code = ?").run(token, now, code);
}

/** Removes abandoned players and empty rooms. */
export function cleanup() {
  const now = Date.now();
  db.prepare("DELETE FROM room_players WHERE last_seen < ?").run(now - 10 * 60 * 1000);
  db.prepare("DELETE FROM rooms WHERE code NOT IN (SELECT room_code FROM room_players) AND updated_at < ?").run(now - 15000);
}

export function lowestFreeSlot(players: PlayerRow[]): number {
  const used = new Set(players.map((p) => p.slot));
  for (let i = 0; i < 12; i++) if (!used.has(i)) return i;
  return players.length;
}

function promoteHost(room: RoomRow, left: PlayerRow[]) {
  const next = [...left].sort((a, b) => a.joinedAt - b.joinedAt)[0];
  setHost(room.code, next.id);
}

export function removePlayer(room: RoomRow, playerId: string) {
  db.prepare("DELETE FROM room_players WHERE id = ?").run(playerId);
  const left = getPlayers(room.code);
  if (left.length === 0) {
    db.prepare("DELETE FROM rooms WHERE code = ?").run(room.code);
    return;
  }
  if (room.hostId === playerId) promoteHost(room, left);
}

/**
 * A host who vanished mid-race (closed the tab, lost the connection) would leave the room stuck:
 * only the host can go back to the lobby or start again. Once the host has not been heard from
 * for LOBBY_TIMEOUT_MS, the longest-present driver who is still here takes over.
 * Returns true when the host changed.
 */
export function handOffHost(room: RoomRow, players: PlayerRow[], now = Date.now()): boolean {
  const host = players.find((p) => p.id === room.hostId);
  if (host && now - host.lastSeen <= LOBBY_TIMEOUT_MS) return false;
  const here = players.filter((p) => p.id !== room.hostId && now - p.lastSeen < ACTIVE_MS);
  if (!here.length) return false;
  promoteHost(room, here);
  return true;
}

export function resetPlayers(code: string) {
  db.prepare("UPDATE room_players SET state = NULL, total = 0, lap = 1, finish_time = NULL, best_lap = NULL WHERE room_code = ?").run(code);
}

export function dropStale(room: RoomRow, selfId: string, maxAge: number) {
  const players = getPlayers(room.code);
  const now = Date.now();
  const stale = players.filter((p) => p.id !== selfId && now - p.lastSeen > maxAge).map((p) => p.id);
  if (!stale.length) return;
  const del = db.prepare("DELETE FROM room_players WHERE id = ?");
  for (const id of stale) del.run(id);
  if (stale.includes(room.hostId)) {
    const left = players.filter((p) => !stale.includes(p.id));
    if (left.length) promoteHost(room, left);
  }
}
