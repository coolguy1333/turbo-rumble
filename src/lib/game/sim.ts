import { AIState, aiControl, createAI } from "./ai";
import type { CarSpec } from "./cars";
import { BuiltTrack, gridSlot, locate } from "./track";

export interface CarInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  nitro: boolean;
}

export type CarKind = "local" | "bot" | "remote";

export interface Car {
  id: string;
  name: string;
  spec: CarSpec;
  color: string;
  kind: CarKind;
  x: number;
  y: number;
  a: number;
  vx: number;
  vy: number;
  av: number;
  input: CarInput;
  nitro: number;
  boostT: number;
  nitroOn: boolean;
  idx: number;
  total: number;
  lat: number;
  dist: number;
  onTrack: boolean;
  lap: number;
  maxLapIdx: number;
  finished: boolean;
  finishTime: number | null;
  lapStart: number;
  lapTimes: number[];
  bestLap: number | null;
  drifting: boolean;
  braking: boolean;
  slip: number;
  speed: number;
  fwd: number;
  rank: number;
  autopilot: boolean;
  ai: AIState | null;
  speedMul: number;
  wrongWay: number;
  slot: number;
  // remote smoothing
  tx: number;
  ty: number;
  ta: number;
  tvx: number;
  tvy: number;
  netT: number;
  gone: boolean;
  flash: number;
  wallCool: number;
}

export interface SimEvent {
  type: "bump" | "wall" | "boost" | "lap" | "finish" | "reset" | "drift";
  car: Car;
  power?: number;
  x?: number;
  y?: number;
  lapMs?: number;
  best?: boolean;
}

export const NO_INPUT: CarInput = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };

export interface AddCarOpts {
  id: string;
  name: string;
  spec: CarSpec;
  color: string;
  kind: CarKind;
  slot: number;
  skill?: number;
}

