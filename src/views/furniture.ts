import { home, homeDoorway } from '../sim/home';
import type { Thing, Vec } from '../sim/world';
import { shaken } from '../sim/world';
import { bedroom } from './bedroom';
import type { Part } from './city';
import { fittings } from './decor';
import { desk } from './desk';
import { dining } from './dining';
import type { Bend, Form } from './forms';
import { blade, chain, circle, CREAM, leaflet, Model, MOSS, moved, plus, soft, SOIL, square, turned, unit, X, Y, Z } from './forms';
import { greenery } from './greenery';
import { keepsakes } from './keepsakes';
import { lounge } from './lounge';
import { prints } from './prints';
import { between } from './scenery';

const { PI, sin, cos, min, max } = Math;

const LINEN: Vec = [0.66, 0.59, 0.49];
const OLIVE: Vec = [0.24, 0.29, 0.075];
const WOOL: Vec = [0.72, 0.58, 0.37];
/** A cushion that is full: its sides stand out, most in the middle. */
function plump(from: Vec, to: Vec, much: number): Bend {
  const off = (p: Vec, i: 0 | 1 | 2): number => (2 * p[i] - from[i] - to[i]) / (to[i] - from[i]);
  const free = (n: number): number => max(0, 1 - n ** 4);
  return (p) => {
    const [a, b, c] = [off(p, 0), off(p, 1), off(p, 2)];
    const [x, y, z] = [free(a), free(b), free(c)];
    return [p[0] + a * much * y * z, p[1] + b * much * z * x, p[2] + c * much * x * y];
  };
}
function cushion(to: Form, from: Vec, up: Vec, round: number, much: number, then: Bend = (p) => p): void {
  to.bend = chain(plump(from, up, much), then);
  to.pad(from, up, round, 3, [7, 3, 6]);
}

/** Square, thin at its edges, and with its corners pulled out. It stands on its lower edge, and `-z` is what it leans on. */
function pillow(to: Form, size: number, thick: number, then: Bend): void {
  const S = size / 2;
  to.bend = chain(([x, y, z]) => {
    const [a, b] = [x / S, y / S];
    const full = max(0, 1 - a * a) * max(0, 1 - b * b);
    return [x * (1 - 0.09 * (1 - b * b) * a * a), y * (1 - 0.09 * (1 - a * a) * b * b) + S, z * (0.09 + (1.1 * full) / (full + 0.22))];
  }, then);
  to.pad([-S, -S, -thick / 2], [S, S, thick / 2], 0.02, 2, [12, 12, 1]);
}

/** Over the arm of the sofa: first up along it, then across, and down on the outside. */
const over = (arm: number, half: number, top: number, inside: number): Bend => ([s, up, z]) => {
  const R = 0.075;
  const bow = (PI / 2) * R;
  const flat = 2 * (half - R);
  // Loose where it hangs, in folds.
  const hangs = soft(0, 1, (s - inside - 2 * bow - flat) / 0.3);
  const lift = up + 0.006 + (0.004 + 0.012 * hangs) * (1 + sin(z * 38 + 1.5 * sin(s * 5)));
  const along = z + 0.012 * sin(s * 8 + z * 3) + 0.10 * hangs * z;
  const at = (angle: number, x: number, y: number): Vec => [arm + x - cos(angle) * (R + lift), y + sin(angle) * (R + lift), along];
  if (s < inside) return at(0, R - half, top - R - (inside - s));
  if (s < inside + bow) return at((s - inside) / R, R - half, top - R);
  if (s < inside + bow + flat) return at(PI / 2, R - half + (s - inside - bow), top - R);
  if (s < inside + 2 * bow + flat) return at(PI / 2 + (s - inside - bow - flat) / R, half - R, top - R);
  return at(PI, half - R, top - R - (s - inside - 2 * bow - flat));
};

