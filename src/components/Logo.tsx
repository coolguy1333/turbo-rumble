export default function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`flex shrink-0 items-center gap-2 whitespace-nowrap ${className}`}>
      <span className="checker block h-6 w-6 shrink-0 rounded-[3px] border border-ink-600 sm:h-7 sm:w-7" aria-hidden />
      <span className="hidden font-display text-[1.05rem] font-extrabold uppercase leading-none tracking-[0.04em] text-bone min-[360px]:inline sm:text-[1.35rem]">
        Turbo Rumble
      </span>
    </span>
  );
}
