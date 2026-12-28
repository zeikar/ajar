import { gapBehind, SEAM, wallRound } from './door';
import type { Area, Box, Doorway, Stuff, World } from './world';
import { box, EARTH, without } from './world';

/** How far the first two doors stand from the middle, one on either side, and the one to your own place further to the right. */
const APART = 3;
export const leftDoorway: Doorway = { at: [-APART, 0, 0], yaw: 0 };
export const rightDoorway: Doorway = { at: [APART, 0, 0], yaw: 0 };
export const homewardDoorway: Doorway = { at: [8.2, 0, 0], yaw: 0 };
const doorways = [leftDoorway, rightDoorway, homewardDoorway];

/** The edges of the terrace. The doors stand nearer to the back, with nothing but sky behind them. */
const [X, BACK, FRONT] = [16, -13, 21];
/** The slab that a door stands in, on its own, with no wall to either side. */
const SLAB = { half: 1.75, top: 4, deep: 1, hollow: 0.8 };
/** Half the width of the lines of light that lead to the doors. */
const LINE = 0.04;
/** Seen from above. The one to your own place comes from the way to the others. */
const lines: readonly Area[] = [
  ...[-APART, APART].map((x): Area => [x - LINE, -SEAM, x + LINE, 15]),
  [homewardDoorway.at[0] - LINE, -SEAM, homewardDoorway.at[0] + LINE, 2],
  [APART + 1, 2, homewardDoorway.at[0] + LINE, 2 + 2 * LINE],
];
/** The pools, one on either side of the ways. The floor of a pool is no lower than a jump, so whoever wades in can get out. */
const POOL = { near: 4.6, far: 8.6, back: 3.5, front: 13, floor: -0.3, rim: 0.1 };
const pools: readonly Area[] = [[POOL.near, POOL.back, POOL.far, POOL.front], [-POOL.far, POOL.back, -POOL.near, POOL.front]];
/** Higher than a jump from anything there is to stand on. */
const PARAPET = 1.15;

const floor = (of: Stuff, [x0, z0, x1, z1]: Area): Box => box(of, [x0, -0.4, z0], [x1, 0, z1]);

/** The same on the left and on the right. */
const both = (boxes: Box[]): Box[] =>
  boxes.flatMap((b) => [b, box(b.of, [-b.max[0], b.min[1], b.min[2]], [-b.min[0], b.max[1], b.max[2]])]);

/** Wide enough to hold a tree, and too high to jump onto. */
export function tree(x: number, z: number, y = 0): Box[] {
  return [
    box('marble', [x - 0.9, y, z - 0.9], [x + 0.9, y + 0.6, z + 0.9]),
    box('bark', [x - 0.14, y + 0.6, z - 0.14], [x + 0.14, y + 3.2, z + 0.14]),
    box('leaves', [x - 2, y + 2.6, z - 2], [x + 2, y + 5, z + 2]),
  ];
}

export const plaza: World = {
  name: 'plaza',
  gravity: EARTH,
  // Nobody jumps over the parapet from here, but whoever comes out of another world may bring the speed for it.
  // The nearest houses begin where `within` ends, and with a sail there is no telling how far somebody gets.
  rewind: { below: -12, within: [-26, -30, 26, 41] },
  doorways,
  solids: [
    ...doorways.flatMap((d) => wallRound(d, 'marble', [-SLAB.half, 0, -SLAB.deep], [SLAB.half, SLAB.top, 0], SLAB.hollow)),
    ...without([-X, BACK, X, FRONT], [...doorways.map((d) => gapBehind(d, SLAB.hollow)), ...lines, ...pools]).map((a) => floor('paving', a)),
    ...lines.map((a) => floor('light', a)),
    ...pools.flatMap(([x0, z0, x1, z1]) => {
      const inside: Area = [x0 + POOL.rim, z0 + POOL.rim, x1 - POOL.rim, z1 - POOL.rim];
      return [...without([x0, z0, x1, z1], [inside]).map((a) => floor('gold', a)), box('pool', [inside[0], -0.4, inside[1]], [inside[2], POOL.floor, inside[3]])];
    }),
    ...both([
      ...[-7, 1, 7.75, 14.5].flatMap((z) => tree(12.2, z)),
      // To sit on, and to find out how high you jump here.
      box('marble', [9.2, 0, 5.5], [9.8, 0.42, 9.5]),
      box('marble', [X, -0.4, BACK - 0.4], [X + 0.4, PARAPET, FRONT + 0.4]),
    ]),
    box('marble', [-X, -0.4, BACK - 0.4], [X, PARAPET, BACK]),
    box('marble', [-X, -0.4, FRONT], [X, PARAPET, FRONT + 0.4]),
    // What it stands on, narrower the further down, so that nobody can land there.
    ...([[2.5, -0.4, -1.8], [6, -1.8, -4.5], [9.5, -4.5, -70]] as const).map(([less, top, foot]) => box('marble', [less - X, foot, BACK + less], [X - less, top, FRONT - less])),
  ],
};
