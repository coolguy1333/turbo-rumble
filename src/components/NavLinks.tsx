"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/play", label: "Solo", short: "Solo" },
  { href: "/multiplayer", label: "Online", short: "Online" },
  { href: "/leaderboard", label: "Leaderboard", short: "Board" },
  { href: "/download", label: "Get the code", short: "Code" },
];

export default function NavLinks() {
  const path = usePathname() ?? "";
  return (
    <nav className="flex items-center gap-0.5 sm:gap-2" aria-label="Main">
      {links.map((l) => {
        const active = path === l.href || path.startsWith(l.href + "/") || (l.href === "/multiplayer" && path.startsWith("/room"));
        const hide = l.href === "/download" ? "hidden md:block" : "";
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`relative whitespace-nowrap px-2 py-1 font-display text-[0.95rem] font-semibold uppercase tracking-[0.06em] transition-colors sm:px-3 sm:text-[1.05rem] sm:tracking-[0.08em] ${
              active ? "text-bone" : "text-mute hover:text-bone"
            } ${hide}`}
          >
            <span className="sm:hidden">{l.short}</span>
            <span className="hidden sm:inline">{l.label}</span>
            {active && <span className="absolute inset-x-2 -bottom-[15px] h-[3px] bg-flag sm:inset-x-3" />}
          </Link>
        );
      })}
    </nav>
  );
}
