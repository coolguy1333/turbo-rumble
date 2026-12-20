export interface Vec {
  x: number;
  y: number;
}

export interface TrackTheme {
  bg1: string;
  bg2: string;
  runoff: string;
  asphalt: string;
  kerbA: string;
  kerbB: string;
  barrierA: string;
  barrierB: string;
  line: string;
  accent: string;
  decor: "pine" | "neon" | "cactus";
  skid: string;
}

export interface TrackDef {
  id: string;
  name: string;
  tagline: string;
  difficulty: 1 | 2 | 3;
  halfWidth: number;
  control: [number, number][];
  /** boost pads, as fraction of lap and lateral offset in px */
  pads: [number, number][];
  theme: TrackTheme;
  seed: number;
}

export const TRACKS: TrackDef[] = [
  {
    id: "sunset",
    name: "Sunset Circuit",
    tagline: "Fast sweepers and a lazy S-bend. Perfect for learning the ropes.",
    difficulty: 1,
    halfWidth: 125,
    control: [
      [900, 600],
      [1700, 450],
      [2600, 450],
      [3300, 650],
      [3650, 1200],
      [3400, 1800],
      [2800, 2000],
      [2300, 1700],
      [1800, 1850],
      [1200, 2150],
      [650, 1900],
      [500, 1300],
    ],
    pads: [
      [0.1, 0],
      [0.3, -45],
      [0.55, 45],
      [0.8, 0],
    ],
    theme: {
      bg1: "#2f7d46",
      bg2: "#2b7342",
      runoff: "#78a94f",
      asphalt: "#3b3e4b",
      kerbA: "#e63946",
      kerbB: "#ffffff",
      barrierA: "#e63946",
      barrierB: "#ffffff",
      line: "#f4f1de",
      accent: "#ff7a3d",
      decor: "pine",
      skid: "rgba(10,10,14,0.35)",
    },
    seed: 11,
  },
  {
    id: "neon",
    name: "Neon Nights",
    tagline: "A tight downtown loop with a hairpin. Brake late, drift hard.",
    difficulty: 2,
    halfWidth: 115,
    control: [
      [700, 600],
      [1450, 450],
      [2050, 780],
      [2750, 520],
      [3400, 600],
      [3750, 1150],
      [3350, 1600],
      [2850, 1500],
      [2600, 1720],
      [2650, 2020],
      [3080, 2290],
      [2900, 2700],
      [2150, 2680],
      [1250, 2450],
      [1300, 1800],
      [850, 1450],
      [450, 1050],
    ],
    pads: [
      [0.07, 0],
      [0.28, 40],
      [0.5, -40],
      [0.66, 0],
      [0.88, 0],
    ],
    theme: {
      bg1: "#0b1025",
      bg2: "#0e1430",
      runoff: "#1a2552",
      asphalt: "#1d2138",
      kerbA: "#00e5ff",
      kerbB: "#ff2bd6",
      barrierA: "#00e5ff",
      barrierB: "#ff2bd6",
      line: "#8fb8ff",
      accent: "#00e5ff",
      decor: "neon",
      skid: "rgba(0,229,255,0.18)",
    },
    seed: 29,
  },
  {
    id: "canyon",
    name: "Canyon Dash",
    tagline: "A long, flowing desert run with huge corners. Speed demons only.",
    difficulty: 3,
    halfWidth: 120,
    control: [
      [600, 1500],
      [700, 800],
      [1400, 400],
      [2200, 650],
      [2600, 1100],
      [3150, 1300],
      [3650, 1050],
      [4050, 1350],
      [4050, 1900],
      [3600, 2300],
      [2900, 2500],
      [2150, 2250],
      [1500, 2550],
      [800, 2300],
    ],
    pads: [
      [0.06, 0],
      [0.22, -45],
      [0.4, 45],
      [0.6, 0],
      [0.75, -45],
      [0.92, 0],
    ],
    theme: {
      bg1: "#c98f50",
      bg2: "#c08648",
      runoff: "#e0b676",
      asphalt: "#4a4641",
      kerbA: "#d9482b",
      kerbB: "#fff4e0",
      barrierA: "#d9482b",
      barrierB: "#fff4e0",
      line: "#fff4e0",
      accent: "#ffb703",
      decor: "cactus",
      skid: "rgba(20,12,6,0.32)",
    },
    seed: 47,
  },
];

export function getTrackDef(id: string): TrackDef {
  return TRACKS.find((t) => t.id === id) ?? TRACKS[0];
}

export interface Pad {
  x: number;
  y: number;
  ux: number;
  uy: number;
  idx: number;
}

