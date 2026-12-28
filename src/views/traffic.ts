import * as THREE from 'three';
import type { Vec } from '../sim/world';
import { shaken, turn } from '../sim/world';
import type { Tint } from './houses';
import { MADE, Shell } from './houses';

/** A straight way through the air. Whatever flies on it comes out of nothing at the one end and goes into nothing at the other, where nobody sees it happen. */
export interface Lane {
  from: Vec;
  to: Vec;
  count: number;
  /** In metres a second. */
  speed: number;
}

export const LANES: readonly Lane[] = [
  // Over the bridge, one lane each way.
  { from: [-420, 33, 10], to: [420, 33, -118], count: 9, speed: 17 },
  { from: [420, 39, -124], to: [-420, 39, 4], count: 9, speed: 15 },
  // Across what lies ahead, far off.
  { from: [420, 46, 40], to: [-220, 60, -560], count: 10, speed: 22 },
  { from: [-400, 52, 110], to: [260, 68, -520], count: 10, speed: 20 },
  // Behind the houses on the left, as seen from your place.
  { from: [-96, 38, -420], to: [-96, 32, 420], count: 9, speed: 18 },
  { from: [420, 40, 102], to: [-420, 34, 128], count: 8, speed: 16 },
];

/** The deck of the bridge: where its middle is, how it is turned, and how far it goes each way. The rails end inside of houses. */
export const DECK = { x: 0, y: 14, z: -59, yaw: 0.151, half: 120 };

/** Rings of corners one behind the other, along x, and a colour for each strip between two corners of a ring. */
function loft(to: Shell, core: Vec, yaw: number, rings: readonly Ring[], profile: readonly (readonly [z: number, y: number])[], strips: (k: number, i: number) => Tint): void {
  const at = (i: number, k: number): { p: Vec; n: Vec } => {
    const { x, wide, high, up } = rings[i]!;
    const [z, y] = profile[k % profile.length]!;
    const before = rings[Math.max(0, i - 1)]!, after = rings[Math.min(rings.length - 1, i + 1)]!;
    const n: Vec = [-(after.wide - before.wide) / Math.max(0.05, after.x - before.x), y / high, z / wide];
    const far = Math.hypot(...n) || 1;
    const p = turn([x, up + y * high, z * wide], yaw);
    return { p: [core[0] + p[0], core[1] + p[1], core[2] + p[2]], n: turn([n[0] / far, n[1] / far, n[2] / far], yaw) };
  };
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let k = 0; k < profile.length; k++) {
      const tint = strips(k, i);
      const [a, b, c, d] = [at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1)].map(({ p, n }) => to.corner(p, n, tint, 1, 0, 0, 0, 0, MADE.paint, 0, 0));
      to.triangle(a!, b!, c!);
      to.triangle(a!, c!, d!);
    }
  }
}

const WHITE: Tint = [0.86, 0.84, 0.80];
const DARK: Tint = [0.03, 0.045, 0.06];
const GOLD: Tint = [0.85, 0.52, 0.22];

type Ring = { x: number; wide: number; high: number; up: number };
const rings = (up: number, of: readonly (readonly [x: number, wide: number, high: number])[]): readonly Ring[] => of.map(([x, wide, high]) => ({ x, wide, high, up }));

/** A cabin with glass all round, on two runners. */
function car(to: Shell, core: Vec, yaw: number, seed: number): void {
  const body = [WHITE, WHITE, [0.56, 0.60, 0.64], [0.75, 0.30, 0.16], [0.86, 0.66, 0.36]][Math.floor(shaken(seed) * 5)] as Tint;
  const profile = [[1, -0.35], [1, 0.12], [0.84, 0.72], [0.55, 0.95], [-0.55, 0.95], [-0.84, 0.72], [-1, 0.12], [-1, -0.35], [-0.7, -0.6], [0.7, -0.6]] as const;
  const cabin = rings(0, [[-2.4, 0.05, 0.4], [-2.35, 0.85, 0.8], [-2, 1, 1], [-0.9, 1.05, 1.15], [0.6, 1.05, 1.12], [1.6, 1, 0.85], [2.3, 0.85, 0.62], [2.4, 0.05, 0.3]]).map((ring) => ({ ...ring, up: 0.35 * (ring.high - 1) }));
  loft(to, core, yaw, cabin, profile, (k, i) => (k === 1 || k === 5 ? (i > 0 && i < 6 ? DARK : body) : k === 3 ? (i > 3 ? DARK : body) : k > 6 ? [0.16, 0.17, 0.19] : body));
  const round = Array.from({ length: 6 }, (_, i) => [Math.cos((i / 6) * 2 * Math.PI), Math.sin((i / 6) * 2 * Math.PI)] as const);
  for (const s of [-1, 1]) {
    const [dx, , dz] = turn([0, 0, s * 1.12], yaw);
    loft(to, [core[0] + dx, core[1] - 0.66, core[2] + dz], yaw, rings(0, [[-2.2, 0.03, 0.03], [-1.7, 0.26, 0.2], [1.7, 0.26, 0.2], [2.3, 0.03, 0.03]]), round, (k) => (k === 4 ? GOLD : [0.30, 0.31, 0.33]));
  }
}

