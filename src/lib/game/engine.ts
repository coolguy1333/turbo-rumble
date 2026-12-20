import { createAI } from "./ai";
import { GameAudio } from "./audio";
import { BOT_NAMES, CARS, CAR_COLORS, getCar } from "./cars";
import { fmtTime } from "./colors";
import { HudInfo, Particle, Renderer, Skid } from "./renderer";
import { Car, CarInput, Sim, SimEvent } from "./sim";
import { getTrack } from "./track";

export type Difficulty = "easy" | "medium" | "hard" | "insane";
export type Quality = "auto" | "high" | "low";

export const DIFFICULTIES: { id: Difficulty; name: string; skill: number; blurb: string }[] = [
  { id: "easy", name: "Chill", skill: 0.8, blurb: "Relaxed rivals" },
  { id: "medium", name: "Racer", skill: 0.9, blurb: "A fair fight" },
  { id: "hard", name: "Pro", skill: 0.97, blurb: "Rivals take the racing line" },
  { id: "insane", name: "Turbo", skill: 1.04, blurb: "Nearly flawless drivers" },
];

export const QUALITY_KEY = "wm-turbo-quality";
export const PERF_KEY = "wm-turbo-perf";

export interface NetState {
  x: number;
  y: number;
  a: number;
  vx: number;
  vy: number;
  /** bit flags: 1 drifting, 2 boosting, 4 braking */
  f: number;
}

export interface NetPlayer {
  id: string;
  name: string;
  carId: string;
  color: string;
  slot: number;
  state: NetState | null;
  total: number;
  lap: number;
  finishTime: number | null;
  bestLap: number | null;
  lastSeen: number;
}

export interface GameConfig {
  mode: "solo" | "multi";
  trackId: string;
  laps: number;
  carId: string;
  color: string;
  name: string;
  bots: number;
  difficulty: Difficulty;
  /** the local car drives itself (used for screenshots / tests) */
  demo?: boolean;
  multi?: {
    localId: string;
    players: NetPlayer[];
    startAt: number;
    serverOffset: number;
  };
}

export interface Standing {
  id: string;
  name: string;
  color: string;
  carId: string;
  rank: number;
  finished: boolean;
  finishTime: number | null;
  bestLap: number | null;
  isLocal: boolean;
  gone: boolean;
}

export interface FinishInfo {
  position: number;
  raceTime: number;
  bestLap: number;
  lapTimes: number[];
}

export interface EngineCallbacks {
  onReady: () => void;
  onStandings: (s: Standing[], raceOver: boolean) => void;
  onFinish: (i: FinishInfo) => void;
  onPause: (paused: boolean) => void;
}

export interface TouchState {
  left: boolean;
  right: boolean;
  gas: boolean;
  brake: boolean;
  drift: boolean;
  nitro: boolean;
}

const STEP = 1 / 60;

function clamp(v: number, lo: number, hi: number) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function readQuality(): Quality {
  try {
    const v = localStorage.getItem(QUALITY_KEY);
    if (v === "high" || v === "low" || v === "auto") return v;
  } catch {
    /* ignore */
  }
  return "auto";
}

export function readShowPerf(): boolean {
  try {
    if (new URLSearchParams(window.location.search).get("fps") === "1") return true;
    return localStorage.getItem(PERF_KEY) === "1";
  } catch {
    return false;
  }
}