export interface BuiltTrack {
  def: TrackDef;
  n: number;
  spacing: number;
  length: number;
  halfWidth: number;
  wallDist: number;
  px: Float32Array;
  py: Float32Array;
  tx: Float32Array;
  ty: Float32Array;
  /** right-hand normal (-ty, tx) */
  nx: Float32Array;
  ny: Float32Array;
  /** signed curvature (rad / px) */
  curv: Float32Array;
  pads: Pad[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  path: Vec[];
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export { mulberry32 };

function crPoint(p0: Vec, p1: Vec, p2: Vec, p3: Vec, t: number): Vec {
  const alpha = 0.5;
  const d = (a: Vec, b: Vec) => Math.pow(Math.hypot(b.x - a.x, b.y - a.y), alpha) || 1e-3;
  const t0 = 0;
  const t1 = t0 + d(p0, p1);
  const t2 = t1 + d(p1, p2);
  const t3 = t2 + d(p2, p3);
  const tt = t1 + (t2 - t1) * t;
  const mix = (a: Vec, b: Vec, ta: number, tb: number): Vec => {
    const w = (tt - ta) / (tb - ta);
    return { x: a.x * (1 - w) + b.x * w, y: a.y * (1 - w) + b.y * w };
  };
  const A1 = mix(p0, p1, t0, t1);
  const A2 = mix(p1, p2, t1, t2);
  const A3 = mix(p2, p3, t2, t3);
  const B1 = mix(A1, A2, t0, t2);
  const B2 = mix(A2, A3, t1, t3);
  return mix(B1, B2, t1, t2);
}

const cache = new Map<string, BuiltTrack>();

export function buildTrack(def: TrackDef): BuiltTrack {
  const hit = cache.get(def.id);
  if (hit) return hit;

  const ctrl = def.control.map(([x, y]) => ({ x, y }));
  const m = ctrl.length;
  const dense: Vec[] = [];
  const PER = 40;
  for (let i = 0; i < m; i++) {
    const p0 = ctrl[(i - 1 + m) % m];
    const p1 = ctrl[i];
    const p2 = ctrl[(i + 1) % m];
    const p3 = ctrl[(i + 2) % m];
    for (let k = 0; k < PER; k++) dense.push(crPoint(p0, p1, p2, p3, k / PER));
  }

  // arc-length parametrise
  const cum: number[] = [0];
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1];
    const b = dense[i % dense.length];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const length = cum[cum.length - 1];
  const n = Math.round(length / 20);
  const spacing = length / n;

  const px = new Float32Array(n);
  const py = new Float32Array(n);
  let seg = 0;
  for (let i = 0; i < n; i++) {
    const s = i * spacing;
    while (seg < dense.length - 1 && cum[seg + 1] < s) seg++;
    const a = dense[seg];
    const b = dense[(seg + 1) % dense.length];
    const segLen = cum[seg + 1] - cum[seg] || 1;
    const w = (s - cum[seg]) / segLen;
    px[i] = a.x + (b.x - a.x) * w;
    py[i] = a.y + (b.y - a.y) * w;
  }

  const tx = new Float32Array(n);
  const ty = new Float32Array(n);
  const nx = new Float32Array(n);
  const ny = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n;
    const b = (i + 1) % n;
    const dx = px[b] - px[a];
    const dy = py[b] - py[a];
    const l = Math.hypot(dx, dy) || 1;
    tx[i] = dx / l;
    ty[i] = dy / l;
    nx[i] = -ty[i];
    ny[i] = tx[i];
  }

  // curvature (turning angle across +-3 samples), smoothed
  const raw = new Float32Array(n);
  const K = 3;
  for (let i = 0; i < n; i++) {
    const a = (i - K + n) % n;
    const b = (i + K) % n;
    const a1 = Math.atan2(ty[a], tx[a]);
    const a2 = Math.atan2(ty[b], tx[b]);
    let d = a2 - a1;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    raw[i] = d / (2 * K * spacing);
  }
  const curv = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = -2; k <= 2; k++) s += raw[(i + k + n) % n];
    curv[i] = s / 5;
  }

  const pads: Pad[] = def.pads.map(([f, off]) => {
    const i = Math.floor(f * n) % n;
    return {
      x: px[i] + nx[i] * off,
      y: py[i] + ny[i] * off,
      ux: tx[i],
      uy: ty[i],
      idx: i,
    };
  });

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  const path: Vec[] = [];
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, px[i]);
    maxX = Math.max(maxX, px[i]);
    minY = Math.min(minY, py[i]);
    maxY = Math.max(maxY, py[i]);
    path.push({ x: px[i], y: py[i] });
  }

  const built: BuiltTrack = {
    def,
    n,
    spacing,
    length,
    halfWidth: def.halfWidth,
    wallDist: def.halfWidth + 75,
    px,
    py,
    tx,
    ty,
    nx,
    ny,
    curv,
    pads,
    bounds: { minX, minY, maxX, maxY },
    path,
  };
  cache.set(def.id, built);
  return built;
}

