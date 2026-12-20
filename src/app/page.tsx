import Link from "next/link";
import { asc, count, eq, and } from "drizzle-orm";
import { db } from "@/db";
import { records, rooms } from "@/db/schema";
import SiteHeader from "@/components/SiteHeader";
import CarPreview from "@/components/CarPreview";
import StatBars from "@/components/StatBars";
import { Icon } from "@/components/Icons";
import { fmtTime } from "@/lib/game/colors";
import { CARS } from "@/lib/game/cars";
import { TRACKS } from "@/lib/game/track";

export const dynamic = "force-dynamic";

const DIFF = ["", "Easy", "Medium", "Hard"];
const SHOWCASE = ["#ff3b30", "#ffd60a", "#00d4ff", "#30d158"];

async function getData() {
  try {
    const [r] = await db.select({ n: count() }).from(records);
    const [o] = await db
      .select({ n: count() })
      .from(rooms)
      .where(and(eq(rooms.status, "lobby"), eq(rooms.isPublic, true)));
    const rows = await db.select().from(records).orderBy(asc(records.bestLapMs)).limit(200);
    const best: Record<string, { name: string; ms: number }> = {};
    for (const row of rows) if (!best[row.trackId]) best[row.trackId] = { name: row.playerName, ms: row.bestLapMs };
    return { races: r?.n ?? 0, lobbies: o?.n ?? 0, best };
  } catch {
    return { races: 0, lobbies: 0, best: {} as Record<string, { name: string; ms: number }> };
  }
}

const keys: [string, string][] = [
  ["W / ↑", "Accelerate"],
  ["S / ↓", "Brake, then reverse"],
  ["A D / ← →", "Steer"],
  ["Space", "Handbrake drift — charges nitro"],
  ["Shift", "Nitro boost"],
  ["R", "Put the car back on the track"],
  ["P / Esc", "Pause (solo)"],
  ["F", "Fullscreen"],
];

