import { db } from "@/db";

export interface Row {
  id: number;
  playerName: string;
  trackId: string;
  carId: string;
  mode: string;
  laps: number;
  bestLapMs: number;
  raceTimeMs: number;
}

const COLS = "id, player_name AS playerName, track_id AS trackId, car_id AS carId, mode, laps, best_lap_ms AS bestLapMs, race_time_ms AS raceTimeMs";

export function topLaps(trackId: string, limit = 300): Row[] {
  return db.prepare(`SELECT ${COLS} FROM records WHERE track_id = ? ORDER BY best_lap_ms ASC LIMIT ?`).all(trackId, limit) as unknown as Row[];
}
export function topRaces(trackId: string, limit = 300): Row[] {
  return db.prepare(`SELECT ${COLS} FROM records WHERE track_id = ? AND laps = 3 ORDER BY race_time_ms ASC LIMIT ?`).all(trackId, limit) as unknown as Row[];
}
export function overall(limit = 200): Row[] {
  return db.prepare(`SELECT ${COLS} FROM records ORDER BY best_lap_ms ASC LIMIT ?`).all(limit) as unknown as Row[];
}
export function countRecords(): number {
  return Number((db.prepare("SELECT COUNT(*) AS n FROM records").get() as { n: number }).n);
}
export function countLobbies(): number {
  return Number((db.prepare("SELECT COUNT(*) AS n FROM rooms WHERE status = 'lobby' AND is_public = 1").get() as { n: number }).n);
}
