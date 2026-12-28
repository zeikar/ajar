import * as THREE from 'three';
import type { Someone } from '../sim/someone';
import { BODY } from '../sim/someone';
import type { Vec } from '../sim/world';
import { BONE, ease, facing, JOINT, LIMB, limb, mix, put } from './bones';
import type { Bearings } from './car';
import type { Dye } from './coats';
import { RUST } from './coats';
import { hanging, LINKS, ROUND, ROWS, WAIST } from './cloth';
import { Bearing } from './posture';
import { Sail } from './sail';
import type { Look } from './surfaces';

const { sin, cos, min, max, hypot, abs, PI, floor } = Math;
/** How much there is of a bump at `at`, that wide, at `x`. */
const bump = (x: number, at: number, wide: number): number => Math.exp(-(((x - at) / wide) ** 2));

const COLOUR = {
  ...RUST,
  trousers: [0.05, 0.04, 0.038],
  boots: [0.115, 0.052, 0.03],
  soles: [0.05, 0.026, 0.017],
  gloves: [0.045, 0.033, 0.03],
  skin: [0.44, 0.215, 0.125],
  hair: [0.03, 0.017, 0.012],
} satisfies Record<string, Vec>;
const dim = ([r, g, b]: Vec, by: number): Vec => [r * by, g * by, b * by];
const blend = (a: Vec, b: Vec, t: number): Vec => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** Smoothly through `keys`, each of them a list of numbers. `t` goes from 0 at the first to 1 at the last. */
function through(keys: readonly (readonly number[])[], t: number): number[] {
  const x = min(1, max(0, t)) * (keys.length - 1);
  const i = min(keys.length - 2, floor(x));
  const s = x - i;
  const at = (k: number): readonly number[] => keys[min(keys.length - 1, max(0, k))]!;
  return at(i).map((b, n) => curve(at(i - 1)[n]!, b, at(i + 1)[n]!, at(i + 2)[n]!, s));
}
const curve = (a: number, b: number, c: number, d: number, s: number): number =>
  b + 0.5 * s * (c - a + s * (2 * a - 5 * b + 4 * c - d + s * (3 * (b - c) + d - a)));

/** Two bones, and how much the second one has to say. */
type Hold = readonly [number, number, number];
interface Sheet {
  rows: number;
  /** Points in a row. If they go round, the last one is next to the first. */
  points: number;
  round?: boolean;
  /** Whether it is seen from the inside, such as a lining. */
  inside?: boolean;
  /** Told by the row and the point, each from 0 to 1. */
  at(v: number, u: number): Vec;
  colour(p: Vec, v: number, u: number): Vec;
  hold(p: Vec, v: number, u: number): Hold;
  /** What it is made of, if people differ in it. */
  dye?: keyof Dye;
}

/** The body as it stands straight, sheet by sheet: rows of points with triangles between them. */
class Pattern {
  readonly points: number[] = [];
  readonly colours: number[] = [];
  readonly holds: number[] = [];
  readonly corners: number[] = [];
  /** Where the triangles of each look begin, and which arm they are part of, if any. */
  readonly groups: { look: Look; start: number; arm: 0 | 1 | null }[] = [];
  /** Which points are dyed with what. */
  readonly dyed: { from: number; to: number; dye: keyof Dye }[] = [];

  look(look: Look, arm: 0 | 1 | null = null): void {
    this.groups.push({ look, start: this.corners.length, arm });
  }

  get count(): number {
    return this.points.length / 3;
  }

  /** `mirrored` makes a left one of a right one. Says where its points begin. */
  add({ rows, points, round = false, inside = false, at, colour, hold, dye }: Sheet, mirrored = false): number {
    const first = this.count;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < points; c++) {
        const [v, u] = [r / (rows - 1), c / (round ? points : points - 1)];
        const p = at(v, u);
        this.points.push(mirrored ? -p[0] : p[0], p[1], p[2]);
        this.colours.push(...colour(p, v, u));
        this.holds.push(...hold(p, v, u));
      }
    }
    if (dye) this.dyed.push({ from: first, to: this.count, dye });
    const corners: number[] = [];
    for (let r = 1; r < rows; r++) {
      for (let c = 0; c < (round ? points : points - 1); c++) {
        const [a, b] = [first + (r - 1) * points + c, first + (r - 1) * points + ((c + 1) % points)];
        corners.push(a, a + points, b, b, a + points, b + points);
      }
    }
    if (this.outward(corners, first) === inside) corners.reverse();
    for (const corner of corners) this.corners.push(corner);
    return first;
  }

  /** Whether these triangles, which go round something, face away from its middle. */
  private outward(corners: readonly number[], first: number): boolean {
    const p = (n: number): THREE.Vector3 => new THREE.Vector3().fromArray(this.points, n * 3);
    const middle = new THREE.Vector3();
    for (let n = first; n < this.count; n++) middle.add(p(n));
    middle.divideScalar(this.count - first);
    let sum = 0;
    for (let i = 0; i < corners.length; i += 3) {
      const [a, b, c] = [p(corners[i]!).sub(middle), p(corners[i + 1]!).sub(middle), p(corners[i + 2]!).sub(middle)];
      sum += a.dot(b.cross(c));
    }
    return sum > 0;
  }

  /** The way every point faces. Points in the same place face the same way, so that no seam shows. */
  normals(): Float32Array {
    const { points, corners } = this;
    const sums = new Map<string, [number, number, number]>();
    const key = (i: number): string => [0, 1, 2].map((k) => Math.round(points[i * 3 + k]! * 2e4)).join();
    // Two sides of the same cloth lie closer together than any two sheets that belong together.
    const keys = Array.from({ length: this.count }, (_, i) => key(i));
    for (let i = 0; i < corners.length; i += 3) {
      const [a, b, c] = [corners[i]!, corners[i + 1]!, corners[i + 2]!];
      const p = (n: number, k: number): number => points[n * 3 + k]!;
      const [ux, uy, uz] = [p(b, 0) - p(a, 0), p(b, 1) - p(a, 1), p(b, 2) - p(a, 2)];
      const [vx, vy, vz] = [p(c, 0) - p(a, 0), p(c, 1) - p(a, 1), p(c, 2) - p(a, 2)];
      const way = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      for (const n of [a, b, c]) {
        const sum = sums.get(keys[n]!) ?? [0, 0, 0];
        for (let k = 0; k < 3; k++) sum[k]! += way[k]!;
        sums.set(keys[n]!, sum);
      }
    }
    const out = new Float32Array(points.length);
    for (let i = 0; i < this.count; i++) {
      const [x, y, z] = sums.get(keys[i]!) ?? [0, 1, 0];
      const far = hypot(x, y, z) || 1;
      out.set([x / far, y / far, z / far], i * 3);
    }
    return out;
  }
}

