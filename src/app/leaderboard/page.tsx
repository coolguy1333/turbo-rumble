import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { records } from "@/db/schema";
import SiteHeader from "@/components/SiteHeader";
import CarPreview from "@/components/CarPreview";
import PageHeader from "@/components/PageHeader";
import { fmtTime } from "@/lib/game/colors";
import { TRACKS, getTrackDef } from "@/lib/game/track";

export const dynamic = "force-dynamic";

type Row = typeof records.$inferSelect;

function bestPerPlayer(rows: Row[], key: "bestLapMs" | "raceTimeMs", limit = 10): Row[] {
  const seen = new Set<string>();
  const out: Row[] = [];
  for (const r of [...rows].sort((a, b) => a[key] - b[key])) {
    const k = r.playerName.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
    if (out.length >= limit) break;
  }
  return out;
}

function Board({ title, sub, rows, field }: { title: string; sub: string; rows: Row[]; field: "bestLapMs" | "raceTimeMs" }) {
  const top = rows[0]?.[field];
  return (
    <section className="panel overflow-hidden">
      <div className="border-b border-ink-700 px-5 py-4">
        <h2 className="display text-3xl">{title}</h2>
        <p className="mt-1.5 text-xs text-dim">{sub}</p>
      </div>
      {rows.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-mute">No times yet — be the first on the board.</p>
      ) : (
        <ol className="rows">
          {rows.map((r, i) => (
            <li key={r.id} className={`grid grid-cols-[2.4rem_2.6rem_1fr_auto] items-center gap-2 px-4 py-2.5 ${i === 0 ? "bg-flag/[0.06]" : ""}`}>
              <span className={`font-display text-2xl font-extrabold leading-none ${i === 0 ? "text-flag" : "text-dim"}`}>{i + 1}</span>
              <CarPreview carId={r.carId} color="#ffd60a" className="h-5 w-9" />
              <span className="min-w-0">
                <span className="block truncate font-semibold leading-tight">{r.playerName}</span>
                <span className="block text-xs text-dim">
                  {r.mode === "multi" ? "Online" : "Solo"} · {r.carId}
                </span>
              </span>
              <span className="text-right">
                <span className="tnum block font-display text-xl font-bold leading-tight">{fmtTime(r[field])}</span>
                {i > 0 && top !== undefined && (
                  <span className="tnum block text-xs text-dim">+{((r[field] - top) / 1000).toFixed(2)}</span>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export default async function LeaderboardPage({ searchParams }: { searchParams: Promise<{ track?: string }> }) {
  const sp = await searchParams;
  const track = getTrackDef(sp.track ?? TRACKS[0].id);
  let rows: Row[] = [];
  let raceRows: Row[] = [];
  let dbError = false;
  try {
    rows = await db.select().from(records).where(eq(records.trackId, track.id)).orderBy(asc(records.bestLapMs)).limit(300);
    raceRows = await db
      .select()
      .from(records)
      .where(and(eq(records.trackId, track.id), eq(records.laps, 3)))
      .orderBy(asc(records.raceTimeMs))
      .limit(300);
  } catch {
    dbError = true;
  }

  return (
    <div>
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <PageHeader eyebrow="Records" title="Leaderboard" right={
          <Link href={`/play`} className="btn btn-primary">
            Set a time
          </Link>
        }>
          The best time from each driver on every circuit.
        </PageHeader>

        <div className="mt-6 flex flex-wrap gap-2" role="tablist" aria-label="Circuit">
          {TRACKS.map((t) => (
            <Link
              key={t.id}
              href={`/leaderboard?track=${t.id}`}
              role="tab"
              aria-selected={t.id === track.id}
              className={`chip h-11 px-5 text-lg ${t.id === track.id ? "!border-flag !bg-flag/10 !text-flag" : ""}`}
            >
              {t.name}
            </Link>
          ))}
        </div>

        {dbError && <p className="mt-6 rounded-[4px] bg-kerb/10 p-4 text-sm text-red-200">The leaderboard is temporarily unavailable.</p>}

        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <Board title="Fastest laps" sub={track.name} rows={bestPerPlayer(rows, "bestLapMs")} field="bestLapMs" />
          <Board title="Fastest 3-lap races" sub={track.name} rows={bestPerPlayer(raceRows, "raceTimeMs")} field="raceTimeMs" />
        </div>
      </main>
    </div>
  );
}
