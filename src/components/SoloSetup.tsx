"use client";

import Garage from "@/components/Garage";
import PageHeader from "@/components/PageHeader";
import TrackPreview from "@/components/TrackPreview";
import { DIFFICULTIES, Difficulty } from "@/lib/game/engine";
import { TRACKS } from "@/lib/game/track";
import { Profile, useProfile, useStored } from "@/lib/profile";

export interface SoloSettings {
  trackId: string;
  laps: number;
  bots: number;
  difficulty: Difficulty;
}

const DIFF = ["", "Easy", "Medium", "Hard"];

/** Car / circuit / rules picker used by both the website and the standalone build. */
export default function SoloSetup({ onStart }: { onStart: (settings: SoloSettings, profile: Profile) => void }) {
  const [profile, setProfile, ready] = useProfile();
  const [s, setS] = useStored<SoloSettings>("wm-turbo-solo-v1", {
    trackId: "sunset",
    laps: 3,
    bots: 5,
    difficulty: "medium",
  });

  return (
    <>
      <PageHeader eyebrow="Solo" title="Race setup">
        Pick a car, a circuit and your opponents. Hit start when you&apos;re ready.
      </PageHeader>

      <div className={`mt-6 grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:items-start ${ready ? "" : "opacity-60"}`}>
        <section className="panel p-5">
          <h2 className="display mb-4 text-3xl">1. Your driver</h2>
          <Garage profile={profile} onChange={setProfile} />
        </section>

        <section className="space-y-5">
          <div className="panel p-5">
            <h2 className="display mb-3 text-3xl">2. Circuit</h2>
            <div className="space-y-2">
              {TRACKS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={s.trackId === t.id}
                  onClick={() => setS({ trackId: t.id })}
                  className={`flex w-full items-center gap-3 rounded-[5px] border p-2 text-left transition-colors ${
                    s.trackId === t.id ? "border-flag bg-flag/[0.07]" : "border-ink-700 bg-ink-850 hover:border-ink-600"
                  }`}
                >
                  <TrackPreview trackId={t.id} className="h-12 w-14 shrink-0 rounded-[3px] sm:h-14 sm:w-24" />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-baseline justify-between gap-2">
                      <span className="display truncate text-xl sm:text-2xl">{t.name}</span>
                      <span className="label shrink-0 text-[0.7rem] text-flag sm:text-[0.85rem]">{DIFF[t.difficulty]}</span>
                    </span>
                    <span className="line-clamp-2 block text-xs text-mute">{t.tagline}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="panel p-5">
            <h2 className="display mb-3 text-3xl">3. Rules</h2>
            <div className="space-y-4">
              <div>
                <span className="label mb-1.5">Laps</span>
                <div className="flex flex-wrap gap-2">
                  {[1, 2, 3, 5, 7].map((n) => (
                    <button key={n} className="chip" aria-pressed={s.laps === n} onClick={() => setS({ laps: n })}>
                      {n}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className="label mb-1.5">
                  Opponents <span className="normal-case tracking-normal text-dim">— {s.bots === 0 ? "time trial" : `${s.bots} bot${s.bots > 1 ? "s" : ""}`}</span>
                </span>
                <div className="flex flex-wrap gap-2">
                  {[0, 1, 3, 5, 7].map((n) => (
                    <button key={n} className="chip" aria-pressed={s.bots === n} onClick={() => setS({ bots: n })}>
                      {n}
                    </button>
                  ))}
                </div>
              </div>
              <div className={s.bots === 0 ? "pointer-events-none opacity-40" : ""}>
                <span className="label mb-1.5">Bot skill</span>
                <div className="flex flex-wrap gap-2">
                  {DIFFICULTIES.map((d) => (
                    <button key={d.id} className="chip" aria-pressed={s.difficulty === d.id} title={d.blurb} onClick={() => setS({ difficulty: d.id })}>
                      {d.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <button onClick={() => onStart(s, profile)} className="btn btn-primary btn-lg w-full">
            Start race
          </button>
        </section>
      </div>
    </>
  );
}
