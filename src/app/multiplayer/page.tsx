"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Garage from "@/components/Garage";
import { Icon } from "@/components/Icons";
import PageHeader from "@/components/PageHeader";
import SiteHeader from "@/components/SiteHeader";
import TrackPreview from "@/components/TrackPreview";
import { TRACKS, getTrackDef } from "@/lib/game/track";
import { useProfile, useStored } from "@/lib/profile";

interface OpenRoom {
  code: string;
  trackId: string;
  laps: number;
  players: number;
  max: number;
  host: string;
}

export default function MultiplayerPage() {
  const router = useRouter();
  const [profile, setProfile, ready] = useProfile();
  const [s, setS] = useStored("wm-turbo-mp-v1", { trackId: "sunset", laps: 3, isPublic: true });
  const [rooms, setRooms] = useState<OpenRoom[] | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRooms = useCallback(async () => {
    try {
      const r = await fetch("/api/rooms", { cache: "no-store" });
      const j = await r.json();
      setRooms(j.rooms ?? []);
    } catch {
      setRooms([]);
    }
  }, []);

  useEffect(() => {
    loadRooms();
    const id = setInterval(loadRooms, 3000);
    return () => clearInterval(id);
  }, [loadRooms]);

  const enter = (roomCode: string, playerId: string) => {
    try {
      localStorage.setItem(`wm-room-${roomCode}`, playerId);
    } catch {
      /* ignore */
    }
    router.push(`/room/${roomCode}`);
  };

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...profile, trackId: s.trackId, laps: s.laps, isPublic: s.isPublic }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Could not create the room");
      enter(j.code, j.playerId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setBusy(false);
    }
  };

  const join = async (roomCode: string) => {
    const c = roomCode.trim().toUpperCase();
    if (c.length < 4) {
      setError("Enter the room code first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      let existing: string | undefined;
      try {
        existing = localStorage.getItem(`wm-room-${c}`) ?? undefined;
      } catch {
        /* ignore */
      }
      const r = await fetch(`/api/rooms/${c}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...profile, playerId: existing }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Could not join the room");
      enter(j.code, j.playerId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setBusy(false);
    }
  };

  return (
    <div>
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <PageHeader eyebrow="Online" title="Multiplayer">
          Up to six drivers per room. Share the code with friends or join an open lobby.
        </PageHeader>

        {error && (
          <p role="alert" className="mt-5 rounded-[4px] border border-kerb/50 bg-kerb/10 px-4 py-2.5 text-sm font-semibold text-red-200">
            {error}
          </p>
        )}

        <div className={`mt-6 grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] ${ready ? "" : "opacity-60"}`}>
          <section className="panel p-5">
            <h2 className="display mb-4 text-3xl">Your driver</h2>
            <Garage profile={profile} onChange={setProfile} compact />
          </section>

          <section className="space-y-5">
            <div className="panel p-5">
              <h2 className="display mb-3 text-3xl">Join with a code</h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  join(code);
                }}
                className="flex gap-2"
              >
                <input
                  aria-label="Room code"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
                  placeholder="CODE"
                  autoComplete="off"
                  spellCheck={false}
                  className="field min-w-0 flex-1 text-center font-display text-[1.7rem] font-bold uppercase tracking-[0.3em]"
                />
                <button disabled={busy} className="btn btn-quiet">
                  Join
                </button>
              </form>
            </div>

            <div className="panel p-5">
              <h2 className="display mb-3 text-3xl">Create a room</h2>
              <div className="grid grid-cols-3 gap-2">
                {TRACKS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={s.trackId === t.id}
                    onClick={() => setS({ trackId: t.id })}
                    className={`overflow-hidden rounded-[5px] border text-left transition-colors ${
                      s.trackId === t.id ? "border-flag" : "border-ink-700 hover:border-ink-600"
                    }`}
                  >
                    <TrackPreview trackId={t.id} className="block h-14 w-full" />
                    <span className="block truncate bg-ink-850 px-2 py-1.5 font-display text-[0.95rem] font-bold uppercase tracking-[0.06em]">
                      {t.name}
                    </span>
                  </button>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="label mr-1">Laps</span>
                {[1, 3, 5].map((n) => (
                  <button key={n} className="chip" aria-pressed={s.laps === n} onClick={() => setS({ laps: n })}>
                    {n}
                  </button>
                ))}
                <button className="chip ml-auto gap-1.5" aria-pressed={s.isPublic} onClick={() => setS({ isPublic: !s.isPublic })}>
                  <Icon name={s.isPublic ? "globe" : "lock"} className="h-4 w-4" />
                  {s.isPublic ? "Public" : "Private"}
                </button>
              </div>
              <button onClick={create} disabled={busy} className="btn btn-primary mt-5 w-full">
                {busy ? "Working…" : "Create room"}
              </button>
            </div>
          </section>
        </div>

        <section className="panel mt-5 p-5">
          <div className="flex items-center justify-between">
            <h2 className="display text-3xl">Open lobbies</h2>
            <span className="flex items-center gap-2 text-xs text-dim">
              <span className="h-1.5 w-1.5 rounded-full bg-go" /> updates live
            </span>
          </div>
          {rooms === null ? (
            <p className="mt-4 text-sm text-dim">Looking for rooms…</p>
          ) : rooms.length === 0 ? (
            <p className="mt-4 text-sm text-mute">No public lobbies right now. Create one and send the code to a friend.</p>
          ) : (
            <div className="rows mt-4 border border-ink-700">
              {rooms.map((r) => (
                <div key={r.code} className="flex items-center gap-4 bg-ink-850 px-3 py-2.5">
                  <TrackPreview trackId={r.trackId} className="h-10 w-16 shrink-0 rounded-[3px]" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-xl font-bold uppercase leading-tight tracking-[0.04em]">{getTrackDef(r.trackId).name}</p>
                    <p className="truncate text-xs text-mute">
                      Host {r.host} · {r.laps} laps
                    </p>
                  </div>
                  <span className="tnum hidden text-sm text-mute sm:block">
                    {r.players}/{r.max} drivers
                  </span>
                  <span className="plate hidden text-lg sm:inline-block">{r.code}</span>
                  <button onClick={() => join(r.code)} disabled={busy} className="btn btn-quiet btn-sm">
                    Join
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
