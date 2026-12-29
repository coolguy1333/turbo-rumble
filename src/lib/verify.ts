import { randomBytes } from "node:crypto";
import { db } from "@/db";
import { getTrack } from "@/lib/game/track";

/** Solo tickets stay valid this long (a 10-lap race with pauses fits easily). */
export const TOKEN_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_TOKENS = 50_000;
/** Multiplayer finish times may differ from the server clock by this much (lag, clock offset). */
export const FINISH_EARLY_SLACK_MS = 8000;
export const FINISH_LATE_SLACK_MS = 3000;

/** Fastest physically plausible lap on a track: top speed with permanent boost, minus 10 %. */
export function minLapMs(trackId: string): number {
  const track = getTrack(trackId);
  return ((track.length / (600 * 1.45)) * 1000) * 0.9;
}

export function plausible(trackId: string, laps: number, bestLapMs: number, raceTimeMs: number): boolean {
  const minLap = minLapMs(trackId);
  return bestLapMs >= minLap && raceTimeMs >= minLap * laps && bestLapMs <= raceTimeMs && raceTimeMs <= 3_600_000;
}

/** Issues a single-use ticket for one solo race. */
export function issueToken(trackId: string, laps: number, bots: number, difficulty: string | null, now = Date.now()): string {
  const token = randomBytes(18).toString("base64url");
  db.prepare("DELETE FROM race_tokens WHERE issued_at < ?").run(now - TOKEN_TTL_MS);
  db.prepare(
    "DELETE FROM race_tokens WHERE token IN (SELECT token FROM race_tokens ORDER BY issued_at DESC LIMIT -1 OFFSET ?)",
  ).run(MAX_TOKENS - 1);
  db.prepare("INSERT INTO race_tokens (token, track_id, laps, bots, difficulty, issued_at) VALUES (?,?,?,?,?,?)").run(
    token,
    trackId,
    laps,
    bots,
    difficulty,
    now,
  );
  return token;
}

export interface TokenRow {
  trackId: string;
  laps: number;
  bots: number;
  difficulty: string | null;
  issuedAt: number;
}

/** Removes and returns a ticket (null if unknown, used or expired). Spent even when the time is then rejected. */
export function spendToken(token: unknown, now = Date.now()): TokenRow | null {
  if (typeof token !== "string" || token.length < 10 || token.length > 64) return null;
  const r = db
    .prepare("DELETE FROM race_tokens WHERE token = ? RETURNING track_id AS trackId, laps, bots, difficulty, issued_at AS issuedAt")
    .get(token) as TokenRow | undefined;
  if (!r || Number(r.issuedAt) < now - TOKEN_TTL_MS) return null;
  return { ...r, laps: Number(r.laps), bots: Number(r.bots), issuedAt: Number(r.issuedAt) };
}

/**
 * A multiplayer race runs on the server's clock (start_at), so a reported finish time must match
 * the time that has really passed since the start. Anything outside the slack is replaced by the
 * server's own measurement.
 */
export function verifiedFinish(reported: number, startAt: number, now = Date.now()): number {
  const elapsed = now - startAt;
  return Math.round(Math.max(elapsed - FINISH_EARLY_SLACK_MS, Math.min(elapsed + FINISH_LATE_SLACK_MS, reported)));
}

/** Records a multiplayer result once; false if it was already claimed. */
export function claimOnce(claim: string, now = Date.now()): boolean {
  db.prepare("DELETE FROM record_claims WHERE created_at < ?").run(now - 24 * 60 * 60 * 1000);
  const r = db.prepare("INSERT OR IGNORE INTO record_claims (claim, created_at) VALUES (?, ?)").run(claim, now);
  return Number(r.changes) === 1;
}
