/** x, y (up), z in metres. */
export type Vec = readonly [number, number, number];

/** What a box is made of. How that looks is up to whoever draws it. */
export type Stuff = 'paving' | 'marble' | 'gold' | 'light' | 'pool' | 'bark' | 'leaves' | 'door' | 'rock' | 'ledge' | 'cliff' | 'glass' | 'neon' | 'pad' | 'tower' | 'wood' | 'plaster' | 'pane' | 'block' | 'thing';

export interface Box {
  min: Vec;
  max: Vec;
  of: Stuff;
  throws?: Throw;
  /** Nothing to bump into: light. It holds nobody up and stops nobody. */
  bare?: true;
  /** An upright cylinder that fills it, for whoever bumps into it. */
  round?: true;
}

/**
 * What a pad does to whoever comes over it: off they go along one axis, that fast. Without `up` they stay on the ground,
 * and go on the way they were going. With it they fly, and only those who go the way that `ahead` says: for the
 * others there is nothing to come down on.
 */
export interface Throw {
  axis: 0 | 2;
  ahead: number;
  up?: number;
}

/**
 * Where a door stands in one world: `at` is the middle of the sill, and at a yaw of 0 the way out of it is +z.
 * The yaw is a multiple of a quarter turn, so that everything solid stays square to the axes.
 */
export interface Doorway {
  at: Vec;
  yaw: number;
}

/** A world is its rules and what is solid in it. It knows where its own doors stand, not where they lead. */
export interface World {
  name: 'plaza' | 'low' | 'neon' | 'home';
  /** Metres per second squared. */
  gravity: number;
  /** Metres per second off the ground, where feet push off harder than they do anywhere else. */
  jump?: number;
  /** Where running builds up: the speed of the first steps and the most there is, in metres per second, and how much is gained in a second. */
  run?: { from: number; top: number; gain: number };
  /** Metres per second. Only a sail feels it. */
  wind?: Vec;
  /**
   * Where a fall runs backwards, up to where you were before it: once you are that far down, or have come down on that,
   * or have flown out of `within`, which is x0, z0, x1, z1 from above. Past it there is only what the picture has.
   */
  rewind?: { below: number; on?: Stuff; within: readonly [number, number, number, number] };
  /** Where +x never ends: whoever comes to the end of that stretch is back at its beginning. Everything within sight of the two has to be the same. */
  forever?: { from: number; length: number };
  /** The world that is seen from it, and it from there. Both are told in the same measures, so what is in the one is at the same place in the other. Nobody gets across but through a door. */
  outlook?: World;
  /** What can be picked up in it, and where that is at first. From then on it is wherever it was put. */
  things?: readonly (Thing & Place & { name: string })[];
  /** Whoever is in it may decorate it: everything there is to get for it, the room that has walls to hang it on, from corner to corner, and what its floor and its walls can be done in, with that of the beginning first. */
  yours?: { catalogue: readonly Thing[]; from: Vec; to: Vec; finishes: { floor: readonly string[]; wall: readonly string[] } };
  /** Where your car belongs. */
  parking?: Place;
  solids: readonly Box[];
  doorways: readonly Doorway[];
}

/**
 * Something to pick up. `parts` are told from the middle of its foot, with -z to its back. What is `on` a wall is told
 * from a place on that, with the wall behind it, and what hangs from the ceiling from where it does. What lies on the
 * floor is flat, and nothing to bump into.
 */
export interface Thing {
  readonly kind: string;
  readonly parts: readonly Box[];
  readonly on?: 'wall' | 'ceiling' | 'floor';
}

/** Where something is, as its parts are told. The yaw goes by quarter turns, as everything solid does. */
export type Place = Readonly<Pick<Doorway, 'at' | 'yaw'>>;

/** How far boxes side by side reach into each other, so that no light gets through between them. */
export const LAP = 0.05;

/** Gravity as you know it, in metres per second squared. */
export const EARTH = 9.81;

