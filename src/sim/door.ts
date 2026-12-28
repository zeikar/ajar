import type { Area, Box, Doorway, Stuff, Vec, World } from './world';
import { add, boxAt, LAP, minus, turn } from './world';

/**
 * The hole you walk through. It is higher than anybody jumps from its sill, in any world, or a jump towards
 * the door would end on top of the leaf or the frame instead of behind it.
 */
export const OPENING = { width: 1.5, height: 2.9 };
/** How far the frame stands out into the world on either side, and how wide its posts are. */
export const FRAME = { depth: 0.12, width: 0.16 };
/** Metres that floors and frames go on past the sill, so that no gap shows where two worlds meet. */
export const SEAM = 0.03;
export const LEAF = { thickness: 0.05, ajar: 1, open: Math.PI / 2 };
/** Metres from the door at which the leaf starts to swing, and at which it stands wide open. */
const SWING = { from: 5, to: 2.2 };

/** One door is a doorway in each of two worlds. The leaf hangs in `inner`, so it swings away from whoever comes from `outer`. */
export interface Door {
  outer: Doorway;
  inner: Doorway;
}

/** A door as seen from one of its sides. */
export interface Passage {
  door: Door;
  here: Doorway;
  there: Doorway;
  /** The world on the other side. */
  world: World;
}

export interface Pose {
  world: World;
  at: Vec;
  /** At 0 it looks towards -z. */
  yaw: number;
  pitch: number;
}

/** A point as the doorway sees it: +x to the right of whoever faces it, +y up from the sill, +z out into the world. */
export const seenFrom = (doorway: Doorway, point: Vec): Vec => turn(minus(point, doorway.at), -doorway.yaw);
export const placedAt = (doorway: Doorway, point: Vec): Vec => add(turn(point, doorway.yaw), doorway.at);

/** Going in at the front of one doorway is coming out at the front of the other, so half a turn is added. */
export const turned = ({ here, there }: Passage): number => there.yaw - here.yaw + Math.PI;

export const carryVelocity = (through: Passage, v: Vec): Vec => turn(v, turned(through));
export function carry(through: Passage, { at, yaw, pitch }: Pose): Pose {
  return {
    world: through.world,
    at: add(turn(minus(at, through.here.at), turned(through)), through.there.at),
    yaw: yaw + turned(through),
    pitch,
  };
}

/** Whether going straight from one point to the other leads in through the opening. */
export function goesThrough(doorway: Doorway, from: Vec, to: Vec): boolean {
  const a = seenFrom(doorway, from);
  const b = seenFrom(doorway, to);
  if (a[2] < 0 || b[2] >= 0) return false;
  const t = a[2] / (a[2] - b[2]);
  const x = a[0] + (b[0] - a[0]) * t;
  const y = a[1] + (b[1] - a[1]) * t;
  return Math.abs(x) <= OPENING.width / 2 && y > -0.01 && y < OPENING.height;
}

/** How far the leaf is open, in radians. It follows from where the body stands, so it is the same seen from both sides. */
export function leafAngle(doorway: Doorway, at: Vec): number {
  const [x, , z] = seenFrom(doorway, at);
  const t = Math.min(1, Math.max(0, (SWING.from - Math.hypot(x, z)) / (SWING.from - SWING.to)));
  return LEAF.ajar + (LEAF.open - LEAF.ajar) * t * t * (3 - 2 * t);
}

/** The hole in a wall is a little wider than the opening, and the frame covers the rest. */
const HOLE = OPENING.width / 2 + 0.05;

/** What a door stands in, from corner to corner as the doorway sees it. It is hollow behind the opening, that deep. */
export function wallRound(doorway: Doorway, of: Stuff, [left, foot, back]: Vec, [right, top, front]: Vec, hollow: number): Box[] {
  const part = (min: Vec, max: Vec): Box => boxAt(doorway, of, min, max);
  return [
    part([left, foot, back], [-HOLE, top, front]),
    part([HOLE, foot, back], [right, top, front]),
    part([-HOLE - LAP, OPENING.height + 0.05, back], [HOLE + LAP, top, front]),
    part([-HOLE - LAP, foot, back], [HOLE + LAP, OPENING.height + 0.05 + LAP, -hollow]),
  ];
}

/** Where there is no floor behind a door that is that hollow, seen from above: from the sill on it is the other world's. */
export function gapBehind(doorway: Doorway, hollow: number): Area {
  const { min, max } = boxAt(doorway, 'paving', [-HOLE - LAP, 0, -hollow - LAP], [HOLE + LAP, 0, -SEAM]);
  return [min[0], min[2], max[0], max[2]];
}

/** Each world has its own half of the frame, in front of the opening. The other half is seen through it. */
export function frame(doorway: Doorway): Box[] {
  const inside = OPENING.width / 2;
  const outside = inside + FRAME.width;
  const top = OPENING.height + FRAME.width;
  return [
    boxAt(doorway, 'gold', [-outside, 0, -SEAM], [-inside, top, FRAME.depth]),
    boxAt(doorway, 'gold', [inside, 0, -SEAM], [outside, top, FRAME.depth]),
    boxAt(doorway, 'gold', [-inside, OPENING.height, -SEAM], [inside, top, FRAME.depth]),
  ];
}

/** The leaf as something to bump into. Whoever is near enough to touch it has it wide open, so it only ever needs to be solid there. */
export const openLeaf = (doorway: Doorway): Box =>
  boxAt(
    doorway,
    'door',
    [-OPENING.width / 2 - LEAF.thickness, 0, FRAME.depth],
    [-OPENING.width / 2, OPENING.height, FRAME.depth + OPENING.width],
  );
