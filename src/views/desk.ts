import type { Vec } from '../sim/world';
import { shaken } from '../sim/world';
import type { Bend } from './forms';
import { across, chain, circle, Model, moved, plus, soft, turned, unit, X, Y, Z } from './forms';
import { between } from './scenery';

// The bench along the wall across from the shelf, with what lies on it, stands under it and hangs over it.

const { PI, sin, cos, abs, max, min, floor, hypot } = Math;

const LEATHER: Vec = [0.2, 0.082, 0.034];
const STRAP: Vec = [0.38, 0.17, 0.06];
/** The bench is of oak, lighter than what stands about elsewhere. */
const PALE = 1.3;
const DARK: Vec = [0.022, 0.014, 0.01];
const STEEL: Vec = [0.5, 0.51, 0.52];
const RUST: Vec = [0.4, 0.075, 0.035];
const MOSS: Vec = [0.075, 0.125, 0.035];
const PARCHMENT: Vec = [0.96, 0.76, 0.48];
/** Wood whose grain runs along something aslant. */
const grain = (way: Vec, light = 1.05): Vec => plus([0, 0, 0], unit(way), light);

type Way = (t: number) => Vec;
/** Softly through some points. */
const curve = (points: readonly Vec[]): Way => (t) => {
  const last = points.length - 1;
  const i = max(0, min(last - 1, floor(t * last)));
  const f = t * last - i;
  const [a, b, c, d] = [points[max(0, i - 1)]!, points[i]!, points[i + 1]!, points[min(last, i + 2)]!];
  return [0, 1, 2].map((k) => b[k]! + 0.5 * f * (c[k]! - a[k]! + f * (2 * a[k]! - 5 * b[k]! + 4 * c[k]! - d[k]! + f * (3 * (b[k]! - c[k]!) + d[k]! - a[k]!)))) as unknown as Vec;
};
const straight = (a: Vec, b: Vec): Way => (t) => plus(a, plus(b, a, -1), t);
/** Lays what is told along z, so long, on a line. Its x goes to `side`. */
const along = (way: Way, side: Vec, long: number): Bend => ([x, y, z]) => {
  const t = z / long;
  return plus(plus(way(t), side, x), across(unit(plus(way(t + 0.004), way(t - 0.004), -1)), side), y);
};
/** What comes off the lathe stands up. This lays it down, with its top towards the front. */
const forward = turned(0, PI / 2);
/** The round head of a nail, towards the front. */
const nail = (it: Model, at: Vec, r: number, then: Bend = (p) => p): void => it.of('gold', undefined, chain(forward, moved(at), then)).lathe([[r, 0], [r * 0.8, r * 0.45], [0, r * 0.65]], circle(r > 0.006 ? 14 : 6));

function workbench(): Model {
  const it = new Model();
  // Planks side by side, and one across each end that keeps them flat.
  const [END, PLANKS] = [1.115, 4];
  for (let i = 0; i < PLANKS; i++) {
    const [z0, z1] = [between(-0.3, 0.3, i / PLANKS), between(-0.3, 0.3, (i + 1) / PLANKS)];
    it.of('timber', [PALE * between(0.92, 1.06, shaken(i, 3)), 0, 0]).pad([-END, 0.8, z0], [END, 0.86, z1], 0.005, 1);
  }
  for (const side of [-1, 1]) {
    const [a, b] = [side * END, side * 1.2].sort((p, q) => p - q) as [number, number];
    it.of('timber', [0, 0, PALE * 0.92]).pad([a, 0.8, -0.3], [b, 0.86, 0.3], 0.007);
    for (const z of [-0.215, 0.215]) it.of('timber', [0, PALE, 0]).pad([side * 1.115 - 0.045, 0, z - 0.045], [side * 1.115 + 0.045, 0.802, z + 0.045], 0.009);
    // Between the legs at each end: a rail, a stretcher and a cross.
    const [x, low, high, half] = [side * 1.115, 0.155, 0.665, 0.172];
    for (const [y0, y1] of [[0.09, low], [high, 0.8]] as const) it.of('timber', [0, 0, PALE * 0.9]).pad([x - 0.024, y0, -half], [x + 0.024, y1, half], 0.006, 1);
    for (const way of [-1, 1]) {
      const [a, b]: [Vec, Vec] = [[x + way * 0.0055, low - 0.012, -way * (half - 0.028)], [x + way * 0.0055, high + 0.012, way * (half - 0.028)]];
      const long = hypot(b[1] - a[1], b[2] - a[2]);
      it.of('timber', grain(plus(b, a, -1), PALE * 0.85), along(straight(a, b), [1, 0, 0], long)).pad([-0.013, -0.019, 0], [0.013, 0.019, long], 0.004, 1);
    }
    // Brass round the corners of the top.
    const [p, q] = [side * 1.12, side * 1.2025].sort((m, n) => m - n) as [number, number];
    it.of('gold').pad([p, 0.812, 0.22], [q, 0.848, 0.3025], 0.004);
    for (const u of [1.14, 1.18]) nail(it, [side * u, 0.83, 0.3022], 0.0045);
    for (const z of [0.24, 0.28]) nail(it, [0, 0, 0], 0.0045, chain(turned(1, (side * PI) / 2), moved([side * 1.2022, 0.83, z])));
  }
  // Behind, high enough for a trunk to go under.
  it.of('timber', [PALE * 0.85, 0, 0]).pad([-1.075, 0.47, -0.25], [1.075, 0.535, -0.21], 0.006, 1);
  it.of('timber', [PALE * 0.85, 0, 0]).pad([-1.075, 0.69, -0.25], [1.075, 0.802, -0.22], 0.006, 1);
  // Two drawers, in a frame that stands back a little.
  it.of('timber', [0.55, 0, 0]).pad([-1.075, 0.69, -0.225], [1.075, 0.79, 0.215], 0.003, 1);
  for (const [y0, y1] of [[0.672, 0.688], [0.79, 0.802]] as const) it.of('timber', [PALE, 0, 0]).pad([-1.075, y0, 0.19], [1.075, y1, 0.238], 0.004, 1);
  for (const x of [-1.052, 0, 1.052]) it.of('timber', [0, PALE, 0]).pad([x - 0.022, 0.684, 0.19], [x + 0.022, 0.794, 0.238], 0.003, 1);
  for (const side of [-1, 1]) {
    const x = side * 0.526;
    it.of('timber', [PALE * 1.08, 0, 0]).pad([x - 0.501, 0.691, 0.2], [x + 0.501, 0.787, 0.247], 0.007, 3);
    for (const off of [-0.25, 0.25]) {
      it.of('gold', undefined, chain(forward, moved([x + off, 0.739, 0.246]))).lathe([[0.017, 0], [0.017, 0.002], [0.007, 0.0035], [0.0055, 0.012], [0.009, 0.0165], [0.0135, 0.02], [0.0145, 0.0245], [0.0115, 0.0295], [0.005, 0.0315], [0, 0.032]], circle(20));
    }
  }
  return it;
}

