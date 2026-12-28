/** x, y (up), z in metres. */
export type Vec = readonly [number, number, number];

/** What a box is made of. How that looks is up to whoever draws it. */
export type Stuff = 'paving' | 'marble' | 'gold' | 'light' | 'pool' | 'bark' | 'leaves' | 'door' | 'rock' | 'ledge' | 'cliff' | 'glass' | 'neon' | 'pad' | 'tower';

export interface Box {
  min: Vec;
  max: Vec;
  of: Stuff;
  throws?: Throw;
  /** Light and nothing else: it holds nobody up and stops nobody. */
  bare?: true;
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
  name: 'plaza' | 'low' | 'neon';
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
  solids: readonly Box[];
  doorways: readonly Doorway[];
}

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
