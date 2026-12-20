import type { CarSpec } from "./cars";
import { fmtTime, shade } from "./colors";
import type { Car, Sim } from "./sim";
import { BuiltTrack, mulberry32 } from "./track";

export { fmtTime, shade };

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  grow: number;
  color: string;
  kind: "smoke" | "spark" | "flame" | "dust";
}

export interface Skid {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface HudInfo {
  countdown: { n: number; frac: number } | null;
  toast: { text: string; color: string; age: number; dur: number } | null;
  hint: boolean;
  paused: boolean;
  raceTime: number;
  mode: "solo" | "multi";
  finishedLocal: boolean;
  offlineWarning: boolean;
  compact: boolean;
  perf: { fps: number; drawMs: number; scale: number } | null;
}

export interface Frame {
  sim: Sim;
  focus: Car;
  particles: Particle[];
  skids: Skid[];
  shake: number;
  hud: HudInfo;
  time: number;
}

interface Decor {
  x: number;
  y: number;
  r: number;
  kind: number;
  s: number;
  w: number;
  h: number;
  hue: number;
}

interface Tile {
  cv: HTMLCanvasElement;
  x: number;
  y: number;
  w: number;
  h: number;
}

const DISPLAY = '"Barlow Condensed","Roboto Condensed","Arial Narrow",system-ui,sans-serif';
const SANS = '"Inter Variable",Inter,"Segoe UI",Roboto,system-ui,sans-serif';
const PANEL = "rgba(10,11,14,0.8)";
const EDGE = "rgba(255,255,255,0.1)";
const FLAG = "#ffd21f";

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private track: BuiltTrack;
  private path: Path2D;
  private decor: Decor[] = [];
  private mini: Path2D;
  private miniScale = 1;
  private miniOx = 0;
  private miniOy = 0;
  private cam = { x: 0, y: 0, zoom: 1 };
  private camInit = false;
  private tiles: Tile[] = [];
  private region = { x: 0, y: 0, w: 0, h: 0 };
  private sprites = new Map<string, HTMLCanvasElement>();
  private maxDpr = 1.5;
  private renderScale = 1;
  private k = 1;
  w = 800;
  h = 600;
  bakeScale = 1;

  constructor(
    private canvas: HTMLCanvasElement,
    track: BuiltTrack,
  ) {
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Your browser doesn't support HTML canvas.");
    this.ctx = ctx;
    this.track = track;
    this.path = new Path2D();
    for (let i = 0; i < track.n; i++) {
      if (i === 0) this.path.moveTo(track.px[i], track.py[i]);
      else this.path.lineTo(track.px[i], track.py[i]);
    }
    this.path.closePath();

    const b = track.bounds;
    const bw = b.maxX - b.minX;
    const bh = b.maxY - b.minY;
    this.miniScale = Math.min(1 / bw, 1 / bh);
    this.miniOx = (1 - bw * this.miniScale) / 2 - b.minX * this.miniScale;
    this.miniOy = (1 - bh * this.miniScale) / 2 - b.minY * this.miniScale;
    this.mini = new Path2D();
    for (let i = 0; i < track.n; i++) {
      const x = track.px[i] * this.miniScale + this.miniOx;
      const y = track.py[i] * this.miniScale + this.miniOy;
      if (i === 0) this.mini.moveTo(x, y);
      else this.mini.lineTo(x, y);
    }
    this.mini.closePath();

    const M = 700;
    this.region = { x: b.minX - M, y: b.minY - M, w: bw + M * 2, h: bh + M * 2 };
    this.buildDecor();
    this.resize();
  }

  // ------------------------------------------------------------- setup
  private buildDecor() {
    const t = this.track;
    const rnd = mulberry32(t.def.seed * 101);
    const r = this.region;
    const count = 420;
    const minD = t.wallDist + 70;
    let tries = 0;
    while (this.decor.length < count && tries < 7000) {
      tries++;
      const x = r.x + rnd() * r.w;
      const y = r.y + rnd() * r.h;
      const d: Decor = {
        x,
        y,
        r: 22 + rnd() * 30,
        kind: rnd(),
        s: rnd(),
        w: 90 + rnd() * 160,
        h: 90 + rnd() * 160,
        hue: Math.floor(rnd() * 3),
      };
      const reach = t.def.theme.decor === "neon" ? Math.max(d.w, d.h) * 0.7 : d.r + 10;
      let ok = true;
      for (let i = 0; i < t.n; i += 2) {
        const dx = x - t.px[i];
        const dy = y - t.py[i];
        if (dx * dx + dy * dy < (minD + reach) * (minD + reach)) {
          ok = false;
          break;
        }
      }
      if (ok) this.decor.push(d);
    }
  }

  setMaxDpr(d: number) {
    this.maxDpr = d;
    this.resize();
  }

  setRenderScale(s: number) {
    this.renderScale = s;
    this.resize();
  }

  get scale() {
    return this.renderScale;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.w = Math.max(200, rect.width);
    this.h = Math.max(200, rect.height);
    const dpr = Math.min(this.maxDpr, window.devicePixelRatio || 1) * this.renderScale;
    this.canvas.width = Math.max(100, Math.floor(this.w * dpr));
    this.canvas.height = Math.max(100, Math.floor(this.h * dpr));
    this.k = this.canvas.width / this.w;
  }