function trunk(): Model {
  const it = new Model();
  // The lid bulges, and with it all that is nailed to it.
  const dome: Bend = ([x, y, z]) => [x, y + 0.017 * soft(0, 1, (y - 0.31) / 0.08) * (1 - (z / 0.2) ** 2), z];
  it.of('clay', LEATHER).pad([-0.386, 0.006, -0.192], [0.386, 0.285, 0.192], 0.012);
  it.of('clay', LEATHER, dome).pad([-0.386, 0.289, -0.192], [0.386, 0.392, 0.192], 0.014, 2, [1, 1, 8]);
  const [BX, BZ, OUT] = [0.386, 0.192, 0.008];
  /** Wood all the way round. */
  const hoop = (y0: number, y1: number, bend: Bend | null = null): void => {
    for (const s of [-1, 1]) {
      const [z, x] = [s * (BZ + OUT / 2), s * (BX + OUT / 2)];
      it.of('timber', X, bend).pad([-BX - OUT, y0, z - 0.007], [BX + OUT, y1, z + 0.004], 0.003, 1);
      it.of('timber', Z, bend).pad([x - 0.007, y0, -BZ - OUT], [x + 0.004, y1, BZ + OUT], 0.003, 1, [1, 1, bend ? 5 : 1]);
    }
  };
  hoop(0, 0.036);
  hoop(0.252, 0.284);
  hoop(0.29, 0.322);
  hoop(0.366, 0.398, dome);
  for (const x of [-0.375, 0.375]) {
    for (const z of [-0.196, 0.196]) it.of('timber', Y).pad([x - 0.019, 0.03, z - 0.004], [x + 0.019, 0.256, z + 0.004], 0.003, 1);
  }
  for (const [i, z] of [-0.177, -0.062, 0.062, 0.177].entries()) it.of('timber', [between(0.98, 1.14, shaken(i, 7)), 0, 0], dome).pad([-0.394, 0.386, z - 0.02], [0.394, 0.401, z + 0.02], 0.004, 1);
  // Brass on every corner.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (const [y0, y1] of [[-0.0005, 0.052], [0.352, 0.4035]] as const) {
        const [x0, x1] = [sx * 0.342, sx * 0.3975].sort((a, b) => a - b) as [number, number];
        const [z0, z1] = [sz * 0.15, sz * 0.2035].sort((a, b) => a - b) as [number, number];
        it.of('gold', undefined, y0 > 0.1 ? dome : null).pad([x0, max(0, y0), z0], [x1, y1, z1], 0.011, sz > 0 && y0 > 0.1 ? 2 : 1);
        if (sz > 0) for (const off of [0.353, 0.383]) nail(it, [sx * off, (y0 + y1) / 2 + 0.004, 0.203], 0.0042);
      }
    }
  }
  for (const y of [0.018, 0.268, 0.306, 0.382]) for (let i = 0; i < 9; i++) nail(it, [between(-0.31, 0.31, i / 8), y, 0.1998], 0.0034);
  // Straps up the front, over the lid and down behind, each with a buckle.
  for (const x of [-0.2, 0.2]) {
    const round = curve([[x, 0.008, 0.2], [x, 0.15, 0.2], [x, 0.3, 0.2], [x, 0.385, 0.2], [x, 0.401, 0.192], [x, 0.4085, 0.13], [x, 0.418, 0], [x, 0.4085, -0.13], [x, 0.401, -0.192], [x, 0.385, -0.2], [x, 0.3, -0.2], [x, 0.008, -0.2]]);
    it.of('clay', STRAP, along(round, [-1, 0, 0], 1.2)).pad([-0.019, 0, 0], [0.019, 0.0045, 1.2], 0.0018, 1, [1, 1, 11]);
    // Its end comes out of the buckle and hangs before it.
    const end = curve([[x, 0.205, 0.2055], [x, 0.17, 0.2085], [x, 0.12, 0.2075], [x, 0.075, 0.2105]]);
    it.of('clay', STRAP, chain(([a, b, c]) => [a * (1 - 0.7 * soft(0, 1, (c - 0.105) / 0.025)), b, c], along(end, [1, 0, 0], 0.13))).pad([-0.0165, -0.002, 0], [0.0165, 0.002, 0.13], 0.0015, 1, [1, 1, 5]);
    const gold = it.of('gold');
    const frame = [[-1, 0.176], [1, 0.176], [1, 0.214], [-1, 0.214]] as const;
    for (const [i, [a, y]] of frame.entries()) {
      const [b, to] = frame[(i + 1) % 4]!;
      gold.rod(straight([x + a * 0.0245, y, 0.2085], [x + b * 0.0245, to, 0.2085]), 0.0036, 1, 6);
    }
    gold.rod(straight([x, 0.214, 0.211], [x, 0.172, 0.2125]), 0.0022, 1, 6);
    it.of('clay', STRAP).pad([x - 0.022, 0.138, 0.2], [x + 0.022, 0.15, 0.2125], 0.002, 1);
  }
  // The lock.
  const gold = it.of('gold');
  gold.pad([-0.036, 0.186, 0.197], [0.036, 0.283, 0.2035], 0.003, 1);
  gold.pad([-0.026, 0.291, 0.197], [0.026, 0.345, 0.2035], 0.003, 1);
  gold.pad([-0.013, 0.222, 0.203], [0.013, 0.335, 0.207], 0.002, 1);
  gold.rod(straight([-0.024, 0.287, 0.2035], [0.024, 0.287, 0.2035]), 0.005, 1, 10);
  it.of('gold', undefined, chain(forward, moved([0, 0.232, 0.205]))).lathe([[0.0185, 0], [0.0185, 0.003], [0.0165, 0.005], [0, 0.0055]], circle(24));
  it.of('clay', DARK, chain(forward, moved([0, 0.236, 0.2095]))).lathe([[0.0042, 0], [0.0042, 0.0014], [0, 0.0014]], circle(10));
  it.of('clay', DARK).pad([-0.0018, 0.222, 0.209], [0.0018, 0.236, 0.2108], 0.0005, 1);
  for (const x of [-0.028, 0.028]) for (const y of [0.195, 0.273]) nail(it, [x, y, 0.2032], 0.003);
  // A handle at each end.
  for (const s of [-1, 1]) {
    const hold = curve([[s * 0.396, 0.185, -0.085], [s * 0.401, 0.182, -0.072], [s * 0.416, 0.168, -0.045], [s * 0.419, 0.164, 0], [s * 0.416, 0.168, 0.045], [s * 0.401, 0.182, 0.072], [s * 0.396, 0.185, 0.085]]);
    it.of('clay', STRAP, chain(([a, b, c]) => [a * (0.7 + 0.3 * sin((c / 0.18) * PI)), b, c], along(hold, [0, 1, 0], 0.18))).pad([-0.013, -0.0035, 0], [0.013, 0.0035, 0.18], 0.003, 1, [1, 1, 8]);
    for (const z of [-0.082, 0.082]) it.of('gold').pad([s * 0.394 - 0.009, 0.166, z - 0.009], [s * 0.394 + 0.009, 0.204, z + 0.009], 0.004, 1);
  }
  return it;
}

