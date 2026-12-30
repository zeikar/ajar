import type { Vec } from '../sim/world';
import { shaken } from '../sim/world';
import type { Bend, Form } from './forms';
import { CREAM, Model, plus, TERRACOTTA, X, Y } from './forms';
import { between } from './scenery';

const { PI, sin, cos, abs, hypot, max } = Math;

type Spot = readonly [x: number, y: number];

const OUT: Vec = [0, 0, 1];
/** From one colour of a picture to the next. No less, or they would flicker from the other end of the room. */
const LAYER = 0.0018;
const layer = (n: number): number => 0.006 + n * LAYER;

/** What is painted on, or printed. `half` is how far it goes from its middle, which is all the way to the frame, for whoever looks under the mount from the side. */
class Canvas {
  constructor(private readonly it: Model, private readonly look: 'fabric' | 'clay', readonly half: Spot) {}

  /** Rows of spots with one colour between them. */
  spread(tint: Vec, n: number, rows: readonly (readonly Spot[])[]): void {
    this.it.of(this.look, tint).rows(rows.map((row) => row.map(([x, y]) => ({ at: [x, y, layer(n)] as Vec, out: OUT }))));
  }

  /** A piece of one colour, cut off at the edge. Every corner of it has to be in sight of its middle. */
  patch(tint: Vec, n: number, corners: readonly Spot[]): void {
    let left = corners;
    for (const axis of [0, 1] as const) {
      for (const side of [-1, 1]) {
        const over = (p: Spot): number => side * p[axis] - this.half[axis];
        left = left.flatMap((p, i) => {
          const last = left.at(i - 1)!;
          const [a, b] = [over(last), over(p)];
          const t = a / (a - b);
          const cut: Spot[] = a > 0 !== b > 0 ? [[between(last[0], p[0], t), between(last[1], p[1], t)]] : [];
          return b > 0 ? cut : [...cut, p];
        });
      }
    }
    if (!left.length) return;
    const middle = [0, 1].map((i) => left.reduce((sum, c) => sum + c[i]!, 0) / left.length) as unknown as Spot;
    const rim = [...left, left[0]!];
    this.spread(tint, n, [rim.map(() => middle), rim]);
  }