function tram(to: Shell, core: Vec, yaw: number): void {
  const PARTS = 3, LONG = 11.4;
  // Corners by hand, so that the windows are one straight band.
  const profile = [[1, -0.8], [1, -0.15], [0.97, 0.55], [0.7, 0.95], [-0.7, 0.95], [-0.97, 0.55], [-1, -0.15], [-1, -0.8], [-0.8, -1], [0.8, -1]] as const;
  for (let part = 0; part < PARTS; part++) {
    const from = (part - PARTS / 2) * LONG + 0.2, till = from + LONG - 0.4;
    const nose = (x: number, wide: number, high: number): Ring => ({ x, wide: 1.25 * wide, high: 1.5 * high, up: -1.5 * (1 - high) });
    const back = part === 0 ? [nose(from, 0.02, 0.3), nose(from + 0.05, 0.72, 0.55), nose(from + 1, 0.92, 0.85), nose(from + 2.4, 1, 1)] : [nose(from, 0.02, 0.9), nose(from + 0.01, 1, 1)];
    const front = part === PARTS - 1 ? [nose(till - 2.4, 1, 1), nose(till - 1, 0.92, 0.85), nose(till - 0.05, 0.72, 0.55), nose(till, 0.02, 0.3)] : [nose(till - 0.01, 1, 1), nose(till, 0.02, 0.9)];
    // Doors and posts between the windows.
    const first = back.at(-1)!.x, last = front[0]!.x, windows = 4;
    const middle = Array.from({ length: windows }, (_, i) => [0.06, 0.94].map((t) => nose(first + ((i + t) / windows) * (last - first), 1, 1))).flat();
    loft(to, core, yaw, [...back, ...middle, ...front], profile, (k, i) => {
      const window = i >= back.length && i < back.length + middle.length && (i - back.length) % 2 === 0;
      const nosed = (part === 0 && i < back.length) || (part === PARTS - 1 && i >= back.length + middle.length - 1);
      if (k === 1 || k === 5) return window || nosed ? DARK : WHITE;
      return k === 0 || k === 6 ? (part === 1 ? WHITE : [0.80, 0.78, 0.74]) : k === 2 || k === 4 ? GOLD : k > 6 ? [0.1, 0.1, 0.11] : WHITE;
    });
  }
}

/** Everything that moves in the city. Each corner knows the middle of what it is part of, the way that it goes, and when. */
export function traffic(): THREE.BufferGeometry {
  const shell = new Shell();
  const [cores, ways, whens]: [number[], number[], number[]] = [[], [], []];
  const send = (from: Vec, to: Vec, speed: number, offset: number, draw: (core: Vec, yaw: number) => void): void => {
    const way: Vec = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    draw(from, Math.atan2(-way[2], way[0]));
    while (cores.length < shell.size * 3) {
      cores.push(...from);
      ways.push(...way);
      whens.push(offset, speed / Math.hypot(...way));
    }
  };
  for (const [n, { from, to, count, speed }] of LANES.entries()) {
    for (let i = 0; i < count; i++) {
      // Not in step, but never one in the other.
      const offset = (i + 0.7 * shaken(n, i)) / count;
      send(from, to, speed, offset, (core, yaw) => car(shell, core, yaw, n * 100 + i));
    }
  }
  const { x, y, z, yaw, half } = DECK;
  for (const [side, offset] of [[-1, 0.47], [1, 0.1]] as const) {
    const [a, b] = [-side, side].map((end) => {
      const [dx, , dz] = turn([end * (half + 34), 0, side * 1.75], yaw);
      return [x + dx, y + 2.15, z + dz] as Vec;
    });
    send(a!, b!, 9, offset, (core, along) => tram(shell, core, along));
  }
  const geometry = shell.geometry(false);
  geometry.setAttribute('core', new THREE.Float32BufferAttribute(cores, 3));
  geometry.setAttribute('way', new THREE.Float32BufferAttribute(ways, 3));
  geometry.setAttribute('when', new THREE.Float32BufferAttribute(whens, 2));
  return geometry;
}