function telescope(): Model {
  const it = new Model();
  const [RISE, HIGH] = [0.29, 0.31];
  // Told standing, with the end one looks into below.
  const tilt = chain(turned(2, RISE - PI / 2), moved([0.004, HIGH, 0]));
  const ring = circle(36);
  it.of('gold', undefined, tilt).lathe(
    [
      [0.008, -0.252], [0.0125, -0.26], [0.0175, -0.259], [0.0185, -0.255], [0.0165, -0.247], [0.0125, -0.242], [0.0125, -0.236], [0.0145, -0.234],
      [0.0145, -0.172], [0.0185, -0.17], [0.0195, -0.166], [0.0195, -0.158], [0.0185, -0.154], [0.0178, -0.153],
      [0.0178, -0.092], [0.0235, -0.09], [0.0248, -0.086], [0.0248, -0.076], [0.0235, -0.072], [0.022, -0.071],
      [0.022, 0.15], [0.029, 0.151], [0.03, 0.155], [0.03, 0.163], [0.0285, 0.167], [0.0265, 0.169], [0.0285, 0.19], [0.0305, 0.205],
      [0.0305, 0.238], [0.0335, 0.24], [0.0345, 0.244], [0.0345, 0.254], [0.0335, 0.258], [0.031, 0.258], [0.0295, 0.255], [0.0295, 0.236],
    ],
    ring,
  );
  it.of('clay', DARK, tilt).lathe([[0, -0.2505], [0.0095, -0.2505]], circle(16));
  // Leather round the middle, with a seam, and glass in front.
  it.of('clay', [0.115, 0.04, 0.02], tilt).lathe([[0.022, -0.068], [0.0262, -0.067], [0.0272, -0.064], [0.0272, 0.144], [0.0262, 0.147], [0.022, 0.148]], ring);
  it.of('clay', [0.018, 0.035, 0.05], tilt).lathe([[0.0297, 0.24], [0.02, 0.2435], [0.01, 0.2455], [0, 0.246]], circle(24));
  const gold = it.of('gold', undefined, tilt);
  for (const y of [-0.016, 0.016]) gold.lathe([[0.027, y - 0.006], [0.0292, y - 0.005], [0.0292, y + 0.005], [0.027, y + 0.006]], ring);
  // What it turns in.
  it.of('gold').pad([-0.013, 0.25, -0.041], [0.013, 0.257, 0.041], 0.0025);
  for (const s of [-1, 1]) {
    const [a, b] = [s * 0.0345, s * 0.041].sort((p, q) => p - q) as [number, number];
    it.of('gold').pad([-0.013, 0.25, a], [0.013, HIGH + 0.013, b], 0.0032);
    it.of('gold', undefined, chain(turned(0, (s * PI) / 2), moved([0.004, HIGH, 0]))).lathe([[0.007, 0.026], [0.007, 0.043], [0.0125, 0.044], [0.0135, 0.046], [0.0135, 0.052], [0.0125, 0.054], [0, 0.055]], circle(16));
  }
  it.of('gold').lathe([[0.006, 0.11], [0.0085, 0.114], [0.0085, 0.121], [0.005, 0.125], [0.005, 0.192], [0.018, 0.194], [0.0235, 0.198], [0.0235, 0.222], [0.021, 0.227], [0.013, 0.231], [0.0105, 0.237], [0.0105, 0.243], [0.014, 0.246], [0.014, 0.251]], circle(24));
  for (const turn of [0.5, 0.5 + 2 / 3, 0.5 + 4 / 3]) {
    const [c, s] = [cos(turn * PI), sin(turn * PI)];
    const [a, b]: [Vec, Vec] = [[c * 0.026, 0.211, s * 0.026], [c * 0.114, 0.0015, s * 0.114]];
    const leg = straight(a, b);
    const part = (from: number, to: number): Way => straight(leg(from), leg(to));
    const wood = it.of('timber', grain(plus(b, a, -1), 0.85));
    wood.rod(part(0.03, 0.56), (t) => 0.0068 + 0.0022 * sin(t * PI), 6, 10);
    wood.rod(part(0.56, 0.96), (t) => between(0.0058, 0.0042, t), 1, 10);
    const brass = it.of('gold');
    brass.rod(straight([c * 0.026 + s * 0.012, 0.211, s * 0.026 - c * 0.012], [c * 0.026 - s * 0.012, 0.211, s * 0.026 + c * 0.012]), 0.0072, 1, 12);
    brass.rod(part(0.02, 0.09), 0.0078, 1, 12);
    brass.rod(part(0.52, 0.6), 0.0088, 1, 12);
    brass.rod(part(0.93, 1), (t) => between(0.0056, 0.0016, t), 1, 10);
    // So that the legs stay where they are.
    brass.rod(straight([0, 0.118, 0], leg(0.44)), 0.0022, 1, 6);
    brass.rod(part(0.42, 0.46), 0.0092, 1, 12);
  }
  return it;
}