export class GameEngine {
  readonly sim: Sim;
  private renderer: Renderer;
  private audio = new GameAudio();
  private local: Car;
  private raf = 0;
  private last = 0;
  private lastDraw = 0;
  private acc = 0;
  private particles: Particle[] = [];
  private skids: Skid[] = [];
  private skidPrev = new Map<string, { x1: number; y1: number; x2: number; y2: number } | null>();
  private keys = new Set<string>();
  private touch: TouchState = { left: false, right: false, gas: false, brake: false, drift: false, nitro: false };
  private steerSmooth = 0;
  private shake = 0;
  private toast: { text: string; color: string; t0: number; dur: number } | null = null;
  private soloClock = 0;
  private paused = false;
  private ready = false;
  private lastCd = 99;
  private resetCool = 0;
  private standingsT = 0;
  private finishedAt = 0;
  private destroyed = false;
  private startAt = 0;
  private serverOffset = 0;
  private offline = false;
  private compact = false;
  private frameTime = 0;
  private quality: Quality = "auto";
  private showPerf = false;
  private reduceMotion = false;
  // adaptive resolution
  private frameN = 0;
  private frameAcc = 0;
  private goodStreak = 0;
  private upNeeded = 6;
  private lastDownAt = 0;
  private fps = 60;
  private drawMs = 0;
  private maxParticles = 450;