export default async function HomePage() {
  const data = await getData();
  return (
    <div>
      <SiteHeader />

      {/* hero */}
      <section className="border-b border-ink-700">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_1.25fr] lg:py-16">
          <div>
            <p className="eyebrow">Racing</p>
            <h1 className="display mt-3 text-[5.5rem] italic leading-[0.82] sm:text-[7.5rem]">
              Turbo
              <br />
              <span className="text-flag">Rumble</span>
            </h1>
            <p className="mt-6 max-w-md text-[1.05rem] leading-relaxed text-mute">
              A top-down arcade racer that runs right in your browser. Slide through corners to charge your nitro, hit the boost
              pads and shove your rivals into the barriers — alone against the bots, or online with up to six friends.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/play" className="btn btn-primary btn-lg">
                Race solo
              </Link>
              <Link href="/multiplayer" className="btn btn-ghost btn-lg">
                Play online
              </Link>
            </div>
            <p className="mt-5 text-sm text-dim">Free · no account · works on Chromebooks, laptops and tablets</p>
          </div>
          <div className="relative">
            <div className="overflow-hidden rounded-[6px] border border-ink-600 bg-ink-900 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)]">
              <div className="kerb" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/hero.jpg"
                alt="Six cars racing through Neon Nights, headlights on"
                width={1280}
                height={720}
                className="block h-auto w-full"
                fetchPriority="high"
              />
            </div>
            <p className="mt-2 text-right text-xs text-dim">Real in-game footage · Neon Nights</p>
          </div>
        </div>

        <div className="mx-auto max-w-6xl px-4 pb-10 sm:px-6">
          <dl className="grid grid-cols-2 border border-ink-700 bg-ink-900 sm:grid-cols-4">
            {[
              ["3", "Circuits"],
              ["4", "Cars"],
              ["6", "Players per room"],
              [String(data.races), "Races logged"],
            ].map(([v, l], i) => (
              <div key={l} className={`px-5 py-4 ${i > 0 ? "sm:border-l sm:border-ink-700" : ""} ${i % 2 === 1 ? "border-l border-ink-700 sm:border-l" : ""} ${i > 1 ? "border-t border-ink-700 sm:border-t-0" : ""}`}>
                <dt className="display text-4xl text-bone">{v}</dt>
                <dd className="label mt-0.5">{l}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* modes */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <p className="eyebrow">Game modes</p>
        <h2 className="display mt-1.5 text-5xl">Two ways to race</h2>
        <div className="mt-7 grid gap-4 md:grid-cols-2">
          <div className="panel flex flex-col p-6">
            <div className="flex items-center gap-3 text-flag">
              <Icon name="flag" className="h-6 w-6" />
              <h3 className="display text-3xl text-bone">Solo</h3>
            </div>
            <p className="mt-3 flex-1 text-[0.95rem] leading-relaxed text-mute">
              Race up to seven bot drivers on four difficulty levels, or switch them off for a pure time trial. Every finished
              run is checked and added to the leaderboard.
            </p>
            <Link href="/play" className="btn btn-primary mt-5 self-start">
              Set up a race
              <Icon name="arrow-right" className="h-4 w-4" />
            </Link>
          </div>
          <div className="panel flex flex-col p-6">
            <div className="flex items-center gap-3 text-flag">
              <Icon name="users" className="h-6 w-6" />
              <h3 className="display text-3xl text-bone">Online</h3>
            </div>
            <p className="mt-3 flex-1 text-[0.95rem] leading-relaxed text-mute">
              Create a room and send the five-letter code, or jump into an open lobby. Start lights, positions and car-to-car
              contact are all synced.{" "}
              {data.lobbies > 0 ? <span className="text-go">{data.lobbies} lobby open right now.</span> : null}
            </p>
            <Link href="/multiplayer" className="btn btn-ghost mt-5 self-start">
              Find a lobby
              <Icon name="arrow-right" className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* garage */}
      <section className="border-y border-ink-700 bg-ink-900">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <p className="eyebrow">The garage</p>
          <h2 className="display mt-1.5 text-5xl">Four cars, four personalities</h2>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {CARS.map((c, i) => (
              <div key={c.id} className="rounded-[5px] border border-ink-700 bg-ink-850 p-5">
                <CarPreview carId={c.id} color={SHOWCASE[i]} className="h-14 w-full" />
                <h3 className="display mt-4 text-[2rem]">{c.name}</h3>
                <p className="label mt-0.5 text-flag">{c.tagline}</p>
                <p className="mt-2 min-h-[3.9rem] text-sm leading-relaxed text-mute">{c.description}</p>
                <div className="mt-3">
                  <StatBars stats={c.stats} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* circuits */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <p className="eyebrow">The circuits</p>
        <h2 className="display mt-1.5 text-5xl">Three tracks to master</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {TRACKS.map((t) => {
            const rec = data.best[t.id];
            return (
              <Link
                key={t.id}
                href={`/leaderboard?track=${t.id}`}
                className="group overflow-hidden rounded-[5px] border border-ink-700 bg-ink-900 transition-colors hover:border-ink-600"
              >
                <div className="relative overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/images/track-${t.id}.jpg`}
                    alt={`${t.name} in-game`}
                    width={800}
                    height={450}
                    loading="lazy"
                    className="block aspect-video w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                  <span className="absolute left-3 top-3 rounded-[3px] bg-black/70 px-2 py-0.5 font-display text-sm font-bold uppercase tracking-[0.12em] text-flag">
                    {DIFF[t.difficulty]}
                  </span>
                </div>
                <div className="p-4">
                  <h3 className="display text-3xl">{t.name}</h3>
                  <p className="mt-1.5 min-h-[2.8rem] text-sm leading-relaxed text-mute">{t.tagline}</p>
                  <p className="mt-3 flex items-baseline justify-between border-t border-ink-700 pt-3 text-sm">
                    <span className="label">Lap record</span>
                    {rec ? (
                      <span className="tnum font-semibold">
                        {fmtTime(rec.ms)} <span className="font-normal text-dim">· {rec.name}</span>
                      </span>
                    ) : (
                      <span className="text-dim">Be the first</span>
                    )}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* controls */}
      <section className="border-t border-ink-700 bg-ink-900">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2">
          <div>
            <p className="eyebrow">Controls</p>
            <h2 className="display mt-1.5 text-5xl">Keyboard, gamepad or touch</h2>
            <p className="mt-3 max-w-md text-[0.95rem] text-mute">
              Touch controls appear automatically on tablets and phones. Any standard gamepad works too — right trigger to
              accelerate, left stick to steer.
            </p>
          </div>
          <ul className="rows border border-ink-700 bg-ink-850">
            {keys.map(([k, v]) => (
              <li key={k} className="flex items-center gap-4 px-4 py-2.5">
                <kbd className="min-w-[6.5rem] rounded-[3px] border border-ink-600 bg-ink-800 px-2.5 py-1 text-center font-display text-[0.95rem] font-bold tracking-[0.06em] text-bone">
                  {k}
                </kbd>
                <span className="text-sm text-mute">{v}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="panel flex flex-wrap items-center justify-between gap-6 p-7">
          <div>
            <h2 className="display text-4xl">Want to host it yourself?</h2>
            <p className="mt-2 max-w-xl text-[0.95rem] text-mute">
              Download the single-player game as a static folder that runs on GitHub Pages, or take the full project with
              multiplayer and leaderboards.
            </p>
          </div>
          <Link href="/download" className="btn btn-primary">
            <Icon name="download" className="h-4 w-4" />
            Get the code
          </Link>
        </div>
      </section>

      <footer>
        <div className="kerb" />
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-dim sm:px-6">
          <span>
            <span className="font-display text-base font-bold uppercase tracking-[0.06em] text-mute">Turbo Rumble</span>
          </span>
          <span>Built with Next.js, PostgreSQL and a lot of canvas.</span>
        </div>
      </footer>
    </div>
  );
}