/** It was rolled up for long, and its ends still want to be. */
const curl = (x: number, z: number): number => 0.013 * max(0, (abs(x) - 0.17) / 0.13) ** 2 * (1 + 0.35 * sin(z * 9 + (x > 0 ? 1 : 3))) + 0.0012 * (1 + sin(x * 21 + z * 13)) * max(0, (abs(z) - 0.1) / 0.11);

/** A map of islands that nobody has been to, and what keeps it flat. */
function chart(): Model {
  const it = new Model();
  it.of('paper', PARCHMENT, ([x, y, z]) => [x, y + curl(x, z), z]).pad([-0.3, 0, -0.21], [0.3, 0.0012, 0.21], 0.0005, 1, [22, 1, 10]);
  type Spot = readonly [x: number, z: number];
  const point = ([x, z]: Spot, lift: number): { at: Vec; out: Vec } => ({ at: [x, curl(x, z) + 0.0012 + lift, z], out: [0, 1, 0] });
  const paper = it.of('paper');
  const [INK, FAINT]: [Vec, Vec] = [[0.07, 0.042, 0.026], [0.46, 0.35, 0.2]];
  const line = (tint: Vec, lift: number, wide: number, steps: number, way: (t: number) => Spot): void => {
    paper.tint = tint;
    paper.rows(
      Array.from({ length: steps + 1 }, (_, i) => {
        const [[x, z], [ax, az], [bx, bz]] = [way(i / steps), way(i / steps - 0.002), way(i / steps + 0.002)];
        const far = hypot(bx - ax, bz - az) || 1;
        return [-1, 1].map((s) => point([x - (s * wide * (bz - az)) / far / 2, z + (s * wide * (bx - ax)) / far / 2], lift));
      }),
    );
  };
  const stroke = (tint: Vec, lift: number, wide: number, a: Spot, b: Spot, steps = 1): void => line(tint, lift, wide, steps, (t) => [between(a[0], b[0], t), between(a[1], b[1], t)]);
  for (const [half, deep, wide] of [[0.283, 0.193, 0.0022], [0.277, 0.187, 0.0009]] as const) {
    for (const s of [-1, 1]) {
      stroke(INK, 0.0007, wide, [-half, s * deep], [half, s * deep], 24);
      stroke(INK, 0.0007, wide, [s * half, -deep], [s * half, deep], 10);
    }
  }
  for (const x of [-0.185, -0.0925, 0, 0.0925, 0.185]) line(FAINT, 0.0006, 0.0008, 10, (t) => [x * (1 + 0.12 * (1 - (2 * t - 1) ** 2)), between(-0.187, 0.187, t)]);
  for (const z of [-0.0935, 0, 0.0935]) line(FAINT, 0.0006, 0.0008, 24, (t) => [between(-0.277, 0.277, t), z + 0.012 * (1 - (2 * t - 1) ** 2)]);

  const LANDS: readonly (readonly [x: number, z: number, wide: number, deep: number, turn: number, seed: number, tint: Vec])[] = [
    [-0.155, -0.07, 0.078, 0.05, 0.5, 1, [0.4, 0.36, 0.13]],
    [0.07, -0.02, 0.05, 0.075, -0.4, 5, [0.52, 0.33, 0.13]],
    [0.215, 0.09, 0.036, 0.055, 0.3, 9, [0.4, 0.36, 0.13]],
    [-0.055, 0.115, 0.045, 0.026, -0.2, 14, [0.5, 0.36, 0.15]],
    [-0.02, -0.13, 0.02, 0.013, 0.4, 20, [0.52, 0.33, 0.13]],
    [0.15, 0.142, 0.014, 0.011, 0, 23, [0.5, 0.36, 0.15]],
    [-0.19, 0.055, 0.015, 0.02, 0.7, 31, [0.4, 0.36, 0.13]],
  ];
  for (const [x, z, wide, deep, turn, seed, tint] of LANDS) {
    const STEPS = wide > 0.03 ? 44 : 18;
    const coast = (off: number) => (t: number): Spot => {
      const a = t * 2 * PI;
      const r = 1 + 0.17 * sin(2 * a + seed) + 0.13 * sin(3 * a + seed * 2) + 0.07 * sin(7 * a + seed * 3) + 0.045 * sin(11 * a + seed);
      const [p, q] = [cos(a) * (wide * r + off), sin(a) * (deep * r + off)];
      return [x + p * cos(turn) - q * sin(turn), z + p * sin(turn) + q * cos(turn)];
    };
    paper.tint = tint;
    const steps = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS);
    paper.rows([0, 0.5, 1].map((much) => steps.map((t) => {
      const [px, pz] = coast(0)(t);
      return point([between(x, px, much), between(z, pz, much)], 0.001);
    })));
    line(INK, 0.0014, 0.0016, STEPS, coast(0));
    if (wide > 0.03) line(FAINT, 0.001, 0.001, STEPS, coast(0.0055));
    // Hills on it.
    for (let i = 0; i < (wide > 0.03 ? 6 : 0); i++) {
      const [a, far, size] = [i * 2.4 + seed, 0.55 * Math.sqrt((i + 0.3) / 6), between(0.006, 0.0095, shaken(i, seed))];
      const [p, q] = [cos(a) * far * wide, sin(a) * far * deep];
      const [hx, hz] = [x + p * cos(turn) - q * sin(turn), z + p * sin(turn) + q * cos(turn)];
      stroke(INK, 0.0017, 0.0011, [hx - size, hz + size * 0.6], [hx, hz - size * 0.6]);
      stroke(INK, 0.0017, 0.0017, [hx, hz - size * 0.6], [hx + size * 0.8, hz + size * 0.6]);
    }
  }
  // The way there, and the place.
  const route = curve([[-0.115, 0, -0.045], [-0.07, 0, 0.02], [-0.095, 0, 0.075], [-0.02, 0, 0.075], [0.045, 0, 0.1], [0.12, 0, 0.09], [0.145, 0, 0.02], [0.175, 0, -0.06], [0.215, 0, -0.095]]);
  const DASHES = 34;
  for (let i = 0; i < DASHES; i++) {
    const [[ax, , az], [bx, , bz]] = [route(i / DASHES), route((i + 0.55) / DASHES)];
    stroke(RUST, 0.0021, 0.0026, [ax, az], [bx, bz]);
  }
  for (const s of [-1, 1]) stroke(RUST, 0.0021, 0.0038, [0.222 - 0.009, -0.103 - s * 0.009], [0.222 + 0.009, -0.103 + s * 0.009]);
  // Which way is which: a star with eight points.
  const [sx, sz] = [-0.225, 0.13];
  for (let i = 7; i >= 0; i--) {
    const a = (i * PI) / 4;
    const [long, half] = [i % 2 ? 0.017 : i === 6 ? 0.036 : 0.028, 0.0055];
    for (const side of [-1, 1]) {
      paper.tint = side > 0 ? INK : i === 6 ? RUST : FAINT;
      const [tip, waist] = [point([sx + cos(a) * long, sz + sin(a) * long], 0.0014), point([sx + cos(a + (side * PI) / 4) * half * 1.4, sz + sin(a + (side * PI) / 4) * half * 1.4], 0.0014)];
      paper.rows([[point([sx, sz], 0.0014), point([sx, sz], 0.0014)], [tip, waist]]);
    }
  }
  line(INK, 0.0012, 0.0009, 24, (t) => [sx + 0.021 * cos(t * 2 * PI), sz + 0.021 * sin(t * 2 * PI)]);

  // A compass of brass is as good a weight as any.
  const foot: Vec = [0.2, curl(0.2, -0.01) + 0.0015, 0.0];
  it.of('gold').lathe([[0, 0], [0.031, 0], [0.033, 0.002], [0.033, 0.012], [0.0345, 0.0135], [0.0345, 0.0165], [0.033, 0.018], [0.029, 0.018], [0.0275, 0.0165], [0.027, 0.0135]], circle(36), foot);
  const top = foot[1] + 0.014;
  it.of('paper', [0.86, 0.79, 0.62]).lathe([[0.0278, 0.0138], [0, 0.014]], circle(24), foot);
  const spoke = (tint: Vec, from: number, to: number, a: number, wide: number, lift: number): void => {
    const [c, s] = [cos(a), sin(a)];
    it.of('paper', tint).rows([[from, wide], [to, tint === INK ? wide : 0]].map(([r, w]) => [-1, 1].map((k) => ({ at: [foot[0] + c * r! - s * k * w!, top + lift, foot[2] + s * r! + c * k * w!] as const, out: [0, 1, 0] as const }))));
  };
  for (let i = 0; i < 16; i++) spoke(INK, i % 4 ? 0.0235 : 0.021, 0.026, (i * PI) / 8, i % 4 ? 0.0003 : 0.0007, 0.0006);
  spoke(RUST, 0, 0.021, -1.25, 0.0026, 0.0018);
  spoke([0.12, 0.09, 0.07], 0, 0.021, PI - 1.25, 0.0026, 0.0018);
  it.of('gold').lathe([[0.003, 0], [0.003, 0.0022], [0, 0.0032]], circle(10), [foot[0], top, foot[2]]);
  return it;
}