function sofa(): Model {
  const it = new Model();
  const legs = it.of('timber', Y);
  for (const x of [-1.22, 1.22]) for (const z of [-0.36, 0.36]) legs.pad([x - 0.035, 0, z - 0.035], [x + 0.035, 0.09, z + 0.035], 0.006);
  const linen = it.of('fabric', LINEN);
  linen.pad([-1.3, 0.07, -0.47], [1.3, 0.27, 0.46], 0.03);
  cushion(linen, [-1.2, 0.07, -0.49], [1.2, 0.74, -0.33], 0.055, 0.008);
  for (const side of [-1, 1]) {
    const [a, b] = [side * 1.15, side * 1.4].sort((p, q) => p - q) as [number, number];
    cushion(linen, [a, 0.07, -0.49], [b, 0.6, 0.49], 0.075, 0.008);
    const [c, d] = [side * 0.008, side * 1.145].sort((p, q) => p - q) as [number, number];
    cushion(linen, [c, 0.26, -0.3], [d, 0.43, 0.5], 0.06, 0.022);
    cushion(linen, [c, 0, -0.085], [d, 0.4, 0.085], 0.075, 0.022, chain(turned(0, -0.16), moved([0, 0.43, -0.235])));
  }
  const lean = (x: number, z: number, yaw: number, roll: number): Bend => chain(turned(2, roll), turned(0, -0.3), turned(1, yaw), moved([x, 0.44, z]));
  pillow(it.of('fabric', MOSS), 0.44, 0.17, lean(-0.88, 0.02, 0.35, 0.05));
  pillow(it.of('fabric', OLIVE), 0.36, 0.15, lean(-0.55, 0.06, 0.05, -0.09));
  pillow(it.of('fabric', MOSS), 0.4, 0.16, lean(0.62, 0.02, -0.18, 0.06));

  const [INSIDE, LONG, WIDE] = [0.07, 0.68, 0.21];
  const throw_ = it.of('knit', WOOL, chain(over(1.275, 0.125, 0.6, INSIDE), moved([0, 0, 0.12])));
  throw_.pad([0, 0, -WIDE], [LONG, 0.014, WIDE], 0.006, 1, [36, 1, 24]);
  for (let i = 0; i <= 20; i++) {
    const z = between(-WIDE + 0.008, WIDE - 0.008, i / 20);
    throw_.rod((t) => [LONG - 0.005 + 0.05 * t, 0.007, z + 0.01 * (shaken(i, 3) - 0.5) * t], (t) => 0.0035 + 0.002 * t, 1, 4);
  }
  return it;
}

function table(): Model {
  const it = new Model();
  // Darker than the rest.
  it.of('timber', [0.88, 0, 0]).pad([-0.65, 0.2, -0.4], [0.65, 0.36, 0.4], 0.012, 3);
  for (const x of [-0.43, 0.43]) for (const z of [-0.21, 0.21]) it.of('timber', [0, 0.8, 0]).pad([x - 0.07, 0, z - 0.07], [x + 0.07, 0.21, z + 0.07], 0.006);
  return it;
}

function shelf(): Model {
  const it = new Model();
  const boards = [0.06, 0.5, 0.94, 1.38];
  for (const y of boards) it.of('timber', X).pad([-0.888, y, -0.15], [0.888, y + 0.04, 0.15], 0.005);
  const gold = it.of('gold');
  const T = 0.009;
  for (const x of [-0.888, 0, 0.888]) {
    for (const z of [-0.159, 0.159]) gold.pad([x - T, 0, z - T], [x + T, 1.42, z + T], 0.003, 1);
    // What the boards lie on.
    for (const y of boards) gold.pad([x - T, y - 0.016, -0.155], [x + T, y - 0.0005, 0.155], 0.003, 1);
  }
  for (const y of [0.052, 1.372]) for (const z of [-0.159, 0.159]) gold.pad([-0.888, y - 0.008, z - T * 0.8], [0.888, y + 0.008, z + T * 0.8], 0.003, 1);
  return it;
}

