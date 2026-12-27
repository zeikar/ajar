/** x, y (up), z in metres. */
export type Vec = readonly [number, number, number];

/** What a box is made of. How that looks is up to whoever draws it. */
export type Stuff = 'paving' | 'marble' | 'gold' | 'light' | 'pool' | 'bark' | 'leaves' | 'door' | 'rock' | 'ledge' | 'cliff';

export interface Box {
  min: Vec;
  max: Vec;
  of: Stuff;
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
  name: 'plaza' | 'low';
  /** Metres per second squared. */
  gravity: number;
  solids: readonly Box[];
  doorways: readonly Doorway[];
}

/** How far boxes side by side reach into each other, so that no light gets through between them. */
export const LAP = 0.05;

/** Gravity as you know it, in metres per second squared. */
export const EARTH = 9.81;

export const box = (of: Stuff, min: Vec, max: Vec): Box => ({ of, min, max });

/** Turns a vector about the upright axis, the way a yaw does. */
export function turn([x, y, z]: Vec, yaw: number): Vec {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [x * c + z * s, y, z * c - x * s];
}

export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
