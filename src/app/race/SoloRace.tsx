"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import GameView from "@/components/GameView";
import { CAR_COLORS, CARS } from "@/lib/game/cars";
import { DIFFICULTIES, Difficulty, FinishInfo, GameConfig } from "@/lib/game/engine";
import { TRACKS } from "@/lib/game/track";

type Save = "idle" | "saving" | "saved" | "rejected";

function parseCfg(q: URLSearchParams): GameConfig {
  const track = q.get("track");
  const car = q.get("car");
  const color = q.get("color");
  const diff = q.get("diff");
  const laps = Number(q.get("laps"));
  const bots = Number(q.get("bots"));
  return {
    mode: "solo",
    trackId: TRACKS.some((t) => t.id === track) ? (track as string) : TRACKS[0].id,
    laps: Number.isFinite(laps) && laps >= 1 ? Math.min(10, Math.round(laps)) : 3,
    carId: CARS.some((c) => c.id === car) ? (car as string) : CARS[0].id,
    color: color && CAR_COLORS.includes(color) ? color : CAR_COLORS[0],
    name: (q.get("name") || "Racer").slice(0, 16),
    bots: Number.isFinite(bots) ? Math.max(0, Math.min(7, Math.round(bots))) : 5,
    difficulty: DIFFICULTIES.some((d) => d.id === diff) ? (diff as Difficulty) : "medium",
    demo: q.get("demo") === "1",
  };
}

function Run({ cfg, onRestart, onExit }: { cfg: GameConfig; onRestart: () => void; onExit: () => void }) {
  const [save, setSave] = useState<Save>("idle");
  // single-use leaderboard ticket for this run, asked for while the race loads (before the countdown)
  const ticket = useRef<Promise<string | null> | null>(null);

  useEffect(() => {
    if (cfg.demo) return;
    ticket.current = fetch("/api/records/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trackId: cfg.trackId, laps: cfg.laps, bots: cfg.bots, difficulty: cfg.difficulty }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => (j && typeof j.token === "string" ? j.token : null))
      .catch(() => null);
  }, [cfg]);

  const onFinish = useCallback(
    (i: FinishInfo) => {
      if (cfg.demo) return;
      setSave("saving");
      (ticket.current ?? Promise.resolve(null))
        .then((token) =>
          fetch("/api/records", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              token,
              name: cfg.name,
              trackId: cfg.trackId,
              carId: cfg.carId,
              mode: "solo",
              laps: cfg.laps,
              bots: cfg.bots,
              difficulty: cfg.difficulty,
              bestLapMs: i.bestLap,
              raceTimeMs: i.raceTime,
              position: i.position,
            }),
          }),
        )
        .then((r) => setSave(r.ok ? "saved" : "rejected"))
        .catch(() => setSave("rejected"));
    },
    [cfg],
  );

  const banner =
    save === "saving" ? (
      <p className="text-dim">Saving your time…</p>
    ) : save === "saved" ? (
      <p className="font-semibold text-go">Time saved to the leaderboard.</p>
    ) : save === "rejected" ? (
      <p className="text-flag">This run couldn&apos;t be saved to the leaderboard.</p>
    ) : null;

  return <GameView cfg={cfg} onFinish={onFinish} onRestart={onRestart} onExit={onExit} banner={banner} />;
}

export default function SoloRace() {
  const router = useRouter();
  const params = useSearchParams();
  const key = params.toString();
  const cfg = useMemo(() => parseCfg(new URLSearchParams(key)), [key]);
  const [run, setRun] = useState(0);

  // a fresh config object per run so the engine is rebuilt on restart
  const runCfg = useMemo(() => ({ ...cfg }), [cfg, run]); // eslint-disable-line react-hooks/exhaustive-deps

  return <Run key={run} cfg={runCfg} onRestart={() => setRun((r) => r + 1)} onExit={() => router.replace("/play")} />;
}
