"use client";

import { useId, type ReactNode } from "react";
import { shade } from "@/lib/game/colors";

/** Top-down SVG car that mirrors the in-game sprites. Faces right. */
export default function CarPreview({
  carId,
  color,
  className = "",
}: {
  carId: string;
  color: string;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const dark = shade(color, -0.4);
  const light = shade(color, 0.35);
  const edge = shade(color, -0.55);
  const id = `g-${uid}`;
  let body: ReactNode;
  if (carId === "vortex") {
    body = <path d="M10 15 H60 Q93 24 93 30 Q93 36 60 45 H10 Z" fill={`url(#${id})`} stroke={edge} strokeWidth="1.5" />;
  } else if (carId === "titan") {
    body = <rect x="8" y="9" width="84" height="42" rx="6" fill={`url(#${id})`} stroke={edge} strokeWidth="1.5" />;
  } else if (carId === "drifter") {
    body = <rect x="10" y="12" width="80" height="36" rx="16" fill={`url(#${id})`} stroke={edge} strokeWidth="1.5" />;
  } else {
    body = <rect x="9" y="11" width="82" height="38" rx="13" fill={`url(#${id})`} stroke={edge} strokeWidth="1.5" />;
  }
  return (
    <svg viewBox="0 0 100 60" className={className} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={light} />
          <stop offset="0.5" stopColor={color} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
      </defs>
      <ellipse cx="52" cy="55" rx="40" ry="2.5" fill="rgba(0,0,0,0.4)" />
      {[24, 72].map((x) =>
        [6, 54].map((y) => <rect key={`${x}-${y}`} x={x - 8} y={y - 3.5} width="16" height="7" rx="2" fill="#0b0b0d" />),
      )}
      {body}
      {carId !== "titan" && (
        <>
          <rect x="16" y="26" width="68" height="2.6" fill="#fff" opacity="0.85" />
          <rect x="16" y="31.5" width="68" height="2.6" fill="#fff" opacity="0.85" />
        </>
      )}
      <rect x="36" y="17" width="30" height="26" rx="6" fill="rgba(14,20,34,0.92)" />
      <rect x="58" y="19" width="5" height="22" fill="rgba(160,210,255,0.35)" />
      {carId === "drifter" && <rect x="4" y="6" width="9" height="48" fill="#15151a" />}
      {carId === "vortex" && <rect x="6" y="13" width="7" height="34" fill={dark} />}
      {carId === "titan" && <rect x="88" y="11" width="6" height="38" fill="#2a2d36" />}
      <rect x="86" y="16" width="5" height="7" fill="#fffbe0" />
      <rect x="86" y="37" width="5" height="7" fill="#fffbe0" />
      <rect x="9" y="16" width="4" height="7" fill="#c42a20" />
      <rect x="9" y="37" width="4" height="7" fill="#c42a20" />
    </svg>
  );
}
