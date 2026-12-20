import { db } from "@/db";
import { records } from "@/db/schema";
import { cleanCar, cleanName, cleanTrack } from "@/lib/rooms";
import { getTrack } from "@/lib/game/track";

export const dynamic = "force-dynamic";

/** Stores a finished race on the leaderboard (with basic plausibility checks). */
export async function POST(req: Request) {
  try {
    const b = await req.json().catch(() => ({}));
    const trackId = cleanTrack(b.trackId);
    const track = getTrack(trackId);
    const laps = Math.round(Number(b.laps));
    const bestLapMs = Math.round(Number(b.bestLapMs));
    const raceTimeMs = Math.round(Number(b.raceTimeMs));
    const position = Math.max(1, Math.min(12, Math.round(Number(b.position) || 1)));
    const bots = Math.max(0, Math.min(7, Math.round(Number(b.bots) || 0)));
    if (!Number.isFinite(laps) || laps < 1 || laps > 10) return Response.json({ error: "bad laps" }, { status: 400 });
    // fastest physically plausible lap: top speed with permanent boost
    const minLap = ((track.length / (600 * 1.45)) * 1000) * 0.9;
    if (!(bestLapMs >= minLap) || !(raceTimeMs >= minLap * laps) || bestLapMs > raceTimeMs) {
      return Response.json({ error: "Time rejected" }, { status: 422 });
    }
    const mode = b.mode === "multi" ? "multi" : "solo";
    const difficulty = typeof b.difficulty === "string" ? b.difficulty.slice(0, 10) : null;
    await db.insert(records).values({
      playerName: cleanName(b.name),
      trackId,
      carId: cleanCar(b.carId),
      mode,
      laps,
      bots,
      difficulty,
      bestLapMs,
      raceTimeMs,
      position,
    });
    return Response.json({ ok: true });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Could not save record" }, { status: 500 });
  }
}
