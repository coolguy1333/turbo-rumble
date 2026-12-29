import { cleanTrack } from "@/lib/rooms";
import { allow, readJson } from "@/lib/limit";
import { issueToken } from "@/lib/verify";

export const dynamic = "force-dynamic";

/** Hands out a single-use ticket when a solo race loads; the leaderboard entry for that race must spend it. */
export async function POST(req: Request) {
  if (!allow(req, "records-start", 60, 60_000)) return Response.json({ error: "Slow down" }, { status: 429 });
  try {
    const b = await readJson(req);
    const laps = Math.round(Number(b.laps));
    if (!Number.isFinite(laps) || laps < 1 || laps > 10) return Response.json({ error: "bad laps" }, { status: 400 });
    const bots = Math.max(0, Math.min(7, Math.round(Number(b.bots) || 0)));
    const difficulty = typeof b.difficulty === "string" ? b.difficulty.slice(0, 10) : null;
    return Response.json({ token: issueToken(cleanTrack(b.trackId), laps, bots, difficulty) });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Could not start" }, { status: 500 });
  }
}
