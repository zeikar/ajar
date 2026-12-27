import { OPENING, SEAM } from './door';
import type { Box, Doorway, Stuff, World } from './world';
import { box, EARTH, LAP } from './world';

export const plazaDoorway: Doorway = { at: [0, 0, 0], yaw: 0 };

/** The edges of the terrace. The door stands nearer to the back, with nothing but sky behind it. */
const [X, BACK, FRONT] = [16, -13, 21];
/** Half the width of the strip of floor that leads through the opening. The posts stand on its edges. */
const STRIP = 1;
/** Half the width of the line of light that leads to the door, and where it starts. */
const LINE = { half: 0.04, from: 15 };
/** The hole in the slab is a little wider than the opening, and the frame covers the rest. */
const HOLE = OPENING.width / 2 + 0.05;
/** The slab that the door stands in, on its own, with no wall to either side. */
const SLAB = { half: 1.75, top: 4, deep: 1 };
/** The pools, one on either side of the way. The floor of a pool is no lower than a jump, so whoever wades in can get out. */
const POOL = { near: 4.2, far: 8.6, back: 2.5, front: 13, floor: -0.3, rim: 0.1 };
/** Higher than a jump from anything there is to stand on. */
const PARAPET = 1.15;

const floor = (of: Stuff, x0: number, z0: number, x1: number, z1: number): Box => box(of, [x0, -0.4, z0], [x1, 0, z1]);

/** The same on the left and on the right. */
const both = (boxes: Box[]): Box[] =>
  boxes.flatMap((b) => [b, box(b.of, [-b.max[0], b.min[1], b.min[2]], [-b.min[0], b.max[1], b.max[2]])]);

/** Wide enough to hold a tree, and too high to jump onto. */
function tree(x: number, z: number): Box[] {
  return [
    box('marble', [x - 0.9, 0, z - 0.9], [x + 0.9, 0.6, z + 0.9]),
    box('bark', [x - 0.14, 0.6, z - 0.14], [x + 0.14, 3.2, z + 0.14]),
    box('leaves', [x - 1.5, 2.7, z - 1.5], [x + 1.5, 4.8, z + 1.5]),
  ];
}

export const plaza: World = {
  name: 'plaza',
  gravity: EARTH,
  doorways: [plazaDoorway],
  solids: [
    // In the opening the floor ends where the door is: from there on, it is the other world's.
    floor('light', -LINE.half, -SEAM, LINE.half, LINE.from),
    floor('paving', -LINE.half, LINE.from, LINE.half, FRONT),
    floor('paving', -STRIP, BACK, STRIP, -SLAB.deep + LAP),
    ...both([
      floor('paving', LINE.half, -SEAM, STRIP, FRONT),
      floor('paving', STRIP, BACK, POOL.near, FRONT),
      floor('paving', POOL.near, BACK, POOL.far, POOL.back),
      floor('paving', POOL.near, POOL.front, POOL.far, FRONT),
      floor('paving', POOL.far, BACK, X, FRONT),
      floor('gold', POOL.near, POOL.back, POOL.near + POOL.rim, POOL.front),
      floor('gold', POOL.far - POOL.rim, POOL.back, POOL.far, POOL.front),
      floor('gold', POOL.near + POOL.rim, POOL.back, POOL.far - POOL.rim, POOL.back + POOL.rim),
      floor('gold', POOL.near + POOL.rim, POOL.front - POOL.rim, POOL.far - POOL.rim, POOL.front),
      box('pool', [POOL.near + POOL.rim, -0.4, POOL.back + POOL.rim], [POOL.far - POOL.rim, POOL.floor, POOL.front - POOL.rim]),
      // The slab, hollow behind the opening.
      box('marble', [HOLE, 0, -SLAB.deep], [SLAB.half, SLAB.top, 0]),
      ...[-7, 1, 7.75, 14.5].flatMap((z) => tree(12.2, z)),
      // To sit on, and to find out how high you jump here.
      box('marble', [2.9, 0, 5.5], [3.5, 0.42, 9.5]),
      box('marble', [X, -0.4, BACK - 0.4], [X + 0.4, PARAPET, FRONT + 0.4]),
    ]),
    box('marble', [-HOLE - LAP, OPENING.height + 0.05, -SLAB.deep], [HOLE + LAP, SLAB.top, 0]),
    box('marble', [-HOLE - LAP, 0, -SLAB.deep], [HOLE + LAP, OPENING.height + 0.05 + LAP, -SLAB.deep + 0.2]),
    box('marble', [-X, -0.4, BACK - 0.4], [X, PARAPET, BACK]),
    box('marble', [-X, -0.4, FRONT], [X, PARAPET, FRONT + 0.4]),
  ],
};