/** A limb bends round a joint `reach` to either side of it. */
function bent(y: number, joint: number, reach: number, upper: number, middle: number, lower: number): Hold {
  const t = (joint - y) / reach;
  return t < 0 ? [middle, upper, ease(0, 1, -t)] : [middle, lower, ease(0, 1, t)];
}

/** The coat from the neck to the waist, by its height: half its width and depth, and how far back it is. */
const TRUNK = [
  [1.475, 0.066, 0.062, 0.018],
  [1.455, 0.104, 0.076, 0.018],
  [1.437, 0.152, 0.086, 0.017],
  [1.41, 0.186, 0.097, 0.015],
  [1.36, 0.189, 0.111, 0.012],
  [1.28, 0.173, 0.12, 0.008],
  [1.2, 0.154, 0.118, 0.008],
  [1.13, 0.139, 0.111, 0.01],
  [WAIST, 0.132, 0.108, 0.012],
] as const;
/** Rows of points down the coat: to the waist, and from there to the hem. The skirt is made of the last ones, and the lining too. */
const [BODICE, SKIRT] = [15, 19];
const LENGTH = BODICE + SKIRT;
const WIDTH = 45;
const THICK = 0.007;

function trunk(v: number, u: number): Vec {
  const [y, wide, deep, back] = through(TRUNK, v) as [number, number, number, number];
  const a = -0.17 + u * 2 * (PI + 0.17);
  const over = 0.012 * max(0, 1 - 12 * u);
  // Shoulder blades and chest are flatter than an oval.
  return [-sin(a) * (wide + over), y, back - cos(a) * (deep + over)];
}

/** How far out the coat is on the right at that height and depth. */
function beside(y: number, z: number): number {
  let [above, below] = [0, 1];
  for (let i = 0; i < 20; i++) {
    const v = (above + below) / 2;
    if (through(TRUNK, v)[0]! > y) above = v;
    else below = v;
  }
  const [, wide, deep, back] = through(TRUNK, above) as [number, number, number, number];
  return wide * Math.sqrt(max(0, 1 - ((z - back) / deep) ** 2));
}

/** Where the points are that the picture moves in a way of its own. */
interface Marks {
  outer: number;
  lining: number;
  rim: number;
  tail: number;
  hands: { from: number; to: number; side: 0 | 1 }[];
  /** The same points as at rest, for open hands. */
  open: number[];
}
const TAIL = { rows: 22, points: 14 };
/** The edge of the coat, from the neck down one side, along the hem and up the other. */
const rim: number[] = [
  ...Array.from({ length: LENGTH }, (_, r) => r * WIDTH),
  ...Array.from({ length: WIDTH - 2 }, (_, c) => (LENGTH - 1) * WIDTH + c + 1),
  ...Array.from({ length: SKIRT + 1 }, (_, r) => (LENGTH - r) * WIDTH - 1),
];

function cut(): { pattern: Pattern; marks: Marks } {
  const pattern = new Pattern();
  const marks: Marks = { outer: 0, lining: 0, rim: 0, tail: 0, hands: [], open: [] };
  pattern.look('cloth');
  dress(pattern, marks);
  for (const side of [1, 0] as const) trousers(pattern, side);
  hood(pattern);
  scarf(pattern, marks);
  pattern.look('leather');
  for (const side of [1, 0] as const) boot(pattern, side);
  pattern.look('flesh');
  face(pattern);
  for (const side of [1, 0] as const) {
    pattern.look('leather', side);
    marks.hands.push(glove(pattern, side, marks.open));
    pattern.look('flesh', side);
    pattern.add({
      rows: 15,
      points: 12,
      round: true,
      at: (v, u) => {
        const y = mix(1.408, 0.93, v);
        const [wide, deep] = through([[0.004, 0.004], [0.044, 0.046], [0.047, 0.05], [0.041, 0.046], [0.037, 0.041], [0.035, 0.038], [0.035, 0.041], [0.031, 0.036], [0.027, 0.03]], v) as [number, number];
        const a = -2 * PI * u;
        return [JOINT.shoulder[0] + cos(a) * wide, y, JOINT.shoulder[2] + sin(a) * deep];
      },
      colour: (p) => dim(COLOUR.skin, mix(0.45, 1, ease(1.41, 1.33, p[1]))),
      hold: ([, y]) =>
        y > 1.3 ? [limb(LIMB.arm, side), BONE.chest, 0.4 * ease(1.36, 1.43, y)] : bent(y, JOINT.elbow[1], 0.06, limb(LIMB.arm, side), limb(LIMB.elbow, side), limb(LIMB.forearm, side)),
    }, !side);
  }
  return { pattern, marks };
}