function chair(): Model {
  const it = new Model();
  const back = turned(0, -0.24, [0, 0.34, -0.2]);
  for (const x of [-0.325, 0.325]) {
    it.of('timber', Y).pad([x - 0.022, 0, 0.29], [x + 0.022, 0.572, 0.345], 0.008);
    it.of('timber', Y, turned(0, 0.12, [0, 0.572, -0.24])).pad([x - 0.022, -0.004, -0.265], [x + 0.022, 0.572, -0.21], 0.008);
    it.of('timber', Z).pad([x - 0.035, 0.57, -0.33], [x + 0.035, 0.6, 0.38], 0.011, 3);
    it.of('timber', Z).pad([x - 0.016, 0.21, -0.26], [x + 0.016, 0.27, 0.3], 0.006);
  }
  for (const z of [-0.235, 0.29]) it.of('timber', X).pad([-0.32, 0.2, z - 0.014], [0.32, 0.262, z + 0.014], 0.006);
  for (const x of [-0.27, 0.27]) it.of('timber', Y, back).pad([x - 0.018, 0.22, -0.215], [x + 0.018, 0.84, -0.187], 0.007);
  for (const y of [0.36, 0.52, 0.68, 0.81]) it.of('timber', X, back).pad([-0.28, y - 0.025, -0.208], [0.28, y + 0.025, -0.192], 0.005);
  for (let i = 0; i < 5; i++) it.of('timber', X).pad([-0.31, 0.235, -0.16 + i * 0.1], [0.31, 0.25, -0.11 + i * 0.1], 0.004, 1);
  const linen = it.of('fabric', LINEN);
  cushion(linen, [-0.283, 0.25, -0.2], [0.283, 0.37, 0.35], 0.045, 0.02);
  cushion(linen, [-0.283, 0.37, -0.187], [0.283, 0.85, -0.075], 0.045, 0.016, back);
  return it;
}

function stool(): Model {
  const it = new Model();
  it.of('marble').pad([-0.22, 0, -0.22], [0.22, 0.45, 0.22], 0.014, 3);
  return it;
}

/** Of stone, with soil in it. */
function pot(it: Model, half: number, foot: number, high: number, wall: number, outline: ReturnType<typeof circle>): void {
  const lip = 0.006;
  it.of('marble').lathe([[0, 0], [foot - lip, 0], [foot, lip], [half, high - lip], [half - lip, high], [half - wall + lip, high], [half - wall, high - lip], [half - wall - 0.004, high * 0.8]], outline);
  it.of('knit', SOIL).lathe([[half - wall, high * 0.86], [half * 0.4, high * 0.885], [0, high * 0.89]], outline);
}

/** Big leaves on stalks of their own. */
function plant(): Model {
  const it = new Model();
  pot(it, 0.2, 0.165, 0.42, 0.022, square(0.16));
  for (let i = 0; i < 15; i++) {
    const any = (k: number): number => shaken(i, k, 5);
    const outer = i / 14;
    const round = i * 2.39996 + 0.4 * any(1);
    const [c, s] = [cos(round), sin(round)];
    const [from, reach, high] = [0.03 + 0.05 * outer, between(0.05, 0.19, outer), between(1.0, 0.62, outer) * between(0.94, 1.05, any(2))];
    const [a, b]: [Vec, Vec] = [[c * from, 0.36, s * from], [c * reach, high - 0.1, s * reach]];
    const via: Vec = [c * (from + 0.02), between(0.36, high, 0.7), s * (from + 0.02)];
    const stalk = (t: number): Vec => [0, 1, 2].map((k) => (1 - t) ** 2 * a[k]! + 2 * t * (1 - t) * via[k]! + t * t * b[k]!) as unknown as Vec;
    it.of('leaf', [0.75, 0.2, 0.5]).rod(stalk, (t) => between(0.0075, 0.004, t), 6, 6);
    const rise = between(1.5, 0.45, outer);
    blade(it.of('leaf'), { foot: b, way: unit([c, rise, s]), long: between(0.3, 0.36, any(3)), wide: between(0.075, 0.1, any(4)), sag: between(0.35, 0.75, outer), light: between(0.25, 0.8, any(5)) * between(1.1, 0.75, outer), seed: i }, 6, 12);
  }
  return it;
}

