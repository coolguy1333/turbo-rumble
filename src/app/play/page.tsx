"use client";

import { useRouter } from "next/navigation";
import SiteHeader from "@/components/SiteHeader";
import SoloSetup from "@/components/SoloSetup";

export default function PlayPage() {
  const router = useRouter();
  return (
    <div>
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <SoloSetup
          onStart={(s, profile) => {
            const q = new URLSearchParams({
              track: s.trackId,
              laps: String(s.laps),
              car: profile.carId,
              color: profile.color,
              name: profile.name.trim() || "Racer",
              bots: String(s.bots),
              diff: s.difficulty,
            });
            router.push(`/race?${q.toString()}`);
          }}
        />
      </main>
    </div>
  );
}