function dress(pattern: Pattern, marks: Marks): void {
  const row = (v: number): number => Math.round(v * (LENGTH - 1)) - BODICE + 1;
  const at = (v: number, u: number): Vec => (row(v) <= 0 ? trunk((row(v) + BODICE - 1) / (BODICE - 1), u) : hanging(u, row(v) / SKIRT));
  const hold = ([, y]: Vec): Hold => (y > 1.12 ? [BONE.belly, BONE.chest, ease(1.1, 1.22, y)] : [BONE.belly, BONE.pelvis, 0]);
  marks.outer = pattern.add({
    rows: LENGTH,
    points: WIDTH,
    dye: 'coat',
    at,
    // Darker where the scarf lies on it, and the seam along its edges shows.
    colour: (p, v, u) => {
      const edge = min(u, 1 - u) * (WIDTH - 1);
      const seam = (edge > 0.5 && edge < 1.5) || (row(v) === SKIRT - 1) ? 0.86 : 1;
      return dim(COLOUR.coat, seam * mix(0.55, 1, ease(1.45, 1.36, p[1])));
    },
    hold,
  });
  marks.lining = pattern.add({
    rows: SKIRT + 1,
    points: WIDTH,
    dye: 'lining',
    inside: true,
    at: (v, u) => hanging(u, v),
    colour: (_, v) => dim(COLOUR.lining, mix(0.35, 1, v)),
    hold,
  });
  marks.rim = pattern.add({ rows: rim.length, points: 2, dye: 'coat', at: () => [0, 0, 0], colour: () => dim(COLOUR.coat, 0.95), hold });
  // Closed at the waist, or whoever looks up under the coat would see the sky through it.
  pattern.add({
    rows: 4,
    points: 24,
    dye: 'lining',
    round: true,
    inside: true,
    at: (v, u) => [-sin(2 * PI * u) * 0.132 * cos((v * PI) / 2), WAIST + 0.05 * sin((v * PI) / 2), 0.012 - cos(2 * PI * u) * 0.108 * cos((v * PI) / 2)],
    colour: () => dim(COLOUR.lining, 0.3),
    hold,
  });
  for (const side of [1, 0] as const) {
    // The hem of the armhole.
    pattern.add({
      rows: 21,
      points: 5,
      dye: 'lining',
      round: true,
      at: (v, u) => {
        const [a, b] = [-2 * PI * v, 2 * PI * u];
        const far = 1 + cos(b) * 0.12;
        const [y, z] = [1.335 + cos(a) * far * 0.056, 0.013 + sin(a) * far * 0.056];
        return [beside(y, z) + 0.001 + sin(b) * 0.007, y, z];
      },
      colour: () => dim(COLOUR.lining, 0.9),
      hold: () => [BONE.chest, limb(LIMB.arm, side), 0.6],
    }, !side);
  }
}

/** A bag with its opening in front, `v` from there to the back, `u` round it from the top. */
function hooded(v: number, u: number): Vec {
  const a = 2 * PI * u;
  const shut = (1 - v ** 2.4) ** 0.5;
  const wide = (0.132 + 0.02 * bump(v, 0, 0.2)) * shut;
  const up = cos(a);
  // It stands higher than the head and comes to a soft point at the top.
  const high = (up > 0 ? 0.14 + 0.036 * bump(v, 0.45, 0.33) : 0.17) * shut;
  const y = 1.602 + up * high;
  // The brim reaches further out over the eyes than at the cheeks.
  const z = mix(-0.128, 0.16, v) - ((up > 0 ? 0.05 : 0.11) * up + 0.012 * cos(2 * a)) * (1 - v) ** 1.5;
  return [-sin(a) * wide * (1 - (up > 0 ? 0.12 : 0.42) * up * up), y, z];
}
/** Its lining, which soon comes close to the head. */
function lined(v: number, u: number): Vec {
  const [x, y, z] = hooded(v * 0.5, u);
  const close = ease(0, 1, v);
  return [x * mix(0.93, 0.45, close), 1.602 + (y - 1.602) * mix(0.93, 0.5, close), z];
}

function hood(pattern: Pattern): void {
  const hold = ([, y]: Vec): Hold => [BONE.head, BONE.neck, ease(1.52, 1.44, y)];
  const round = { points: 34, round: true, hold, dye: 'coat' as const };
  pattern.add({
    ...round,
    rows: 16,
    at: (v, u) => hooded(v ** 1.1, u),
    colour: (p, v) => dim(COLOUR.coat, (v > 0.03 && v < 0.09 ? 0.86 : 1) * mix(0.5, 1, ease(1.46, 1.54, p[1]))),
  });
  pattern.add({ ...round, rows: 7, inside: true, at: lined, colour: (_, v) => dim(COLOUR.coat, mix(0.4, 0.04, ease(0, 0.7, v))) });
  pattern.add({
    ...round,
    rows: 4,
    at: (v, u) => {
      const [a, b] = [lined(0, u), hooded(0, u)];
      return [mix(a[0], b[0], v), mix(a[1], b[1], v), mix(a[2], b[2], v) - 0.006 * sin(PI * v)];
    },
    colour: (_, v) => dim(COLOUR.coat, mix(0.6, 1, v)),
  });
}

