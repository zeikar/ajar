import { boxAt, OPENING, SEAM } from './door';
import type { Box, Doorway, Stuff, Throw, World } from './world';
import { box, EARTH, LAP, shaken } from './world';

export const neonDoorway: Doorway = { at: [0, 0, 0], yaw: Math.PI / 2 };

const HOLE = OPENING.width / 2 + 0.05;
/** Half the width of the road. */
const HALF = 4;
/** The lines of light along its sides are rails: whoever drifts against one slides along it and loses no speed. */
const RAIL = { wide: 0.16, high: 0.35 };
const THICK = 0.4;
/** Where every tower's foot is. The haze hides it. */
const FOOT = -60;

/** From further off than that nothing in this world is seen but at most a faint outline against the sky. The haze sees to it. */
export const SIGHT = 640;
/**
 * The road never ends: whoever gets to the end of the round is back at its beginning, where everything within sight,
 * ahead and behind, is the same. It begins in a gap, so that no pattern on a floor has to go on across it.
 */
const ROUND = { from: SIGHT, length: 1530 };
const END = ROUND.from + ROUND.length + SIGHT;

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

interface Road {
  from: number;
  to: number;
  /** How high it is. */
  y?: number;
  /** Where they stand along it. Nobody bumps into one: with a sail there is no telling where they fly. */
  arches?: readonly number[];
  /** Plates that make you faster. */
  dashes?: readonly number[];
  /** Plates right across, at an end, that throw you over to the next road. */
  leaps?: readonly { at: number; ahead: number; up: number }[];
  /** Whether it is the roof of a tower. */
  roof?: boolean;
}

function road({ from, to, y = 0, arches = [], dashes = [], leaps = [], roof }: Road): Box[] {
  const inside = HALF - RAIL.wide;
  const rail = (z: number): Box => box('neon', [Math.max(0, from), y - THICK, z - RAIL.wide / 2], [to, y + RAIL.high, z + RAIL.wide / 2]);
  return [
    ...floor([from, -HALF, to, HALF], y, [
      ...dashes.map((at): Inlay => ({ of: 'pad', area: [at, -2, at + 5, 2], throws: { axis: 0, ahead: 60 } })),
      ...leaps.map(({ at, ahead, up }): Inlay => ({ of: 'pad', area: [at, -inside, at + 4, inside], throws: { axis: 0, ahead, up } })),
      // A line across where it ends. None where the door is.
      ...[from, to - RAIL.wide].filter((at) => at > 0).map((at): Inlay => ({ of: 'neon', area: [at, -HALF, at + RAIL.wide, HALF] })),
    ]),
    rail(-HALF - RAIL.wide / 2),
    rail(HALF + RAIL.wide / 2),
    ...arches.flatMap((at) => arch(at, y)),
    ...(roof ? [box('tower', [from + 0.3, FOOT, -HALF - 4], [to - 0.3, y - THICK, HALF + 4])] : []),
  ];
}

function arch(at: number, y: number): Box[] {
  const [inside, outside, top, thick] = [HALF + 0.65, HALF + 0.95, 7, 0.3];
  const part = (z0: number, z1: number, from: number, to: number): Box => ({ ...box('neon', [at, y + from, z0], [at + thick, y + to, z1]), bare: true });
  return [
    part(-outside, -inside, -THICK, top),
    part(inside, outside, -THICK, top),
    part(-inside, inside, top - thick, top),
    // What holds it to the road.
    part(-inside, -HALF - RAIL.wide, -THICK, 0),
    part(HALF + RAIL.wide, inside, -THICK, 0),
  ];
}

/** The long road that you come out onto, and that every round ends with. */
const long = { arches: [60, 120, 180, 240, 300], dashes: [90, 210] };
const next: Road = { from: 369, to: 623, arches: [420, 480, 540], dashes: [450, 570] };
const later = (r: Road, by: number): Road => ({
  ...r,
  from: r.from + by,
  to: r.to + by,
  arches: (r.arches ?? []).map((x) => x + by),
  dashes: (r.dashes ?? []).map((x) => x + by),
  leaps: (r.leaps ?? []).map((l) => ({ ...l, at: l.at + by })),
});