export function getTrack(id: string): BuiltTrack {
  return buildTrack(getTrackDef(id));
}

export interface Located {
  /** fractional index along the centreline */
  idx: number;
  /** signed lateral offset (positive = right of travel direction) */
  lat: number;
  dist: number;
  cx: number;
  cy: number;
  i: number;
}

const loc: Located = { idx: 0, lat: 0, dist: 0, cx: 0, cy: 0, i: 0 };

/** Finds the nearest point on the centre line within a window around `hint`. */
export function locate(t: BuiltTrack, x: number, y: number, hint: number, win = 36): Located {
  const n = t.n;
  const full = win * 2 + 1 >= n;
  const h = Math.floor(hint);
  let best = Infinity;
  let bi = 0;
  const count = full ? n : win * 2 + 1;
  for (let k = 0; k < count; k++) {
    const i = full ? k : (((h - win + k) % n) + n) % n;
    const dx = x - t.px[i];
    const dy = y - t.py[i];
    const d2 = dx * dx + dy * dy;
    if (d2 < best) {
      best = d2;
      bi = i;
    }
  }
  // refine by projecting onto neighbouring segments
  const nxt = (bi + 1) % n;
  const prv = (bi - 1 + n) % n;
  const proj = (i0: number, i1: number) => {
    const ax = t.px[i0];
    const ay = t.py[i0];
    const bx = t.px[i1] - ax;
    const by = t.py[i1] - ay;
    const l2 = bx * bx + by * by || 1;
    let u = ((x - ax) * bx + (y - ay) * by) / l2;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const cx = ax + bx * u;
    const cy = ay + by * u;
    return { u, cx, cy, d2: (x - cx) * (x - cx) + (y - cy) * (y - cy) };
  };
  const p1 = proj(bi, nxt);
  const p0 = proj(prv, bi);
  let idx: number;
  let cx: number;
  let cy: number;
  let d2: number;
  if (p1.d2 <= p0.d2) {
    idx = bi + p1.u;
    cx = p1.cx;
    cy = p1.cy;
    d2 = p1.d2;
  } else {
    idx = prv + p0.u;
    cx = p0.cx;
    cy = p0.cy;
    d2 = p0.d2;
  }
  idx = ((idx % n) + n) % n;
  const dist = Math.sqrt(d2);
  loc.idx = idx;
  loc.dist = dist;
  loc.cx = cx;
  loc.cy = cy;
  loc.i = bi;
  loc.lat = (x - cx) * t.nx[bi] + (y - cy) * t.ny[bi];
  return loc;
}

/** Point + heading on the centre line at arc distance `s` (may be negative). */
export function pointAt(t: BuiltTrack, s: number): { x: number; y: number; a: number; nx: number; ny: number } {
  const f = s / t.spacing;
  const i0 = ((Math.floor(f) % t.n) + t.n) % t.n;
  const i1 = (i0 + 1) % t.n;
  const u = f - Math.floor(f);
  const x = t.px[i0] + (t.px[i1] - t.px[i0]) * u;
  const y = t.py[i0] + (t.py[i1] - t.py[i0]) * u;
  const tx = t.tx[i0] + (t.tx[i1] - t.tx[i0]) * u;
  const ty = t.ty[i0] + (t.ty[i1] - t.ty[i0]) * u;
  const l = Math.hypot(tx, ty) || 1;
  return { x, y, a: Math.atan2(ty / l, tx / l), nx: -ty / l, ny: tx / l };
}

/** Starting grid slot -> world position (staggered, behind the start line). */
export function gridSlot(t: BuiltTrack, slot: number): { x: number; y: number; a: number; total: number } {
  const row = Math.floor(slot / 2);
  const side = slot % 2 === 0 ? -1 : 1;
  const back = 90 + row * 75 + (side > 0 ? 0 : 38);
  const p = pointAt(t, -back);
  const lat = side * 48;
  return {
    x: p.x + p.nx * lat,
    y: p.y + p.ny * lat,
    a: p.a,
    total: -back / t.spacing,
  };
}