function scarf(pattern: Pattern, marks: Marks): void {
  /** One wrap round the neck. */
  const wrap = (wide: number, deep: number, high: number, dips: number, thick: number, tall: number, turned: number, neck: number): void => {
    pattern.add({
      rows: 34,
      points: 11,
      dye: 'scarf',
      round: true,
      at: (v, u) => {
        const [a, b] = [2 * PI * v, 2 * PI * u];
        const folds = 1 + 0.09 * sin(3 * b + 2 * a + turned) + 0.05 * sin(2 * b - 3 * a + turned * 2);
        const front = 0.5 + 0.5 * cos(a);
        const out = cos(b) * thick * folds;
        const up = sin(b) * tall * folds * mix(0.9, 1.2, front);
        // It leans outward the way a collar does.
        const lean = 0.35;
        const far = out * cos(lean) + up * -sin(lean);
        return [
          -sin(a) * (wide + far),
          high - dips * front ** 1.5 + dips * 0.35 * sin(a + turned) + 0.012 * sin(a) ** 2 + up * cos(lean) + out * sin(lean) * 0.2,
          0.016 - cos(a) * (deep + far),
        ];
      },
      colour: (_, v, u) => dim(COLOUR.scarf, 1 - 0.32 * ease(0.2, -0.9, cos(2 * PI * u)) - 0.12 * max(0, sin(3 * 2 * PI * u + 4 * PI * v + turned + PI))),
      hold: () => [BONE.chest, BONE.neck, neck],
    });
  };
  wrap(0.12, 0.1, 1.43, 0.036, 0.05, 0.041, 0.4, 0.1);
  wrap(0.094, 0.084, 1.48, 0.034, 0.042, 0.044, 3.2, 0.4);
  marks.tail = pattern.add({
    ...TAIL,
    dye: 'scarf',
    round: true,
    at: (v, u) => [0.07 * cos(2 * PI * u), 1.4 - v * 0.5, -0.013 * sin(2 * PI * u)],
    colour: (_, v, u) => dim(COLOUR.scarf, mix(0.6, 1, ease(0, 0.2, v)) * (1 - 0.1 * abs(cos(2 * PI * u)))),
    hold: () => [BONE.chest, BONE.chest, 0],
  });
}

function trousers(pattern: Pattern, side: 0 | 1): void {
  pattern.add({
    rows: 19,
    points: 12,
    round: true,
    at: (v, u) => {
      const y = mix(0.965, 0.2, v);
      const [wide, deep, back] = through([[0.05, 0.07, 0.01], [0.079, 0.09, 0.012], [0.079, 0.088, 0.006], [0.07, 0.078, 0], [0.061, 0.069, -0.004], [0.056, 0.063, -0.004], [0.054, 0.062, 0.006], [0.049, 0.056, 0.009], [0.043, 0.047, 0.006]], v) as [number, number, number];
      const a = -2 * PI * u;
      return [JOINT.hip[0] + cos(a) * wide - (1 - v) * 0.004, y, back + sin(a) * deep];
    },
    colour: (p) => dim(COLOUR.trousers, mix(1, 0.4, ease(0.5, 0.95, p[1]))),
    hold: ([, y]) =>
      y > 0.75 ? [limb(LIMB.thigh, side), BONE.pelvis, ease(0.84, 0.99, y)] : bent(y, JOINT.knee[1], 0.09, limb(LIMB.thigh, side), limb(LIMB.knee, side), limb(LIMB.shin, side)),
  }, !side);
}

/** Slices of a boot from the top of its shaft to the toe: the height and depth of its front, those of its back, and half its width. */
const BOOT = [
  [0.16, -0.03, 0.16, 0.036, 0.03],
  [0.23, -0.047, 0.23, 0.052, 0.047],
  [0.266, -0.053, 0.266, 0.058, 0.054],
  [0.268, -0.058, 0.268, 0.062, 0.058],
  [0.235, -0.056, 0.235, 0.061, 0.057],
  [0.18, -0.053, 0.18, 0.056, 0.052],
  [0.135, -0.056, 0.13, 0.053, 0.048],
  [0.108, -0.072, 0.08, 0.062, 0.045],
  [0.094, -0.094, 0.034, 0.068, 0.043],
  [0.089, -0.106, 0.016, 0.062, 0.041],
  [0.084, -0.122, 0.016, 0.02, 0.044],
  [0.076, -0.147, 0.016, -0.045, 0.048],
  [0.066, -0.176, 0.016, -0.11, 0.05],
  [0.05, -0.202, 0.016, -0.165, 0.042],
  [0.03, -0.214, 0.018, -0.2, 0.02],
  [0.022, -0.213, 0.02, -0.208, 0.004],
] as const;

function boot(pattern: Pattern, side: 0 | 1): void {
  const [shin, foot, toes] = [limb(LIMB.shin, side), limb(LIMB.foot, side), limb(LIMB.toes, side)];
  const hold = ([, y, z]: Vec): Hold => (z < -0.09 ? [foot, toes, ease(-0.1, -0.15, z)] : [foot, shin, ease(0.085, 0.17, y)]);
  pattern.add({
    rows: 25,
    points: 13,
    round: true,
    at: (v, u) => {
      const [y0, z0, y1, z1, wide] = through(BOOT, v) as [number, number, number, number, number];
      const a = -2 * PI * u;
      const t = 0.5 - 0.5 * sin(a);
      // Flat below, and the inner side straighter than the outer one.
      const w = wide * Math.sign(cos(a)) * abs(cos(a)) ** 0.85;
      return [JOINT.ankle[0] + w * (w < 0 ? 0.92 : 1.04), mix(y1, y0, t), mix(z1, z0, t)];
    },
    colour: (p, v) => dim(COLOUR.boots, (v < 0.17 ? 0.75 : 1) * mix(0.75, 1, ease(0.02, 0.06, p[1]))),
    hold,
  }, !side);
  // The sole, by its outline.
  const outline = (a: number, more: number): [number, number] => {
    const z = -0.073 - cos(a) * (0.144 + more);
    const wide = through([[0.03], [0.043], [0.051], [0.048], [0.041], [0.038], [0.039], [0.036], [0.026]], (z + 0.217) / 0.288)[0]!;
    return [sin(a) * (wide + more) * (sin(a) < 0 ? 0.94 : 1.05), z];
  };
  pattern.add({
    rows: 6,
    points: 20,
    round: true,
    at: (v, u) => {
      const row = Math.round(v * 5);
      const [x, z] = outline(2 * PI * u, 0.002);
      const y = [0.024, 0.024, 0.022, 0.003, 0, 0][row]!;
      const share = [0.8, 0.98, 1, 1, 0.97, 0][row]!;
      // The heel is told from the rest by a step under the arch.
      const arch = row > 2 ? 0.009 * ease(0.005, -0.01, z) * ease(-0.075, -0.05, z) : 0;
      return [JOINT.ankle[0] + x * share, y + arch, -0.073 + (z + 0.073) * share];
    },
    colour: () => COLOUR.soles,
    hold,
  }, !side);
}

