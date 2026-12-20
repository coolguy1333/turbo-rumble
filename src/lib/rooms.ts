import { db } from "@/db";
import { roomPlayers, rooms } from "@/db/schema";
import { asc, eq, inArray, lt, notInArray } from "drizzle-orm";
import { CARS, CAR_COLORS } from "@/lib/game/cars";
import { TRACKS } from "@/lib/game/track";

export const MAX_PLAYERS = 6;
export const ACTIVE_MS = 8000;
export const LOBBY_TIMEOUT_MS = 25000;

export type RoomRow = typeof rooms.$inferSelect;
export type PlayerRow = typeof roomPlayers.$inferSelect;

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
    id: p.id,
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

export function publicRoom(r: RoomRow) {
  return {
    code: r.code,
    hostId: r.hostId,
    trackId: r.trackId,
    laps: r.laps,
    status: r.status,
    isPublic: r.isPublic,
    startAt: r.startAt,
    raceNo: r.raceNo,
  };
}

export async function getRoom(code: string): Promise<RoomRow | null> {
  const rows = await db.select().from(rooms).where(eq(rooms.code, code.toUpperCase())).limit(1);
  return rows[0] ?? null;
}

export async function getPlayers(code: string): Promise<PlayerRow[]> {
  return db.select().from(roomPlayers).where(eq(roomPlayers.roomCode, code)).orderBy(asc(roomPlayers.slot));
}

export async function snapshot(code: string) {
  const room = await getRoom(code);
  if (!room) return null;
  const players = await getPlayers(room.code);
  return { room: publicRoom(room), players: players.map(publicPlayer), serverNow: Date.now() };
}

/** Removes abandoned players and empty rooms. */
export async function cleanup() {
  const now = Date.now();
  await db.delete(roomPlayers).where(lt(roomPlayers.lastSeen, now - 10 * 60 * 1000));
  await db.delete(rooms).where(
    notInArray(rooms.code, db.select({ c: roomPlayers.roomCode }).from(roomPlayers)),
  );
}

export function lowestFreeSlot(players: PlayerRow[]): number {
  const used = new Set(players.map((p) => p.slot));
  for (let i = 0; i < 12; i++) if (!used.has(i)) return i;
  return players.length;
}

export async function removePlayer(room: RoomRow, playerId: string) {
  await db.delete(roomPlayers).where(eq(roomPlayers.id, playerId));
  const left = await getPlayers(room.code);
  if (left.length === 0) {
    await db.delete(rooms).where(eq(rooms.code, room.code));
    return;
  }
  if (room.hostId === playerId) {
    const next = [...left].sort((a, b) => a.joinedAt - b.joinedAt)[0];
    await db.update(rooms).set({ hostId: next.id, updatedAt: Date.now() }).where(eq(rooms.code, room.code));
  }
}

export async function resetPlayers(code: string) {
  await db
    .update(roomPlayers)
    .set({ state: null, total: 0, lap: 1, finishTime: null, bestLap: null })
    .where(eq(roomPlayers.roomCode, code));
}

export async function dropStale(room: RoomRow, selfId: string, maxAge: number) {
  const players = await getPlayers(room.code);
  const now = Date.now();
  const stale = players.filter((p) => p.id !== selfId && now - p.lastSeen > maxAge).map((p) => p.id);
  if (stale.length) {
    await db.delete(roomPlayers).where(inArray(roomPlayers.id, stale));
    if (stale.includes(room.hostId)) {
      const left = players.filter((p) => !stale.includes(p.id));
      if (left.length) {
        const next = [...left].sort((a, b) => a.joinedAt - b.joinedAt)[0];
        await db.update(rooms).set({ hostId: next.id }).where(eq(rooms.code, room.code));
      }
    }
  }
}

