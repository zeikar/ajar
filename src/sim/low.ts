import { boxAt, OPENING, SEAM } from './door';
import type { Box, Doorway, World } from './world';
import { box, EARTH, LAP } from './world';

/** Turned against the plaza's, so that nothing here can count on the two lining up. */
export const lowDoorway: Doorway = { at: [-14, 0, 0], yaw: Math.PI / 2 };

/** The bottom between the islands. Falling costs the climb back, and never a cut. */
const BED = -9;
/** The top of the block of rock round the door. */
const TOP = 3.6;
const HOLE = OPENING.width / 2 + 0.05;

const [WEST, EAST, NORTH, SOUTH] = [-34, 31, -30, 35];

/** The cliffs all round, in blocks of uneven height. */
function cliffs(): Box[] {
  const wide = 5;
  const height = (i: number): number => 6.5 + ((i * 7) % 11) * 0.35;
  const blocks: Box[] = [];
  for (let x = WEST - wide; x < EAST + wide; x += wide) {
    blocks.push(box('cliff', [x, BED, NORTH - wide], [x + wide + LAP, height(blocks.length), NORTH]));
    blocks.push(box('cliff', [x, BED, SOUTH], [x + wide + LAP, height(blocks.length), SOUTH + wide]));
  }
  for (let z = NORTH; z < SOUTH; z += wide) {
    blocks.push(box('cliff', [WEST - wide, BED, z], [WEST, height(blocks.length), z + wide + LAP]));
    blocks.push(box('cliff', [EAST, BED, z], [EAST + wide, height(blocks.length), z + wide + LAP]));
  }
  return blocks;
}

export const low: World = {
  name: 'low',
  gravity: EARTH / 6,
  doorways: [lowDoorway],
  solids: [
    // The door stands in a block of rock, hollow behind the opening.
    boxAt(lowDoorway, 'rock', [-2.2, -0.5, -1.5], [-HOLE, TOP, 0]),
    boxAt(lowDoorway, 'rock', [HOLE, -0.5, -1.5], [2.2, TOP, 0]),
    boxAt(lowDoorway, 'rock', [-HOLE - LAP, OPENING.height + 0.05, -1.5], [HOLE + LAP, TOP, 0]),
    boxAt(lowDoorway, 'rock', [-HOLE - LAP, -0.5, -1.5], [HOLE + LAP, OPENING.height + 0.05 + LAP, -1.3]),
    // The first island, level for a few steps, then a drop that takes its time.
    box('rock', [-18, BED, -5], [-14, -0.5, 5]),
    box('rock', [-14 - SEAM, BED, -5], [-6.5, 0, 5]),
    box('ledge', [-6.5, BED, -4], [-3, -0.9, 3]),
    // Six metres across and more: too far in the plaza, a jump here.
    box('rock', [3, BED, -4], [10, -0.4, 4]),
    box('rock', [6, BED, 10.5], [12, 1.2, 16]),
    box('rock', [-5, BED, 12], [0.5, 2.6, 18]),
    // Under the moon, and too far for any jump. A sail gets there.
    box('rock', [24, BED, -12.5], [30.5, 0.6, -6.5]),
    // The way up from the bottom.
    box('ledge', [0.5, BED, -12], [4, -7, -8.5]),
    box('ledge', [-3, BED, -12], [0.5, -5, -8.5]),
    box('ledge', [-6.5, BED, -9], [-3, -3, -4]),
    box('rock', [WEST, BED - 1, NORTH], [EAST, BED, SOUTH]),
    ...cliffs(),
  ],
};