/** A glove with its cuff. The hand hangs with the palm in and the thumb ahead, a little curled; `open` gets the same points with the fingers straight. */
function glove(pattern: Pattern, side: 0 | 1, open: number[]): Marks['hands'][number] {
  const from = pattern.count;
  const [cx, wrist, cz] = JOINT.wrist;
  const [forearm, hand] = [limb(LIMB.forearm, side), limb(LIMB.hand, side)];
  const make = (straight: number): void => {
    const colour = (): Vec => COLOUR.gloves;
    pattern.add({
      rows: 17,
      points: 12,
      round: true,
      at: (v, u) => {
        const [y, wide, deep, dz] = through([
          [0.99, 0.034, 0.038, 0],
          [0.99, 0.041, 0.046, 0],
          [0.982, 0.0415, 0.0465, 0],
          [0.93, 0.034, 0.038, 0],
          [wrist, 0.026, 0.031, 0],
          [0.85, 0.024, 0.037, -0.001],
          [0.815, 0.022, 0.043, 0],
          [0.785, 0.018, 0.042, 0.001],
          [0.772, 0.004, 0.03, 0.001],
        ], v) as [number, number, number, number];
        const a = -2 * PI * u;
        return [cx + cos(a) * wide, y, cz + dz + sin(a) * deep];
      },
      colour,
      hold: ([, y]) => [hand, forearm, ease(0.855, 0.9, y)],
    }, !side);
    // Fingers bend three times, towards the palm.
    const finger = (y: number, z: number, long: number, thick: number, curl: number, spread: number): void => {
      const joints: Vec[] = [[cx - 0.001, y + 0.012, cz + z]];
      let bend = 0;
      for (const share of [0.32, 0.38, 0.3]) {
        const [x0, y0, z0] = joints.at(-1)!;
        const far = long * share;
        joints.push([x0 - sin(bend) * far, y0 - cos(bend) * far * cos(spread), z0 + sin(spread) * far]);
        bend += curl;
      }
      pattern.add({
        rows: 8,
        points: 6,
        round: true,
        at: (v, u) => {
          const p = through(joints, min(1, v * 1.02));
          const n = through(joints, min(1, v * 1.02 + 0.05));
          const q = through(joints, max(0, v * 1.02 - 0.05));
          const [dx, dy] = [n[0]! - q[0]!, n[1]! - q[1]!];
          const far = hypot(dx, dy) || 1;
          const a = -2 * PI * u;
          const wide = thick * (v > 0.8 ? Math.sqrt(max(0, 1 - ((v - 0.8) / 0.2) ** 2)) : 1) * mix(1.05, 0.92, v);
          return [p[0]! - (cos(a) * wide * dy) / far, p[1]! + (cos(a) * wide * dx) / far, p[2]! + sin(a) * wide];
        },
        colour,
        hold: () => [hand, hand, 0],
      }, !side);
    };
    const curl = mix(0.62, 0.05, straight);
    const fan = mix(0.02, 0.11, straight);
    finger(0.785, -0.03, 0.09, 0.0112, curl * 0.8, -1.3 * fan);
    finger(0.78, -0.01, 0.098, 0.0115, curl, -0.35 * fan);
    finger(0.782, 0.011, 0.092, 0.0112, curl * 1.08, 0.6 * fan);
    finger(0.79, 0.031, 0.076, 0.0102, curl * 1.15, 1.7 * fan);
    finger(0.85, -0.022, 0.09, 0.0135, mix(0.3, 0.05, straight), mix(-0.36, -0.68, straight));
  };
  // Made open first, which is then put aside.
  const corners = pattern.corners.length;
  make(1);
  open.push(...pattern.points.slice(from * 3));
  pattern.points.length = pattern.colours.length = pattern.holds.length = from * 3;
  pattern.corners.length = corners;
  make(0);
  return { from, to: pattern.count, side };
}

