import { getTrack } from "@/lib/game/track";

const r = (n: number) => Math.round(n);

/** Flat map of a circuit. Fills its container (aspect ratio is cropped, not letterboxed). */
export default function TrackPreview({
  trackId,
  className = "",
  animate = false,
}: {
  trackId: string;
  className?: string;
  animate?: boolean;
}) {
  const t = getTrack(trackId);
  const th = t.def.theme;
  const pad = 300;
  const b = t.bounds;
  const w = r(b.maxX - b.minX + pad * 2);
  const h = r(b.maxY - b.minY + pad * 2);
  const pts: string[] = [];
  for (let i = 0; i < t.n; i += 3) {
    pts.push(`${i === 0 ? "M" : "L"}${r(t.px[i] - b.minX + pad)} ${r(t.py[i] - b.minY + pad)}`);
  }
  const d = pts.join(" ") + " Z";
  const sx = r(t.px[0] - b.minX + pad);
  const sy = r(t.py[0] - b.minY + pad);
  const ang = Math.round((Math.atan2(t.ty[0], t.tx[0]) * 180) / Math.PI);
  const hw = r(t.halfWidth);
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="xMidYMid slice"
      className={className}
      role="img"
      aria-label={`${t.def.name} layout`}
    >
      <rect width={w} height={h} fill={th.bg1} />
      <path d={d} fill="none" stroke={th.runoff} strokeWidth={r(t.wallDist * 2)} strokeLinejoin="round" />
      <path d={d} fill="none" stroke={th.kerbA} strokeWidth={hw * 2 + 34} strokeLinejoin="round" />
      <path d={d} fill="none" stroke={th.kerbB} strokeWidth={hw * 2 + 34} strokeLinejoin="round" strokeDasharray="34 34" />
      <path d={d} fill="none" stroke={th.asphalt} strokeWidth={hw * 2} strokeLinejoin="round" />
      <path d={d} fill="none" stroke={th.line} strokeOpacity="0.5" strokeWidth="9" strokeDasharray="40 44" strokeLinejoin="round" />
      <rect x={sx - 16} y={sy - hw} width="32" height={hw * 2} fill="#f4f1ea" transform={`rotate(${ang} ${sx} ${sy})`} />
      {animate && (
        <circle r="46" fill={th.accent}>
          <animateMotion dur="8s" repeatCount="indefinite" path={d} />
        </circle>
      )}
    </svg>
  );
}
