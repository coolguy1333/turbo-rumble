import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

/**
 * Built-in storage: one SQLite file in $DATA_DIR (WebManager gives every app a persistent /data).
 * node:sqlite ships with Node 22, so there is no database server and no native module.
 */
const g = globalThis as typeof globalThis & { __turboDb?: DatabaseSync };

function open(): DatabaseSync {
  const dir = process.env.DATA_DIR || path.join(process.cwd(), "data");
  fs.mkdirSync(dir, { recursive: true });
  const d = new DatabaseSync(path.join(dir, "turbo-rumble.db"));
  d.exec("PRAGMA busy_timeout = 5000");
  d.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS rooms (
      code TEXT PRIMARY KEY,
      host_id TEXT NOT NULL,
      track_id TEXT NOT NULL DEFAULT 'sunset',
      laps INTEGER NOT NULL DEFAULT 3,
      status TEXT NOT NULL DEFAULT 'lobby',
      is_public INTEGER NOT NULL DEFAULT 1,
      start_at INTEGER,
      race_no INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS room_players (
      id TEXT PRIMARY KEY,
      pid TEXT NOT NULL,
      room_code TEXT NOT NULL,
      name TEXT NOT NULL,
      car_id TEXT NOT NULL DEFAULT 'comet',
      color TEXT NOT NULL DEFAULT '#ff3b30',
      slot INTEGER NOT NULL DEFAULT 0,
      joined_at INTEGER NOT NULL,
      last_seen INTEGER NOT NULL,
      state TEXT,
      total REAL NOT NULL DEFAULT 0,
      lap INTEGER NOT NULL DEFAULT 1,
      finish_time INTEGER,
      best_lap INTEGER
    );
    CREATE INDEX IF NOT EXISTS room_players_room_idx ON room_players (room_code);
    CREATE TABLE IF NOT EXISTS records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_name TEXT NOT NULL,
      track_id TEXT NOT NULL,
      car_id TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'solo',
      laps INTEGER NOT NULL,
      bots INTEGER NOT NULL DEFAULT 0,
      difficulty TEXT,
      best_lap_ms INTEGER NOT NULL,
      race_time_ms INTEGER NOT NULL,
      position INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS records_track_idx ON records (track_id);
    -- single-use solo race tickets: issued when a race loads, spent by its leaderboard entry
    CREATE TABLE IF NOT EXISTS race_tokens (
      token TEXT PRIMARY KEY,
      track_id TEXT NOT NULL,
      laps INTEGER NOT NULL,
      bots INTEGER NOT NULL,
      difficulty TEXT,
      issued_at INTEGER NOT NULL
    );
    -- multiplayer results already put on the leaderboard (room:race:player), so each counts once
    CREATE TABLE IF NOT EXISTS record_claims (
      claim TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL
    );
  `);
  return d;
}

/** Opened on first use, so `next build` workers never touch the file. */
const conn = () => (g.__turboDb ??= open());
export const db = {
  prepare: (sql: string) => conn().prepare(sql),
  exec: (sql: string) => conn().exec(sql),
};

/** Runs fn inside a transaction (BEGIN IMMEDIATE) so concurrent requests cannot interleave. */
export function tx<T>(fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const r = fn();
    db.exec("COMMIT");
    return r;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