/** A little tree with leaves all the way up. */
function fig(): Model {
  const it = new Model();
  pot(it, 0.2, 0.15, 0.42, 0.022, circle(40));
  for (const [n, [lean, top, turn]] of ([[0.05, 1.12, 0.6], [0.09, 0.86, 3.5]] as const).entries()) {
    const trunk = (t: number): Vec => [cos(turn) * (0.035 + lean * t + 0.015 * sin(t * 7)), between(0.35, top, t), sin(turn) * (0.035 + lean * t + 0.015 * sin(t * 6 + 2))];
    it.of('bark').rod(trunk, (t) => between(0.013, 0.006, t), 8, 7);
    const COUNT = n ? 11 : 17;
    for (let i = 0; i < COUNT; i++) {
      const t = between(0.3, 1, i / (COUNT - 1));
      const round = turn + i * 2.39996;
      const upright = soft(0.25, 1.6, (t - 0.55) / 0.5);
      blade(it.of('leaf'), { foot: trunk(t), way: unit([cos(round), upright, sin(round)]), long: between(0.19, 0.24, shaken(i, n, 1)), wide: between(0.06, 0.075, shaken(i, n, 2)), sag: between(0.45, 0.2, t), light: between(0.05, 0.35, shaken(i, n, 3)) + 0.35 * t ** 4, seed: i + 40 * n }, 4, 10);
    }
  }
  return it;
}

function fern(): Model {
  const it = new Model();
  pot(it, 0.107, 0.085, 0.16, 0.012, square(0.16));
  const FRONDS = 19;
  for (let i = 0; i < FRONDS; i++) {
    const outer = i / (FRONDS - 1);
    const round = i * 2.39996;
    const [c, s] = [cos(round), sin(round)];
    const [reach, high] = [between(0.05, 0.24, outer), between(0.23, 0.1, outer) * between(0.85, 1.05, shaken(i, 8))];
    const way = (t: number): Vec => [c * (0.015 + reach * t), 0.14 + high * (2.1 * t - 1.25 * t * t), s * (0.015 + reach * t)];
    const light = between(0.35, 0.95, shaken(i, 9));
    it.of('leaf', [0.7, 0.2, 0.5]).rod(way, (t) => between(0.0022, 0.0008, t), 6, 4);
    for (let k = 2; k <= 13; k++) {
      const t = k / 13;
      const on = unit(plus(way(min(1, t + 0.02)), way(t - 0.02), -1));
      for (const side of [-1, 1]) {
        const out = unit(plus(on, [-s * side, 0.1, c * side], 1.5));
        leaflet(it.of('leaf'), way(t), out, 0.055 * sin(PI * between(0.2, 0.93, t)) ** 0.8, 0.0095, light * between(0.8, 1.1, t));
      }
    }
  }
  return it;
}

function bowl(): Model {
  const it = new Model();
  const [R, H, T] = [0.15, 0.09, 0.004];
  const curve = (t: number): number => between(0.045, R - T, sin((t * PI) / 2) ** 0.9);
  const steps = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => i / 8);
  it.of('gold').lathe(
    [
      [0, 0.002], [0.042, 0.002], [0.044, 0], [0.05, 0], [0.05, 0.008],
      ...steps.map((t) => [curve(t) + T, between(0.01, H - 0.002, t ** 1.7)] as const),
      [R - T / 2, H],
      ...[...steps].reverse().map((t) => [curve(t), between(0.013, H - 0.002, t ** 1.7)] as const),
      [0, 0.0115],
    ],
    circle(48),
  );
  return it;
}