/** One round. Every gap can be crossed both ways: at a run, or by a pad where it is too wide or goes up. */
const round: Road[] = [
  { from: 649, to: 760, arches: [672], leaps: [{ at: 755, ahead: 50, up: 15 }] },
  { from: 845, to: 1036, y: 6, arches: [905], dashes: [955], leaps: [{ at: 846, ahead: -50, up: 12 }] },
  { from: 1060, to: 1200, arches: [1150], dashes: [1170], leaps: [{ at: 1061, ahead: -50, up: 15 }] },
  { from: 1226, to: 1310, dashes: [1240], leaps: [{ at: 1305, ahead: 50, up: 12 }] },
  { from: 1385, to: 1450, roof: true, leaps: [{ at: 1386, ahead: -50, up: 12 }, { at: 1445, ahead: 50, up: 12 }] },
  { ...later({ from: 0, to: 345, ...long }, ROUND.length), leaps: [{ at: ROUND.length + 1, ahead: -50, up: 12 }] },
  later(next, ROUND.length),
];

const ways: Box[] = [
  { from: -SEAM, to: 345, ...long },
  next,
  ...round,
  ...round.map((r) => later(r, ROUND.length)).filter((r) => r.from < END),
].flatMap(road);

/** One tower and what stands on its roof. The same numbers make the same tower. */
export function tower([x0, z0, x1, z1]: Area, high: number, ...by: number[]): Box[] {
  const all = [box('tower', [x0, FOOT, z0], [x1, high, z1])];
  if (shaken(...by, 2) > 0.35) {
    const [w, d] = [(x1 - x0) * (0.12 + 0.1 * shaken(...by, 3)), (z1 - z0) * (0.12 + 0.1 * shaken(...by, 4))];
    all.push(box('tower', [x0 + w, high, z0 + d], [x1 - w, high + 6 + 16 * shaken(...by, 5), z1 - d]));
  }
  return all;
}

/**
 * The lots along the road, from behind the door to as far as anyone sees: where each begins and which one of the round
 * it is. The round begins between two of them.
 */
export function lots(): { x: number; n: number }[] {
  const LOT = 17;
  const count = ROUND.length / LOT;
  const all: { x: number; n: number }[] = [];
  for (let i = -Math.ceil((ROUND.from + 200) / LOT); ROUND.from + i * LOT < END; i++) all.push({ x: ROUND.from + 1 + i * LOT, n: ((i % count) + count) % count });
  return all;
}

/** How far from the middle of the road there is anything to bump into, in metres. */
const BESIDE = 25;

/** The city that the road goes through, close enough to rush past. What stands behind these is only in the picture. */
const towers: Box[] = lots().flatMap(({ x, n }) =>
  [-1, 1].flatMap((side) => {
    // Clear of the block with the door.
    const near = x < 0 ? 13 : 9 + 5 * shaken(n, side, 6);
    const [z0, z1] = [side * near, side * BESIDE].sort((a, b) => a - b) as [number, number];
    return tower([x, z0, x + 14.5, z1], -16 + 60 * shaken(n, side, 1) ** 1.6, n, side);
  }),
);

export const neon: World = {
  name: 'neon',
  gravity: EARTH,
  // 2.5 m up, and more than 50 m far at full speed.
  jump: 7,
  run: { from: 8, top: 40, gain: 7 },
  // Along the road, away from the door, and faster than anybody runs.
  wind: [55, 0, 0],
  // A metre short of that, so that whoever looks on from behind them isn't among the towers further out either.
  rewind: { below: -24, on: 'tower', within: [-Infinity, 1 - BESIDE, Infinity, BESIDE - 1] },
  forever: ROUND,
  doorways: [neonDoorway],
  solids: [
    // The door is at the foot of a tower, hollow behind the opening.
    boxAt(neonDoorway, 'tower', [-12, FOOT, -14], [-HOLE, 38, 0]),
    boxAt(neonDoorway, 'tower', [HOLE, FOOT, -14], [12, 38, 0]),
    boxAt(neonDoorway, 'tower', [-HOLE - LAP, OPENING.height + 0.05, -14], [HOLE + LAP, 38, 0]),
    boxAt(neonDoorway, 'tower', [-HOLE - LAP, FOOT, -14], [HOLE + LAP, OPENING.height + 0.05 + LAP, -1.3]),
    ...ways,
    ...towers,
  ],
};