/** From 0 to 1, by any numbers, the same every time. */
export function shaken(...by: number[]): number {
  let sum = 0;
  for (const n of by) sum = Math.imul(sum ^ Math.round(n * 1000), 0x5bd1e995) ^ (sum >>> 13);
  sum = Math.imul(sum ^ (sum >>> 15), 0x2c1b3c6d);
  return ((sum ^ (sum >>> 14)) >>> 0) / 2 ** 32;
}

export const box = (of: Stuff, min: Vec, max: Vec): Box => ({ of, min, max });

/** Turns a vector about the upright axis, the way a yaw does. */
export function turn([x, y, z]: Vec, yaw: number): Vec {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [x * c + z * s, y, z * c - x * s];
}

export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** A box as told by whatever stands there. */
export function boxAt({ at, yaw }: Place, of: Stuff, min: Vec, max: Vec): Box {
  const a = add(turn(min, yaw), at);
  const b = add(turn(max, yaw), at);
  return box(of, [Math.min(a[0], b[0]), a[1], Math.min(a[2], b[2])], [Math.max(a[0], b[0]), b[1], Math.max(a[2], b[2])]);
}

/** A flat rectangle seen from above: x0, z0, x1, z1. */
export type Area = readonly [number, number, number, number];

/** What is left of an area without the others, in as few pieces as rows of it allow. */
export function without([x0, z0, x1, z1]: Area, holes: readonly Area[]): Area[] {
  const cuts = [...new Set([z0, z1, ...holes.flatMap((h) => [h[1], h[3]])])].filter((z) => z >= z0 && z <= z1).sort((a, b) => a - b);
  return cuts.slice(1).flatMap((to, i) => {
    const from = cuts[i]!;
    const row: Area[] = [];
    let x = x0;
    for (const h of holes.filter((o) => o[1] < to && o[3] > from).sort((a, b) => a[0] - b[0])) {
      if (h[0] > x) row.push([x, from, Math.min(h[0], x1), to]);
      x = Math.max(x, h[2]);
    }
    if (x < x1) row.push([x, from, x1, to]);
    return row;
  });
}

/** At what share of the straight way from one place to the other it meets a box, or null if it doesn't. `clear` is how much larger the box counts as, all round. */
export function entry({ min, max }: Box, a: Vec, b: Vec, clear = 0): number | null {
  let [from, to] = [0, 1];
  for (const i of [0, 1, 2] as const) {
    const long = b[i] - a[i];
    const [low, high] = [min[i] - clear - a[i], max[i] + clear - a[i]];
    if (Math.abs(long) < 1e-9) {
      if (low > 0 || high < 0) return null;
      continue;
    }
    from = Math.max(from, Math.min(low / long, high / long));
    to = Math.min(to, Math.max(low / long, high / long));
  }
  return from < to ? from : null;
}

const clamp = (x: number, low: number, high: number): number => Math.min(high, Math.max(low, x));

/** The way out of a box for an upright cylinder, seen from above: how deep it is in, and which way is out. */
export function overlap({ min, max, round }: Box, x: number, z: number, radius: number): { depth: number; out: [number, number] } | null {
  const middle = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2] as const;
  const more = round ? (max[0] - min[0]) / 2 : 0;
  const dx = x - (round ? middle[0] : clamp(x, min[0], max[0]));
  const dz = z - (round ? middle[1] : clamp(z, min[2], max[2]));
  const far = Math.hypot(dx, dz);
  if (far >= radius + more) return null;
  if (far > 0) return { depth: radius + more - far, out: [dx / far, dz / far] };
  // The middle itself is inside, so the nearest side is the way out.
  const sides: [number, [number, number]][] = [
    [x - min[0], [-1, 0]],
    [max[0] - x, [1, 0]],
    [z - min[2], [0, -1]],
    [max[2] - z, [0, 1]],
  ];
  const [near, out] = sides.reduce((a, c) => (c[0] < a[0] ? c : a));
  return { depth: radius + near, out };
}
