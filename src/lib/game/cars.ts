export interface CarSpec {
  id: string;
  name: string;
  tagline: string;
  description: string;
  /** px / s */
  maxSpeed: number;
  accel: number;
  brake: number;
  /** max steering rate (rad / s) */
  steer: number;
  /** lateral grip, higher = less sliding */
  grip: number;
  mass: number;
  /** nitro charge multiplier while drifting */
  driftCharge: number;
  len: number;
  wid: number;
  /** UI stats 1..5 */
  stats: { speed: number; accel: number; handling: number; weight: number };
}

export const CARS: CarSpec[] = [
  {
    id: "comet",
    name: "Comet",
    tagline: "All-rounder",
    description: "Balanced and forgiving. A great first ride for any racer.",
    maxSpeed: 520,
    accel: 720,
    brake: 900,
    steer: 2.7,
    grip: 6.5,
    mass: 1,
    driftCharge: 1,
    len: 46,
    wid: 24,
    stats: { speed: 3, accel: 3, handling: 3, weight: 3 },
  },
  {
    id: "vortex",
    name: "Vortex",
    tagline: "Top speed",
    description: "Razor-fast on the straights, but needs space to turn.",
    maxSpeed: 570,
    accel: 650,
    brake: 820,
    steer: 2.45,
    grip: 5.8,
    mass: 0.85,
    driftCharge: 1,
    len: 49,
    wid: 22,
    stats: { speed: 5, accel: 2, handling: 2, weight: 2 },
  },
  {
    id: "drifter",
    name: "Drifter",
    tagline: "Drift king",
    description: "Slides like a dream and charges nitro twice as fast.",
    maxSpeed: 500,
    accel: 770,
    brake: 900,
    steer: 3.0,
    grip: 5.0,
    mass: 0.9,
    driftCharge: 1.9,
    len: 44,
    wid: 23,
    stats: { speed: 2, accel: 4, handling: 5, weight: 2 },
  },
  {
    id: "titan",
    name: "Titan",
    tagline: "Bumper bruiser",
    description: "Heavy and grippy. Shove rivals off the racing line.",
    maxSpeed: 495,
    accel: 700,
    brake: 960,
    steer: 2.5,
    grip: 7.2,
    mass: 1.9,
    driftCharge: 0.8,
    len: 50,
    wid: 28,
    stats: { speed: 2, accel: 3, handling: 3, weight: 5 },
  },
];

export const CAR_COLORS = [
  "#ff3b30",
  "#ff9500",
  "#ffd60a",
  "#30d158",
  "#00d4ff",
  "#0a84ff",
  "#bf5af2",
  "#ff2d92",
  "#f2f2f7",
  "#3a3a44",
];

export const BOT_NAMES = [
  "Nitro Nova",
  "Drift Dave",
  "Turbo Tilly",
  "Rusty Rex",
  "Skid Mark",
  "Lana Lightning",
  "Bolt",
  "Piston Pete",
  "Vroom Vera",
  "Gear Gus",
];

export function getCar(id: string): CarSpec {
  return CARS.find((c) => c.id === id) ?? CARS[0];
}
