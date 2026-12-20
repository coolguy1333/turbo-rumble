import type { Car, CarInput } from "./sim";
import type { BuiltTrack } from "./track";

export interface AIState {
  lane: number;
  laneNow: number;
  skill: number;
  cornerMul: number;
  stuck: number;
  reverseT: number;
  nitroWish: number;
  jitter: number;
  phase: number;
}

export function createAI(skill: number, seed: number): AIState {
  const r = (k: number) => {
    const x = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  return {
    lane: (r(1) - 0.5) * 70,
    laneNow: 0,
    skill: skill * (0.97 + r(2) * 0.05),
    cornerMul: 0.86 + Math.min(0.12, (skill - 0.8) * 0.5) + r(3) * 0.03,
    stuck: 0,
    reverseT: 0,
    nitroWish: 0.4 + r(4) * 0.5,
    jitter: r(5),
    phase: r(6) * 10,
  };
}

function clamp(v: number, lo: number, hi: number) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function wrapAngle(a: number) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Maximum comfortable speed through a corner of radius R for this car. */
export function cornerSpeed(steer: number, maxSpeed: number, R: number) {
  const w = steer * R;
  return w / (1 + (0.6 * w) / maxSpeed);
}

const OUT: CarInput = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };

export function aiControl(
  car: Car,
  ai: AIState,
  track: BuiltTrack,
  cars: Car[],
  dt: number,
  raceTime: number,
): CarInput {
  const spec = car.spec;
  const n = track.n;
  const cos = Math.cos(car.a);
  const sin = Math.sin(car.a);
  const vf = car.vx * cos + car.vy * sin;
  const base = Math.floor(car.idx);

  // --- stuck / recovery ---
  if (raceTime > 800 && Math.abs(vf) < 30) ai.stuck += dt;
  else ai.stuck = Math.max(0, ai.stuck - dt * 2);
  if (ai.stuck > 1.4) {
    ai.stuck = 0;
    ai.reverseT = 0.8;
  }
  const tAng = Math.atan2(track.ty[base % n], track.tx[base % n]);
  if (ai.reverseT > 0) {
    ai.reverseT -= dt;
    const d = wrapAngle(tAng - car.a);
    OUT.throttle = 0;
    OUT.brake = 1;
    OUT.steer = clamp(-d * 2, -1, 1);
    OUT.handbrake = false;
    OUT.nitro = false;
    return OUT;
  }

  // --- avoidance of nearby cars ---
  let avoid = 0;
  for (const o of cars) {
    if (o === car) continue;
    const dx = o.x - car.x;
    const dy = o.y - car.y;
    const ahead = dx * cos + dy * sin;
    if (ahead > 0 && ahead < 190) {
      const side = -dx * sin + dy * cos; // + = to our right
      if (Math.abs(side) < 52) {
        const push = (52 - Math.abs(side) + 18) * (1 - ahead / 220);
        avoid += (side >= 0 ? -1 : 1) * push;
      }
    }
  }
  avoid = clamp(avoid, -75, 75);
  const maxLane = track.halfWidth - 38;
  const laneWant = clamp(ai.lane + avoid, -maxLane, maxLane);
  ai.laneNow += (laneWant - ai.laneNow) * Math.min(1, dt * 2.5);

  // --- steering target ---
  const speed = Math.max(0, vf);
  const look = clamp(Math.round((100 + speed * 0.3) / track.spacing), 4, 26);
  const ti = (base + look) % n;
  const tx = track.px[ti] + track.nx[ti] * ai.laneNow;
  const ty = track.py[ti] + track.ny[ti] * ai.laneNow;
  const desired = Math.atan2(ty - car.y, tx - car.x);
  const diff = wrapAngle(desired - car.a);
  const steer = clamp(diff * 2.6, -1, 1);

  // --- speed profile ---
  const vmax = spec.maxSpeed * ai.skill * car.speedMul;
  let target = vmax;
  const decel = spec.brake * 0.55;
  let curvAhead = 0;
  for (let k = 0; k <= 38; k += 2) {
    const i = (base + k) % n;
    const kap = Math.abs(track.curv[i]);
    if (k <= 14) curvAhead = Math.max(curvAhead, kap);
    if (kap < 1e-4) continue;
    const R = 1 / kap;
    const vAllow = cornerSpeed(spec.steer, spec.maxSpeed, R) * ai.cornerMul;
    const dist = k * track.spacing;
    const reach = Math.sqrt(vAllow * vAllow + 2 * decel * dist);
    if (reach < target) target = reach;
  }
  if (!car.onTrack) target = Math.min(target, vmax * 0.6);

  let throttle = 0;
  let brake = 0;
  if (vf < target) throttle = clamp((target - vf) / 50 + 0.35, 0, 1);
  else if (vf > target * 1.05) brake = clamp((vf - target * 1.05) / 70, 0, 1);
  if (Math.abs(diff) > 1.0) throttle *= 0.45;

  const nitro =
    car.nitro > 35 * ai.nitroWish &&
    curvAhead < 0.0018 &&
    Math.abs(diff) < 0.12 &&
    vf > 200 &&
    target >= vmax * 0.97 &&
    raceTime > 1500;

  OUT.throttle = throttle;
  OUT.brake = brake;
  OUT.steer = steer;
  OUT.handbrake = false;
  OUT.nitro = nitro;
  return OUT;
}