/** Calm. The shade of the hood over the eyes is part of the look. */
function face(pattern: Pattern): void {
  const hold = ([, y]: Vec): Hold => [BONE.head, BONE.neck, ease(1.51, 1.44, y)];
  pattern.add({
    rows: 30,
    points: 30,
    round: true,
    at: (v, u) => {
      // The points are closest in front, below the eyes, where there is something to see.
      const b = 2 * PI * u - 0.75 * sin(2 * PI * u);
      const a = PI * (v + 0.07 * sin(2 * PI * v));
      const down = max(0, -cos(a));
      const front = max(0, cos(b)) ** 2;
      const x = -sin(a) * sin(b) * 0.073 * (1 - 0.38 * down ** 1.7);
      const y = 1.6 + cos(a) * (cos(a) > 0 ? 0.1 : 0.114);
      const [side, nostril] = [bump(abs(x), 0.03, 0.016), bump(abs(x), 0.011, 0.007)];
      const nose = 0.021 * bump(y, 1.579, 0.011) * bump(x, 0, 0.0095) + 0.006 * bump(y, 1.575, 0.008) * nostril + 0.011 * bump(y, 1.6, 0.02) * bump(x, 0, 0.0085);
      const eyes = 0.004 * bump(y, 1.632, 0.01) * side - 0.009 * bump(y, 1.612, 0.012) * side + 0.004 * bump(y, 1.585, 0.018) * bump(abs(x), 0.042, 0.018);
      const mouth = 0.0055 * bump(y, 1.552, 0.0055) * bump(x, 0, 0.017) + 0.006 * bump(y, 1.541, 0.0055) * bump(x, 0, 0.014) - 0.004 * bump(y, 1.5467, 0.0022) * bump(x, 0, 0.022) - 0.003 * bump(y, 1.53, 0.006) * bump(x, 0, 0.02);
      const chin = 0.009 * bump(y, 1.512, 0.014) * bump(x, 0, 0.02);
      const far = 0.092 * (1 - 0.14 * down ** 2) + (nose + eyes + mouth + chin) * front;
      return [x, y, -0.004 - sin(a) * cos(b) * far - 0.016 * down ** 2];
    },
    colour: ([x, y, z]) => {
      const lips = (bump(y, 1.552, 0.005) + bump(y, 1.541, 0.006)) * bump(x, 0, 0.018);
      const line = bump(y, 1.5467, 0.002) * bump(x, 0, 0.022);
      const shade = 0.95 * mix(1, 0.3, ease(0.035, 0.066, abs(x))) * (1 - 0.5 * line);
      return dim(blend(blend(COLOUR.skin, [0.3, 0.07, 0.055], 0.75 * min(1, lips)), COLOUR.hair, max(ease(1.63, 1.65, y), ease(-0.02, 0, z))), z < -0.03 ? shade : 0.3);
    },
    hold,
  });
  pattern.add({
    rows: 5,
    points: 14,
    round: true,
    at: (v, u) => [cos(-2 * PI * u) * 0.052, mix(1.53, 1.4, v), 0.016 + sin(-2 * PI * u) * 0.056],
    colour: () => dim(COLOUR.skin, 0.3),
    hold,
  });
}

const { pattern, marks } = cut();
/** All points but those of the skirt and of the end of the scarf, which have ways of their own. */
const bony = Uint16Array.from(
  Array.from({ length: pattern.count }, (_, i) => i).filter(
    (i) => (i < marks.outer + BODICE * WIDTH || i >= marks.rim + 2 * rim.length) && (i < marks.tail || i >= marks.tail + TAIL.rows * TAIL.points),
  ),
);
const still = {
  points: new Float32Array(pattern.points),
  normals: pattern.normals(),
  colours: new Float32Array(pattern.colours),
  /** For each of those, where its two bones begin, and the share of the second one. */
  holders: Uint16Array.from([...bony].flatMap((i) => [pattern.holds[i * 3]! * 12, pattern.holds[i * 3 + 1]! * 12])),
  shares: Float32Array.from(bony, (i) => pattern.holds[i * 3 + 2]!),
};
/** The hands as they are open, points and normals. */
const open = ((): { points: Float32Array; normals: Float32Array } => {
  const other = Object.assign(new Pattern(), { corners: pattern.corners, points: [...pattern.points] });
  let from = 0;
  for (const hand of marks.hands) {
    for (let i = hand.from * 3; i < hand.to * 3; i++) other.points[i] = marks.open[from++]!;
  }
  return { points: new Float32Array(other.points), normals: other.normals() };
})();

/** The weights of the four points before and after a place on a curve. */
const weights = (s: number): number[] => [0, 1, 2, 3].map((k) => curve(...([0, 1, 2, 3].map((n) => (n === k ? 1 : 0)) as [number, number, number, number]), s));
const across = Array.from({ length: WIDTH }, (_, c) => {
  const x = (c / (WIDTH - 1)) * (ROUND - 1);
  const i = min(ROUND - 2, floor(x));
  return { i, of: weights(x - i) };
});
const down = Array.from({ length: SKIRT + 1 }, (_, r) => {
  const x = (r / SKIRT) * (ROWS - 1);
  const i = min(ROWS - 2, floor(x));
  return { i, of: weights(x - i) };
});
const above = Array.from({ length: ROUND }, (_, c) => hanging(c / (ROUND - 1), -1 / (ROWS - 1)));

/** The body of somebody in the pose they are in, as one shape. Whoever draws them, in however many worlds, draws this one. */
class Flesh {
  readonly geometry = new THREE.BufferGeometry();
  private readonly points = new Float32Array(pattern.points.length);
  private readonly normals = new Float32Array(pattern.points.length);
  /** The hands as open as they are. */
  private readonly rest = still.points.slice();
  private readonly ways = still.normals.slice();
  private readonly hands = [-1, -1];
  /** The skirt, row by row, with its points as close as the picture has them round it but as few as the cloth has them down it. */
  private readonly rows = new Float32Array((ROWS + 2) * WIDTH * 3);
  private readonly wide = new Float32Array((ROWS + 2) * (ROUND + 2) * 3);