/** Maps, rolled up, in a basket. */
function basket(): Model {
  const it = new Model();
  const [HIGH, STAKES, ROWS] = [0.25, 20, 13];
  const wide = (y: number): number => between(0.112, 0.137, soft(0, 1, y / HIGH));
  it.of('clay', [0.13, 0.07, 0.03]).lathe([[0, 0.004], [0.106, 0.004], [wide(HIGH) - 0.007, HIGH - 0.004], [wide(HIGH) - 0.011, HIGH - 0.004], [0.1, 0.02], [0, 0.02]], circle(20));
  for (let i = 0; i < ROWS; i++) {
    const [y, light] = [0.0105 + (i * (HIGH - 0.018)) / (ROWS - 1), between(0.82, 1.12, shaken(i, 5))];
    // Before one stake and behind the next.
    it.of('clay', [0.46 * light, 0.28 * light, 0.115 * light]).rod((t) => {
      const a = t * 2 * PI + 0.3;
      const r = wide(y) + 0.0036 * cos((a - 0.3) * (STAKES / 2) + i * PI);
      return [cos(a) * r, y + 0.0009 * sin(a * 3 + i * 2), sin(a) * r];
    }, 0.0098, 2 * STAKES, 5);
  }
  for (let i = 0; i < STAKES; i++) {
    const a = (i / STAKES) * 2 * PI + 0.3;
    it.of('clay', [0.36, 0.2, 0.08]).rod((t) => [cos(a) * wide(t * HIGH), 0.004 + t * HIGH, sin(a) * wide(t * HIGH)], 0.0062, 1, 5);
  }
  for (const k of [0, 1]) {
    it.of('clay', k ? [0.5, 0.31, 0.13] : [0.4, 0.23, 0.09]).rod((t) => {
      const [a, twist] = [t * 2 * PI, t * 2 * PI * 13 + k * PI];
      const r = wide(HIGH) + 0.0055 * cos(twist);
      return [cos(a) * r, HIGH + 0.004 + 0.0055 * sin(twist), sin(a) * r];
    }, 0.0072, 52, 5);
  }
  const ROLLS: readonly (readonly [x: number, z: number, r: number, long: number, tint: Vec, tie: Vec])[] = [
    [-0.05, -0.05, 0.037, 0.4, PARCHMENT, RUST],
    [0.042, -0.058, 0.032, 0.42, [0.84, 0.74, 0.56], MOSS],
    [-0.066, 0.036, 0.03, 0.345, [0.86, 0.77, 0.6], STRAP],
    [0.01, 0.02, 0.027, 0.43, [0.78, 0.6, 0.35], RUST],
    [0.07, 0.024, 0.03, 0.36, PARCHMENT, MOSS],
    [0.012, 0.081, 0.026, 0.385, [0.84, 0.74, 0.56], RUST],
  ];
  for (const [i, [x, z, r, long, tint, tie]] of ROLLS.entries()) {
    // Each leans on the rim.
    const put = chain(turned(1, i * 1.9), turned(0, z * 1.5), turned(2, -x * 1.5), moved([x * 0.8, 0.021, z * 0.8]));
    const [TURNS, STEPS] = [2.4, 38];
    const spiral = (t: number, y: number, side: number): Vec => {
      const a = t * TURNS * 2 * PI;
      const thin = r * (1 - 0.58 * (1 - t) ** 2 + 0.02 * sin(a * 2 + i)) + side * 0.0006;
      return [cos(a) * thin, y, sin(a) * thin];
    };
    const paper = it.of('paper', tint, put);
    paper.sheet(1, STEPS, (u, v) => spiral(v, u * long, 1));
    paper.sheet(STEPS, 1, (u, v) => spiral(u, v * long, -1));
    paper.rows([-1, 1].map((side) => Array.from({ length: STEPS + 1 }, (_, k) => ({ at: spiral(k / STEPS, long, side), out: [0, 1, 0] as const }))));
    const y = long * between(0.76, 0.85, shaken(i, 2));
    // Round its last turn.
    it.of('clay', tie, put).sheet(1, 18, (u, v) => spiral(between(1 - 1 / TURNS, 1, v), y + (u - 0.5) * 0.009, 3));
  }
  return it;
}

