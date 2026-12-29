"use client";
/* eslint-disable react-hooks/set-state-in-effect, react-hooks/refs */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import CarPreview from "@/components/CarPreview";
import Garage from "@/components/Garage";
import GameView from "@/components/GameView";
import { Icon } from "@/components/Icons";
import SiteHeader from "@/components/SiteHeader";
import TrackPreview from "@/components/TrackPreview";
import { fmtTime } from "@/lib/game/colors";
import { FinishInfo, GameConfig, GameEngine, NetPlayer } from "@/lib/game/engine";
import { TRACKS, getTrackDef } from "@/lib/game/track";
import { useProfile } from "@/lib/profile";

interface RoomInfo {
  code: string;
  hostId: string;
  trackId: string;
  laps: number;
  status: "lobby" | "racing" | "finished";
  isPublic: boolean;
  startAt: number | null;
  raceNo: number;
}

interface Snap {
  you?: string;
  room: RoomInfo;
  players: NetPlayer[];
  serverNow: number;
}

const MAX = 6;
const DIFF = ["", "Easy", "Medium", "Hard"];
const sessionKey = (code: string) => `wm-room-${code}`;

export default function RoomClient({ code }: { code: string }) {
  const router = useRouter();
  const [profile, setProfile, ready] = useProfile();
  const [playerId, setPlayerId] = useState<string | null | undefined>(undefined);
  // public id of this player (the playerId above is a secret token and is never shown to others)
  const [myPid, setMyPid] = useState<string | null>(null);
  const [snap, setSnap] = useState<Snap | null>(null);
  const [preview, setPreview] = useState<Snap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [raceCfg, setRaceCfg] = useState<{ raceNo: number; cfg: GameConfig } | null>(null);
  const [lastRace, setLastRace] = useState<{ raceNo: number; players: NetPlayer[] } | null>(null);

  const engineRef = useRef<GameEngine | null>(null);
  const snapRef = useRef<Snap | null>(null);
  const lastSetRef = useRef(0);
  const samplesRef = useRef<{ rtt: number; off: number }[]>([]);
  const offsetRef = useRef(0);
  const failRef = useRef(0);
  const profileRef = useRef(profile);
  profileRef.current = profile;

  // --- load stored session
  useEffect(() => {
    try {
      setPlayerId(localStorage.getItem(sessionKey(code)));
    } catch {
      setPlayerId(null);
    }
  }, [code]);

  // --- room preview for people who have not joined yet
  useEffect(() => {
    if (playerId !== null) return;
    let stop = false;
    const load = async () => {
      try {
        const r = await fetch(`/api/rooms/${code}`, { cache: "no-store" });
        if (r.status === 404) {
          if (!stop) setFatal("This room doesn't exist any more. Check the code and try again.");
          return;
        }
        const j = (await r.json()) as Snap;
        if (!stop) setPreview(j);
      } catch {
        /* ignore */
      }
    };
    load();
    const id = setInterval(load, 3000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [playerId, code]);

  // --- heartbeat / live sync loop
  useEffect(() => {
    if (!playerId) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const loop = async () => {
      const engine = engineRef.current;
      const body: Record<string, unknown> = { playerId };
      if (engine) Object.assign(body, engine.getNetState());
      const t0 = Date.now();
      try {
        const res = await fetch(`/api/rooms/${code}/sync`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          cache: "no-store",
        });
        const t1 = Date.now();
        if (res.status === 404) {
          const j = await res.json().catch(() => ({}));
          try {
            localStorage.removeItem(sessionKey(code));
          } catch {
            /* ignore */
          }
          if (j.error === "room-gone") setFatal("This room was closed.");
          else {
            setError("You were removed from the room for being inactive. Join again below.");
            setPlayerId(null);
          }
          return;
        }
        const data = (await res.json()) as Snap;
        if (!data.room || !data.players) throw new Error("bad response");
        if (data.you) setMyPid(data.you);
        const rtt = t1 - t0;
        const samples = samplesRef.current;
        samples.push({ rtt, off: data.serverNow - (t0 + t1) / 2 });
        if (samples.length > 10) samples.shift();
        const best = [...samples].sort((a, b) => a.rtt - b.rtt).slice(0, 3);
        offsetRef.current = best.reduce((s, x) => s + x.off, 0) / best.length;

        const eng = engineRef.current;
        if (eng) {
          eng.setServerOffset(offsetRef.current);
          eng.applyNet(data.players, data.serverNow);
          eng.setOffline(false);
        }
        failRef.current = 0;
        const prev = snapRef.current;
        const now = Date.now();
        if (!eng || !prev || prev.room.status !== data.room.status || prev.room.raceNo !== data.room.raceNo || now - lastSetRef.current > 1000) {
          snapRef.current = data;
          lastSetRef.current = now;
          setSnap(data);
        } else {
          snapRef.current = { ...data };
        }
      } catch {
        failRef.current++;
        if (failRef.current >= 3) engineRef.current?.setOffline(true);
      }
      if (!stop) timer = setTimeout(loop, engineRef.current ? 100 : 1000);
    };
    loop();
    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
    };
  }, [playerId, code]);

  // --- start / stop the race view as the room status changes
  useEffect(() => {
    if (!snap || !playerId || !myPid) return;
    const r = snap.room;
    if (r.status === "racing" && r.startAt && raceCfg?.raceNo !== r.raceNo) {
      const me = snap.players.find((p) => p.id === myPid);
      if (!me) return;
      setRaceCfg({
        raceNo: r.raceNo,
        cfg: {
          mode: "multi",
          trackId: r.trackId,
          laps: r.laps,
          carId: me.carId,
          color: me.color,
          name: me.name,
          bots: 0,
          difficulty: "medium",
          demo: new URLSearchParams(window.location.search).get("demo") === "1",
          multi: {
            localId: myPid ?? "",
            players: snap.players,
            startAt: r.startAt,
            serverOffset: offsetRef.current,
          },
        },
      });
    } else if (r.status === "lobby" && raceCfg) {
      setRaceCfg(null);
    }
  }, [snap, playerId, myPid, raceCfg]);

  // --- the server guarantees unique colours: adopt ours once when we first see the room
  const syncedColor = useRef(false);
  useEffect(() => {
    if (!snap || !playerId || syncedColor.current) return;
    const me = snap.players.find((p) => p.id === myPid);
    if (!me) return;
    syncedColor.current = true;
    if (me.color !== profileRef.current.color) setProfile({ color: me.color });
  }, [snap, playerId, myPid, setProfile]);

  // --- remember the last finished race so the lobby keeps showing the results
  useEffect(() => {
    const r = snapRef.current?.room;
    if (!r) return;
    if (r.status === "finished") {
      setLastRace((prev) => (prev && prev.raceNo === r.raceNo ? prev : { raceNo: r.raceNo, players: snapRef.current?.players ?? [] }));
    } else if (r.status === "racing") {
      setLastRace(null);
    }
  }, [snap]);

  // --- push garage changes to the lobby
  const firstProfile = useRef(true);
  useEffect(() => {
    if (!ready || !playerId) return;
    if (firstProfile.current) {
      firstProfile.current = false;
      return;
    }
    const id = setTimeout(() => {
      fetch(`/api/rooms/${code}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...profileRef.current, playerId }),
      })
        .then((r) => r.json())
        .then((j) => {
          if (j && typeof j.color === "string" && j.color !== profileRef.current.color) setProfile({ color: j.color });
        })
        .catch(() => undefined);
    }, 500);
    return () => clearTimeout(id);
  }, [profile.name, profile.carId, profile.color, ready, playerId, code, setProfile]);

  const control = useCallback(
    async (action: string, extra: Record<string, unknown> = {}) => {
      if (!playerId) return null;
      try {
        const r = await fetch(`/api/rooms/${code}/control`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ playerId, action, ...extra }),
        });
        const j = await r.json();
        if (!r.ok) {
          setError(j.error || "That didn't work.");
          return null;
        }
        if (j.room) {
          snapRef.current = j;
          setSnap(j);
        }
        return j as Snap;
      } catch {
        setError("Network error — please try again.");
        return null;
      }
    },
    [playerId, code],
  );

  const leave = useCallback(async () => {
    await control("leave");
    try {
      localStorage.removeItem(sessionKey(code));
    } catch {
      /* ignore */
    }
    router.replace("/multiplayer");
  }, [control, code, router]);

  const join = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/rooms/${code}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Could not join");
      try {
        localStorage.setItem(sessionKey(code), j.playerId);
      } catch {
        /* ignore */
      }
      firstProfile.current = true;
      setMyPid(j.pid ?? null);
      setPlayerId(j.playerId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not join");
    }
    setBusy(false);
  };

  const onFinish = useCallback(
    (i: FinishInfo) => {
      const s = snapRef.current;
      if (!s || new URLSearchParams(window.location.search).get("demo") === "1") return;
      const me = s.players.find((p) => p.id === myPid);
      fetch("/api/records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // the server takes track, laps, name, car and finish time from the room itself
        body: JSON.stringify({
          code,
          playerId,
          name: me?.name ?? profileRef.current.name,
          trackId: s.room.trackId,
          carId: me?.carId ?? profileRef.current.carId,
          mode: "multi",
          laps: s.room.laps,
          bots: 0,
          bestLapMs: i.bestLap,
          raceTimeMs: i.raceTime,
          position: i.position,
        }),
      }).catch(() => undefined);
    },
    [myPid, code, playerId],
  );

  const onEngine = useCallback((e: GameEngine | null) => {
    engineRef.current = e;
  }, []);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/room/${code}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  };

  // ------------------------------------------------------------------ views
  if (fatal) {
    return (
      <div>
        <SiteHeader />
        <div className="mx-auto max-w-md px-5 py-24 text-center">
          <p className="display text-5xl">Room unavailable</p>
          <p className="mt-3 text-mute">{fatal}</p>
          <Link href="/multiplayer" className="btn btn-primary mt-6">
            Back to multiplayer
          </Link>
        </div>
      </div>
    );
  }

  if (playerId === undefined) {
    return <div className="grid min-h-screen place-items-center text-dim">Loading room…</div>;
  }

  // not joined yet -> join form
  if (playerId === null) {
    const p = preview;
    return (
      <div>
        <SiteHeader />
        <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
          <p className="eyebrow">You&apos;re invited</p>
          <div className="mt-2 flex items-center gap-4">
            <h1 className="display text-5xl italic">Join room</h1>
            <span className="plate text-4xl">{code}</span>
          </div>
          {p && (
            <div className="panel mt-5 flex items-center gap-4 p-3">
              <TrackPreview trackId={p.room.trackId} className="h-14 w-24 shrink-0 rounded-[3px]" />
              <div>
                <p className="display text-2xl">{getTrackDef(p.room.trackId).name}</p>
                <p className="text-sm text-mute">
                  {p.room.laps} laps · {p.players.length}/{MAX} drivers · {p.room.status === "lobby" ? "waiting in the lobby" : "race in progress"}
                </p>
              </div>
            </div>
          )}
          {error && (
            <p role="alert" className="mt-4 rounded-[4px] border border-kerb/50 bg-kerb/10 px-4 py-2.5 text-sm font-semibold text-red-200">
              {error}
            </p>
          )}
          <div className="panel mt-5 p-5">
            <Garage profile={profile} onChange={setProfile} compact />
            <button onClick={join} disabled={busy || !ready} className="btn btn-primary btn-lg mt-6 w-full">
              {busy ? "Joining…" : "Join the race"}
            </button>
          </div>
        </main>
      </div>
    );
  }

  if (!snap) {
    return <div className="grid min-h-screen place-items-center text-dim">Connecting to room {code}…</div>;
  }

  const room = snap.room;
  const isHost = room.hostId === myPid;
  const players = [...snap.players].sort((a, b) => a.slot - b.slot);

  // ---- race view
  if (raceCfg && (room.status === "racing" || room.status === "finished")) {
    const over = room.status === "finished";
    return (
      <GameView
        key={raceCfg.raceNo}
        cfg={raceCfg.cfg}
        onEngine={onEngine}
        onFinish={onFinish}
        onExit={leave}
        forceOver={over}
        resultActions={
          over ? (
            isHost ? (
              <>
                <button onClick={() => control("start")} className="btn btn-primary">
                  Race again
                </button>
                <button onClick={() => control("lobby")} className="btn btn-ghost">
                  Back to lobby
                </button>
              </>
            ) : (
              <>
                <p className="grid place-items-center rounded-[4px] bg-ink-850 px-3 text-center text-sm text-mute">Waiting for the host…</p>
                <button onClick={leave} className="btn btn-ghost">
                  Leave room
                </button>
              </>
            )
          ) : (
            <button onClick={leave} className="btn btn-ghost sm:col-span-2">
              Leave race
            </button>
          )
        }
      />
    );
  }

  // ---- lobby
  const racePlayers = room.status === "finished" ? players : lastRace?.raceNo === room.raceNo || (lastRace && room.status === "lobby") ? lastRace.players : null;
  const finishedList = racePlayers
    ? [...racePlayers].sort((a, b) => (a.finishTime ?? 1e12) - (b.finishTime ?? 1e12) || b.total - a.total)
    : null;
  const track = getTrackDef(room.trackId);

  return (
    <div>
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-ink-700 pb-5">
          <div>
            <p className="eyebrow">
              {room.status === "finished" ? "Race finished" : "Lobby"} · {room.isPublic ? "Public" : "Private"}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
              <h1 className="display text-5xl italic">Room</h1>
              <span className="plate text-5xl" aria-label={`Room code ${code.split("").join(" ")}`}>
                {code}
              </span>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={copyLink} className="btn btn-ghost btn-sm">
              <Icon name={copied ? "check" : "copy"} className="h-4 w-4" />
              {copied ? "Copied" : "Copy invite link"}
            </button>
            <button onClick={leave} className="btn btn-ghost btn-sm hover:!border-kerb hover:!text-red-200">
              Leave
            </button>
          </div>
        </div>

        {error && (
          <button
            onClick={() => setError(null)}
            role="alert"
            className="mt-4 block w-full rounded-[4px] border border-kerb/50 bg-kerb/10 px-4 py-2.5 text-left text-sm font-semibold text-red-200"
          >
            {error}
          </button>
        )}

        <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <section className="space-y-5">
            <div className="panel p-5">
              <div className="flex items-baseline justify-between">
                <h2 className="display text-3xl">Drivers</h2>
                <span className="tnum font-display text-xl font-bold text-mute">
                  {players.length}/{MAX}
                </span>
              </div>
              <ul className="rows mt-3 border border-ink-700">
                {Array.from({ length: MAX }).map((_, i) => {
                  const p = players[i];
                  if (!p)
                    return (
                      <li key={i} className="flex items-center gap-3 bg-ink-850/50 px-3 py-2.5 text-sm text-dim">
                        <span className="w-5 text-center font-display text-lg font-bold">{i + 1}</span>
                        Waiting for a driver…
                      </li>
                    );
                  const mine = p.id === myPid;
                  return (
                    <li
                      key={p.id}
                      className={`flex items-center gap-3 px-3 py-2 ${mine ? "bg-flag/10 shadow-[inset_3px_0_0_var(--color-flag)]" : "bg-ink-850"}`}
                    >
                      <span className="w-5 text-center font-display text-lg font-bold text-mute">{i + 1}</span>
                      <CarPreview carId={p.carId} color={p.color} className="h-8 w-14 shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold leading-tight">
                          {p.name}
                          {mine && <span className="ml-2 text-xs font-bold uppercase text-flag">you</span>}
                        </span>
                        <span className="block text-xs capitalize text-dim">{p.carId}</span>
                      </span>
                      {p.id === room.hostId && (
                        <span className="flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-flag">
                          <Icon name="crown" className="h-4 w-4" /> Host
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>

            {finishedList && (
              <div className="panel p-5">
                <h2 className="display text-3xl">Last race</h2>
                <ol className="rows mt-3 border border-ink-700">
                  {finishedList.map((p, i) => (
                    <li key={p.id} className="flex items-center gap-3 bg-ink-850 px-3 py-2 text-sm">
                      <span className="w-5 text-center font-display text-lg font-bold text-mute">{i + 1}</span>
                      <CarPreview carId={p.carId} color={p.color} className="h-5 w-9" />
                      <span className="flex-1 truncate font-semibold">{p.name}</span>
                      <span className="tnum font-semibold">{p.finishTime !== null ? fmtTime(p.finishTime) : <span className="text-dim">DNF</span>}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            <div className="panel p-5">
              <h2 className="display mb-4 text-3xl">Your car</h2>
              <Garage profile={profile} onChange={setProfile} compact />
            </div>
          </section>

          <section className="space-y-5">
            <div className="panel p-5">
              <div className="flex items-baseline justify-between">
                <h2 className="display text-3xl">Race settings</h2>
                {!isHost && <span className="label">Host controls</span>}
              </div>
              <div className="mt-3 space-y-2">
                {TRACKS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    disabled={!isHost}
                    aria-pressed={room.trackId === t.id}
                    onClick={() => control("settings", { trackId: t.id })}
                    className={`flex w-full items-center gap-3 rounded-[5px] border p-2 text-left transition-colors ${
                      room.trackId === t.id ? "border-flag bg-flag/[0.07]" : "border-ink-700 bg-ink-850"
                    } ${isHost && room.trackId !== t.id ? "hover:border-ink-600" : ""} ${!isHost ? "cursor-default" : ""}`}
                  >
                    <TrackPreview trackId={t.id} className="h-12 w-20 shrink-0 rounded-[3px]" />
                    <span className="flex-1">
                      <span className="display block text-2xl">{t.name}</span>
                    </span>
                    <span className="label pr-1 text-flag">{DIFF[t.difficulty]}</span>
                  </button>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="label mr-1">Laps</span>
                {[1, 2, 3, 5, 7].map((n) => (
                  <button key={n} disabled={!isHost} className="chip" aria-pressed={room.laps === n} onClick={() => control("settings", { laps: n })}>
                    {n}
                  </button>
                ))}
                {isHost && (
                  <button className="chip ml-auto gap-1.5" aria-pressed={room.isPublic} onClick={() => control("settings", { isPublic: !room.isPublic })}>
                    <Icon name={room.isPublic ? "globe" : "lock"} className="h-4 w-4" />
                    {room.isPublic ? "Public" : "Private"}
                  </button>
                )}
              </div>
            </div>

            {isHost ? (
              <div>
                <button onClick={() => control("start")} className="btn btn-primary btn-lg w-full">
                  Start race{players.length > 1 ? ` · ${players.length} drivers` : ""}
                </button>
                {players.length < 2 && (
                  <p className="mt-2 text-center text-xs text-dim">
                    Waiting for friends — send them the code or invite link. You can also start alone for a time trial on {track.name}.
                  </p>
                )}
              </div>
            ) : (
              <div className="panel p-5 text-center">
                <p className="font-display text-xl font-bold uppercase tracking-[0.08em] text-mute">Waiting for the host to start…</p>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
