import { StrictMode, useCallback, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import CarPreview from "@/components/CarPreview";
import GameView from "@/components/GameView";
import Logo from "@/components/Logo";
import PageHeader from "@/components/PageHeader";
import SoloSetup, { SoloSettings } from "@/components/SoloSetup";
import { fmtTime } from "@/lib/game/colors";
import { FinishInfo, GameConfig } from "@/lib/game/engine";
import { TRACKS, getTrackDef } from "@/lib/game/track";
import type { Profile } from "@/lib/profile";
import { LocalRecord, clearRecords, loadRecords, saveRecord } from "./records";

type Screen = "menu" | "records" | "race";

function Header({ screen, go }: { screen: Screen; go: (s: Screen) => void }) {
  const link = (id: Screen, label: string) => (
    <button
      onClick={() => go(id)}
      aria-current={screen === id ? "page" : undefined}
      className={`relative px-3 py-1 font-display text-[1.05rem] font-semibold uppercase tracking-[0.08em] transition-colors ${
        screen === id ? "text-bone" : "text-mute hover:text-bone"
      }`}
    >
      {label}
      {screen === id && <span className="absolute inset-x-3 -bottom-[15px] h-[3px] bg-flag" />}
    </button>
  );
  return (
    <header className="sticky top-0 z-30 border-b border-ink-700 bg-ink-950/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
        <button onClick={() => go("menu")} aria-label="Turbo Rumble home">
          <Logo />
        </button>
        <nav className="flex items-center gap-2">
          {link("menu", "Race")}
          {link("records", "Records")}
        </nav>
      </div>
    </header>
  );
}

function Records() {
  const [all, setAll] = useState<LocalRecord[]>(() => loadRecords());
  const [track, setTrack] = useState(TRACKS[0].id);
  const rows = all.filter((r) => r.trackId === track);
  const laps = [...rows].sort((a, b) => a.bestLapMs - b.bestLapMs).slice(0, 10);
  const races = rows.filter((r) => r.laps === 3).sort((a, b) => a.raceTimeMs - b.raceTimeMs).slice(0, 10);

  const board = (title: string, list: LocalRecord[], f: "bestLapMs" | "raceTimeMs") => (
    <section className="panel overflow-hidden">
      <div className="border-b border-ink-700 px-5 py-4">
        <h2 className="display text-3xl">{title}</h2>
        <p className="mt-1.5 text-xs text-dim">{getTrackDef(track).name} · saved on this device</p>
      </div>
      {list.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-mute">No times yet — go set one.</p>
      ) : (
        <ol className="rows">
          {list.map((r, i) => (
            <li key={r.at} className={`grid grid-cols-[2.4rem_2.6rem_1fr_auto] items-center gap-2 px-4 py-2.5 ${i === 0 ? "bg-flag/[0.06]" : ""}`}>
              <span className={`font-display text-2xl font-extrabold ${i === 0 ? "text-flag" : "text-dim"}`}>{i + 1}</span>
              <CarPreview carId={r.carId} color="#ffd60a" className="h-5 w-9" />
              <span className="min-w-0">
                <span className="block truncate font-semibold leading-tight">{r.name}</span>
                <span className="block text-xs text-dim">
                  {r.laps} laps · {r.bots} bots · {new Date(r.at).toLocaleDateString()}
                </span>
              </span>
              <span className="tnum font-display text-xl font-bold">{fmtTime(r[f])}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );

  return (
    <>
      <PageHeader
        eyebrow="Records"
        title="Your best times"
        right={
          all.length > 0 ? (
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => {
                if (confirm("Delete all saved lap records on this device?")) {
                  clearRecords();
                  setAll([]);
                }
              }}
            >
              Clear records
            </button>
          ) : undefined
        }
      >
        Times are stored in this browser only.
      </PageHeader>
      <div className="mt-6 flex flex-wrap gap-2" role="tablist">
        {TRACKS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={track === t.id}
            onClick={() => setTrack(t.id)}
            className={`chip h-11 px-5 text-lg ${track === t.id ? "!border-flag !bg-flag/10 !text-flag" : ""}`}
          >
            {t.name}
          </button>
        ))}
      </div>
      <div className="mt-5 grid gap-5 md:grid-cols-2">
        {board("Fastest laps", laps, "bestLapMs")}
        {board("Fastest 3-lap races", races, "raceTimeMs")}
      </div>
    </>
  );
}

function Race({ cfg, onRestart, onExit }: { cfg: GameConfig; onRestart: () => void; onExit: () => void }) {
  const [saved, setSaved] = useState(false);
  const onFinish = useCallback(
    (i: FinishInfo) => {
      saveRecord({
        name: cfg.name,
        trackId: cfg.trackId,
        carId: cfg.carId,
        laps: cfg.laps,
        bots: cfg.bots,
        bestLapMs: i.bestLap,
        raceTimeMs: i.raceTime,
        position: i.position,
        at: Date.now(),
      });
      setSaved(true);
    },
    [cfg],
  );
  return (
    <GameView
      cfg={cfg}
      onFinish={onFinish}
      onRestart={onRestart}
      onExit={onExit}
      banner={saved ? <p className="font-semibold text-go">Saved to your records on this device.</p> : null}
    />
  );
}

function App() {
  const [screen, setScreen] = useState<Screen>("menu");
  const [settings, setSettings] = useState<{ s: SoloSettings; p: Profile } | null>(null);
  const [run, setRun] = useState(0);

  const cfg = useMemo<GameConfig | null>(() => {
    if (!settings) return null;
    const { s, p } = settings;
    return {
      mode: "solo",
      trackId: s.trackId,
      laps: s.laps,
      carId: p.carId,
      color: p.color,
      name: p.name.trim() || "Racer",
      bots: s.bots,
      difficulty: s.difficulty,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, run]);

  if (screen === "race" && cfg) {
    return <Race key={run} cfg={cfg} onRestart={() => setRun((r) => r + 1)} onExit={() => setScreen("menu")} />;
  }
  return (
    <div className="min-h-screen">
      <Header screen={screen} go={setScreen} />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {screen === "records" ? (
          <Records />
        ) : (
          <SoloSetup
            onStart={(s, p) => {
              setSettings({ s, p });
              setRun((r) => r + 1);
              setScreen("race");
            }}
          />
        )}
      </main>
      <footer className="mt-10">
        <div className="kerb" />
        <p className="mx-auto max-w-6xl px-4 py-5 text-sm text-dim sm:px-6">
          <span className="font-display text-base font-bold uppercase tracking-[0.06em] text-mute">Turbo Rumble</span> · single-player build
        </p>
      </footer>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => undefined);
  });
}