function lamp(): Model {
  const it = new Model();
  const [A, B, C]: [Vec, Vec, Vec] = [[-0.045, 0.05, 0], [-0.105, 0.272, 0], [0.03, 0.432, 0]];
  const gold = it.of('gold');
  gold.lathe([[0, 0], [0.066, 0], [0.069, 0.003], [0.069, 0.009], [0.066, 0.0125], [0.04, 0.0165], [0.017, 0.019], [0.012, 0.023], [0.0105, 0.034], [0.0105, 0.05]], circle(40), [A[0], 0, 0]);
  for (const [a, b, off] of [[A, B, 0.0095], [B, C, 0.0055]] as const) {
    for (const z of [-off, off]) gold.rod(straight(plus(a, [0, 0, z]), plus(b, [0, 0, z])), 0.0034, 1, 8);
  }
  /** What holds two arms, with a screw to turn at the front. */
  const joint = (at: Vec, r: number): void => {
    it.of('gold', undefined, chain(forward, moved(at))).lathe([[0, -0.0155], [r - 0.002, -0.0155], [r, -0.0135], [r, 0.0135], [r - 0.002, 0.0155], [0.004, 0.016], [0.004, 0.02], [0.0085, 0.021], [0.0095, 0.023], [0.0095, 0.029], [0.0085, 0.031], [0, 0.032]], circle(18));
  };
  joint(A, 0.0125);
  joint(B, 0.0135);
  joint(C, 0.0115);
  // The spring that carries the rest.
  const on = straight(A, B);
  const [way, aside] = [unit(plus(B, A, -1)), [0, 0, 1] as const];
  const beside = across(way, aside);
  const spring = it.of('gold');
  spring.rod((t) => {
    const a = t * 11 * 2 * PI;
    return plus(plus(on(between(0.1, 0.62, t)), aside, 0.0052 * cos(a)), beside, 0.0052 * sin(a));
  }, 0.0013, 88, 4);
  spring.rod(straight(on(0.6), on(0.99)), 0.0016, 1, 6);

  // Told with its opening down, from the joint.
  const head = chain(turned(2, 0.42), turned(0, -0.2), moved(plus(C, [0.014, -0.006, 0])));
  const bowl = [[0.0725, -0.094], [0.0722, -0.082], [0.0696, -0.068], [0.0645, -0.055], [0.0565, -0.0425], [0.046, -0.032], [0.034, -0.0235], [0.024, -0.0175]] as const;
  it.of('clay', MOSS, head).lathe([...bowl, [0.02, -0.013]], circle(44));
  it.of('gold', undefined, head).lathe([[0.022, -0.0155], [0.022, -0.011], [0.0205, -0.009], [0.0145, -0.007], [0.0135, 0.008], [0.0115, 0.0125], [0, 0.014]], circle(24));
  it.of('gold', undefined, head).lathe([[0.0705, -0.0945], [0.0735, -0.096], [0.0752, -0.0945], [0.0752, -0.0915], [0.0725, -0.0895]], circle(44));
  const shine = it.of('paper', [1.75, 1.32, 0.86], head);
  shine.lathe([...bowl].reverse().map(([r, y]) => [r - 0.003, y - 0.0012] as const), circle(44));
  shine.tint = [4.2, 3, 1.75];
  shine.lathe([0, 1, 2, 3, 4, 5, 6].map((i) => [0.019 * sin((i / 6) * 2.7), -0.056 - 0.019 * cos((i / 6) * 2.7)] as const), circle(20));
  return it;
}

