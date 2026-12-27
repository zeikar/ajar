import { boxAt, OPENING, SEAM } from './door';
import type { Box, Doorway, Stuff, Throw, World } from './world';
import { box, EARTH, LAP, shaken } from './world';

export const neonDoorway: Doorway = { at: [0, 0, 0], yaw: Math.PI / 2 };

const HOLE = OPENING.width / 2 + 0.05;
/** Half the width of a road, and of the line of light on its edges. */
const [HALF, LINE] = [3, 0.12];
const THICK = 0.4;
/** Where every tower's foot is. The haze hides it. */
const FOOT = -60;

/** A part of the ground from above: x0, z0, x1, z1. */
type Area = readonly [number, number, number, number];
interface Inlay {
  of: Stuff;
  area: Area;
  throws?: Throw;
}

/** A floor with other stuff let into it, all level, so that nothing on it is a step. */
function floor([x0, z0, x1, z1]: Area, y: number, inlays: readonly Inlay[]): Box[] {
  const cuts = (from: number, to: number, i: 0 | 1): number[] =>
    [...new Set([from, to, ...inlays.flatMap(({ area }) => [area[i], area[i + 2]!])])].filter((c) => c >= from && c <= to).sort((a, b) => a - b);
  const [xs, zs] = [cuts(x0, x1, 0), cuts(z0, z1, 1)];
  return xs.slice(1).flatMap((right, i) =>
    zs.slice(1).map((back, j): Box => {
      const [left, front] = [xs[i]!, zs[j]!];
      const [x, z] = [(left + right) / 2, (front + back) / 2];
      const over = inlays.find(({ area }) => area[0] < x && area[2] > x && area[1] < z && area[3] > z);
      const part = box(over?.of ?? 'glass', [left, y - THICK, front], [right, y, back]);
      return over?.throws ? { ...part, throws: over.throws } : part;
    }),
  );
}

/** Light along the edges. */
function edges([x0, z0, x1, z1]: Area): Inlay[] {
  const sides: Area[] = [[x1 - LINE, z0, x1, z1], [x0, z0, x1, z0 + LINE], [x0, z1 - LINE, x1, z1], [x0, z0, x0 + LINE, z1]];
  return sides.map((area) => ({ of: 'neon', area }));
}

/** Seen along a road that runs along that axis: from here to there along it, and its middle across. */
const along = (axis: 0 | 2, from: number, to: number, middle: number, half: number): Area =>
  axis === 0 ? [from, middle - half, to, middle + half] : [middle - half, from, middle + half, to];

interface Road {
  axis: 0 | 2;
  from: number;
  to: number;
  middle: number;
  y: number;
  /** Where they stand along it. The arches stand clear of the road and of where the pads throw people, so nobody runs or flies into one. */
  arches?: readonly number[];
  /** Plates that make you faster. */
  dashes?: readonly number[];
  /** Plates right across that throw you over to the next road. */
  leaps?: readonly { at: number; ahead: number; up: number }[];
}

const road = ({ axis, from, to, middle, y, arches = [], dashes = [], leaps = [] }: Road): Box[] => [
  ...floor(along(axis, from, to, middle, HALF), y, [
    ...dashes.map((at): Inlay => ({ of: 'pad', area: along(axis, at, at + 3, middle, 1.3), throws: { axis, ahead: 27 } })),
    ...leaps.map(({ at, ahead, up }): Inlay => ({ of: 'pad', area: along(axis, at, at + 4, middle, HALF - LINE), throws: { axis, ahead, up } })),
    ...edges(along(axis, from, to, middle, HALF)),
  ]),
  ...arches.flatMap((at) => arch(axis, at, middle, y)),
];

function arch(axis: 0 | 2, at: number, middle: number, y: number): Box[] {
  const [inside, outside, top, thick] = [3.65, 3.9, 5.6, 0.25];
  const part = (a: number, b: number, from: number, to: number): Box =>
    axis === 0 ? box('neon', [at, from, middle + a], [at + thick, to, middle + b]) : box('neon', [middle + a, from, at], [middle + b, to, at + thick]);
  return [
    part(-outside, -inside, y - THICK, y + top),
    part(inside, outside, y - THICK, y + top),
    part(-inside, inside, y + top - thick, y + top),
    // What holds it to the road, level with it, because there is room to stand on it.
    part(-inside, -HALF, y - THICK, y),
    part(HALF, inside, y - THICK, y),
  ];
}

/** A tower with a floor on its roof to run on. */
const roof = (area: Area, y: number, inlays: readonly Inlay[] = []): Box[] => [
  ...floor(area, y, [...inlays, ...edges(area)]),
  box('tower', [area[0] + 0.3, FOOT, area[1] + 0.3], [area[2] - 0.3, y - THICK, area[3] - 0.3]),
];

/** Long enough to come to a stop on, for whoever comes home at full speed. */
const START: Area = [-SEAM, -18, 16, 8];
const EAST: Area = [146, -12, 200, 12];
const SOUTH: Area = [160, 72, 200, 104];
const WEST: Area = [-16, 72, 22, 104];
/** Two levels, so that there is something to be thrown up to and to drop from. */
const UP = 4;

/**
 * The way round: out from the door along x, over to the first roof, along z to the second, back along -x to the third,
 * and home along -z. Every gap can be crossed both ways, by who is fast enough or by a pad.
 */
