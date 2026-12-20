"use client";
/* eslint-disable react-hooks/set-state-in-effect, react-hooks/refs */

import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import CarPreview from "@/components/CarPreview";
import { Icon, IconName } from "@/components/Icons";
import { fmtTime } from "@/lib/game/colors";
import {
  EngineCallbacks,
  FinishInfo,
  GameConfig,
  GameEngine,
  Quality,
  Standing,
  readQuality,
  readShowPerf,
} from "@/lib/game/engine";
import { getTrackDef } from "@/lib/game/track";

export interface GameViewProps {
  cfg: GameConfig;
  onEngine?: (e: GameEngine | null) => void;
  onFinish?: (i: FinishInfo) => void;
  onExit: () => void;
  onRestart?: () => void;
  /** multiplayer: the server says the race is over */
  forceOver?: boolean;
  resultActions?: ReactNode;
  banner?: ReactNode;
}

function HoldButton({
  children,
  onChange,
  className = "",
  label,
}: {
  children: ReactNode;
  onChange: (down: boolean) => void;
  className?: string;
  label: string;
}) {
  const [down, setDown] = useState(false);
  const set = (v: boolean) => {
    setDown(v);
    onChange(v);
  };
  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        set(true);
      }}
      onPointerUp={() => set(false)}
      onPointerCancel={() => set(false)}
      onLostPointerCapture={() => set(false)}
      onContextMenu={(e) => e.preventDefault()}
      className={`flex select-none items-center justify-center rounded-[5px] border font-display font-bold uppercase tracking-[0.08em] text-bone backdrop-blur-sm transition-colors ${
        down ? "border-flag bg-flag/30" : "border-white/25 bg-black/45"
      } ${className}`}
      style={{ touchAction: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" }}
    >
      {children}
    </button>
  );
}

function BarButton({ icon, label, onClick, danger }: { icon: IconName; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`grid h-9 w-9 place-items-center text-bone transition-colors ${danger ? "hover:bg-kerb" : "hover:bg-white/15"}`}
    >
      <Icon name={icon} className="h-[18px] w-[18px]" />
    </button>
  );
}