  private readonly onResize = () => this.renderer.resize();
  private readonly onKeyDown = (e: KeyboardEvent) => this.keyDown(e);
  private readonly onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.code);
  private readonly onBlur = () => {
    this.keys.clear();
    this.setTouch({ left: false, right: false, gas: false, brake: false, drift: false, nitro: false });
  };
  private readonly onVis = () => {
    if (document.hidden && this.cfg.mode === "solo" && !this.sim.local?.finished) this.setPaused(true);
  };
  private readonly onGesture = () => this.audio.init();

  constructor(
    private canvas: HTMLCanvasElement,
    private cfg: GameConfig,
    private cb: EngineCallbacks,
  ) {
    const track = getTrack(cfg.trackId);
    this.sim = new Sim(track, cfg.laps);
    this.renderer = new Renderer(canvas, track);
    this.quality = readQuality();
    this.showPerf = readShowPerf();
    try {
      this.reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      /* ignore */
    }
    this.applyQuality();

    if (cfg.mode === "multi" && cfg.multi) {
      this.startAt = cfg.multi.startAt;
      this.serverOffset = cfg.multi.serverOffset;
      let l: Car | null = null;
      for (const p of cfg.multi.players) {
        const isLocal = p.id === cfg.multi.localId;
        const car = this.sim.addCar({
          id: p.id,
          name: p.name,
          spec: getCar(p.carId),
          color: p.color,
          kind: isLocal ? "local" : "remote",
          slot: p.slot,
        });
        if (isLocal) l = car;
      }
      if (!l) throw new Error("Local player missing from room");
      this.local = l;
    } else {
      const skill = DIFFICULTIES.find((d) => d.id === cfg.difficulty)?.skill ?? 0.9;
      const bots = clamp(cfg.bots, 0, 7);
      const mySlot = Math.min(bots, 5);
      this.local = this.sim.addCar({
        id: "me",
        name: cfg.name || "You",
        spec: getCar(cfg.carId),
        color: cfg.color,
        kind: "local",
        slot: mySlot,
      });
      const colors = CAR_COLORS.filter((c) => c !== cfg.color);
      let slot = 0;
      for (let i = 0; i < bots; i++) {
        if (slot === mySlot) slot++;
        this.sim.addCar({
          id: `bot${i}`,
          name: BOT_NAMES[i % BOT_NAMES.length],
          spec: CARS[(i + 1) % CARS.length],
          color: colors[(i * 3 + 1) % colors.length],
          kind: "bot",
          slot,
          skill: skill * (1 - i * 0.008),
        });
        slot++;
      }
      this.sim.raceTime = -3500;
    }
    if (cfg.demo) {
      this.local.autopilot = true;
      this.local.ai = createAI(0.97, 3);
    }

    window.addEventListener("resize", this.onResize);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    window.addEventListener("pointerdown", this.onGesture);
    document.addEventListener("visibilitychange", this.onVis);
    void this.boot();
  }

  /** Waits for fonts, bakes the track tiles, then starts the loop. */
  private async boot() {
    try {
      if (document.fonts) {
        await Promise.race([
          Promise.all([
            document.fonts.load('700 16px "Barlow Condensed"'),
            document.fonts.load('800 16px "Barlow Condensed"'),
          ]),
          new Promise((r) => setTimeout(r, 1500)),
        ]);
      }
    } catch {
      /* fall back to system fonts */
    }
    if (this.destroyed) return;
    try {
      await this.renderer.bake(this.bakeBudget());
    } catch {
      /* the renderer falls back to drawing the scenery live */
    }
    if (this.destroyed) return;
    this.ready = true;
    this.cb.onReady();
    this.last = performance.now();
    this.lastDraw = this.last;
    this.raf = requestAnimationFrame(this.frame);
  }

  private bakeBudget() {
    const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 4;
    let b = mem >= 8 ? 26e6 : mem >= 4 ? 15e6 : 8e6;
    if (this.quality === "low") b = Math.min(b, 7e6);
    if (this.quality === "high") b = Math.max(b, 20e6);
    return b;
  }

  private applyQuality() {
    const q = this.quality;
    this.renderer.setMaxDpr(q === "high" ? 2 : q === "low" ? 1 : 1.5);
    this.renderer.setRenderScale(q === "low" ? 0.75 : 1);
    this.maxParticles = q === "low" ? 160 : 450;
    this.goodStreak = 0;
  }

  // ---------------------------------------------------------------- control
  setQuality(q: Quality) {
    this.quality = q;
    try {
      localStorage.setItem(QUALITY_KEY, q);
    } catch {
      /* ignore */
    }
    this.applyQuality();
  }

  getQuality(): Quality {
    return this.quality;
  }

  setShowPerf(b: boolean) {
    this.showPerf = b;
    try {
      localStorage.setItem(PERF_KEY, b ? "1" : "0");
    } catch {
      /* ignore */
    }
  }

  setTouch(p: Partial<TouchState>) {
    Object.assign(this.touch, p);
  }

  setMuted(m: boolean) {
    this.audio.setMuted(m);
  }

  setPaused(p: boolean) {
    if (this.cfg.mode !== "solo") return;
    if (this.paused === p) return;
    this.paused = p;
    this.cb.onPause(p);
  }

  get isPaused() {
    return this.paused;
  }

  setServerOffset(o: number) {
    this.serverOffset = o;
  }

  setCompact(b: boolean) {
    this.compact = b;
  }

  setOffline(b: boolean) {
    this.offline = b;
  }

  requestReset() {
    this.doReset();
  }

  private keyDown(e: KeyboardEvent) {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
    this.audio.init();
    this.keys.add(e.code);
    if (e.repeat) return;
    if (e.code === "KeyR") this.doReset();
    if (e.code === "KeyP" || e.code === "Escape") this.setPaused(!this.paused);
    if (e.code === "KeyM") this.audio.setMuted(!this.audio.muted);
  }

  private doReset() {
    if (this.paused || this.local.finished || this.sim.raceTime < 0 || this.resetCool > 0) return;
    this.resetCool = 1.2;
    this.sim.resetCar(this.local);
    this.audio.reset();
  }

  private readInput(dt: number): CarInput {
    const k = this.keys;
    const t = this.touch;
    let left = k.has("ArrowLeft") || k.has("KeyA") || t.left;
    let right = k.has("ArrowRight") || k.has("KeyD") || t.right;
    let gas = k.has("ArrowUp") || k.has("KeyW") || t.gas;
    let brake = k.has("ArrowDown") || k.has("KeyS") || t.brake;
    let drift = k.has("Space") || t.drift;
    let nitro = k.has("ShiftLeft") || k.has("ShiftRight") || t.nitro;
    let analog = 0;
    let pad: Gamepad | null = null;
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const p of pads) {
        if (p && p.connected) {
          pad = p;
          break;
        }
      }
    } catch {
      /* ignore */
    }
    if (pad) {
      const ax = pad.axes[0] ?? 0;
      if (Math.abs(ax) > 0.15) analog = ax;
      if ((pad.buttons[7]?.value ?? 0) > 0.1 || pad.buttons[0]?.pressed) gas = true;
      if ((pad.buttons[6]?.value ?? 0) > 0.1 || pad.buttons[2]?.pressed) brake = true;
      if (pad.buttons[1]?.pressed || pad.buttons[5]?.pressed) drift = true;
      if (pad.buttons[3]?.pressed || pad.buttons[4]?.pressed) nitro = true;
      if (pad.buttons[14]?.pressed) left = true;
      if (pad.buttons[15]?.pressed) right = true;
    }
    const target = analog !== 0 ? analog : (right ? 1 : 0) - (left ? 1 : 0);
    const rate = target === 0 ? 9 : Math.abs(target) > Math.abs(this.steerSmooth) ? 5.5 : 9;
    const d = target - this.steerSmooth;
    this.steerSmooth += clamp(d, -rate * dt, rate * dt);
    return { throttle: gas ? 1 : 0, brake: brake ? 1 : 0, steer: this.steerSmooth, handbrake: drift, nitro };
  }

  // -------------------------------------------------------------------- net
  getNetState(): { state: NetState; total: number; lap: number; finishTime: number | null; bestLap: number | null } {
    const c = this.local;
    const r1 = (v: number) => Math.round(v * 10) / 10;
    let f = 0;
    if (c.drifting) f |= 1;
    if (c.boostT > 0 || c.nitroOn) f |= 2;
    if (c.braking) f |= 4;
    return {
      state: {
        x: r1(c.x),
        y: r1(c.y),
        a: Math.round(c.a * 1000) / 1000,
        vx: r1(c.vx),
        vy: r1(c.vy),
        f,
      },
      total: Math.round(c.total * 100) / 100,
      lap: c.lap,
      finishTime: c.finishTime,
      bestLap: c.bestLap,
    };
  }

  applyNet(players: NetPlayer[], serverNow: number) {
    for (const p of players) {
      const c = this.sim.cars.find((x) => x.id === p.id);
      if (!c || c.kind !== "remote") continue;
      c.gone = serverNow - p.lastSeen > 7000;
      c.total = p.total;
      c.lap = Math.min(this.cfg.laps, Math.max(1, p.lap));
      c.finished = p.finishTime !== null;
      c.finishTime = p.finishTime;
      c.bestLap = p.bestLap;
      if (p.state) {
        const s = p.state;
        const first = c.netT === 0;
        c.tx = s.x;
        c.ty = s.y;
        c.ta = s.a;
        c.tvx = s.vx;
        c.tvy = s.vy;
        c.netT = this.sim.clock;
        c.drifting = (s.f & 1) !== 0;
        c.boostT = s.f & 2 ? 0.3 : 0;
        c.braking = (s.f & 4) !== 0;
        if (first) {
          c.x = s.x;
          c.y = s.y;
          c.a = s.a;
        }
      }
    }
  }

  // ------------------------------------------------------------------- loop
  private frame = (ts: number) => {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, (ts - this.last) / 1000);
    this.last = ts;
    this.frameTime = ts / 1000;
    if (!this.paused) {
      this.acc += dt;
      let guard = 0;
      while (this.acc >= STEP && guard++ < 8) {
        this.tick(STEP);
        this.acc -= STEP;
      }
      if (guard >= 8) this.acc = 0;
    }
    // cap at ~60 fps even on 90/120/144 Hz screens
    const since = ts - this.lastDraw;
    if (since < 15.2) return;
    this.lastDraw = ts;
    const t0 = performance.now();
    this.render(Math.min(0.1, since / 1000));
    const dms = performance.now() - t0;
    this.drawMs += (dms - this.drawMs) * 0.1;
    this.fps += (1000 / Math.max(1, since) - this.fps) * 0.1;
    this.adapt(since);
  };

  /** Lowers / raises the canvas resolution to keep the game smooth on slow machines. */
  private adapt(frameMs: number) {
    this.frameAcc += frameMs;
    this.frameN++;
    if (this.frameN < 40) return;
    const avg = this.frameAcc / this.frameN;
    this.frameAcc = 0;
    this.frameN = 0;
    if (this.quality !== "auto" || this.paused || document.hidden) return;
    const scale = this.renderer.scale;
    const now = performance.now();
    if (avg > 23 && scale > 0.56) {
      this.renderer.setRenderScale(Math.max(0.55, scale * 0.85));
      if (now - this.lastDownAt < 15000) this.upNeeded = Math.min(40, this.upNeeded * 2);
      this.lastDownAt = now;
      this.goodStreak = 0;
    } else if (avg < 18.5 && scale < 1) {
      if (++this.goodStreak >= this.upNeeded) {
        this.renderer.setRenderScale(Math.min(1, scale / 0.85));
        this.goodStreak = 0;
      }
    } else {
      this.goodStreak = 0;
    }
  }

  private tick(dt: number) {
    const sim = this.sim;
    if (this.cfg.mode === "multi") {
      sim.raceTime = Date.now() + this.serverOffset - this.startAt;
    } else {
      this.soloClock += dt * 1000;
      sim.raceTime = this.soloClock - 3500;
    }
    if (this.resetCool > 0) this.resetCool -= dt;

    const local = this.local;
    if (!local.autopilot) {
      const inp = this.readInput(dt);
      local.input.throttle = inp.throttle;
      local.input.brake = inp.brake;
      local.input.steer = inp.steer;
      local.input.handbrake = inp.handbrake;
      local.input.nitro = inp.nitro;
    }
    sim.step(dt);
    for (const e of sim.events) this.handleEvent(e);
    sim.events.length = 0;

    this.effects(dt);
    this.countdownBeeps();
    this.shake = Math.max(0, this.shake - dt * 2.4);

    // nearest rival feeds a second, panned engine voice
    let rival: { speedRatio: number; throttle: number; pan: number; level: number } | null = null;
    let bestD = 900 * 900;
    for (const c of sim.cars) {
      if (c === local || c.gone || c.kind === "remote" && c.gone) continue;
      const dx = c.x - local.x;
      const dy = c.y - local.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD) {
        bestD = d2;
        const dist = Math.sqrt(d2);
        rival = {
          speedRatio: c.speed / c.spec.maxSpeed,
          throttle: c.input.throttle,
          pan: clamp(dx / 620, -1, 1),
          level: clamp(1 - dist / 900, 0, 1),
        };
      }
    }

    this.audio.update({
      speedRatio: local.speed / local.spec.maxSpeed,
      throttle: local.input.throttle,
      brake: local.input.brake,
      drift: clamp(local.slip / 190, 0, 1) * (local.drifting ? 1 : 0.45),
      nitroOn: local.nitroOn,
      boost: local.boostT > 0,
      active: sim.raceTime > -400 && !this.paused,
      rival,
    });

    this.standingsT += dt;
    if (this.standingsT > 0.4) {
      this.standingsT = 0;
      this.emitStandings();
    }
  }

  private countdownBeeps() {
    const rt = this.sim.raceTime;
    let n = 99;
    if (rt < 0 && rt > -3000) n = Math.ceil(-rt / 1000);
    else if (rt >= 0 && rt < 900) n = 0;
    if (n !== this.lastCd && n !== 99) this.audio.beep(n === 0);
    this.lastCd = n;
  }

  private emitStandings() {
    const sim = this.sim;
    const list: Standing[] = [...sim.cars]
      .sort((a, b) => a.rank - b.rank)
      .map((c) => ({
        id: c.id,
        name: c.name,
        color: c.color,
        carId: c.spec.id,
        rank: c.rank,
        finished: c.finished,
        finishTime: c.finishTime,
        bestLap: c.bestLap,
        isLocal: c.kind === "local",
        gone: c.gone,
      }));
    let over = false;
    if (this.cfg.mode === "solo" && this.local.finished) {
      const now = performance.now();
      if (!this.finishedAt) this.finishedAt = now;
      over = sim.cars.every((c) => c.finished) || now - this.finishedAt > 20000;
    }
    this.cb.onStandings(list, over);
  }

  private say(text: string, color: string, dur = 2) {
    this.toast = { text, color, t0: this.frameTime, dur };
  }

  private handleEvent(e: SimEvent) {
    const me = this.local;
    const isMe = e.car === me;
    const shakeMul = this.reduceMotion ? 0 : 1;
    switch (e.type) {
      case "bump": {
        const near = Math.hypot((e.x ?? 0) - me.x, (e.y ?? 0) - me.y) < 700;
        if (near) {
          this.audio.bump(e.power ?? 100);
          if (isMe) this.shake = Math.min(1, this.shake + ((e.power ?? 0) / 700) * shakeMul);
          this.sparks(e.x ?? 0, e.y ?? 0, Math.min(14, 4 + (e.power ?? 0) / 40));
        }
        break;
      }
      case "wall":
        if (isMe) {
          this.audio.wall(e.power ?? 100);
          this.shake = Math.min(1, this.shake + ((e.power ?? 0) / 800) * shakeMul);
          this.sparks(e.x ?? 0, e.y ?? 0, 8);
        }
        break;
      case "boost":
        if (isMe) {
          this.audio.boost();
          this.say("BOOST", "#ffd21f", 1);
        }
        break;
      case "lap":
        if (isMe) {
          this.audio.lap();
          this.say(`LAP ${e.car.lap}/${this.sim.laps}${e.best ? "  ·  BEST " + fmtTime(e.lapMs) : ""}`, e.best ? "#7dffb0" : "#f4f1ea", 2.4);
        }
        break;
      case "finish":
        if (isMe) {
          this.audio.finish();
          this.say(`FINISHED  ·  P${e.car.rank}`, "#ffd21f", 4);
          this.finishedAt = performance.now();
          this.cb.onFinish({
            position: e.car.rank,
            raceTime: e.car.finishTime ?? 0,
            bestLap: e.car.bestLap ?? e.lapMs ?? 0,
            lapTimes: [...e.car.lapTimes],
          });
        }
        break;
      default:
        break;
    }
  }

  // ---------------------------------------------------------------- effects
  private sparks(x: number, y: number, n: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 120 + Math.random() * 260;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.3 + Math.random() * 0.25,
        max: 0.5,
        size: 2 + Math.random() * 2,
        grow: 0,
        color: Math.random() < 0.5 ? "#ffd166" : "#fff3b0",
        kind: "spark",
      });
    }
  }

  private effects(dt: number) {
    const me = this.local;
    const sim = this.sim;
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const drag = p.kind === "spark" ? 2 : 3;
      p.vx -= p.vx * drag * dt;
      p.vy -= p.vy * drag * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    if (this.particles.length > this.maxParticles) this.particles.splice(0, this.particles.length - this.maxParticles);
    const low = this.maxParticles < 300;

    for (const c of sim.cars) {
      if (c.gone) continue;
      const dx = c.x - me.x;
      const dy = c.y - me.y;
      if (dx * dx + dy * dy > 1300 * 1300) {
        this.skidPrev.set(c.id, null);
        continue;
      }
      const cos = Math.cos(c.a);
      const sin = Math.sin(c.a);
      const L = c.spec.len;
      const W = c.spec.wid;
      const rx = c.x - cos * L * 0.3;
      const ry = c.y - sin * L * 0.3;
      const ox = -sin * (W / 2 - 2);
      const oy = cos * (W / 2 - 2);
      const marking = (c.drifting || (c.braking && c.speed > 280)) && c.onTrack;
      const prev = this.skidPrev.get(c.id);
      const cur = { x1: rx + ox, y1: ry + oy, x2: rx - ox, y2: ry - oy };
      if (marking && prev) {
        this.skids.push({ x1: prev.x1, y1: prev.y1, x2: cur.x1, y2: cur.y1 });
        this.skids.push({ x1: prev.x2, y1: prev.y2, x2: cur.x2, y2: cur.y2 });
      }
      this.skidPrev.set(c.id, marking ? cur : null);

      if (c.drifting && Math.random() < (low ? 0.35 : 0.7)) {
        this.particles.push({
          x: rx + (Math.random() - 0.5) * 8,
          y: ry + (Math.random() - 0.5) * 8,
          vx: -c.vx * 0.1 + (Math.random() - 0.5) * 30,
          vy: -c.vy * 0.1 + (Math.random() - 0.5) * 30,
          life: 0.7 + Math.random() * 0.4,
          max: 1,
          size: 6 + Math.random() * 4,
          grow: 14,
          color: "#e8e8ee",
          kind: "smoke",
        });
      }
      if (!c.onTrack && c.speed > 120 && Math.random() < (low ? 0.3 : 0.6)) {
        const deco = this.sim.track.def.theme.decor;
        this.particles.push({
          x: rx,
          y: ry,
          vx: -c.vx * 0.12 + (Math.random() - 0.5) * 40,
          vy: -c.vy * 0.12 + (Math.random() - 0.5) * 40,
          life: 0.5 + Math.random() * 0.3,
          max: 0.8,
          size: 5 + Math.random() * 3,
          grow: 8,
          color: deco === "cactus" ? "#d9b27a" : deco === "neon" ? "#2a3566" : "#a98c5a",
          kind: "dust",
        });
      }
      if (c.boostT > 0 || c.nitroOn) {
        for (let i = 0; i < (low ? 1 : 2); i++) {
          const back = -cos * (L / 2 + 4);
          const backY = -sin * (L / 2 + 4);
          this.particles.push({
            x: c.x + back + (Math.random() - 0.5) * 6,
            y: c.y + backY + (Math.random() - 0.5) * 6,
            vx: -cos * (160 + Math.random() * 120) + c.vx * 0.3,
            vy: -sin * (160 + Math.random() * 120) + c.vy * 0.3,
            life: 0.25 + Math.random() * 0.15,
            max: 0.4,
            size: 5 + Math.random() * 3,
            grow: 0,
            color: c.nitroOn ? "#3ad0ff" : "#ff8a1f",
            kind: "flame",
          });
        }
      }
    }
    const maxSkids = low ? 600 : 1600;
    if (this.skids.length > maxSkids) this.skids.splice(0, this.skids.length - maxSkids);
  }

  // ----------------------------------------------------------------- render
  private render(dt: number) {
    const sim = this.sim;
    const rt = sim.raceTime;
    let countdown: HudInfo["countdown"] = null;
    if (rt < 0 && rt > -3000) {
      const n = Math.ceil(-rt / 1000);
      countdown = { n, frac: 1 - ((-rt) % 1000) / 1000 };
    } else if (rt >= 0 && rt < 900) {
      countdown = { n: 0, frac: 1 - rt / 900 };
    }
    let toast: HudInfo["toast"] = null;
    if (this.toast) {
      const age = this.frameTime - this.toast.t0;
      if (age < this.toast.dur) toast = { text: this.toast.text, color: this.toast.color, age, dur: this.toast.dur };
      else this.toast = null;
    }
    this.renderer.draw(
      {
        sim,
        focus: this.local,
        particles: this.particles,
        skids: this.skids,
        shake: this.shake,
        time: this.frameTime,
        hud: {
          countdown,
          toast,
          hint: rt < 7000,
          paused: this.paused,
          raceTime: rt,
          mode: this.cfg.mode,
          finishedLocal: this.local.finished,
          offlineWarning: this.offline,
          compact: this.compact,
          perf: this.showPerf ? { fps: this.fps, drawMs: this.drawMs, scale: this.renderer.scale } : null,
        },
      },
      dt,
    );
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    window.removeEventListener("pointerdown", this.onGesture);
    document.removeEventListener("visibilitychange", this.onVis);
    this.audio.destroy();
    this.renderer.destroy();
  }

  get isReady() {
    return this.ready;
  }
}
