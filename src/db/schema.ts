import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

/** A multiplayer room (lobby + race session). */
export const rooms = pgTable("rooms", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 8 }).notNull().unique(),
  hostId: text("host_id").notNull(),
  trackId: text("track_id").notNull().default("sunset"),
  laps: integer("laps").notNull().default(3),
  status: text("status").notNull().default("lobby"), // lobby | racing | finished
  isPublic: boolean("is_public").notNull().default(true),
  startAt: bigint("start_at", { mode: "number" }),
  raceNo: integer("race_no").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull().default(0),
});

/** A player that is in a room, with their latest live race state. */
export const roomPlayers = pgTable(
  "room_players",
  {
    id: text("id").primaryKey(),
    roomCode: varchar("room_code", { length: 8 }).notNull(),
    name: varchar("name", { length: 24 }).notNull(),
    carId: text("car_id").notNull().default("comet"),
    color: varchar("color", { length: 9 }).notNull().default("#ff3b30"),
    slot: integer("slot").notNull().default(0),
    joinedAt: bigint("joined_at", { mode: "number" }).notNull(),
    lastSeen: bigint("last_seen", { mode: "number" }).notNull(),
    state: jsonb("state"),
    total: real("total").notNull().default(0),
    lap: integer("lap").notNull().default(1),
    finishTime: integer("finish_time"),
    bestLap: integer("best_lap"),
  },
  (t) => [index("room_players_room_idx").on(t.roomCode)],
);

/** Leaderboard entries (one row per completed race). */
export const records = pgTable(
  "records",
  {
    id: serial("id").primaryKey(),
    playerName: varchar("player_name", { length: 24 }).notNull(),
    trackId: text("track_id").notNull(),
    carId: text("car_id").notNull(),
    mode: text("mode").notNull().default("solo"),
    laps: integer("laps").notNull(),
    bots: integer("bots").notNull().default(0),
    difficulty: text("difficulty"),
    bestLapMs: integer("best_lap_ms").notNull(),
    raceTimeMs: integer("race_time_ms").notNull(),
    position: integer("position").notNull().default(1),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("records_track_idx").on(t.trackId)],
);