  block(tint: Vec, n: number, x0: number, y0: number, x1: number, y1: number): void {
    this.patch(tint, n, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  }

  disc(tint: Vec, n: number, [x, y]: Spot, r: number, points: number, high = r): void {
    this.patch(tint, n, Array.from({ length: points }, (_, i) => [x + r * cos((i / points) * 2 * PI), y + high * sin((i / points) * 2 * PI)] as const));
  }

  /** As wide as that at the one end, and at the other. */
  line(tint: Vec, n: number, a: Spot, b: Spot, wide: number, end = wide): void {
    const far = hypot(b[0] - a[0], b[1] - a[1]);
    const [x, y] = [(a[1] - b[1]) / far / 2, (b[0] - a[0]) / far / 2];
    this.patch(tint, n, [[a[0] + x * wide, a[1] + y * wide], [b[0] + x * end, b[1] + y * end], [b[0] - x * end, b[1] - y * end], [a[0] - x * wide, a[1] - y * wide]]);
  }
}

/** Four rails that meet aslant in the corners, a pale mount, and a board behind it all. It gives back what the picture goes on. */
function framed(it: Model, half: Spot, { rail, deep, mount, grain, look }: { rail: number; deep: number; mount: number; grain: number | null; look: 'fabric' | 'clay' }): Canvas {
  const [W, H] = half;
  const wood = (way: Vec, bend: Bend): Form => (grain ? it.of('timber', plus([0, 0, 0], way, grain), bend) : it.of('clay', [0.014, 0.013, 0.013], bend));
  // Turned and not mirrored, or they would be inside out.
  for (const side of [-1, 1]) {
    const lying: Bend = ([x, y, z]) => [-side * x * (1 - y / W), side * (H - y), z];
    const upright: Bend = ([x, y, z]) => [side * (W - y), side * x * (1 - y / H), z];
    wood(X, lying).pad([-W, 0, 0], [W, rail, deep], 0.0022);
    wood(Y, upright).pad([-H, 0, 0], [H, rail, deep], 0.0022);
  }
  it.of('clay', [0.2, 0.17, 0.13]).pad([-W + rail / 2, -H + rail / 2, 0.001], [W - rail / 2, H - rail / 2, 0.004], 0.001, 1);

  const CARD = 0.0355;
  const corners = (inset: number, z: number): Vec[] => ([[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]] as const).map(([x, y]) => [x * (W - inset), y * (H - inset), z]);
  const white = it.of('clay', [0.9, 0.87, 0.79]);
  const [far, near] = [corners(rail - 0.002, CARD), corners(rail + mount, CARD)];
  white.rows([far, near].map((ring) => ring.map((at) => ({ at, out: OUT }))));
  // Cut aslant, which catches the light.
  const foot = corners(rail + mount + 0.004, CARD - 0.004);
  const edge = it.of('clay', [0.97, 0.95, 0.9]);
  for (const [i, out] of ([[0, 1, 1], [-1, 0, 1], [0, -1, 1], [1, 0, 1]] as const).entries()) {
    const way = plus([0, 0, 0], out, Math.SQRT1_2);
    edge.rows([near, foot].map((ring) => [ring[i]!, ring[i + 1]!].map((at) => ({ at, out: way }))));
  }
  return new Canvas(it, look, [W - rail, H - rail]);
}

/** The low world by night, painted on canvas: islands of rock before the moon, and on one of them a door that is ajar. */
function night(): Model {
  const it = new Model();
  const on = framed(it, [0.598, 0.418], { rail: 0.022, deep: 0.048, mount: 0.062, grain: 1.35, look: 'fabric' });
  const [w, h] = on.half;
  const moon: Spot = [0.2, 0.1];
  on.block([0.008, 0.02, 0.066], 0, -w, -h, w, h);
  on.disc([0.013, 0.036, 0.108], 1, moon, 0.33, 72, 0.25);
  on.disc([0.024, 0.066, 0.175], 2, moon, 0.222, 64, 0.215);
  on.disc([0.5, 0.65, 0.84], 3, moon, 0.165, 64);
  // Its dark side, and its seas.
  const arc = (bow: number, from: number, to: number): Spot[] => Array.from({ length: 25 }, (_, i) => {
    const a = between(from, to, i / 24);
    return [moon[0] + 0.165 * bow * cos(a), moon[1] + 0.165 * sin(a)];
  });
  const [rim, dusk] = [arc(1, -PI / 2, PI / 2), arc(0.62, -PI / 2, PI / 2)];
  const shade: Vec = [0.3, 0.44, 0.68];
  on.spread(shade, 4, [rim, dusk]);
  for (const [x, y, r] of [[-0.065, 0.05, 0.034], [-0.005, 0.085, 0.017], [-0.02, -0.02, 0.022], [-0.095, -0.035, 0.014]] as const) on.disc(shade, 4, [moon[0] + x, moon[1] + y], r, 24, r * 0.86);
  const star: Vec = [0.62, 0.7, 0.82];
  for (const [x, y, r] of [[-0.44, 0.26, 0.005], [-0.33, 0.17, 0.0035], [-0.26, 0.28, 0.0035], [-0.15, 0.2, 0.0055], [-0.06, 0.3, 0.0035], [-0.09, 0.1, 0.0035], [0.44, 0.27, 0.0045], [0.475, 0.13, 0.0035], [-0.475, 0.07, 0.004], [0.42, -0.02, 0.0035]] as const) on.disc(star, 3, [x, y], r, 8);

  // The cliffs all round, and the mist at their feet.
  const cliffs = (tint: Vec, n: number, tops: readonly (readonly [until: number, high: number])[]): void => {
    let from = -w;
    for (const [until, high] of tops) {
      on.patch(tint, n, [[from, -h], [until, -h], [until, high - 0.006], [from, high]]);
      from = until;
    }
  };
  cliffs([0.018, 0.048, 0.125], 5, [[-0.4, -0.1], [-0.27, -0.125], [-0.13, -0.15], [0.02, -0.135], [0.12, -0.165], [0.25, -0.15], [0.36, -0.125], [0.45, -0.105], [w, -0.08]]);
  const mist = (tint: Vec, n: number, high: number, swell: number, seed: number): void =>
    on.spread(tint, n, [0, 1].map((top) => Array.from({ length: 33 }, (_, i) => {
      const x = between(-w, w, i / 32);
      return [x, top ? high + swell * sin(x * 7 + seed) + 0.4 * swell * sin(x * 17 + seed) : -h] as const;
    })));
  mist([0.05, 0.115, 0.25], 6, -0.215, 0.011, 1);

  /** Flat on top, and broken off below. From the dark side to the one that the moon shines on. */
  const TONES = [[0.011, 0.024, 0.062], [0.022, 0.047, 0.108], [0.045, 0.088, 0.18], [0.1, 0.175, 0.32], [0.19, 0.3, 0.48]] as const;
  const island = (n: number, [x, y]: Spot, wide: number, high: number, light: number): void => {
    const at = (a: number, b: number): Spot => [x + a * wide, y + b * high];
    const [a, b, c, d] = [at(-1, 0), at(-0.38, -0.1), at(0.42, -0.08), at(1, 0.03)];
    const [e, f, g, k] = [at(-0.6, -0.42), at(-0.12, -0.98), at(0.3, -0.72), at(0.72, -0.34)];
    for (const [i, facet] of [[a, b, e], [e, b, f], [b, c, g, f], [c, k, g], [c, d, k]].entries()) {
      const tone = TONES[i]!;
      on.patch([tone[0] * light, tone[1] * light, tone[2] * light], n, facet);
    }
    on.patch([0.29 * light, 0.42 * light, 0.6 * light], n, [a, at(-0.62, 0.1), at(0.3, 0.13), d, c, b]);
  };
  island(7, [-0.42, 0.185], 0.058, 0.06, 0.55);
  island(7, [-0.015, 0.02], 0.062, 0.07, 0.7);
  island(8, [0.33, -0.075], 0.135, 0.15, 0.95);
  mist([0.09, 0.18, 0.35], 9, -0.268, 0.009, 3.4);
  island(10, [-0.225, -0.035], 0.235, 0.25, 1);

  // The door in its block of rock, and what falls out of it.
  const [x, y] = [-0.27, -0.03];
  on.patch([0.02, 0.043, 0.1], 11, [[x - 0.052, y], [x + 0.034, y - 0.004], [x + 0.034, y + 0.093], [x - 0.046, y + 0.099]]);
  on.patch([0.15, 0.24, 0.4], 11, [[x + 0.034, y - 0.004], [x + 0.06, y + 0.006], [x + 0.055, y + 0.09], [x + 0.034, y + 0.093]]);
  const light: Vec = [0.92, 0.56, 0.2];
  on.patch(light, 12, [[x - 0.024, y], [x + 0.013, y - 0.002], [x + 0.013, y + 0.066], [x - 0.024, y + 0.068]]);
  on.patch([0.62, 0.4, 0.2], 12, [[x - 0.024, y - 0.0005], [x + 0.013, y - 0.0025], [x + 0.052, y - 0.024], [x - 0.012, y - 0.0245]]);
  on.patch([0.32, 0.12, 0.05], 13, [[x - 0.024, y], [x - 0.006, y - 0.009], [x - 0.006, y + 0.068], [x - 0.024, y + 0.068]]);
  // Where you would stand.
  cliffs([0.006, 0.014, 0.042], 13, [[-0.43, -0.235], [-0.3, -0.262], [-0.19, -0.288], [-0.04, -0.31], [0.2, -0.45], [0.33, -0.312], [0.42, -0.29], [w, -0.25]]);
  return it;
}

/** The neon run, as a print: the road goes straight to the tower of light. */
function run(): Model {
  const it = new Model();
  const on = framed(it, [0.318, 0.458], { rail: 0.013, deep: 0.046, mount: 0.058, grain: null, look: 'clay' });
  const [w, h] = on.half;
  const [HORIZON, LENS] = [-0.1, 0.5];
  /** Seen from as high as one over the road. */
  const seen = (x: number, y: number, z: number): Spot => [(x * LENS) / z, HORIZON + ((y - 1) * LENS) / z];
  const [PINK, ROSE, VIOLET, AMBER]: Vec[] = [[0.93, 0.2, 0.5], [0.95, 0.5, 0.68], [0.42, 0.2, 0.8], [0.93, 0.5, 0.16]] as Vec[];

  on.block([0.016, 0.006, 0.05], 0, -w, -h, w, h);
  on.disc([0.055, 0.01, 0.105], 1, [0, HORIZON], 0.235, 56, 0.4);
  on.disc([0.16, 0.016, 0.17], 2, [0, HORIZON], 0.15, 48, 0.29);
  for (const [half, top] of [[0.036, 0.13], [0.027, 0.205], [0.016, 0.262]] as const) on.block(PINK!, 3, -half, HORIZON - 0.02, half, top);
  on.line(PINK!, 3, [0, 0.26], [0, 0.325], 0.005, 0.0035);
  for (const [half, top] of [[0.0125, 0.196], [0.0065, 0.252]] as const) on.block([0.97, 0.66, 0.76], 4, -half, HORIZON, half, top);

  // The furthest first. Which side, from the road, how wide, from where to where, how high.
  const towers = [
    [5, -1, 1.02, 2, 11, 14, 4.1, VIOLET], [5, 1, 1.0, 2, 10.4, 13, 5.0, PINK],
    [7, -1, 1.0, 1.6, 6.6, 8.4, 4.6, PINK], [7, 1, 1.05, 1.6, 6.2, 8, 3.4, AMBER],
    [9, -1, 1.02, 1.5, 4.1, 5.3, 2.6, AMBER], [9, 1, 1.0, 1.5, 3.9, 5, 3.9, VIOLET],
    [11, -1, 1.04, 1.4, 2.55, 3.3, 3.0, VIOLET], [11, 1, 1.08, 1.4, 2.5, 3.2, 1.75, PINK],
  ] as const;
  for (const [i, [n, side, from, wide, near, far, high, glow]] of towers.entries()) {
    const haze = 1 - (n - 5) / 6;
    const x = side * from;
    // They come up out of the dark far below.
    on.patch([between(0.012, 0.05, haze), between(0.005, 0.008, haze), between(0.03, 0.09, haze)], n, [seen(x, -8, near), seen(x + side * wide, -8, near), seen(x + side * wide, high, near), seen(x, high, near)]);
    on.patch([between(0.05, 0.13, haze), between(0.007, 0.013, haze), between(0.08, 0.14, haze)], n, [seen(x, -8, near), seen(x, high, near), seen(x, high, far), seen(x, -8, far)]);
    const lit = glow!;
    const thick = max(0.0032, 0.0125 / near);
    on.line(lit, n + 1, seen(x, high, near), seen(x, -8, near), thick);
    on.line(lit, n + 1, seen(x - side * 0.002 * near, high, near), seen(x + side * wide, high, near), thick);
    on.line(lit, n + 1, seen(x, high, near), seen(x, high, far), thick, thick * 0.7);
    // Few windows, and none so small that they would only shimmer.
    if (near > 6) continue;
    for (let row = 0; row < 14; row++) {
      const y = high - 0.42 - row * 0.36;
      for (let k = 0; k < 3; k++) {
        const what = shaken(i, row, k, 5);
        if (what > 0.4) continue;
        const a = x + side * (0.16 + k * 0.36);
        on.patch(what < 0.07 ? AMBER! : what < 0.24 ? ROSE! : PINK!, n + 1, [seen(a, y, near), seen(a + side * 0.2, y, near), seen(a + side * 0.2, y + 0.2, near), seen(a, y + 0.2, near)]);
      }
      if (shaken(i, row, 8) < 0.35) {
        const [p, q] = [between(near, far, 0.25), between(near, far, 0.7)];
        on.patch([0.5, 0.06, 0.32], n + 1, [seen(x, y, p), seen(x, y, q), seen(x, y + 0.2, q), seen(x, y + 0.2, p)]);
      }
    }
  }

  const END = 60;
  const strip = (tint: Vec, n: number, a: number, b: number, from = 1.5, till = END): void => on.patch(tint, n, [seen(a, 0, from), seen(b, 0, from), seen(b, 0, till), seen(a, 0, till)]);
  strip([0.03, 0.007, 0.06], 13, -0.62, 0.62);
  // The tower on the wet road.
  strip([0.17, 0.018, 0.16], 14, -0.2, 0.2);
  for (const side of [-1, 1]) strip(PINK!, 14, side * 0.55, side * 0.62);
  for (const [from, till] of [[1.6, 1.95], [2.3, 2.8], [3.4, 4.3], [5.4, 7.2]] as const) strip(ROSE!, 15, -0.025, 0.025, from, till);
  for (const [z, r, tint] of [[7.5, 0.95, ROSE], [3.5, 0.9, AMBER]] as const) {
    const wide = max(0.004, 0.018 / z);
    const [x, foot] = seen(r, 0, z);
    on.spread(tint!, z > 5 ? 15 : 16, [x - wide / 2, x + wide / 2].map((far) => Array.from({ length: 33 }, (_, i) => {
      const a = (i / 32) * PI;
      return [far * cos(a), foot + far * 1.25 * sin(a)] as const;
    })));
  }
  return it;
}

/** Wound in thick cords round and round, by hand, so none of them is quite round. */
function wound(): Model {
  const it = new Model();
  const [OLIVE, RUST, PALE]: Vec[] = [[0.135, 0.155, 0.055], plus([0, 0, 0], TERRACOTTA, 0.85), CREAM] as Vec[];
  const [CORDS, WAYS, R] = [28, 72, 1.045];
  const wide = R / CORDS;
  // From the middle: which cords have which colour, and where they bite into one another, and how far.
  const dyed = 'oooccrccccooccccrrcccccocrrc';
  const teeth: Record<number, readonly [far: number, many: number]> = { 10: [0.8, 18], 12: [0.8, 18], 16: [-0.8, 36], 18: [0.8, 36], 25: [-0.8, 36] };
  /** How far out a cord ends, that way. */
  const rim = (k: number, a: number): number => {
    const loose = k && 0.0035 * sin(3 * a + shaken(k, 1) * 6) + 0.0025 * sin(5 * a + shaken(k, 2) * 6);
    const [far, many] = teeth[k] ?? [0, 1];
    return k * wide + loose + far * wide * (abs((((a / (2 * PI)) * many) % 1) * 4 - 2) - 1);
  };
  for (let k = 0; k < CORDS; k++) {
    const tint = plus([0, 0, 0], { r: RUST!, c: PALE!, o: OLIVE! }[dyed[k]!]!, between(0.84, 1.06, shaken(k, 3)));
    const ways = k < 3 ? WAYS / 4 : k < 6 ? WAYS / 2 : WAYS;
    // No higher than that, or the cords would flicker from the other end of the room.
    it.of('knit').rows([0, 0.5, 1].map((v) => Array.from({ length: ways + 1 }, (_, i) => {
      const a = ((i % ways) / ways) * 2 * PI;
      const r = between(rim(k, a), rim(k + 1, a), v);
      const lean = 0.35 * cos(PI * v);
      // Darker where it is sewn to the next one.
      const yarn = between(0.95, 1.05, shaken(i % ways, k, 4)) * (0.8 + 0.24 * sin(PI * v));
      return { at: [r * cos(a), 0.0095 + 0.002 * sin(PI * v), r * sin(a)] as Vec, out: [-lean * cos(a), 1, -lean * sin(a)] as Vec, tint: plus([0, 0, 0], tint, yarn) };
    })));
  }
  const edge = (a: number): number => rim(CORDS, a);
  it.of('knit', plus([0, 0, 0], RUST!, 0.7)).rod((t) => [edge(t * 2 * PI) * cos(t * 2 * PI), 0.006, edge(t * 2 * PI) * sin(t * 2 * PI)], 0.006, WAYS, 6);
  const fringe = it.of('knit', PALE);
  const THREADS = 210;
  for (let i = 0; i < THREADS; i++) {
    const [a, long, aside] = [(i / THREADS) * 2 * PI, between(0.045, 0.06, shaken(i, 5)), 0.02 * (shaken(i, 6) - 0.5)];
    fringe.rod((t) => [(edge(a) + long * t) * cos(a) - aside * t * sin(a), 0.0052, (edge(a) + long * t) * sin(a) + aside * t * cos(a)], (t) => 0.0038 + 0.0012 * t, 1, 3);
  }
  return it;
}

export const prints: Record<string, () => Model> = { picture: night, 'tall picture': run, 'round rug': wound };
