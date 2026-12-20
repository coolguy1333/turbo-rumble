"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useState } from "react";
import { CAR_COLORS, CARS } from "@/lib/game/cars";

export interface Profile {
  name: string;
  carId: string;
  color: string;
}

const KEY = "wm-turbo-profile-v1";

function defaults(): Profile {
  return { name: "Racer" + (100 + Math.floor(Math.random() * 900)), carId: CARS[0].id, color: CAR_COLORS[0] };
}

export function useProfile(): [Profile, (p: Partial<Profile>) => void, boolean] {
  const [profile, setProfile] = useState<Profile>({ name: "Racer", carId: CARS[0].id, color: CAR_COLORS[0] });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let p = defaults();
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) p = { ...p, ...JSON.parse(raw) };
      else localStorage.setItem(KEY, JSON.stringify(p));
    } catch {
      /* ignore */
    }
    setProfile(p);
    setReady(true);
  }, []);

  const update = useCallback((patch: Partial<Profile>) => {
    setProfile((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  return [profile, update, ready];
}

export function useStored<T>(key: string, initial: T): [T, (v: Partial<T>) => void, boolean] {
  const [val, setVal] = useState<T>(initial);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) setVal({ ...initial, ...JSON.parse(raw) });
    } catch {
      /* ignore */
    }
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const update = useCallback(
    (patch: Partial<T>) => {
      setVal((prev) => {
        const next = { ...prev, ...patch };
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    },
    [key],
  );
  return [val, update, ready];
}
