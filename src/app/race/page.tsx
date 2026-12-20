import { Suspense } from "react";
import SoloRace from "./SoloRace";

export const metadata = { title: "Race — Turbo Rumble" };

export default function RacePage() {
  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 grid place-items-center bg-ink-950">
          <p className="display text-3xl">Loading</p>
        </div>
      }
    >
      <SoloRace />
    </Suspense>
  );
}