  constructor() {
    const { geometry } = this;
    for (const [name, of] of [['position', this.points], ['normal', this.normals]] as const) geometry.setAttribute(name, new THREE.BufferAttribute(of, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(still.colours.slice(), 3));
    geometry.setAttribute('rest', new THREE.BufferAttribute(still.points, 3));
    geometry.setIndex(pattern.corners);
    pattern.groups.forEach(({ start }, i) => geometry.addGroup(start, (pattern.groups[i + 1]?.start ?? pattern.corners.length) - start, i));
  }

  wear(what: Dye): void {
    const colours = this.geometry.getAttribute('color');
    for (const { from, to, dye } of pattern.dyed) {
      // The shades of a coat are shares of its colour.
      for (let i = from * 3; i < to * 3; i++) colours.array[i] = (still.colours[i]! * what[dye][i % 3]!) / RUST[dye][i % 3]!;
    }
    colours.needsUpdate = true;
  }

  fit(bearing: Bearing): void {
    for (const { from, to, side } of marks.hands) this.curl(from, to, side, bearing.open[side]);
    this.bend(bearing.bones);
    this.hang(bearing.coat.points, bearing.bones);
    this.trail(bearing.tail.points, bearing.tail.front);
    for (const name of ['position', 'normal']) this.geometry.getAttribute(name).needsUpdate = true;
  }

  private curl(from: number, to: number, side: number, much: number): void {
    if (this.hands[side] === much) return;
    this.hands[side] = much;
    for (let i = from * 3; i < to * 3; i++) {
      this.rest[i] = mix(still.points[i]!, open.points[i]!, much);
      this.ways[i] = mix(still.normals[i]!, open.normals[i]!, much);
    }
  }

  /** Every point goes with its two bones. Written out, because it is done for thousands of them in every picture. */
  private bend(bones: Float32Array): void {
    const { points, normals, rest, ways } = this;
    const { holders, shares } = still;
    for (let n = 0; n < bony.length; n++) {
      const i = bony[n]! * 3;
      const a = holders[n * 2]!;
      const b = holders[n * 2 + 1]!;
      const share = shares[n]!;
      const own = 1 - share;
      const x = rest[i]!;
      const y = rest[i + 1]!;
      const z = rest[i + 2]!;
      const nx = ways[i]!;
      const ny = ways[i + 1]!;
      const nz = ways[i + 2]!;
      let far = 0;
      for (let k = 0; k < 3; k++) {
        const p = a + k * 4;
        const q = b + k * 4;
        const m0 = bones[p]! * own + bones[q]! * share;
        const m1 = bones[p + 1]! * own + bones[q + 1]! * share;
        const m2 = bones[p + 2]! * own + bones[q + 2]! * share;
        points[i + k] = m0 * x + m1 * y + m2 * z + bones[p + 3]! * own + bones[q + 3]! * share;
        const way = m0 * nx + m1 * ny + m2 * nz;
        normals[i + k] = way;
        far += way * way;
      }
      far = 1 / (Math.sqrt(far) || 1);
      normals[i]! *= far;
      normals[i + 1]! *= far;
      normals[i + 2]! *= far;
    }
  }

  /** The skirt goes smoothly through the points that the cloth is told by, and is sewn to the waist. */
  private hang(cloth: Float32Array, bones: Float32Array): void {
    const { points, normals, rows, wide } = this;
    const { outer, lining } = marks;
    // One more row above and one below, and a point more at either end of each, so that every curve knows where it came from and where it goes.
    for (let c = 0; c < ROUND; c++) put(bones, BONE.belly, above[c]!, wide, (c + 1) * 3);
    const each = (ROUND + 2) * 3;
    for (let r = 0; r < ROWS; r++) wide.set(cloth.subarray(r * ROUND * 3, (r + 1) * ROUND * 3), (r + 1) * each + 3);
    for (let k = 3; k < each - 3; k++) wide[(ROWS + 1) * each + k] = 2 * wide[ROWS * each + k]! - wide[(ROWS - 1) * each + k]!;
    for (let r = 0; r < ROWS + 2; r++) {
      const first = r * each;
      const last = first + each - 3;
      for (let k = 0; k < 3; k++) {
        wide[first + k] = 2 * wide[first + 3 + k]! - wide[first + 6 + k]!;
        wide[last + k] = 2 * wide[last - 3 + k]! - wide[last - 6 + k]!;
      }
      for (let c = 0; c < WIDTH; c++) {
        const { i, of } = across[c]!;
        const from = first + i * 3;
        for (let k = from; k < from + 3; k++) rows[(r * WIDTH + c) * 3 + k - from] = of[0]! * wide[k]! + of[1]! * wide[k + 3]! + of[2]! * wide[k + 6]! + of[3]! * wide[k + 9]!;
      }
    }
    const waist = (outer + (BODICE - 1) * WIDTH) * 3;
    const row = WIDTH * 3;
    for (let r = 1; r <= SKIRT; r++) {
      const { i, of } = down[r]!;
      const sewn = max(0, 1 - r / 6);
      for (let c = 0; c < row; c++) {
        const at = i * row + c;
        points[waist + r * row + c] = of[0]! * rows[at]! + of[1]! * rows[at + row]! + of[2]! * rows[at + 2 * row]! + of[3]! * rows[at + 3 * row]! + (points[waist + c]! - rows[row + c]!) * sewn;
      }
    }
    facing(points, normals, outer, LENGTH, WIDTH, false);
    for (let r = 0; r <= SKIRT; r++) {
      for (let c = 0; c < WIDTH; c++) {
        const from = waist + (r * WIDTH + c) * 3;
        const to = (lining + r * WIDTH + c) * 3;
        for (let k = 0; k < 3; k++) {
          points[to + k] = points[from + k]! - normals[from + k]! * THICK;
          normals[to + k] = -normals[from + k]!;
        }
      }
    }
    for (let i = 0; i < rim.length; i++) {
      const [from, to] = [(outer + rim[i]!) * 3, (marks.rim + 2 * i) * 3];
      // It faces away from the cloth, which is from the point beside it.
      const beside = (outer + (rim[i]! % WIDTH === 0 ? rim[i]! + 1 : rim[i]! % WIDTH === WIDTH - 1 ? rim[i]! - 1 : rim[i]! - WIDTH)) * 3;
      const far = hypot(points[from]! - points[beside]!, points[from + 1]! - points[beside + 1]!, points[from + 2]! - points[beside + 2]!) || 1;
      for (let k = 0; k < 3; k++) {
        points[to + k] = points[from + k]!;
        points[to + 3 + k] = points[from + k]! - normals[from + k]! * THICK;
        normals[to + k] = normals[to + 3 + k] = (points[from + k]! - points[beside + k]!) / far;
      }
    }
  }

  /** The end of the scarf: a flat band along its points, wider towards its end, folded a little lengthwise. */
  private trail(links: Float32Array, front: Float32Array): void {
    const { points, normals } = this;
    let [nx, ny, nz] = [front[0]!, front[1]!, front[2]!];
    for (let r = 0; r < TAIL.rows; r++) {
      const v = r / (TAIL.rows - 1);
      const x = v * (LINKS - 1);
      const i = min(LINKS - 2, floor(x));
      const at = (n: number, k: number): number => links[min(LINKS - 1, max(0, n)) * 3 + k]!;
      const p = [0, 1, 2].map((k) => curve(at(i - 1, k), at(i, k), at(i + 1, k), at(i + 2, k), x - i));
      const d = [0, 1, 2].map((k) => mix(at(i + 1, k) - at(i - 1, k), at(i + 2, k) - at(i, k), x - i));
      let [dx, dy, dz] = [d[0]!, d[1]!, d[2]!];
      const far = hypot(dx, dy, dz) || 1;
      [dx, dy, dz] = [dx / far, dy / far, dz / far];
      // The outer side goes on facing as it did a bit before, so that the band never turns over.
      const off = nx * dx + ny * dy + nz * dz;
      [nx, ny, nz] = [nx - off * dx, ny - off * dy, nz - off * dz];
      const long = hypot(nx, ny, nz) || 1;
      [nx, ny, nz] = [nx / long, ny / long, nz / long];
      const [sx, sy, sz] = [dy * nz - dz * ny, dz * nx - dx * nz, dx * ny - dy * nx];
      const end = v > 0.96 ? 0.55 : 1;
      const wide = mix(0.03, 0.076, ease(-0.1, 0.7, v)) * (v > 0.96 ? 0.97 : 1);
      for (let c = 0; c < TAIL.points; c++) {
        const a = (2 * PI * c) / TAIL.points;
        const [s, t] = [Math.sign(cos(a)) * abs(cos(a)) ** 0.7, sin(a)];
        const out = t * 0.013 * end + 0.012 * (1 - s * s) * mix(1.4, 0.4, v) + 0.004 * sin(s * 5 + 1);
        const to = (marks.tail + r * TAIL.points + c) * 3;
        points[to] = p[0]! + sx * s * wide + nx * out;
        points[to + 1] = p[1]! + sy * s * wide + ny * out;
        points[to + 2] = p[2]! + sz * s * wide + nz * out;
      }
    }
    facing(points, normals, marks.tail, TAIL.rows, TAIL.points, true);
  }
}

/** How somebody holds themselves, and the shape that this gives their body, worked out once for every picture. */
export class Posture extends Bearing {
  readonly flesh = new Flesh();
  readonly sail = new Sail();