export default function GameView({ cfg, onEngine, onFinish, onExit, onRestart, forceOver, resultActions, banner }: GameViewProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [standings, setStandings] = useState<Standing[]>([]);
  const [raceOver, setRaceOver] = useState(false);
  const [finish, setFinish] = useState<FinishInfo | null>(null);
  const [showResults, setShowResults] = useState(false);
  const [paused, setPaused] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [touchUi, setTouchUi] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [quality, setQualityState] = useState<Quality>("auto");
  const [showPerf, setShowPerfState] = useState(false);
  const [fs, setFs] = useState(false);
  const [canFs, setCanFs] = useState(false);

  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const onEngineRef = useRef(onEngine);
  onEngineRef.current = onEngine;

  useEffect(() => {
    setQualityState(readQuality());
    setShowPerfState(readShowPerf());
    setCanFs(!!document.fullscreenEnabled);
    const mq = window.matchMedia("(pointer: coarse)");
    setTouchUi(mq.matches);
    const h = () => setTouchUi(mq.matches);
    mq.addEventListener("change", h);
    const fsh = () => setFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", fsh);
    return () => {
      mq.removeEventListener("change", h);
      document.removeEventListener("fullscreenchange", fsh);
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setCompact(touchUi);
  }, [touchUi]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setReady(false);
    setFinish(null);
    setShowResults(false);
    setRaceOver(false);
    setPaused(false);
    const cb: EngineCallbacks = {
      onReady: () => setReady(true),
      onStandings: (s, over) => {
        setStandings(s);
        setRaceOver(over);
      },
      onFinish: (i) => {
        setFinish(i);
        onFinishRef.current?.(i);
        timer = setTimeout(() => setShowResults(true), 2600);
      },
      onPause: (p) => setPaused(p),
    };
    let engine: GameEngine | null = null;
    try {
      engine = new GameEngine(canvas, cfg, cb);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start the game");
      return;
    }
    engineRef.current = engine;
    engine.setCompact(window.matchMedia("(pointer: coarse)").matches);
    onEngineRef.current?.(engine);
    return () => {
      if (timer) clearTimeout(timer);
      engine?.destroy();
      engineRef.current = null;
      onEngineRef.current?.(null);
    };
  }, [cfg]);

  // multiplayer pre-race banner
  useEffect(() => {
    if (cfg.mode !== "multi" || !cfg.multi) return;
    const m = cfg.multi;
    const id = setInterval(() => {
      const left = (m.startAt - (Date.now() + m.serverOffset)) / 1000;
      setWait(left > 3 ? Math.ceil(left - 3) : null);
    }, 200);
    return () => clearInterval(id);
  }, [cfg]);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      engineRef.current?.setMuted(!m);
      return !m;
    });
  }, []);

  const toggleFs = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void el.requestFullscreen().catch(() => undefined);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (e.code === "KeyF" && !e.repeat && document.fullscreenEnabled) toggleFs();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleFs]);

  const openMenu = () => {
    if (cfg.mode === "solo") engineRef.current?.setPaused(true);
    else setMenuOpen(true);
  };
  const closeMenu = () => {
    if (cfg.mode === "solo") engineRef.current?.setPaused(false);
    setMenuOpen(false);
  };
  const menuVisible = (paused && cfg.mode === "solo") || menuOpen;

  const setQ = (q: Quality) => {
    setQualityState(q);
    engineRef.current?.setQuality(q);
  };
  const togglePerf = () => {
    setShowPerfState((v) => {
      engineRef.current?.setShowPerf(!v);
      return !v;
    });
  };

  const trackName = getTrackDef(cfg.trackId).name;
  const results = showResults || !!forceOver;
  const over = raceOver || !!forceOver;

  if (error) {
    return (
      <div className="fixed inset-0 grid place-items-center bg-ink-950 p-6 text-center">
        <div className="panel max-w-sm p-6">
          <p className="display text-3xl">Couldn&apos;t start the race</p>
          <p className="mt-3 text-sm text-mute">{error}</p>
          <button onClick={onExit} className="btn btn-ghost mt-5">
            Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="fixed inset-0 select-none overflow-hidden bg-black text-bone" style={{ overscrollBehavior: "none" }}>
      <canvas ref={canvasRef} className="block h-full w-full" style={{ touchAction: "none" }} />

      {!ready && (
        <div className="absolute inset-0 z-20 grid place-items-center bg-ink-950">
          <div className="w-64 text-center">
            <p className="display text-3xl">Building track</p>
            <p className="mt-1 text-sm text-mute">{trackName}</p>
            <div className="relative mt-5 h-[6px] overflow-hidden bg-ink-700">
              <div className="kerb absolute inset-y-0 left-0 w-1/2 animate-[slide_1.1s_linear_infinite]" />
            </div>
          </div>
          <style>{`@keyframes slide{from{transform:translateX(-100%)}to{transform:translateX(200%)}}`}</style>
        </div>
      )}

      {/* top-centre controls */}
      <div className="absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-stretch overflow-hidden rounded-[4px] border border-white/10 bg-black/60 backdrop-blur-sm">
        <span className="hidden items-center border-r border-white/10 px-3 font-display text-sm font-semibold uppercase tracking-[0.14em] text-mute lg:flex">
          {trackName}
        </span>
        <BarButton icon={muted ? "mute" : "sound"} label={muted ? "Unmute" : "Mute"} onClick={toggleMute} />
        {canFs && <BarButton icon={fs ? "exit-fullscreen" : "fullscreen"} label="Fullscreen (F)" onClick={toggleFs} />}
        <BarButton icon={cfg.mode === "solo" ? "pause" : "sliders"} label={cfg.mode === "solo" ? "Pause" : "Settings"} onClick={openMenu} />
        {cfg.mode === "multi" && <BarButton icon="close" label="Leave race" onClick={onExit} danger />}
      </div>

      {wait !== null && (
        <div className="pointer-events-none absolute inset-x-0 top-[26%] text-center">
          <p className="eyebrow">Get ready</p>
          <p className="display mt-1 text-5xl drop-shadow-lg">Lights out in {wait}s</p>
        </div>
      )}

      {/* touch controls */}
      {touchUi && ready && !results && !menuVisible && (
        <>
          <div className="absolute bottom-3 left-3 flex gap-2 sm:bottom-4 sm:left-4 sm:gap-3">
            <HoldButton label="Steer left" className="h-20 w-[4.6rem] sm:h-[5.5rem] sm:w-24" onChange={(d) => engineRef.current?.setTouch({ left: d })}>
              <Icon name="left" className="h-9 w-9" />
            </HoldButton>
            <HoldButton label="Steer right" className="h-20 w-[4.6rem] sm:h-[5.5rem] sm:w-24" onChange={(d) => engineRef.current?.setTouch({ right: d })}>
              <Icon name="right" className="h-9 w-9" />
            </HoldButton>
          </div>
          <div className="absolute bottom-3 right-3 flex items-end gap-2 sm:bottom-4 sm:right-4 sm:gap-3">
            <div className="flex flex-col gap-2 sm:gap-3">
              <HoldButton label="Nitro" className="h-12 w-[4.4rem] text-base text-nitro sm:h-14 sm:w-[5.2rem] sm:text-lg" onChange={(d) => engineRef.current?.setTouch({ nitro: d })}>
                Nitro
              </HoldButton>
              <HoldButton label="Drift" className="h-12 w-[4.4rem] text-base sm:h-14 sm:w-[5.2rem] sm:text-lg" onChange={(d) => engineRef.current?.setTouch({ drift: d })}>
                Drift
              </HoldButton>
            </div>
            <div className="flex flex-col gap-2 sm:gap-3">
              <HoldButton label="Accelerate" className="h-20 w-[5rem] text-2xl text-go sm:h-[5.5rem] sm:w-24" onChange={(d) => engineRef.current?.setTouch({ gas: d })}>
                Gas
              </HoldButton>
              <HoldButton label="Brake" className="h-12 w-[5rem] text-base sm:h-14 sm:w-24 sm:text-lg" onChange={(d) => engineRef.current?.setTouch({ brake: d })}>
                Brake
              </HoldButton>
            </div>
          </div>
          <button
            onClick={() => engineRef.current?.requestReset()}
            className="absolute right-3 top-[7.5rem] grid h-10 w-10 place-items-center rounded-[4px] border border-white/20 bg-black/50"
            aria-label="Reset car onto the track"
          >
            <Icon name="reset" className="h-5 w-5" />
          </button>
        </>
      )}

      {/* pause / settings menu */}
      {menuVisible && (
        <div className="absolute inset-0 z-30 grid place-items-center overflow-y-auto bg-black/60 p-4 backdrop-blur-[2px]">
          <div className="panel my-auto w-full max-w-sm p-6">
            <p className="eyebrow">{cfg.mode === "solo" ? "Race paused" : "Settings"}</p>
            <h2 className="display mt-1 text-4xl">{cfg.mode === "solo" ? "Paused" : "Options"}</h2>

            <div className="mt-5 space-y-4">
              <div>
                <span className="label mb-1.5">Graphics</span>
                <div className="flex gap-2">
                  {(["auto", "high", "low"] as Quality[]).map((q) => (
                    <button key={q} className="chip flex-1" aria-pressed={quality === q} onClick={() => setQ(q)}>
                      {q}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-xs text-dim">Auto lowers the resolution if your device struggles. Pick Low for older Chromebooks.</p>
              </div>
              <div className="flex gap-2">
                <button className="chip flex-1" aria-pressed={!muted} onClick={toggleMute}>
                  Sound {muted ? "off" : "on"}
                </button>
                <button className="chip flex-1" aria-pressed={showPerf} onClick={togglePerf}>
                  FPS {showPerf ? "on" : "off"}
                </button>
              </div>
            </div>

            <div className="mt-6 grid gap-2">
              <button onClick={closeMenu} className="btn btn-primary">
                {cfg.mode === "solo" ? "Resume" : "Close"}
              </button>
              {cfg.mode === "solo" && onRestart && (
                <button onClick={onRestart} className="btn btn-quiet">
                  Restart race
                </button>
              )}
              <button onClick={onExit} className="btn btn-ghost">
                {cfg.mode === "solo" ? "Quit to menu" : "Leave race"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* results */}
      {results && (
        <div className="absolute inset-0 z-20 grid place-items-center overflow-y-auto bg-black/70 p-4 backdrop-blur-[2px]">
          <div className="panel my-auto w-full max-w-xl overflow-hidden">
            <div className="kerb" />
            <div className="p-5 sm:p-6">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="eyebrow">{over ? "Final results" : "You finished"}</p>
                  <p className="display mt-1 text-7xl leading-[0.85] italic">
                    {finish ? `P${finish.position}` : "DNF"}
                    <span className="ml-2 text-2xl not-italic text-dim">of {standings.length}</span>
                  </p>
                </div>
                {finish && (
                  <div className="text-right">
                    <p className="label">Race time</p>
                    <p className="tnum font-display text-3xl font-bold leading-none">{fmtTime(finish.raceTime)}</p>
                    <p className="tnum mt-1 text-sm text-go">Best lap {fmtTime(finish.bestLap)}</p>
                  </div>
                )}
              </div>
              {banner && <div className="mt-3 text-sm">{banner}</div>}

              <div className="mt-5 overflow-hidden rounded-[4px] border border-ink-700">
                <div className="grid grid-cols-[2.2rem_1fr_5.5rem_5.5rem] bg-ink-850 px-3 py-1.5 font-display text-xs font-semibold uppercase tracking-[0.14em] text-dim">
                  <span>Pos</span>
                  <span>Driver</span>
                  <span className="text-right">Best lap</span>
                  <span className="text-right">Time</span>
                </div>
                <div className="rows max-h-[40vh] overflow-y-auto">
                  {standings.map((s, i) => (
                    <div
                      key={s.id}
                      className={`grid grid-cols-[2.2rem_1fr_5.5rem_5.5rem] items-center px-3 py-1.5 text-sm ${
                        s.isLocal ? "bg-flag/10 shadow-[inset_3px_0_0_var(--color-flag)]" : ""
                      }`}
                    >
                      <span className="font-display text-lg font-bold text-mute">{i + 1}</span>
                      <span className="flex min-w-0 items-center gap-2.5">
                        <CarPreview carId={s.carId} color={s.color} className="h-5 w-8 shrink-0" />
                        <span className="truncate font-semibold">{s.name}</span>
                      </span>
                      <span className="tnum text-right text-mute">{s.bestLap ? fmtTime(s.bestLap) : "—"}</span>
                      <span className="tnum text-right font-semibold">
                        {s.finished ? fmtTime(s.finishTime) : s.gone || over ? <span className="text-dim">DNF</span> : <span className="text-dim">racing</span>}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              {!over && <p className="mt-3 text-center text-xs text-dim">Waiting for the other drivers to finish…</p>}

              <div className="mt-5 grid gap-2 sm:grid-cols-2">
                {resultActions ?? (
                  <>
                    {onRestart && (
                      <button onClick={onRestart} className="btn btn-primary">
                        Race again
                      </button>
                    )}
                    <button onClick={onExit} className="btn btn-ghost">
                      Back to menu
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