const ways: Box[] = [
  // None along the wall, where the door is.
  ...floor(START, 0, edges(START).slice(0, 3)),
  box('tower', [0.3, FOOT, -17.7], [15.7, -THICK, 7.7]),
  ...road({ axis: 0, from: 16, to: 70, middle: 0, y: 0, arches: [19, 36, 58], dashes: [26, 47] }),
  ...road({ axis: 0, from: 77, to: 124, middle: 0, y: 0, arches: [92, 106], dashes: [99], leaps: [{ at: 118, ahead: 24, up: 11 }] }),
  ...roof(EAST, UP, [{ of: 'pad', area: [147, -3, 151, 3], throws: { axis: 0, ahead: -24, up: 6 } }]),
  ...road({ axis: 2, from: 12, to: 65, middle: 180, y: UP, arches: [15, 34, 54], dashes: [24, 44] }),
  ...roof(SOUTH, UP),
  ...road({ axis: 0, from: 110, to: 160, middle: 88, y: UP, arches: [156, 140], dashes: [144, 125] }),
  ...road({ axis: 0, from: 28, to: 100, middle: 88, y: 0, arches: [88, 62, 36], dashes: [70, 48], leaps: [{ at: 95, ahead: 24, up: 11 }] }),
  ...roof(WEST, 0),
  ...road({ axis: 2, from: 14, to: 64, middle: 8, y: 0, arches: [60, 40, 20], dashes: [49, 30] }),
];

/**
 * Towers right behind the roofs at the corners, higher than anyone gets. A jump at full speed is longer than a roof, so
 * they stop whoever comes flying in. The first road ends without one, to leave the view open.
 */
const stops: Box[] = ([
  [0.3, -21, 16, -18],
  [146, -15, 200, -12],
  [200, 72, 203, 104],
  [160, 104, 200, 107],
  [-16, 104, 22, 107],
  [-19, 72, -16, 104],
] as Area[]).map(([x0, z0, x1, z1]) => box('tower', [x0, FOOT, z0], [x1, 22, z1]));

/** Where nothing else may stand: the ways, the gaps between them, and a little to either side. */
const clear: Area[] = [
  [-16, -21, 18, 11],
  [0, -5, 200, 5],
  [143, -15, 203, 15],
  [175, 0, 185, 90],
  [157, 69, 203, 107],
  [0, 83, 180, 93],
  [-19, 69, 25, 107],
  [3, 0, 13, 90],
];

/** The city that the ways go through, close enough to rush past. One lot after the other, each as wide as the ways leave it. */
function towers(): Box[] {
  const [LOT, STREET, NARROWEST] = [17, 2.5, 5];
  const all: Box[] = [];
  for (let x = -60; x < 250; x += LOT) {
    for (let z = -60; z < 150; z += LOT) {
      let lot: Area | null = [x, z, x + LOT - STREET, z + LOT - STREET];
      for (const [x0, z0, x1, z1] of clear) {
        if (!lot || lot[0] >= x1 || lot[2] <= x0 || lot[1] >= z1 || lot[3] <= z0) continue;
        const [a, b, c, d]: Area = lot;
        const left = ([[a, b, x0, d], [x1, b, c, d], [a, b, c, z0], [a, z1, c, d]] as Area[]).filter((r) => r[2] - r[0] > NARROWEST && r[3] - r[1] > NARROWEST);
        const size = (r: Area): number => (r[2] - r[0]) * (r[3] - r[1]);
        lot = left.length ? left.reduce((r, s) => (size(s) > size(r) ? s : r)) : null;
      }
      if (!lot) continue;
      const [x0, z0, x1, z1] = lot;
      // The first road leads the eye past its end, so nothing stands in the way there.
      const last = x0 > EAST[2] && z0 < 30 && z1 > -30;
      const high = last ? -12 : -16 + 74 * shaken(x, z, 1) ** 1.5;
      all.push(box('tower', [x0, FOOT, z0], [x1, high, z1]));
      if (last || shaken(x, z, 2) < 0.35) continue;
      const [w, d] = [(x1 - x0) * (0.12 + 0.1 * shaken(x, z, 3)), (z1 - z0) * (0.12 + 0.1 * shaken(x, z, 4))];
      all.push(box('tower', [x0 + w, high, z0 + d], [x1 - w, high + 6 + 16 * shaken(x, z, 5), z1 - d]));
    }
  }
  return all;
}

export const neon: World = {
  name: 'neon',
  gravity: EARTH,
  // 2.5 m up, and over 20 m far at full speed.
  jump: 7,
  run: { from: 6, top: 17, gain: 5 },
  rewind: { below: -24, on: 'tower' },
  doorways: [neonDoorway],
  solids: [
    // The door is at the foot of a tower, hollow behind the opening.
    boxAt(neonDoorway, 'tower', [-9, FOOT, -14], [-HOLE, 38, 0]),
    boxAt(neonDoorway, 'tower', [HOLE, FOOT, -14], [19, 38, 0]),
    boxAt(neonDoorway, 'tower', [-HOLE - LAP, OPENING.height + 0.05, -14], [HOLE + LAP, 38, 0]),
    boxAt(neonDoorway, 'tower', [-HOLE - LAP, FOOT, -14], [HOLE + LAP, OPENING.height + 0.05 + LAP, -1.3]),
    ...ways,
    ...stops,
    ...towers(),
  ],
};
