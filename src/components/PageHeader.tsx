import type { ReactNode } from "react";

export default function PageHeader({
  eyebrow,
  title,
  children,
  right,
}: {
  eyebrow: string;
  title: string;
  children?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-ink-700 pb-5">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="display mt-1.5 text-5xl italic sm:text-6xl">{title}</h1>
        {children && <p className="mt-2 max-w-xl text-[0.95rem] text-mute">{children}</p>}
      </div>
      {right}
    </div>
  );
}