  /** Renders the static scenery (grass, scenery, tarmac) into cached tiles. */
  async bake(budgetPx: number) {
    const r = this.region;
    const s = Math.max(0.4, Math.min(1.3, Math.sqrt(budgetPx / (r.w * r.h))));
    this.bakeScale = s;
    const tilePx = 1024;
    const tw = tilePx / s;
    const cols = Math.ceil(r.w / tw);
    const rows = Math.ceil(r.h / tw);
    this.tiles = [];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const wx = r.x + i * tw;
        const wy = r.y + j * tw;
        const ww = Math.min(tw, r.x + r.w - wx);
        const wh = Math.min(tw, r.y + r.h - wy);
        const cv = document.createElement("canvas");
        cv.width = Math.ceil(ww * s);
        cv.height = Math.ceil(wh * s);
        const c = cv.getContext("2d");
        if (!c) continue;
        c.setTransform(s, 0, 0, s, -wx * s, -wy * s);
        this.drawStatic(c, wx - 8, wy - 8, cv.width / s + 16, cv.height / s + 16);
        this.tiles.push({ cv, x: wx, y: wy, w: cv.width / s, h: cv.height / s });
        await new Promise((res) => setTimeout(res, 0));
      }
    }
  }

  destroy() {
    for (const t of this.tiles) {
      t.cv.width = 1;
      t.cv.height = 1;
    }
    this.tiles = [];
    this.sprites.clear();
  }

  // ---------------------------------------------------------- static scene
  private drawStatic(ctx: CanvasRenderingContext2D, rx: number, ry: number, rw: number, rh: number) {
    const t = this.track;
    const th = t.def.theme;
    ctx.fillStyle = th.bg1;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.fillStyle = th.bg2;
    const T = 220;
    const gx0 = Math.floor(rx / T);
    const gx1 = Math.floor((rx + rw) / T);
    const gy0 = Math.floor(ry / T);
    const gy1 = Math.floor((ry + rh) / T);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gy = gy0; gy <= gy1; gy++) {
        if ((gx + gy) & 1) ctx.fillRect(gx * T, gy * T, T, T);
      }
    }
    this.drawDecor(ctx, rx, ry, rw, rh);

    ctx.lineJoin = "round";
    ctx.lineCap = "butt";
    const W = t.wallDist * 2;
    ctx.setLineDash([40, 40]);
    ctx.lineWidth = W + 26;
    ctx.strokeStyle = th.barrierA;
    ctx.lineDashOffset = 0;
    ctx.stroke(this.path);
    ctx.strokeStyle = th.barrierB;
    ctx.lineDashOffset = 40;
    ctx.stroke(this.path);
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
    ctx.lineWidth = W;
    ctx.strokeStyle = th.runoff;
    ctx.stroke(this.path);
    ctx.setLineDash([34, 34]);
    ctx.lineWidth = t.halfWidth * 2 + 34;
    ctx.strokeStyle = th.kerbA;
    ctx.stroke(this.path);
    ctx.strokeStyle = th.kerbB;
    ctx.lineDashOffset = 34;
    ctx.stroke(this.path);
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
    ctx.lineWidth = t.halfWidth * 2;
    ctx.strokeStyle = th.asphalt;
    ctx.stroke(this.path);
    ctx.setLineDash([36, 40]);
    ctx.lineWidth = 5;
    ctx.strokeStyle = th.line;
    ctx.globalAlpha = 0.45;
    ctx.stroke(this.path);
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    this.drawStartLine(ctx);
  }

  private drawDecor(ctx: CanvasRenderingContext2D, vx0: number, vy0: number, vw: number, vh: number) {
    const th = this.track.def.theme;
    for (const d of this.decor) {
      const m = Math.max(d.w, d.h, 120);
      if (d.x < vx0 - m || d.x > vx0 + vw + m || d.y < vy0 - m || d.y > vy0 + vh + m) continue;
      if (th.decor === "pine") {
        if (d.kind < 0.78) {
          ctx.fillStyle = "rgba(0,0,0,0.22)";
          ctx.beginPath();
          ctx.arc(d.x + 8, d.y + 10, d.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#1d5a30";
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#2b7a42";
          ctx.beginPath();
          ctx.arc(d.x - d.r * 0.15, d.y - d.r * 0.15, d.r * 0.68, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#3b9a55";
          ctx.beginPath();
          ctx.arc(d.x - d.r * 0.25, d.y - d.r * 0.25, d.r * 0.32, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = "rgba(0,0,0,0.2)";
          ctx.beginPath();
          ctx.ellipse(d.x + 4, d.y + 5, d.r * 0.7, d.r * 0.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#8a8f98";
          ctx.beginPath();
          ctx.ellipse(d.x, d.y, d.r * 0.7, d.r * 0.5, d.s * 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#b5bac2";
          ctx.beginPath();
          ctx.ellipse(d.x - 3, d.y - 3, d.r * 0.4, d.r * 0.28, d.s * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (th.decor === "cactus") {
        if (d.kind < 0.5) {
          ctx.fillStyle = "rgba(0,0,0,0.2)";
          ctx.beginPath();
          ctx.ellipse(d.x + 6, d.y + 8, 10, 16, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#3d7a3a";
          rr(ctx, d.x - 7, d.y - 18, 14, 36, 7);
          ctx.fill();
          rr(ctx, d.x - 20, d.y - 8, 14, 8, 4);
          ctx.fill();
          rr(ctx, d.x + 6, d.y - 2, 15, 8, 4);
          ctx.fill();
          ctx.fillStyle = "#5aa354";
          rr(ctx, d.x - 3, d.y - 16, 4, 30, 2);
          ctx.fill();
        } else {
          ctx.fillStyle = "rgba(0,0,0,0.22)";
          ctx.beginPath();
          ctx.ellipse(d.x + 8, d.y + 10, d.r * 1.1, d.r * 0.8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#9a5f3c";
          ctx.beginPath();
          ctx.ellipse(d.x, d.y, d.r * 1.1, d.r * 0.8, d.s * 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#c18056";
          ctx.beginPath();
          ctx.ellipse(d.x - 5, d.y - 5, d.r * 0.65, d.r * 0.45, d.s * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        const cols = ["#00e5ff", "#ff2bd6", "#8f6bff"];
        const c = cols[d.hue];
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.fillRect(d.x - d.w / 2 + 10, d.y - d.h / 2 + 12, d.w, d.h);
        ctx.fillStyle = "#121733";
        ctx.fillRect(d.x - d.w / 2, d.y - d.h / 2, d.w, d.h);
        ctx.fillStyle = "#1a2145";
        ctx.fillRect(d.x - d.w / 2 + 8, d.y - d.h / 2 + 8, d.w - 16, d.h - 16);
        ctx.globalAlpha = 0.75;
        ctx.strokeStyle = c;
        ctx.lineWidth = 4;
        ctx.strokeRect(d.x - d.w / 2, d.y - d.h / 2, d.w, d.h);
        ctx.fillStyle = c;
        ctx.fillRect(d.x - 10, d.y - 10, 20, 20);
        ctx.globalAlpha = 1;
      }
    }
  }

  private drawStartLine(ctx: CanvasRenderingContext2D) {
    const t = this.track;
    const ang = Math.atan2(t.ty[0], t.tx[0]);
    ctx.save();
    ctx.translate(t.px[0], t.py[0]);
    ctx.rotate(ang);
    const hw = t.halfWidth;
    const cols = 16;
    const cs = (hw * 2) / cols;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? "#f4f1ea" : "#121316";
        ctx.fillRect(-cs * 1.5 + r * cs, -hw + c * cs, cs, cs);
      }
    }
    // pillars on either side, outside the kerb
    for (const side of [-1, 1]) {
      const ly = side * (hw + 38);
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.fillRect(-16, ly - 14, 34, 34);
      ctx.fillStyle = "#23262d";
      ctx.fillRect(-18, ly - 18, 34, 34);
      ctx.fillStyle = t.def.theme.accent;
      ctx.fillRect(-18, ly - 18, 34, 6);
      ctx.fillStyle = "#f4f1ea";
      ctx.fillRect(-10, ly - 8, 18, 18);
      ctx.fillStyle = "#23262d";
      ctx.fillRect(-10, ly - 8, 9, 9);
      ctx.fillRect(-1, ly + 1, 9, 9);
    }
    ctx.restore();

    // trackside sponsor boards just past the barrier
    for (const side of [-1, 1]) {
      for (const off of [-330, 330]) {
        const s0 = (off / t.spacing) | 0;
        const i = (((s0 % t.n) + t.n) % t.n) | 0;
        const px = t.px[i] + t.nx[i] * side * (t.wallDist + 46);
        const py = t.py[i] + t.ny[i] * side * (t.wallDist + 46);
        let a = Math.atan2(t.ty[i], t.tx[i]);
        if (Math.abs(a) > Math.PI / 2) a += Math.PI;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(a);
        ctx.fillStyle = "rgba(0,0,0,0.28)";
        rr(ctx, -150 + 8, -19 + 10, 300, 38, 4);
        ctx.fill();
        ctx.fillStyle = "#14161b";
        rr(ctx, -150, -19, 300, 38, 4);
        ctx.fill();
        ctx.fillStyle = t.def.theme.accent;
        ctx.fillRect(-150, 15, 300, 4);
        ctx.fillStyle = "#f4f1ea";
        ctx.font = `800 24px ${DISPLAY}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("TURBO RUMBLE", 0, -1);
        ctx.restore();
      }
    }
    ctx.textBaseline = "alphabetic";
  }

  // -------------------------------------------------------------- frame
  draw(f: Frame, dt: number) {
    const ctx = this.ctx;
    const { w, h } = this;
    const th = this.track.def.theme;
    const focus = f.focus;

    const speedR = Math.min(1.4, focus.speed / focus.spec.maxSpeed);
    const baseZoom = Math.max(0.42, Math.min(1.5, Math.min(w, h) / 760)) * (w < h ? 1.05 : 1);
    const zoomT = baseZoom * (1 - 0.14 * speedR);
    const lx = focus.x + focus.vx * 0.28;
    const ly = focus.y + focus.vy * 0.28;
    if (!this.camInit) {
      this.cam.x = lx;
      this.cam.y = ly;
      this.cam.zoom = zoomT;
      this.camInit = true;
    }
    const kk = Math.min(1, dt * 5);
    this.cam.x += (lx - this.cam.x) * kk;
    this.cam.y += (ly - this.cam.y) * kk;
    this.cam.zoom += (zoomT - this.cam.zoom) * Math.min(1, dt * 2);
    const z = this.cam.zoom;
    const sx = (Math.random() - 0.5) * f.shake * 14;
    const sy = (Math.random() - 0.5) * f.shake * 14;

    ctx.setTransform(this.k, 0, 0, this.k, 0, 0);
    ctx.save();
    ctx.translate(w / 2 + sx, h / 2 + sy);
    ctx.scale(z, z);
    ctx.translate(-this.cam.x, -this.cam.y);

    const vw = w / z + 40;
    const vh = h / z + 40;
    const vx0 = this.cam.x - vw / 2 - Math.abs(sx);
    const vy0 = this.cam.y - vh / 2 - Math.abs(sy);

    if (this.tiles.length === 0) {
      this.drawStatic(ctx, vx0, vy0, vw, vh);
    } else {
      // cheap grass first (covers anything outside the baked region), then the cached tiles
      ctx.fillStyle = th.bg1;
      ctx.fillRect(vx0, vy0, vw, vh);
      ctx.fillStyle = th.bg2;
      const T = 220;
      for (let gx = Math.floor(vx0 / T); gx <= Math.floor((vx0 + vw) / T); gx++) {
        for (let gy = Math.floor(vy0 / T); gy <= Math.floor((vy0 + vh) / T); gy++) {
          if ((gx + gy) & 1) ctx.fillRect(gx * T, gy * T, T, T);
        }
      }
      const bleed = 1.2 / z;
      for (const tl of this.tiles) {
        if (tl.x > vx0 + vw || tl.x + tl.w < vx0 || tl.y > vy0 + vh || tl.y + tl.h < vy0) continue;
        ctx.drawImage(tl.cv, tl.x, tl.y, tl.w + bleed, tl.h + bleed);
      }
    }

    for (const p of this.track.pads) this.drawPad(ctx, p, f.time, th.accent);

    // skid marks
    ctx.beginPath();
    const margin = 60;
    for (const s of f.skids) {
      if (s.x1 < vx0 - margin || s.x1 > vx0 + vw + margin || s.y1 < vy0 - margin || s.y1 > vy0 + vh + margin) continue;
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
    }
    ctx.lineWidth = 4.5;
    ctx.lineCap = "round";
    ctx.strokeStyle = th.skid;
    ctx.stroke();
    ctx.lineCap = "butt";

    // smoke + dust under the cars
    for (const p of f.particles) {
      if (p.kind !== "smoke" && p.kind !== "dust") continue;
      if (p.x < vx0 - 50 || p.x > vx0 + vw + 50 || p.y < vy0 - 50 || p.y > vy0 + vh + 50) continue;
      const a = p.life / p.max;
      ctx.globalAlpha = Math.max(0, a * (p.kind === "smoke" ? 0.45 : 0.4));
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size + (1 - a) * p.grow, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const sorted = f.sim.cars.filter((c) => !c.gone).sort((a, b) => (a === focus ? 1 : b === focus ? -1 : a.y - b.y));
    for (const c of sorted) {
      if (c.x < vx0 - 100 || c.x > vx0 + vw + 100 || c.y < vy0 - 100 || c.y > vy0 + vh + 100) continue;
      this.drawCar(ctx, c, th.decor === "neon");
    }

    ctx.globalCompositeOperation = "lighter";
    for (const p of f.particles) {
      if (p.kind !== "flame" && p.kind !== "spark") continue;
      if (p.x < vx0 - 50 || p.x > vx0 + vw + 50 || p.y < vy0 - 50 || p.y > vy0 + vh + 50) continue;
      const a = p.life / p.max;
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.5, p.size * (p.kind === "flame" ? a : 1)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;

    // nameplates (nearest cars first; skip plates that would overlap one already drawn)
    ctx.textAlign = "center";
    ctx.font = `700 ${Math.round(14 / z)}px ${DISPLAY}`;
    ctx.lineJoin = "round";
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const near = sorted
      .filter((c) => Math.abs(c.x - this.cam.x) < vw / 2 && Math.abs(c.y - this.cam.y) < vh / 2)
      .sort((a, b) => Math.hypot(a.x - focus.x, a.y - focus.y) - Math.hypot(b.x - focus.x, b.y - focus.y));
    for (const c of near) {
      if (c === focus && f.hud.raceTime > 4000) continue;
      const label = (c === focus ? "YOU" : c.name).toUpperCase();
      const tw = ctx.measureText(label).width;
      const box = { x0: c.x - tw / 2 - 3 / z, x1: c.x + tw / 2 + 3 / z, y0: c.y - 34 - 15 / z, y1: c.y - 34 + 4 / z };
      if (placed.some((q) => box.x0 < q.x1 && box.x1 > q.x0 && box.y0 < q.y1 && box.y1 > q.y0)) continue;
      placed.push(box);
      ctx.lineWidth = 4 / z;
      ctx.strokeStyle = "rgba(0,0,0,0.65)";
      ctx.strokeText(label, c.x, c.y - 34);
      ctx.fillStyle = c === focus ? FLAG : "#f4f1ea";
      ctx.fillText(label, c.x, c.y - 34);
    }
    ctx.restore();

    this.drawHud(ctx, f);
  }

  private drawPad(ctx: CanvasRenderingContext2D, p: BuiltTrack["pads"][number], time: number, accent: string) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(p.uy, p.ux));
    ctx.fillStyle = "rgba(10,12,20,0.78)";
    rr(ctx, -58, -48, 116, 96, 8);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 9;
    ctx.strokeStyle = "#ffe14a";
    for (let i = 0; i < 3; i++) {
      const ph = (time * 3 - i * 0.55) % 1.65;
      ctx.globalAlpha = 0.25 + 0.75 * Math.max(0, 1 - Math.abs(ph - 0.5));
      const x = -32 + i * 28;
      ctx.beginPath();
      ctx.moveTo(x, -26);
      ctx.lineTo(x + 18, 0);
      ctx.lineTo(x, 26);
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.lineCap = "butt";
  }

  // --------------------------------------------------------------- cars
  private getSprite(spec: CarSpec, color: string): HTMLCanvasElement {
    const key = `${spec.id}|${color}`;
    const hit = this.sprites.get(key);
    if (hit) return hit;
    const K = 3;
    const L = spec.len;
    const Wd = spec.wid;
    const cv = document.createElement("canvas");
    cv.width = Math.ceil((L + 24) * K);
    cv.height = Math.ceil((Wd + 24) * K);
    const c = cv.getContext("2d");
    if (c) {
      c.scale(K, K);
      c.translate((L + 24) / 2, (Wd + 24) / 2);
      this.paintCar(c, spec, color);
    }
    this.sprites.set(key, cv);
    return cv;
  }

  private paintCar(ctx: CanvasRenderingContext2D, s: CarSpec, base: string) {
    const L = s.len;
    const Wd = s.wid;
    const dark = shade(base, -0.4);
    const light = shade(base, 0.35);
    const grd = ctx.createLinearGradient(0, -Wd / 2, 0, Wd / 2);
    grd.addColorStop(0, light);
    grd.addColorStop(0.5, base);
    grd.addColorStop(1, dark);
    ctx.fillStyle = grd;
    ctx.strokeStyle = shade(base, -0.55);
    ctx.lineWidth = 1.5;
    if (s.id === "vortex") {
      ctx.beginPath();
      ctx.moveTo(-L / 2, -Wd / 2);
      ctx.lineTo(L * 0.1, -Wd / 2);
      ctx.quadraticCurveTo(L / 2, -Wd * 0.2, L / 2, 0);
      ctx.quadraticCurveTo(L / 2, Wd * 0.2, L * 0.1, Wd / 2);
      ctx.lineTo(-L / 2, Wd / 2);
      ctx.closePath();
    } else if (s.id === "titan") {
      rr(ctx, -L / 2, -Wd / 2, L, Wd, 5);
    } else if (s.id === "drifter") {
      rr(ctx, -L / 2, -Wd / 2, L, Wd, 11);
    } else {
      rr(ctx, -L / 2, -Wd / 2, L, Wd, 9);
    }
    ctx.fill();
    ctx.stroke();
    if (s.id !== "titan") {
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.fillRect(-L / 2 + 3, -3.2, L - 8, 2.2);
      ctx.fillRect(-L / 2 + 3, 1, L - 8, 2.2);
    } else {
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      for (let i = -2; i <= 2; i++) ctx.fillRect(-L * 0.12, i * 4.5 - 1, L * 0.28, 2);
    }
    ctx.fillStyle = "rgba(14,20,34,0.92)";
    rr(ctx, -L * 0.2, -Wd * 0.34, L * 0.36, Wd * 0.68, 4);
    ctx.fill();
    ctx.fillStyle = "rgba(160,210,255,0.35)";
    ctx.fillRect(L * 0.1, -Wd * 0.3, L * 0.06, Wd * 0.6);
    if (s.id === "vortex") {
      ctx.fillStyle = dark;
      ctx.fillRect(-L / 2 - 2, -Wd / 2 - 1, 6, Wd + 2);
    } else if (s.id === "drifter") {
      ctx.fillStyle = "#15151a";
      ctx.fillRect(-L / 2 - 4, -Wd / 2 - 4, 7, Wd + 8);
      ctx.fillStyle = base;
      ctx.fillRect(-L / 2 - 4, -Wd / 2 - 4, 2, Wd + 8);
    } else if (s.id === "titan") {
      ctx.fillStyle = "#2a2d36";
      ctx.fillRect(L / 2 - 3, -Wd / 2 + 1, 5, Wd - 2);
      ctx.fillRect(-L / 2 - 1, -Wd / 2 + 1, 3, Wd - 2);
    }
    ctx.fillStyle = "#fffbe0";
    ctx.fillRect(L / 2 - 4, -Wd / 2 + 2, 3.5, 4.5);
    ctx.fillRect(L / 2 - 4, Wd / 2 - 6.5, 3.5, 4.5);
    ctx.fillStyle = "#8f1a14";
    ctx.fillRect(-L / 2 + 0.5, -Wd / 2 + 2, 3, 4.5);
    ctx.fillRect(-L / 2 + 0.5, Wd / 2 - 6.5, 3, 4.5);
  }

  private drawCar(ctx: CanvasRenderingContext2D, c: Car, night: boolean) {
    const s = c.spec;
    const L = s.len;
    const Wd = s.wid;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.a);

    ctx.fillStyle = "rgba(0,0,0,0.28)";
    rr(ctx, -L / 2 + 3, -Wd / 2 + 5, L, Wd, 9);
    ctx.fill();

    if (night) {
      const g = ctx.createLinearGradient(L / 2, 0, L / 2 + 130, 0);
      g.addColorStop(0, "rgba(255,250,210,0.35)");
      g.addColorStop(1, "rgba(255,250,210,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(L / 2 - 4, -Wd / 2 + 2);
      ctx.lineTo(L / 2 + 130, -Wd * 1.3);
      ctx.lineTo(L / 2 + 130, Wd * 1.3);
      ctx.lineTo(L / 2 - 4, Wd / 2 - 2);
      ctx.closePath();
      ctx.fill();
    }

    if (c.boostT > 0 || c.nitroOn) {
      const fl = 14 + Math.random() * 14;
      ctx.fillStyle = c.nitroOn ? "rgba(74,216,255,0.9)" : "rgba(255,163,26,0.9)";
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(-L / 2 + 1, side * Wd * 0.25 - 3.5);
        ctx.lineTo(-L / 2 - fl, side * Wd * 0.25);
        ctx.lineTo(-L / 2 + 1, side * Wd * 0.25 + 3.5);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.fillStyle = "#0e0e10";
    const steerA = c.input.steer * 0.45;
    for (const sx of [-1, 1]) {
      for (const fy of [-1, 1]) {
        ctx.save();
        ctx.translate(sx * L * 0.3, fy * (Wd / 2 - 1));
        if (sx > 0) ctx.rotate(steerA);
        ctx.fillRect(-5.5, -3, 11, 6);
        ctx.restore();
      }
    }

    const sp = this.getSprite(s, c.color);
    ctx.drawImage(sp, -sp.width / 6, -sp.height / 6, sp.width / 3, sp.height / 3);

    if (c.braking) {
      ctx.fillStyle = "#ff2a1f";
      ctx.fillRect(-L / 2 + 0.5, -Wd / 2 + 2, 3, 4.5);
      ctx.fillRect(-L / 2 + 0.5, Wd / 2 - 6.5, 3, 4.5);
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = "rgba(255,40,30,0.35)";
      ctx.beginPath();
      ctx.arc(-L / 2 - 2, -Wd / 2 + 4, 9, 0, Math.PI * 2);
      ctx.arc(-L / 2 - 2, Wd / 2 - 4, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";
    }
    if (c.flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${Math.min(0.7, c.flash * 5)})`;
      rr(ctx, -L / 2, -Wd / 2, L, Wd, 8);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- HUD
  private panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 4) {
    rr(ctx, x, y, w, h, r);
    ctx.fillStyle = PANEL;
    ctx.fill();
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  /** Draws numbers with fixed-width digits so timers don't jitter. */
  private timeText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, align: "left" | "right", dw: number) {
    let total = 0;
    const widths: number[] = [];
    for (const ch of text) {
      const cw = ch >= "0" && ch <= "9" ? dw : ctx.measureText(ch).width;
      widths.push(cw);
      total += cw;
    }
    let cx = align === "right" ? x - total : x;
    ctx.textAlign = "center";
    let i = 0;
    for (const ch of text) {
      ctx.fillText(ch, cx + widths[i] / 2, y);
      cx += widths[i++];
    }
    ctx.textAlign = "left";
  }

  private drawHud(ctx: CanvasRenderingContext2D, f: Frame) {
    const { w, h } = this;
    const u = Math.max(0.64, Math.min(1.25, Math.min(w, h) / 700));
    const sim = f.sim;
    const me = f.focus;
    const total = sim.cars.filter((c) => !c.gone).length;
    const hud = f.hud;
    ctx.setTransform(this.k, 0, 0, this.k, 0, 0);
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    const D = (wt: number, px: number, italic = false) => `${italic ? "italic " : ""}${wt} ${Math.round(px * u)}px ${DISPLAY}`;
    const S = (wt: number, px: number) => `${wt} ${Math.round(px * u)}px ${SANS}`;

    // ---- position / lap / time
    const px = 12 * u;
    const py = 12 * u;
    const pw = 176 * u;
    this.panel(ctx, px, py, pw, 84 * u);
    ctx.fillStyle = FLAG;
    ctx.fillRect(px, py + 8 * u, 3 * u, 68 * u);
    ctx.font = D(800, 66, true);
    ctx.fillStyle = "#f4f1ea";
    const rank = String(me.rank);
    ctx.fillText(rank, px + 16 * u, py + 62 * u);
    const rw = ctx.measureText(rank).width;
    ctx.font = D(700, 24, true);
    ctx.fillStyle = "rgba(244,241,234,0.55)";
    ctx.fillText(`/${total}`, px + 20 * u + rw, py + 62 * u);
    ctx.font = D(700, 19);
    ctx.fillStyle = FLAG;
    ctx.textAlign = "right";
    ctx.fillText(`LAP ${me.lap}/${sim.laps}`, px + pw - 12 * u, py + 28 * u);
    ctx.fillStyle = "#f4f1ea";
    ctx.font = D(600, 22);
    this.timeText(ctx, fmtTime(Math.max(0, hud.raceTime)), px + pw - 12 * u, py + 51 * u, "right", 10.5 * u);
    ctx.textAlign = "right";
    ctx.font = D(600, 15);
    ctx.fillStyle = me.bestLap ? "#7dffb0" : "rgba(244,241,234,0.4)";
    ctx.fillText(me.bestLap ? `BEST ${fmtTime(me.bestLap)}` : "NO LAP YET", px + pw - 12 * u, py + 72 * u);
    ctx.textAlign = "left";

    // ---- standings
    if (w >= 760 && !hud.compact) {
      const rows = [...sim.cars].filter((c) => !c.gone).sort((a, b) => a.rank - b.rank).slice(0, 8);
      const rh = 21 * u;
      const sy = py + 92 * u;
      this.panel(ctx, px, sy, pw, rows.length * rh + 10 * u);
      rows.forEach((c, i) => {
        const y = sy + 5 * u + i * rh;
        if (c === me) {
          ctx.fillStyle = "rgba(255,210,31,0.14)";
          ctx.fillRect(px + 3 * u, y, pw - 6 * u, rh);
        }
        ctx.fillStyle = c.color;
        ctx.fillRect(px + 8 * u, y + 3 * u, 4 * u, rh - 6 * u);
        ctx.font = D(700, 16);
        ctx.fillStyle = "rgba(244,241,234,0.5)";
        ctx.fillText(String(i + 1), px + 18 * u, y + rh - 5.5 * u);
        ctx.fillStyle = c === me ? "#fff" : "rgba(244,241,234,0.88)";
        const nm = c.name.toUpperCase();
        ctx.fillText(nm.length > 13 ? nm.slice(0, 12) + "…" : nm, px + 34 * u, y + rh - 5.5 * u);
        if (c.finished) {
          ctx.textAlign = "right";
          ctx.fillStyle = "#7dffb0";
          ctx.font = D(700, 13);
          ctx.fillText("FIN", px + pw - 10 * u, y + rh - 6 * u);
          ctx.textAlign = "left";
        }
      });
    }

    // ---- minimap
    const mw = Math.min(176 * u, w * 0.28);
    const mh = mw * 0.76;
    const mx = w - mw - 12 * u;
    const my = 12 * u;
    this.panel(ctx, mx, my, mw, mh);
    ctx.save();
    ctx.translate(mx + 12 * u, my + 10 * u);
    const bw = mw - 24 * u;
    const bh = mh - 20 * u;
    const ms = Math.min(bw, bh);
    ctx.translate((bw - ms) / 2, (bh - ms) / 2);
    ctx.scale(ms, ms);
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 9 / ms;
    ctx.stroke(this.mini);
    ctx.strokeStyle = "rgba(244,241,234,0.8)";
    ctx.lineWidth = 3 / ms;
    ctx.stroke(this.mini);
    for (const c of sim.cars) {
      if (c.gone || c === me) continue;
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.arc(c.x * this.miniScale + this.miniOx, c.y * this.miniScale + this.miniOy, 3.6 / ms, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = me.color;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2 / ms;
    ctx.beginPath();
    ctx.arc(me.x * this.miniScale + this.miniOx, me.y * this.miniScale + this.miniOy, 5.5 / ms, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // ---- speed + nitro
    const sw = 212 * u;
    const sh = 82 * u;
    const portrait = w < h;
    const hudWide = !hud.compact && !portrait;
    const sx = hudWide ? w - sw - 12 * u : w / 2 - sw / 2;
    const sy2 = portrait ? h - sh - 176 : h - sh - 12 * u;
    this.panel(ctx, sx, sy2, sw, sh);
    const kmh = Math.round(me.speed * 0.42);
    ctx.fillStyle = "#f4f1ea";
    ctx.font = D(800, 56, true);
    ctx.textAlign = "right";
    ctx.fillText(String(kmh), sx + 122 * u, sy2 + 50 * u);
    ctx.textAlign = "left";
    ctx.font = D(700, 16);
    ctx.fillStyle = "rgba(244,241,234,0.5)";
    ctx.fillText("KM/H", sx + 130 * u, sy2 + 50 * u);
    ctx.font = D(700, 13);
    ctx.fillStyle = me.nitroOn ? "#fff" : "#35c8ff";
    ctx.fillText(me.nitroOn ? "NITRO ACTIVE" : me.nitro >= 99 ? "NITRO READY" : "NITRO", sx + 14 * u, sy2 + 66 * u);
    const segs = 20;
    const segW = (sw - 28 * u - (segs - 1) * 2 * u) / segs;
    const lit = Math.round((Math.max(0, Math.min(100, me.nitro)) / 100) * segs);
    for (let i = 0; i < segs; i++) {
      ctx.fillStyle = i < lit ? (me.nitroOn ? "#fff" : "#35c8ff") : "rgba(255,255,255,0.12)";
      ctx.fillRect(sx + 14 * u + i * (segW + 2 * u), sy2 + 71 * u, segW, 5 * u);
    }

    // ---- start lights
    const cd = hud.countdown;
    if (hud.raceTime < 900 && !hud.paused) {
      const lampR = 13 * u;
      const lw = 3 * (lampR * 2 + 12 * u) + 12 * u;
      const lx = w / 2 - lw / 2;
      const ly = 62;
      this.panel(ctx, lx, ly, lw, lampR * 2 + 26 * u);
      const lit3 = cd ? (cd.n === 0 ? 3 : 4 - cd.n) : 0;
      for (let i = 0; i < 3; i++) {
        const cx = lx + 12 * u + lampR + i * (lampR * 2 + 12 * u);
        const cy = ly + 13 * u + lampR;
        const on = i < lit3;
        const go = cd?.n === 0;
        ctx.fillStyle = on ? (go ? "#3ddc84" : "#ff3030") : "#2a1416";
        ctx.beginPath();
        ctx.arc(cx, cy, lampR, 0, Math.PI * 2);
        ctx.fill();
        if (on) {
          ctx.globalCompositeOperation = "lighter";
          ctx.fillStyle = go ? "rgba(61,220,132,0.22)" : "rgba(255,48,48,0.22)";
          ctx.beginPath();
          ctx.arc(cx, cy, lampR * 1.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalCompositeOperation = "source-over";
        }
      }
      if (hud.raceTime < -3000) {
        ctx.textAlign = "center";
        ctx.font = D(700, 16);
        ctx.fillStyle = "rgba(244,241,234,0.7)";
        ctx.fillText("GET READY", w / 2, ly + lampR * 2 + 44 * u);
        ctx.textAlign = "left";
      }
      if (cd && cd.n === 0) {
        ctx.textAlign = "center";
        ctx.globalAlpha = Math.max(0, Math.min(1, cd.frac * 1.4));
        ctx.font = D(800, 120, true);
        ctx.lineWidth = 8 * u;
        ctx.strokeStyle = "rgba(0,0,0,0.5)";
        ctx.strokeText("GO", w / 2, h * 0.42);
        ctx.fillStyle = "#3ddc84";
        ctx.fillText("GO", w / 2, h * 0.42);
        ctx.globalAlpha = 1;
        ctx.textAlign = "left";
      }
    }

    // ---- toast
    const ts = hud.toast;
    if (ts) {
      const a = ts.age < 0.15 ? ts.age / 0.15 : ts.age > ts.dur - 0.4 ? Math.max(0, (ts.dur - ts.age) / 0.4) : 1;
      ctx.globalAlpha = a;
      ctx.font = D(800, 30, true);
      const tw = ctx.measureText(ts.text).width + 34 * u;
      const ty = h * 0.2 + (1 - a) * 8;
      this.panel(ctx, w / 2 - tw / 2, ty, tw, 44 * u);
      ctx.fillStyle = ts.color;
      ctx.fillRect(w / 2 - tw / 2, ty, 4 * u, 44 * u);
      ctx.textAlign = "center";
      ctx.fillText(ts.text, w / 2 + 2 * u, ty + 31 * u);
      ctx.textAlign = "left";
      ctx.globalAlpha = 1;
    }

    // ---- wrong way
    if (me.wrongWay > 1.2 && hud.raceTime > 0 && !me.finished) {
      ctx.font = D(800, 34, true);
      const msg = "WRONG WAY";
      const tw = ctx.measureText(msg).width + 40 * u;
      rr(ctx, w / 2 - tw / 2, h * 0.3, tw, 48 * u, 4);
      ctx.fillStyle = Math.floor(f.time * 3) % 2 ? "#e5262d" : "#9d1a20";
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.fillText(msg, w / 2, h * 0.3 + 35 * u);
      ctx.textAlign = "left";
    }

    // ---- control hints
    if (hud.hint && w >= 700 && !hud.compact) {
      const items: [string, string][] = [
        ["W A S D / ARROWS", "DRIVE"],
        ["SPACE", "DRIFT"],
        ["SHIFT", "NITRO"],
        ["R", "RESET"],
      ];
      ctx.font = D(700, 14);
      let total2 = 14 * u;
      const ws = items.map(([k, t]) => {
        const kw = ctx.measureText(k).width + 14 * u;
        const tw2 = ctx.measureText(t).width;
        total2 += kw + tw2 + 24 * u;
        return [kw, tw2] as [number, number];
      });
      let x = w / 2 - total2 / 2;
      const y = h - 54 * u;
      this.panel(ctx, x, y, total2, 38 * u);
      x += 14 * u;
      items.forEach(([k, t], i) => {
        rr(ctx, x, y + 8 * u, ws[i][0], 22 * u, 3);
        ctx.fillStyle = "rgba(255,255,255,0.14)";
        ctx.fill();
        ctx.fillStyle = "#f4f1ea";
        ctx.fillText(k, x + 7 * u, y + 24 * u);
        x += ws[i][0] + 8 * u;
        ctx.fillStyle = "rgba(244,241,234,0.6)";
        ctx.fillText(t, x, y + 24 * u);
        x += ws[i][1] + 16 * u;
      });
    }

    if (hud.offlineWarning) {
      ctx.font = D(700, 16);
      const msg = "CONNECTION LOST — RECONNECTING";
      const tw = ctx.measureText(msg).width + 30 * u;
      rr(ctx, w / 2 - tw / 2, 12 * u, tw, 30 * u, 4);
      ctx.fillStyle = "#b3202a";
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.fillText(msg, w / 2, 33 * u);
      ctx.textAlign = "left";
    }

    if (hud.perf) {
      ctx.font = `600 ${Math.round(12 * u)}px ${SANS}`;
      const msg = `${hud.perf.fps.toFixed(0)} fps · draw ${hud.perf.drawMs.toFixed(1)} ms · res ${Math.round(hud.perf.scale * 100)}%`;
      const tw = ctx.measureText(msg).width + 16 * u;
      this.panel(ctx, 12 * u, h - 34 * u, tw, 24 * u);
      ctx.fillStyle = "#9fe8b8";
      ctx.fillText(msg, 20 * u, h - 17.5 * u);
    }

    if (hud.paused) {
      ctx.fillStyle = "rgba(5,6,9,0.55)";
      ctx.fillRect(0, 0, w, h);
    }
  }
}
