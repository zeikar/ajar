import { OPENING, SEAM } from './door';
import type { Doorway, World } from './world';
import { box, EARTH, LAP } from './world';

export const hallDoorway: Doorway = { at: [0, 0, -5], yaw: 0 };

const X = 6;
const FRONT = -5;
const BACK = 7;
const TOP = 4.2;
/** The hole in the wall is a little wider than the opening, and the frame covers the rest. */
const HOLE = OPENING.width / 2 + 0.05;

export const hall: World = {
  name: 'hall',
  gravity: EARTH,
  doorways: [hallDoorway],
  solids: [
    // The floor ends where the door is: from there on, it is the other world's.
    box('boards', [-X, -0.3, FRONT - SEAM], [-1, 0, BACK]),
    box('carpet', [-1, -0.3, FRONT - SEAM], [1, 0, BACK]),
    box('boards', [1, -0.3, FRONT - SEAM], [X, 0, BACK]),
    box('plaster', [-X - 0.3, TOP, FRONT - 0.3], [X + 0.3, TOP + 0.3, BACK + 0.3]),
    box('plaster', [-X - 0.3, -0.3, FRONT - 0.3], [-X, TOP, BACK + 0.3]),
    box('plaster', [X, -0.3, FRONT - 0.3], [X + 0.3, TOP, BACK + 0.3]),
    box('plaster', [-X, -0.3, BACK], [X, TOP, BACK + 0.3]),
    box('plaster', [-X, -0.3, FRONT - 0.3], [-HOLE, TOP, FRONT]),
    box('plaster', [HOLE, -0.3, FRONT - 0.3], [X, TOP, FRONT]),
    box('plaster', [-HOLE - LAP, OPENING.height + 0.05, FRONT - 0.3], [HOLE + LAP, TOP, FRONT]),
    // Something to walk past, so that the view moves.
    ...[-3.4, 3.4].flatMap((x) => [-2, 2.5].map((z) => box('plaster', [x - 0.25, 0, z - 0.25], [x + 0.25, TOP, z + 0.25]))),
    // To find out how high and how far you jump here: the first is within reach, the second isn't.
    box('wood', [3.6, 0, -0.4], [5, 0.4, 1]),
    box('wood', [4.4, 0, 3.4], [5.8, 1.3, 4.8]),
  ],
};