export const desk: Record<string, () => Model> = { workbench, trunk, telescope, map: chart, 'map basket': basket, 'desk lamp': lamp };

/** On the wall over the bench. Told from the floor under its middle, x to the right, z out of the wall. */
export function tools(it: Model): void {
  const place = chain(turned(1, PI), moved([57.9, 0, 45.5]));
  const [HALF, LOW, TOP, FACE] = [0.87, 1.3, 1.92, 0.016];
  it.of('timber', [1.75, 0, 0], place).pad([-HALF, LOW, 0], [HALF, TOP, FACE], 0.004);
  for (const [x, y] of [[-0.845, 1.325], [0.845, 1.325], [-0.845, 1.895], [0.845, 1.895]] as const) nail(it, [x, y, FACE], 0.009, place);
  const holes = it.of('clay', DARK, place);
  const [ACROSS, UP, GAP] = [27, 9, 0.06];
  for (let i = 0; i < ACROSS; i++) {
    for (let k = 0; k < UP; k++) {
      const [x, y] = [(i - (ACROSS - 1) / 2) * GAP, 1.61 + (k - (UP - 1) / 2) * GAP];
      holes.rows([0, 0.0042].map((r) => Array.from({ length: 9 }, (_, n) => ({ at: [x + r * cos((n * PI) / 4), y + r * sin((n * PI) / 4), FACE + 0.0008] as const, out: [0, 0, 1] as const }))));
    }
  }
  /** Something to hang things on, with a head so that they stay there. */
  const peg = (x: number, y: number, out = 0.056): void => {
    it.of('gold', undefined, chain(forward, moved([x, y, 0]), place)).lathe([[0.0085, FACE], [0.0085, FACE + 0.0015], [0.0036, FACE + 0.003], [0.0036, out - 0.005], [0.0058, out - 0.004], [0.0058, out - 0.0015], [0.003, out], [0, out]], circle(8));
  };

  // A hammer.
  const hammer = chain(moved([-0.72, 1.79, 0.038]), place);
  it.of('timber', [0, 1.2, 0], hammer).rod((t) => [0, between(-0.37, 0.018, t), 0], (t) => soft(0.0145, 0.0095, (t - 0.1) / 0.5) - 0.0035 * soft(1, 0, t / 0.05), 14, 12);
  const head = it.of('clay', STEEL, hammer);
  head.pad([-0.02, -0.0165, -0.0145], [0.02, 0.0165, 0.0145], 0.005);
  head.rod((t) => [between(-0.018, -0.062, t), 0, 0], (t) => soft(0.0105, 0.0145, (t - 0.45) / 0.3) - 0.002 * soft(0, 1, (t - 0.9) / 0.1), 10, 14);
  const claw = curve([[0.012, 0.003, 0], [0.034, 0.005, 0], [0.056, -0.002, 0], [0.072, -0.02, 0]]);
  for (const s of [-1, 1]) {
    head.bend = chain(([x, y, z]) => [x + s * (0.0062 + 0.035 * max(0, z - 0.02)), y * (1 - z / 0.09), z], along(claw, [0, 0, 1], 0.07), hammer);
    head.pad([-0.0055, -0.0125, 0], [0.0055, 0.0125, 0.07], 0.002, 1, [1, 1, 10]);
  }
  for (const x of [-0.0145, 0.0145]) peg(-0.72 + x, 1.769);

  // A saw, its back up. Its blade gets lower to the tip.
  const [ROOT, TIP, BACK] = [-0.475, -0.09, 1.82];
  const low = (x: number): number => BACK - between(0.105, 0.045, (x - ROOT) / (TIP - ROOT));
  it.of('clay', STEEL, chain(([x, y, z]) => [x, between(low(x), BACK, y), z], place)).pad([ROOT, 0, 0.031], [TIP, 1, 0.0335], 0.0008, 1);
  const TEETH = 48;
  it.of('clay', STEEL, place).rows([0, 1].map((down) => Array.from({ length: 2 * TEETH + 1 }, (_, i) => {
    const x = between(ROOT + 0.01, TIP - 0.004, i / (2 * TEETH));
    return { at: [x, low(x) + 0.001 - down * (i % 2) * 0.0065, 0.0332] as const, out: [0, 0, 1] as const };
  })));
  const flat: Bend = ([x, y, z]) => [x - 0.52, y + 1.765, 0.0325 + z * 0.8];
  const grip = curve([[0.04, 0.048, 0], [0.005, 0.047, 0], [-0.03, 0.05, 0], [-0.043, 0.03, 0], [-0.036, 0, 0], [-0.041, -0.035, 0], [-0.038, -0.062, 0], [-0.012, -0.063, 0], [0.012, -0.05, 0], [0.04, -0.038, 0]]);
  it.of('timber', [0, 1.1, 0], chain(flat, place)).rod(grip, (t) => 0.0128 + 0.002 * sin(t * PI * 5), 36, 10);
  it.of('timber', [0, 1.1, 0], place).pad([-0.497, 1.713, 0.0225], [-0.457, 1.826, 0.0425], 0.006);
  for (const y of [1.74, 1.77, 1.8]) nail(it, [-0.476, y, 0.042], 0.0055, place);
  peg(-0.53, 1.7955);
  peg(-0.15, low(-0.15) - 0.0095);

  // Pliers, astride a peg.
  for (const s of [-1, 1]) {
    const pliers = chain(moved([0.06, 1.7, 0.0335 + s * 0.0035]), place);
    const half = curve([[s * 0.0035, 0.085, 0], [s * 0.0065, 0.055, 0], [s * 0.0125, 0.025, 0], [s * 0.002, 0, 0], [-s * 0.0165, -0.028, 0], [-s * 0.026, -0.075, 0], [-s * 0.031, -0.13, 0], [-s * 0.023, -0.18, 0], [-s * 0.021, -0.2, 0]]);
    it.of('clay', STEEL, pliers).rod((t) => half(t * 0.6), (t) => 0.0045 + 0.0055 * sin(min(1, t * 1.25) * PI) ** 0.7 * soft(1, 0.5, (t - 0.6) / 0.3), 16, 8);
    it.of('clay', RUST, pliers).rod((t) => half(between(0.53, 0.995, t)), (t) => 0.0085 - 0.0025 * soft(1, 0, t / 0.07) + 0.0008 * sin(t * 40) * t, 16, 8);
  }
  nail(it, [0.06, 1.7, 0.044], 0.0085, place);
  peg(0.06, 1.678);

  // A square: a stock of wood with a blade set into it.
  const wood = it.of('timber', [0, 0.8, 0], place);
  wood.pad([-0.545, 1.35, 0.022], [-0.51, 1.545, 0.044], 0.003);
  it.of('gold', undefined, place).pad([-0.5115, 1.351, 0.0235], [-0.508, 1.544, 0.0425], 0.001, 1);
  it.of('clay', STEEL, place).pad([-0.512, 1.5, 0.0315], [-0.25, 1.541, 0.0345], 0.001, 1);
  const marks = it.of('clay', DARK, place);
  for (let i = 1; i < 25; i++) {
    const [x, long] = [-0.508 + i * 0.01, i % 5 ? 0.007 : 0.013];
    marks.rows([[x - 0.0005, 1.5015], [x + 0.0005, 1.5015]].map(([a, y]) => [0, long].map((up) => ({ at: [a!, y! + up, 0.0353] as const, out: [0, 0, 1] as const }))));
  }
  for (const [x, y] of [[-0.535, 1.51], [-0.52, 1.52], [-0.535, 1.53]] as const) nail(it, [x, y, 0.0438], 0.0036, place);
  peg(-0.48, 1.4958);
  peg(-0.29, 1.4958);

  // Two chisels in a rail with holes.
  it.of('timber', X, place).pad([0.2, 1.66, 0.01], [0.46, 1.682, 0.058], 0.005);
  for (const [x, r, wide, long] of [[0.27, 0.0148, 0.014, 0.15], [0.39, 0.0132, 0.0085, 0.165]] as const) {
    const chisel = chain(moved([x, 0, 0.036]), place);
    it.of('timber', [0, 0.8, 0], chisel).lathe([[0.0085, 1.69], [0.0115, 1.697], [r, 1.722], [r, 1.75], [r - 0.002, 1.775], [r - 0.0005, 1.79], [r - 0.004, 1.796], [0, 1.798]], circle(16));
    it.of('gold', undefined, chisel).lathe([[0.0125, 1.6815], [0.0125, 1.683], [0.0098, 1.6845], [0.0098, 1.6955], [0.0085, 1.697]], circle(16));
    it.of('clay', STEEL, chisel).rod((t) => [0, between(1.662, 1.63, t), 0], (t) => between(0.0062, 0.0045, t), 1, 10);
    it.of('clay', STEEL, chain(([a, b, c]) => [a, b, -0.0025 + (c + 0.0025) * soft(0.12, 1, (b - 1.64 + long) / 0.018)], chisel)).pad([-wide, 1.64 - long, -0.0025], [wide, 1.64, 0.0025], 0.0012, 1, [1, 14, 1]);
  }

  // A coil of cord, tied at its foot.
  const cord = it.of('knit', [0.6, 0.43, 0.22], place);
  const [CX, CY, LOOPS] = [0.68, 1.6, 6];
  cord.rod((t) => {
    const [a, n] = [t * LOOPS * 2 * PI - PI / 2, t * LOOPS];
    const off = 0.011 * sin(n * 2.4) + 0.003 * sin(a * 3 + n);
    // Tight at the foot, and hanging from the peg above.
    const tight = 0.35 + 0.65 * soft(0, 1, (sin(a) + 1) / 0.5);
    return [CX + cos(a) * (0.074 + off * tight) * (1 - 0.18 * sin(a)), CY + sin(a) * (0.112 + off * tight * 0.6), 0.034 + 0.011 * sin(n * 3.9 + 1) * tight];
  }, 0.0052, LOOPS * 20, 5);
  for (let i = 0; i < 4; i++) {
    cord.rod((t) => {
      const a = t * 2 * PI;
      return [CX - 0.015 + i * 0.0098 + 0.002 * sin(a), CY - 0.111 + 0.0125 * cos(a) + 0.001 * i, 0.036 + 0.0145 * sin(a)];
    }, 0.0048, 12, 6);
  }
  cord.rod(curve([[CX + 0.014, CY - 0.12, 0.044], [CX + 0.03, CY - 0.145, 0.043], [CX + 0.024, CY - 0.175, 0.036], [CX + 0.034, CY - 0.2, 0.034]]), 0.005, 8, 6);
  peg(CX, CY + 0.093, 0.058);
}
