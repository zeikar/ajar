import type { Vec } from '../sim/world';

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const ease = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Where the joints are in somebody who stands straight with their arms down, in metres from between the feet. Those of the limbs are on the right. */
export const JOINT = {
  pelvis: [0, 0.95, 0],
  belly: [0, 1.06, 0],
  chest: [0, 1.12, 0],
  neck: [0, 1.44, 0.012],
  head: [0, 1.52, 0.005],
  shoulder: [0.158, 1.385, 0.012],
  elbow: [0.158, 1.115, 0.012],
  wrist: [0.158, 0.872, 0.012],
  hip: [0.085, 0.9, 0],
  knee: [0.085, 0.485, 0],
  ankle: [0.085, 0.085, 0],
  toes: [0.085, 0.02, -0.125],
} as const;

/** The bones, each with its place in `bones`. Those of the limbs come twice, the left ones first: see `limb`. */
export const BONE = { pelvis: 0, belly: 1, chest: 2, neck: 3, head: 4 };
/** `elbow` and `knee` turn half as far as the joint bends, so that it stays round. */
export const LIMB = { arm: 5, elbow: 6, forearm: 7, hand: 8, thigh: 9, knee: 10, shin: 11, foot: 12, toes: 13 };
/** How many a side has. */
export const EACH = 9;
/** `side` is 0 on the left and 1 on the right. */
export const limb = (bone: number, side: number): number => bone + side * EACH;

/** What a bone does to a point of the body at rest. */
export function put(bones: Float32Array, bone: number, [x, y, z]: Vec, to: Float32Array, at: number): void {
  const m = bone * 12;
  for (let i = 0; i < 3; i++) to[at + i] = bones[m + i * 4]! * x + bones[m + i * 4 + 1]! * y + bones[m + i * 4 + 2]! * z + bones[m + i * 4 + 3]!;
}

/** The way the points of a sheet face, by those round them. */
export function facing(points: Float32Array, normals: Float32Array, from: number, rows: number, wide: number, round: boolean): void {
  for (let r = 0; r < rows; r++) {
    const up = r > 0 ? wide * 3 : 0;
    const down = r < rows - 1 ? wide * 3 : 0;
    for (let c = 0; c < wide; c++) {
      const at = (from + r * wide + c) * 3;
      const left = c > 0 ? 3 : round ? 3 - wide * 3 : 0;
      const right = c < wide - 1 ? 3 : round ? 3 - wide * 3 : 0;
      const ux = points[at + down]! - points[at - up]!;
      const uy = points[at + down + 1]! - points[at - up + 1]!;
      const uz = points[at + down + 2]! - points[at - up + 2]!;
      const vx = points[at + right]! - points[at - left]!;
      const vy = points[at + right + 1]! - points[at - left + 1]!;
      const vz = points[at + right + 2]! - points[at - left + 2]!;
      const x = uy * vz - uz * vy;
      const y = uz * vx - ux * vz;
      const z = ux * vy - uy * vx;
      const far = Math.sqrt(x * x + y * y + z * z) || 1;
      normals[at] = x / far;
      normals[at + 1] = y / far;
      normals[at + 2] = z / far;
    }
  }
}
