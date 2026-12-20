"use client";

import CarPreview from "@/components/CarPreview";
import { CAR_COLORS, CARS } from "@/lib/game/cars";
import StatBars from "@/components/StatBars";
import type { Profile } from "@/lib/profile";

export default function Garage({
  profile,
  onChange,
  compact = false,
  showName = true,
}: {
  profile: Profile;
  onChange: (p: Partial<Profile>) => void;
  compact?: boolean;
  showName?: boolean;
}) {
  return (
    <div className="space-y-5">
      {showName && (
        <div>
          <label htmlFor="driver-name" className="label mb-1.5">
            Driver name
          </label>
          <input
            id="driver-name"
            value={profile.name}
            maxLength={16}
            onChange={(e) => onChange({ name: e.target.value })}
            className="field"
            placeholder="Your racing name"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
      )}

      <div>
        <span className="label mb-1.5">Car</span>
        <div className={`grid gap-2 ${compact ? "grid-cols-2" : "grid-cols-2 xl:grid-cols-4"}`}>
          {CARS.map((c) => {
            const active = profile.carId === c.id;
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ carId: c.id })}
                className={`rounded-[5px] border p-3 text-left transition-colors ${
                  active ? "border-flag bg-flag/[0.07]" : "border-ink-700 bg-ink-850 hover:border-ink-600"
                }`}
              >
                <CarPreview carId={c.id} color={profile.color} className="mx-auto h-11 w-full" />
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <span className="font-display text-[1.45rem] font-extrabold uppercase leading-none tracking-[0.02em]">{c.name}</span>
                </div>
                <p className="mt-0.5 text-xs text-mute">{c.tagline}</p>
                <div className="mt-2.5">
                  <StatBars stats={c.stats} />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <span className="label mb-2">Paint</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Paint colour">
          {CAR_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Paint ${c}`}
              aria-pressed={profile.color === c}
              onClick={() => onChange({ color: c })}
              style={{ backgroundColor: c }}
              className={`h-8 w-8 rounded-full border-2 transition ${
                profile.color === c ? "border-bone shadow-[0_0_0_2px_var(--color-ink-950),0_0_0_4px_var(--color-flag)]" : "border-ink-950 hover:border-ink-600"
              }`}
            />
          ))}
        </div>
      </div>

      {!compact && (
        <div className="flex items-center gap-5 rounded-[5px] border border-ink-700 bg-ink-850 p-4">
          <CarPreview carId={profile.carId} color={profile.color} className="h-14 w-24 shrink-0 sm:h-20 sm:w-36" />
          <div className="min-w-0">
            <p className="display text-[2rem]">{(CARS.find((c) => c.id === profile.carId) ?? CARS[0]).name}</p>
            <p className="label break-words text-flag">{(CARS.find((c) => c.id === profile.carId) ?? CARS[0]).tagline}</p>
            <p className="mt-1.5 break-words text-sm leading-relaxed text-mute">{(CARS.find((c) => c.id === profile.carId) ?? CARS[0]).description}</p>
          </div>
        </div>
      )}
    </div>
  );
}