  constructor(what: Dye = RUST) {
    super();
    this.wear(what);
  }

  wear(what: Dye): void {
    this.flesh.wear(what);
    this.sail.wear(what);
  }

  override follow(one: Someone, between: number, now: number, car?: Bearings): void {
    super.follow(one, between, now, car);
    this.flesh.fit(this);
    this.sail.fit(this);
  }
}

/** Paints nothing. What it is on casts its shadow all the same. */
const unpainted = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: THREE.DoubleSide });
/** Not even that. */
const left = new THREE.MeshBasicMaterial({ visible: false });

/** The body of somebody as Three.js draws it: its origin is between the feet, and it looks towards -z. */
export class Figure {
  readonly object: THREE.Mesh<THREE.BufferGeometry, THREE.Material[]>;
  private readonly sail: THREE.Mesh;
  private readonly whole: THREE.Material[];
  private readonly nothing: THREE.Material[];
  private readonly cloth: THREE.Material;
  /** What whoever looks out of this head sees of it: the arms and the sail, which turn with the eyes. */
  private readonly own = new THREE.Group();
  private readonly arms: THREE.Mesh<THREE.BufferGeometry, THREE.Material[]>;
  private readonly held: THREE.Mesh;

  constructor(look: (of: Look) => THREE.Material) {
    this.whole = pattern.groups.map((g) => look(g.look));
    this.nothing = this.whole.map(() => unpainted);
    this.cloth = look('sail');
    this.object = new THREE.Mesh(new THREE.BufferGeometry(), this.whole);
    this.sail = new THREE.Mesh(new THREE.BufferGeometry(), this.cloth);
    this.arms = new THREE.Mesh(new THREE.BufferGeometry(), [...this.nothing]);
    this.held = new THREE.Mesh(new THREE.BufferGeometry(), this.cloth);
    for (const mesh of [this.object, this.sail]) mesh.castShadow = true;
    for (const mesh of [this.object, this.sail, this.arms, this.held]) mesh.receiveShadow = true;
    this.own.position.y = BODY.eye;
    for (const mesh of [this.arms, this.held]) mesh.position.y = -BODY.eye;
    this.own.add(this.arms, this.held);
    this.object.add(this.sail, this.own);
  }

  /** `load` is for the first time, when everything has to be drawn. */
  hold({ flesh, sail, lifted, along }: Posture, load: boolean): void {
    this.object.geometry = this.arms.geometry = flesh.geometry;
    this.sail.geometry = this.held.geometry = sail.geometry;
    this.sail.visible = this.held.visible = sail.open > 0 || load;
    this.own.rotation.x = along;
    for (const [i, { arm }] of pattern.groups.entries()) this.arms.material[i] = arm !== null && (lifted[arm] || load) ? this.whole[i]! : left;
  }

  /** Whoever looks out of this head sees only the arms, and only when they are up: from there the rest is an empty coat. */
  lookOut(own: boolean): void {
    this.object.material = own ? this.nothing : this.whole;
    this.sail.material = own ? unpainted : this.cloth;
    this.own.visible = own;
  }
}