function clamp(v: number, lo: number, hi: number) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class Sim {
  track: BuiltTrack;
  laps: number;
  cars: Car[] = [];
  /** ms since the green light (negative during countdown) */
  raceTime = -3500;
  clock = 0;
  events: SimEvent[] = [];
  /** gives AI + collisions a start gate */
  enableRubber = true;

  constructor(track: BuiltTrack, laps: number) {
    this.track = track;
    this.laps = laps;
  }

  addCar(o: AddCarOpts): Car {
    const g = gridSlot(this.track, o.slot);
    const loc = locate(this.track, g.x, g.y, 0, this.track.n);
    const car: Car = {
      id: o.id,
      name: o.name,
      spec: o.spec,
      color: o.color,
      kind: o.kind,
      x: g.x,
      y: g.y,
      a: g.a,
      vx: 0,
      vy: 0,
      av: 0,
      input: { ...NO_INPUT },
      nitro: 20,
      boostT: 0,
      nitroOn: false,
      idx: loc.idx,
      total: g.total,
      lat: loc.lat,
      dist: loc.dist,
      onTrack: true,
      lap: 1,
      maxLapIdx: -1,
      finished: false,
      finishTime: null,
      lapStart: 0,
      lapTimes: [],
      bestLap: null,
      drifting: false,
      braking: false,
      slip: 0,
      speed: 0,
      fwd: 0,
      rank: 1,
      autopilot: false,
      ai: o.kind === "bot" ? createAI(o.skill ?? 0.9, o.slot * 7 + 3) : null,
      speedMul: 1,
      wrongWay: 0,
      slot: o.slot,
      tx: g.x,
      ty: g.y,
      ta: g.a,
      tvx: 0,
      tvy: 0,
      netT: 0,
      gone: false,
      flash: 0,
      wallCool: 0,
    };
    this.cars.push(car);
    return car;
  }

  removeCar(id: string) {
    this.cars = this.cars.filter((c) => c.id !== id);
  }

  get local(): Car | undefined {
    return this.cars.find((c) => c.kind === "local");
  }

  resetCar(c: Car) {
    const t = this.track;
    const i = Math.floor(c.idx) % t.n;
    c.x = t.px[i];
    c.y = t.py[i];
    c.a = Math.atan2(t.ty[i], t.tx[i]);
    c.vx = 0;
    c.vy = 0;
    c.av = 0;
    c.boostT = 0;
    c.tx = c.x;
    c.ty = c.y;
    this.events.push({ type: "reset", car: c, x: c.x, y: c.y });
  }

  step(dt: number) {
    const t = this.track;
    this.clock += dt;
    const racing = this.raceTime >= 0;
    const local = this.local;

    for (const c of this.cars) {
      if (c.kind === "remote") {
        this.stepRemote(c, dt);
        continue;
      }
      // control source
      if (c.ai && (c.kind === "bot" || c.autopilot)) {
        if (local && c.kind === "bot" && this.enableRubber && !c.finished) {
          const gap = (c.total - local.total) / t.n;
          c.speedMul = clamp(1 - gap * 0.55, 0.93, 1.07);
        }
        const inp = aiControl(c, c.ai, t, this.cars, dt, this.raceTime);
        c.input.throttle = inp.throttle;
        c.input.brake = inp.brake;
        c.input.steer = inp.steer;
        c.input.handbrake = inp.handbrake;
        c.input.nitro = inp.nitro;
        if (c.ai.reverseT <= 0 && c.ai.stuck === 0 && c.dist > t.wallDist + 5) this.resetCar(c);
      }
      this.stepCar(c, dt, racing || c.finished);
      if (c.flash > 0) c.flash -= dt;
      if (c.wallCool > 0) c.wallCool -= dt;
    }

    // car <-> car collisions
    const cs = this.cars;
    for (let i = 0; i < cs.length; i++) {
      for (let j = i + 1; j < cs.length; j++) {
        const a = cs[i];
        const b = cs[j];
        if (a.gone || b.gone) continue;
        if (a.kind === "remote" && b.kind === "remote") continue;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        if (dx * dx + dy * dy > 90 * 90) continue;
        this.collide(a, b, a.kind !== "remote", b.kind !== "remote");
      }
    }

    // ranking
    const order = [...cs].sort((a, b) => {
      if (a.finished && b.finished) return (a.finishTime ?? 0) - (b.finishTime ?? 0);
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.total - a.total;
    });
    order.forEach((c, i) => (c.rank = i + 1));
  }

  private stepRemote(c: Car, dt: number) {
    const age = Math.min(0.35, this.clock - c.netT);
    const px = c.tx + c.tvx * age;
    const py = c.ty + c.tvy * age;
    const dx = px - c.x;
    const dy = py - c.y;
    if (dx * dx + dy * dy > 500 * 500) {
      c.x = px;
      c.y = py;
    } else {
      const k = Math.min(1, dt * 14);
      c.x += dx * k;
      c.y += dy * k;
    }
    let da = c.ta - c.a;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    c.a += da * Math.min(1, dt * 14);
    c.vx = c.tvx;
    c.vy = c.tvy;
    c.speed = Math.hypot(c.vx, c.vy);
    c.fwd = c.vx * Math.cos(c.a) + c.vy * Math.sin(c.a);
    const l = locate(this.track, c.x, c.y, c.idx, 40);
    c.idx = l.idx;
    c.lat = l.lat;
    c.dist = l.dist;
    c.onTrack = l.dist <= this.track.halfWidth + 6;
    if (c.flash > 0) c.flash -= dt;
  }

  private stepCar(c: Car, dt: number, drive: boolean) {
    const t = this.track;
    const s = c.spec;
    const inp = drive ? c.input : NO_INPUT;
    const cos = Math.cos(c.a);
    const sin = Math.sin(c.a);
    let vf = c.vx * cos + c.vy * sin;
    let vl = -c.vx * sin + c.vy * cos;

    const grass = !c.onTrack;
    c.braking = inp.brake > 0.2 && vf > 20;

    // nitro
    c.nitroOn = false;
    if (inp.nitro && c.nitro > 0 && drive && inp.brake < 0.5) {
      c.nitroOn = true;
      c.nitro = Math.max(0, c.nitro - 32 * dt);
    }
    if (c.boostT > 0) c.boostT -= dt;
    const boostMul = c.boostT > 0 ? 1.4 : 1;
    const nitroMul = c.nitroOn ? 1.35 : 1;
    const mult = Math.max(boostMul, nitroMul);
    const maxSpeed = s.maxSpeed * (grass ? 0.58 : 1) * mult * (c.kind === "bot" ? Math.min(1.08, c.speedMul) : 1);
    const accel = s.accel * (mult > 1 ? 2.1 : 1);

    // throttle / brake
    const thr = c.nitroOn ? Math.max(inp.throttle, 0.9) : inp.throttle;
    if (thr > 0) {
      const taper = clamp(1 - Math.max(0, vf) / (maxSpeed * 1.02), 0.02, 1);
      vf += accel * thr * taper * dt;
    }
    if (inp.brake > 0) {
      if (vf > 8) vf = Math.max(0, vf - s.brake * inp.brake * dt);
      else vf = Math.max(-s.maxSpeed * 0.3, vf - s.accel * 0.45 * inp.brake * dt);
    }
    if (thr <= 0 && inp.brake <= 0) vf -= vf * 0.55 * dt;
    if (grass) vf -= vf * 1.4 * dt;
    if (vf > maxSpeed) vf -= (vf - maxSpeed) * 2.2 * dt;
    if (inp.handbrake) vf -= vf * 0.45 * dt;

    // lateral grip (slide)
    let grip = s.grip * (1 - 0.22 * clamp(Math.abs(vf) / s.maxSpeed, 0, 1));
    if (inp.handbrake) grip *= 0.17;
    if (grass) grip *= 0.8;
    const before = vl;
    vl *= Math.exp(-grip * dt);
    const lost = Math.abs(before - vl);
    vf += Math.sign(vf || 1) * lost * 0.15;

    // steering
    const speedFactor = clamp(Math.abs(vf) / 150, 0, 1);
    const hs = 1 - 0.6 * clamp(Math.abs(vf) / s.maxSpeed, 0, 1);
    let turn = inp.steer * s.steer * speedFactor * hs * (inp.handbrake ? 1.4 : 1);
    if (vf < 0) turn = -turn;
    c.av += (turn - c.av) * Math.min(1, 11 * dt);
    c.a += c.av * dt;
    if (c.a > Math.PI) c.a -= Math.PI * 2;
    if (c.a < -Math.PI) c.a += Math.PI * 2;

    // drifting + nitro charge
    c.slip = Math.abs(vl);
    const wasDrifting = c.drifting;
    c.drifting = Math.abs(vl) > 85 && Math.abs(vf) > 140 && !grass;
    if (c.drifting) {
      c.nitro = Math.min(100, c.nitro + Math.abs(vl) * 0.075 * s.driftCharge * dt);
      if (!wasDrifting) this.events.push({ type: "drift", car: c });
    }

    // recompose
    const cos2 = Math.cos(c.a);
    const sin2 = Math.sin(c.a);
    c.vx = vf * cos2 - vl * sin2;
    c.vy = vf * sin2 + vl * cos2;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.speed = Math.hypot(c.vx, c.vy);
    c.fwd = vf;

    this.trackInteraction(c, dt);
  }

  private trackInteraction(c: Car, dt: number) {
    const t = this.track;
    const n = t.n;
    const l = locate(t, c.x, c.y, c.idx, 40);
    let delta = l.idx - c.idx;
    if (delta > n / 2) delta -= n;
    if (delta < -n / 2) delta += n;
    c.total += delta;
    c.idx = l.idx;
    c.lat = l.lat;
    c.dist = l.dist;
    c.onTrack = l.dist <= t.halfWidth + 6;

    // barrier
    if (l.dist > t.wallDist) {
      const ux = (c.x - l.cx) / l.dist;
      const uy = (c.y - l.cy) / l.dist;
      c.x = l.cx + ux * (t.wallDist - 1);
      c.y = l.cy + uy * (t.wallDist - 1);
      const vn = c.vx * ux + c.vy * uy;
      if (vn > 0) {
        c.vx -= 1.4 * vn * ux;
        c.vy -= 1.4 * vn * uy;
        c.vx *= 0.9;
        c.vy *= 0.9;
        if (vn > 90 && c.wallCool <= 0) {
          c.wallCool = 0.25;
          c.flash = 0.2;
          this.events.push({ type: "wall", car: c, power: vn, x: c.x, y: c.y });
        }
      }
      c.dist = t.wallDist - 1;
    }

    // wrong way detection
    const i = Math.floor(c.idx) % n;
    const along = c.vx * t.tx[i] + c.vy * t.ty[i];
    if (along < -60) c.wrongWay += dt;
    else c.wrongWay = Math.max(0, c.wrongWay - dt * 2);

    // boost pads
    for (const p of t.pads) {
      const dx = c.x - p.x;
      const dy = c.y - p.y;
      if (dx * dx + dy * dy > 90 * 90) continue;
      const lon = dx * p.ux + dy * p.uy;
      const lat = -dx * p.uy + dy * p.ux;
      if (Math.abs(lon) < 56 && Math.abs(lat) < 46) {
        if (c.boostT < 0.5) this.events.push({ type: "boost", car: c, x: c.x, y: c.y });
        c.boostT = 1.4;
        c.nitro = Math.min(100, c.nitro + 0.4 * 60 * dt);
      }
    }

    // laps
    const lapIdx = c.total >= 0 ? Math.floor(c.total / n) : -1;
    if (lapIdx > c.maxLapIdx && lapIdx >= 0) {
      c.maxLapIdx = lapIdx;
      if (lapIdx >= 1 && !c.finished) {
        const lapMs = Math.max(1, Math.round(this.raceTime - c.lapStart));
        c.lapTimes.push(lapMs);
        const best = c.bestLap === null || lapMs < c.bestLap;
        if (best) c.bestLap = lapMs;
        c.lapStart = this.raceTime;
        if (lapIdx >= this.laps) {
          c.finished = true;
          c.finishTime = Math.round(this.raceTime);
          if (c.kind === "local") {
            c.autopilot = true;
            c.ai = c.ai ?? createAI(0.85, 5);
          }
          this.events.push({ type: "finish", car: c, lapMs, best });
        } else {
          this.events.push({ type: "lap", car: c, lapMs, best });
        }
      }
    }
    c.lap = clamp(lapIdx + 1, 1, this.laps);
  }

  private collide(a: Car, b: Car, applyA: boolean, applyB: boolean) {
    const ra = a.spec.wid / 2;
    const rb = b.spec.wid / 2;
    const oa = a.spec.len / 2 - ra;
    const ob = b.spec.len / 2 - rb;
    const ca = Math.cos(a.a);
    const sa = Math.sin(a.a);
    const cb = Math.cos(b.a);
    const sb = Math.sin(b.a);
    const ma = a.spec.mass;
    const mb = b.spec.mass;
    let maxPower = 0;
    let hx = 0;
    let hy = 0;
    for (let i = -1; i <= 1; i++) {
      const ax = a.x + ca * oa * i;
      const ay = a.y + sa * oa * i;
      for (let j = -1; j <= 1; j++) {
        const bx = b.x + cb * ob * j;
        const by = b.y + sb * ob * j;
        let dx = ax - bx;
        let dy = ay - by;
        let d = Math.hypot(dx, dy);
        const minD = ra + rb;
        if (d >= minD) continue;
        if (d < 0.001) {
          dx = 1;
          dy = 0;
          d = 1;
        }
        const nx = dx / d;
        const ny = dy / d;
        const pen = minD - d;
        const tot = ma + mb;
        const wa = applyA ? (applyB ? mb / tot : 1) : 0;
        const wb = applyB ? (applyA ? ma / tot : 1) : 0;
        if (applyA) {
          a.x += nx * pen * wa * 0.85;
          a.y += ny * pen * wa * 0.85;
        }
        if (applyB) {
          b.x -= nx * pen * wb * 0.85;
          b.y -= ny * pen * wb * 0.85;
        }
        const rvx = a.vx - b.vx;
        const rvy = a.vy - b.vy;
        const vn = rvx * nx + rvy * ny;
        if (vn < 0) {
          const jImp = (-(1 + 0.5) * vn) / (1 / ma + 1 / mb);
          if (applyA) {
            a.vx += (jImp / ma) * nx;
            a.vy += (jImp / ma) * ny;
            const rx = ax - a.x;
            const ry = ay - a.y;
            a.av += clamp((rx * ny - ry * nx) * (jImp / ma) * 0.0035, -1.2, 1.2);
          }
          if (applyB) {
            b.vx -= (jImp / mb) * nx;
            b.vy -= (jImp / mb) * ny;
            const rx = bx - b.x;
            const ry = by - b.y;
            b.av -= clamp((rx * ny - ry * nx) * (jImp / mb) * 0.0035, -1.2, 1.2);
          }
          if (-vn > maxPower) {
            maxPower = -vn;
            hx = (ax + bx) / 2;
            hy = (ay + by) / 2;
          }
        }
      }
    }
    if (maxPower > 70) {
      if (applyA) a.flash = 0.15;
      if (applyB) b.flash = 0.15;
      const loc = a.kind === "local" ? a : b.kind === "local" ? b : a;
      this.events.push({ type: "bump", car: loc, power: maxPower, x: hx, y: hy });
    }
  }
}
