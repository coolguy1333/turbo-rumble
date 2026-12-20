function Row({ label, v }: { label: string; v: number }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-[3.6rem] shrink-0 font-display text-[0.78rem] font-semibold uppercase tracking-[0.12em] text-dim">{label}</span>
      <span className="flex flex-1 gap-[2px]" role="img" aria-label={`${label} ${v} out of 5`}>
        {[1, 2, 3, 4, 5].map((i) => (
          <span key={i} className={`h-[5px] flex-1 ${i <= v ? "bg-flag" : "bg-ink-700"}`} />
        ))}
      </span>
    </div>
  );
}

export default function StatBars({ stats }: { stats: { speed: number; accel: number; handling: number; weight: number } }) {
  return (
    <div className="space-y-1">
      <Row label="Speed" v={stats.speed} />
      <Row label="Accel" v={stats.accel} />
      <Row label="Handling" v={stats.handling} />
      <Row label="Weight" v={stats.weight} />
    </div>
  );
}