/** Paper on a frame of wood, with a light in it. */
function lamp(): Model {
  const it = new Model();
  const [S, T] = [0.106, 0.006];
  for (const [y0, y1] of [[0, 0.02], [0.242, 0.26]] as const) it.of('timber', X).pad([-0.12, y0, -0.12], [0.12, y1, 0.12], 0.005);
  for (const a of [-S, S]) {
    for (const b of [-S, S]) it.of('timber', Y).pad([a - T, 0.018, b - T], [a + T, 0.244, b + T], 0.002, 1);
    // Thin bars before the paper.
    it.of('timber', X).pad([-S, 0.166, a - 0.003], [S, 0.172, a + 0.003], 0.001, 1);
    it.of('timber', Z).pad([a - 0.003, 0.166, -S], [a + 0.003, 0.172, S], 0.001, 1);
    it.of('timber', Y).pad([-0.038, 0.018, a - 0.003], [-0.032, 0.244, a + 0.003], 0.001, 1);
    it.of('timber', Y).pad([a - 0.003, 0.018, 0.032], [a + 0.003, 0.244, 0.038], 0.001, 1);
  }
  const paper = it.of('paper');
  const P = S - 0.003;
  const shine = (u: number, v: number): Vec => {
    const near = Math.exp(-(((u - 0.5) * 1.5) ** 2 + ((v - 0.42) * 1.5) ** 2) * 1.9);
    return [1.3 + 0.9 * near, 0.9 + 0.55 * near, 0.55 + 0.35 * near];
  };
  for (let side = 0; side < 4; side++) {
    paper.bend = turned(1, (side * PI) / 2);
    paper.sheet(8, 8, (u, v) => [(2 * u - 1) * P, between(0.018, 0.244, v), P], shine);
  }
  return it;
}

function books(): Model {
  const it = new Model();
  let y = 0;
  const all: [colour: Vec, long: number, deep: number, thick: number, turn: number, x: number][] = [
    [[0.05, 0.1, 0.045], 0.29, 0.21, 0.034, 0, 0],
    [[0.62, 0.55, 0.43], 0.27, 0.195, 0.028, 0.05, -0.004],
    [[0.36, 0.1, 0.035], 0.245, 0.17, 0.026, -0.07, 0.008],
    [[0.7, 0.66, 0.58], 0.21, 0.15, 0.03, 0.2, -0.012],
  ];
  for (const [colour, long, deep, thick, turn, x] of all) {
    const put = chain(turned(1, turn), moved([x, y, 0]));
    const [L, D, B] = [long / 2, deep / 2, 0.0028];
    const cover = it.of('fabric', colour, put);
    for (const from of [0, thick - B]) cover.pad([-L, from, -D], [L, from + B, D - 0.004], 0.0012, 1);
    // The back of it, rounded, looks out of the shelf.
    cover.pad([-L, 0, D - 0.012], [L, thick, D], 0.005, 3);
    for (const a of [-0.72, 0.72]) it.of('gold', undefined, put).pad([a * L - 0.002, 0.003, D - 0.004], [a * L + 0.002, thick - 0.003, D + 0.0006], 0.001, 1);
    it.of('paper', CREAM, put).pad([-L + 0.005, B * 0.8, -D + 0.005], [L - 0.005, thick - B * 0.8, D - 0.008], 0.001, 1);
    y += thick;
  }
  return it;
}

const shapes: Record<string, () => Model> = { sofa, table, shelf, chair, stool, plant, 'plant 2': fig, fern, bowl, lamp, books, ...desk, ...greenery, ...lounge, ...keepsakes, ...bedroom, ...dining, ...prints };

/** What is built where it hangs or lies at first, told from there. */
function fitted(kind: string): Part[] {
  const it = new Model();
  fittings[kind]!(it);
  const { at: [x, y, z], yaw } = home.things!.find((t) => t.name === kind)!;
  const parts = it.parts();
  for (const { shape } of parts) shape.translate(-x, homeDoorway.at[1] - y, -z).rotateY(-yaw);
  return parts;
}

const made = new Map<string, readonly Part[]>();
/** What each kind of thing at home looks like, told as its parts are. Made once, for however many of it there are. */
export function furniture({ kind }: Thing): readonly Part[] {
  if (!made.has(kind)) made.set(kind, kind in fittings ? fitted(kind) : shapes[kind]!().parts());
  return made.get(kind)!;
}
