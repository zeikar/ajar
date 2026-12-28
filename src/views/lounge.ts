import type { Vec } from '../sim/world';
import { shaken } from '../sim/world';
import { chain, circle, CREAM, Model, moved, plus, soft, TERRACOTTA, turned, unit, X, Y } from './forms';
import { between } from './scenery';

const { PI, sin, cos, abs, min, max } = Math;

const mixed = (a: Vec, b: Vec, t: number): Vec => [between(a[0], b[0], t), between(a[1], b[1], t), between(a[2], b[2], t)];

/** Low, on splayed legs, with two doors of slats that slide past one another. */
function cabinet(): Model {
  const it = new Model();
  const [W, D, FOOT, TOP] = [0.588, 0.21, 0.15, 0.53];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const splay = moved([sx * 0.475, 0, sz * 0.14]);
      const bend = chain(([x, y, z]) => [x + sx * 0.4 * (FOOT - y), y, z + sz * 0.2 * (FOOT - y)], splay);
      it.of('gold', undefined, bend).lathe([[0, 0], [0.0095, 0], [0.0105, 0.001], [0.0118, 0.028], [0.01, 0.029]], circle(14));
      it.of('timber', [0, 0.95, 0], bend).lathe([[0.0112, 0.028], [0.02, FOOT - 0.008]], circle(14));
    }
    // What the legs are screwed to.
    it.of('timber', [0, 0, 0.8]).pad([sx * 0.475 - 0.03, FOOT - 0.012, -0.18], [sx * 0.475 + 0.03, FOOT + 0.004, 0.18], 0.004, 1);
  }
  it.of('timber', [1.24, 0, 0]).pad([-0.6, TOP, -0.22], [0.6, 0.55, 0.22], 0.007, 3);
  it.of('timber', X).pad([-W + 0.01, FOOT, -D], [W - 0.01, FOOT + 0.02, D], 0.004);
  for (const x of [-W, W - 0.02]) it.of('timber', Y).pad([x, FOOT, -D], [x + 0.02, TOP + 0.002, D], 0.005);
  it.of('timber', [0.95, 0, 0]).pad([-W + 0.01, TOP - 0.018, D - 0.05], [W - 0.01, TOP + 0.002, D], 0.004);
  // The back, and what is dark between the slats.
  it.of('timber', [0.8, 0, 0]).pad([-W + 0.01, FOOT + 0.01, -D + 0.005], [W - 0.01, TOP, -D + 0.015], 0.002, 1);
  const [low, high, wide] = [FOOT + 0.022, TOP - 0.02, W - 0.022];
  for (const [side, front] of [[-1, D - 0.008], [1, D - 0.026]] as const) {
    // One reaches a little behind the other.
    const [from, to] = side < 0 ? [-wide, 0.02] : [0, wide];
    it.of('timber', [0, 0.42, 0]).pad([from, low, front - 0.018], [to, high, front - 0.007], 0.001, 1);
    const COUNT = 31;
    const half = (to - from) / COUNT / 2;
    for (let i = 0; i < COUNT; i++) {
      const x = from + (2 * i + 1) * half;
      it.of('timber', [0, between(0.86, 1.04, shaken(i, side, 6)), 0]).sheet(6, 1, (u, v) => {
        const a = PI * (1 - u);
        return [x + cos(a) * half * 0.88, between(low, high, v), front - 0.0085 + 0.0085 * sin(a)];
      });
    }
    // One of them wears brass, to pull at.
    const x = from + (2 * (side < 0 ? COUNT - 4 : 3) + 1) * half;
    it.of('gold').pad([x - half * 0.94, 0.29, front - 0.006], [x + half * 0.94, 0.41, front + 0.006], 0.003);
  }
  return it;
}

/** Its arm lies on its rest, since the record stands still. */
function turntable(): Model {
  const it = new Model();
  const [DECK, BLACK]: [number, Vec] = [0.085, [0.016, 0.014, 0.013]];
  for (const x of [-0.175, 0.175]) for (const z of [-0.125, 0.125]) it.of('clay', BLACK, moved([x, 0, z])).lathe([[0, 0], [0.018, 0], [0.02, 0.002], [0.017, 0.016]], circle(16));
  it.of('timber', [1.22, 0, 0]).pad([-0.22, 0.014, -0.17], [0.22, DECK - 0.006, 0.17], 0.012, 3);
  it.of('timber', [1.42, 0, 0]).pad([-0.214, DECK - 0.012, -0.164], [0.214, DECK, 0.164], 0.004);

  const middle: Vec = [-0.062, DECK, 0];
  const R = 0.146;
  it.of('gold', undefined, moved(middle)).lathe([[R - 0.004, 0], [R - 0.004, 0.004], [R + 0.004, 0.006], [R + 0.004, 0.0155], [R + 0.003, 0.0165], [R - 0.01, 0.0165]], circle(48));
  const record = it.of('clay', BLACK, moved(middle));
  const top = 0.0195;
  record.lathe([[R - 0.004, 0.016], [R - 0.0008, 0.0165], [R, 0.0178], [R - 0.0008, top], [R - 0.005, top]], circle(48));
  // Bands of grooves, with something smooth between them. Two wedges of light lie across them, as they do on every record.
  const bands = [R - 0.005, 0.1395, 0.124, 0.1225, 0.111, 0.1095, 0.0935, 0.092, 0.08, 0.0785, 0.066, 0.052];
  for (let i = 1; i < bands.length; i++) {
    const [outer, inner, smooth] = [bands[i - 1]!, bands[i]!, i % 2 > 0];
    const cuts = smooth ? 1 : 2;
    for (let k = 0; k < cuts; k++) {
      const [a, b] = [between(outer, inner, k / cuts), between(outer, inner, (k + 1) / cuts)];
      const dark = smooth ? 0.034 : between(0.011, 0.02, shaken(i, k));
      // Down into the band and up again.
      const deep = (u: number): number => (smooth ? 0 : 0.0005 * (k ? 1 - u : u));
      record.sheet(1, 48, (u, v) => [cos(v * 2 * PI) * between(a, b, u), top - deep(u), sin(v * 2 * PI) * between(a, b, u)], (_, v) => {
        const shine = dark * (1 + 3.2 * abs(cos(v * 2 * PI - 0.8)) ** 14);
        return [shine, shine * 0.95, shine * 0.9];
      });
    }
  }
  record.tint = [0.42, 0.085, 0.045];
  record.lathe([[0.0522, top - 0.001], [0.0518, top + 0.0004], [0.021, top + 0.0004]], circle(48));
  record.tint = CREAM;
  record.lathe([[0.021, top + 0.0004], [0.0185, top + 0.0004]], circle(32));
  record.tint = [0.42, 0.085, 0.045];
  record.lathe([[0.0185, top + 0.0004], [0, top + 0.0004]], circle(32));
  it.of('gold', undefined, moved(middle)).lathe([[0.0034, top], [0.0034, top + 0.007], [0.002, top + 0.009], [0, top + 0.0095]], circle(12));

  const [px, pz, high] = [0.158, -0.092, 0.121];
  const gold = it.of('gold', undefined, moved([px, DECK, pz]));
  gold.lathe([[0.03, 0], [0.03, 0.003], [0.0285, 0.0045], [0.017, 0.005], [0.016, 0.02], [0.0145, 0.022], [0, 0.022]], circle(22));
  gold.pad([-0.012, 0.018, -0.009], [-0.008, 0.044, 0.009], 0.002, 1);
  gold.pad([0.008, 0.018, -0.009], [0.012, 0.044, 0.009], 0.002, 1);
  gold.bend = null;
  gold.rod((t) => [between(px - 0.013, px + 0.013, t), high, pz], 0.0028, 1, 8);
  // Straight ahead, and bent inwards where the head is.
  gold.rod((t) => [px + 0.004 * sin(t * PI) - 0.024 * soft(0, 1, (t - 0.72) / 0.28), high - 0.005 * t, between(pz - 0.03, 0.082, t)], 0.0034, 14, 8);
  const head = it.of('clay', BLACK, chain(turned(1, -0.38), moved([px - 0.0265, high - 0.0055, 0.09])));
  head.pad([-0.008, -0.003, -0.012], [0.008, 0.003, 0.02], 0.002);
  head.pad([-0.0055, -0.011, -0.002], [0.0055, -0.002, 0.016], 0.0015, 1);
  it.of('gold', undefined, head.bend).rod((t) => [between(0.007, 0.0155, t), 0.0015 + 0.003 * t, 0.013], 0.0012, 1, 6);
  // The weight on its other end, in two rings.
  for (const [from, to, r] of [[-0.062, -0.046, 0.0155], [-0.0455, -0.036, 0.0125]] as const) {
    it.of(r > 0.015 ? 'clay' : 'gold', BLACK, chain(turned(0, PI / 2), moved([px, high, pz]))).lathe([[0, from], [r - 0.0015, from], [r, from + 0.0015], [r, to - 0.0015], [r - 0.0015, to], [0, to]], circle(18));
  }
  // The rest is a post with a fork.
  it.of('clay', BLACK, moved([px + 0.004, DECK, 0.03])).lathe([[0.007, 0], [0.007, 0.002], [0.0045, 0.003], [0.0045, 0.029], [0, 0.029]], circle(14));
  for (const x of [-0.0055, 0.0055]) it.of('clay', BLACK).pad([px + 0.004 + x - 0.0015, DECK + 0.026, 0.026], [px + 0.004 + x + 0.0015, DECK + 0.036, 0.034], 0.0008, 1);
  for (const x of [0.13, 0.182]) {
    const knob = it.of('gold', undefined, moved([x, DECK, 0.132]));
    knob.lathe([[0.0175, 0], [0.0175, 0.0015], [0.0145, 0.002], [0.0135, 0.0135], [0.012, 0.015], [0, 0.0155]], circle(20));
    it.of('clay', BLACK, chain(turned(1, x * 9 - 1), moved([x, DECK, 0.132]))).pad([-0.0008, 0.0145, 0.004], [0.0008, 0.0161, 0.012], 0.0004, 1);
  }
  return it;
}

const SEA: Vec = [0.2, 0.33, 0.3];
const SHALLOW: Vec = [0.42, 0.52, 0.42];
const [MOSS, SAND, RUST, SNOW]: [Vec, Vec, Vec, Vec] = [[0.17, 0.22, 0.06], [0.6, 0.42, 0.2], [0.4, 0.13, 0.05], [0.74, 0.7, 0.6]];
/** Ups and downs all over a ball, the more of them the finer. */
const hills = (p: Vec, fine: number, seed: number): number => {
  let sum = 0;
  for (let i = 0; i < 6; i++) {
    const way = unit([0, 1, 2].map((k) => shaken(seed, i, k) - 0.5) as unknown as Vec);
    sum += sin(fine * (way[0] * p[0] + way[1] * p[1] + way[2] * p[2]) + 2 * PI * shaken(seed, i, 7));
  }
  return sum / 2.4;
};
/** How far above the sea a place is, on a world that nobody has been to. */
const height = (p: Vec): number => 0.75 * hills(p, 3.4, 17) + 0.3 * hills(p, 7.5, 5) + 0.12 * hills(p, 17, 8) + 0.06;

/** Half a ring of brass holds it by its poles. */
function globe(): Model {
  const it = new Model();
  const [R, RING, TILT, up] = [0.129, 0.138, 0.41, 0.27];
  it.of('timber', [0, 0.95, 0]).lathe(
    [[0, 0], [0.082, 0], [0.088, 0.004], [0.088, 0.013], [0.084, 0.017], [0.078, 0.018], [0.072, 0.024], [0.045, 0.031], [0.026, 0.042], [0.0175, 0.057], [0.015, 0.068], [0.022, 0.074], [0.0245, 0.08], [0.022, 0.086], [0.015, 0.092], [0.0165, 0.108], [0.0165, 0.114], [0, 0.114]],
    circle(32),
  );
  const gold = it.of('gold');
  gold.lathe([[0.0185, 0.108], [0.0195, 0.11], [0.0195, 0.121], [0.0175, 0.124], [0.006, 0.126]], circle(24));
  // From the one pole down and round to the other.
  const [from, to] = [PI / 2 - TILT + 0.07, -PI / 2 - TILT - 0.07];
  gold.bend = ([s, r, z]) => {
    const a = between(from, to, s);
    return [cos(a) * r, up + sin(a) * r, z];
  };
  gold.pad([0, RING, -0.008], [1, 0.1495, 0.008], 0.0025, 1, [40, 1, 1]);
  const axis: Vec = [sin(TILT), cos(TILT), 0];
  const pole = (much: number): Vec => plus([0, up, 0], axis, much);
  gold.bend = null;
  for (const side of [-1, 1]) {
    gold.rod((t) => pole(side * between(R - 0.002, 0.151, t)), 0.004, 1, 10);
    gold.rod((t) => pole(side * between(0.1485, side > 0 ? 0.159 : 0.154, t)), (t) => 0.0075 * (1 - 0.5 * t * t), 3, 12);
    gold.rod((t) => pole(side * between(R - 0.001, R + 0.0025, t)), 0.011, 1, 16);
  }

  // Every piece of the ball is cut where the sea ends, so that coasts are sharp however near you are.
  const ball = it.of('clay', undefined, chain(turned(2, -TILT), moved([0, up, 0])));
  type Spot = { p: Vec; h: number };
  const spot = (p: Vec): Spot => ({ p, h: height(p) });
  const [LONG, LAT] = [64, 32];
  const grid = Array.from({ length: LAT + 1 }, (_, i) =>
    Array.from({ length: LONG }, (_, k) => {
      const [a, b] = [(i / LAT) * PI, (k / LONG) * 2 * PI];
      return spot([sin(a) * cos(b), cos(a), sin(a) * sin(b)]);
    }),
  );
  const tint = ({ p, h }: Spot, land: boolean): Vec => {
    if (!land) return mixed(SHALLOW, SEA, soft(0, 1, -h / 0.22));
    const dry = hills(p, 4.5, 31) + 0.35 * hills(p, 15, 12) - 1.1 * abs(p[1]) + 0.4;
    const ground = mixed(mixed(MOSS, SAND, soft(0, 1, dry / 0.5 + 0.4)), RUST, soft(0, 0.85, (h - 0.3 + 0.3 * dry) / 0.6));
    return mixed(ground, SNOW, soft(0, 1, (abs(p[1]) + 0.05 * hills(p, 11, 3) - 0.86) / 0.05));
  };
  const piece = (corners: readonly Spot[], land: boolean): void => {
    const side = land ? 1 : -1;
    const cut = corners.flatMap((a, i) => {
      const b = corners[(i + 1) % 3]!;
      const kept = a.h * side > 0 ? [a] : [];
      return a.h > 0 === b.h > 0 ? kept : [...kept, { p: unit(mixed(a.p, b.p, a.h / (a.h - b.h))), h: 0 }];
    });
    if (cut.length < 3) return;
    const [a, b, c, d = c] = cut.map((s) => ({ at: plus([0, 0, 0], s.p, R), out: s.p, tint: tint(s, land) }));
    ball.rows([[a!, b!], [d!, c!]]);
  };
  for (let i = 0; i < LAT; i++) {
    for (let k = 0; k < LONG; k++) {
      const [a, b, c, d] = [grid[i]![k]!, grid[i]![(k + 1) % LONG]!, grid[i + 1]![(k + 1) % LONG]!, grid[i + 1]![k]!];
      for (const land of [true, false]) {
        if (i > 0) piece([a, b, c], land);
        if (i < LAT - 1) piece([a, c, d], land);
      }
    }
  }
  return it;
}

/** From above: straight along its sides and round at its corners, without a place where the one becomes the other. */
const tray = circle(32).map(([c, s]): [number, number, number, number] => {
  const [x, z] = [Math.sign(c) * abs(c) ** 0.42, Math.sign(s) * abs(s) ** 0.42];
  const [nx, , nz] = unit([x ** 3, 0, z ** 3]);
  return [x, z, nx, nz];
});

/** For two, and still full. */
function tea(): Model {
  const it = new Model();
  const [GLAZE, CANE, BREW]: [Vec, Vec, Vec] = [[0.7, 0.64, 0.52], [0.42, 0.25, 0.09], [0.2, 0.07, 0.012]];
  const FLOOR = 0.009;
  it.of('timber', X, ([x, y, z]) => [(x * 0.22) / 0.15, y, z]).lathe([[0.142, 0], [0.146, 0.003], [0.15, 0.021], [0.1485, 0.0235], [0.1455, 0.0235], [0.141, 0.0115], [0.138, FLOOR], [0, FLOOR]], tray);
  for (const side of [-1, 1]) {
    it.of('gold').rod((t) => [side * (0.2155 - 0.006 * sin(t * PI)), 0.021 + 0.022 * sin(t * PI) ** 0.5, -0.045 * cos(t * PI)], 0.0032, 12, 6);
    for (const z of [-0.045, 0.045]) it.of('gold', undefined, moved([side * 0.2155, 0.022, z])).lathe([[0.0062, 0], [0.0062, 0.0025], [0.005, 0.0035], [0, 0.0038]], circle(10));
  }

  const pot = chain(turned(1, -0.16), moved([-0.085, FLOOR, -0.012]));
  const clay = it.of('clay', TERRACOTTA, pot);
  // Bare at its foot, where it stood in the kiln.
  clay.lathe([[0.0325, 0], [0.034, 0.002], [0.034, 0.005], [0.041, 0.009], [0.049, 0.0165]], circle(28));
  clay.tint = GLAZE;
  clay.lathe([[0.0488, 0.0155], [0.0503, 0.0168], [0.0565, 0.026], [0.06, 0.037], [0.0602, 0.046], [0.0572, 0.057], [0.05, 0.067], [0.039, 0.0745], [0.031, 0.077], [0.0305, 0.079], [0.029, 0.0785]], circle(28));
  // The lid, and its knob.
  clay.lathe([[0.0275, 0.077], [0.0285, 0.0795], [0.0275, 0.0815], [0.021, 0.0858], [0.01, 0.0885], [0.0058, 0.0895], [0.005, 0.092], [0.0085, 0.0955], [0.0095, 0.099], [0.0075, 0.1025], [0, 0.104]], circle(18));
  const spout = (t: number): Vec => [0.047 + 0.056 * t + 0.006 * sin(t * PI), 0.033 + 0.05 * t ** 1.5, 0];
  clay.rod(spout, (t) => between(0.0165, 0.0062, t ** 0.65) + 0.0012 * soft(0, 1, (t - 0.88) / 0.12), 10, 12);
  clay.tint = [0.05, 0.025, 0.012];
  clay.rod((t) => plus(spout(1), [0.0004, 0.0006, 0], t), 0.0052, 1, 12);
  // Cane, wound round itself, through two loops on the shoulders.
  clay.tint = GLAZE;
  for (const side of [-1, 1]) clay.rod((t) => [side * (0.041 + 0.0105 * sin(t * PI)), 0.0685 + 0.0105 * sin(t * PI) + 0.004 * (1 - t), 0.0085 * cos(t * PI)], 0.0033, 8, 6);
  clay.tint = CANE;
  const cane = (t: number): Vec => {
    const a = between(-0.12, PI + 0.12, t);
    return [-cos(a) * (0.05 + 0.006 * sin(a) ** 2), 0.081 + 0.0845 * sin(a), 0.001 * sin(t * 23)];
  };
  clay.rod(cane, (t) => 0.0037 + 0.0009 * soft(0, 1, (0.3 - abs(t - 0.5)) / 0.02) + 0.0004 * sin(t * 90), 36, 6);

  for (const [n, [x, z]] of ([[0.095, -0.066], [0.128, 0.052]] as const).entries()) {
    const cup = it.of('clay', TERRACOTTA, moved([x, FLOOR, z]));
    cup.lathe([[0.0175, 0], [0.018, 0.004], [0.0225, 0.0075], [0.0265, 0.0125]], circle(22));
    cup.tint = GLAZE;
    const r = 0.034 + 0.0008 * n;
    cup.lathe([[0.0263, 0.0118], [0.0275, 0.0128], [0.0315, 0.022], [r - 0.0008, 0.034], [r, 0.0425], [r - 0.0008, 0.0437], [r - 0.002, 0.0432], [r - 0.0035, 0.034]], circle(22));
    cup.tint = BREW;
    cup.lathe([[r - 0.0028, 0.0352 - 0.001 * n], [0, 0.0352 - 0.001 * n]], circle(22));
  }
  return it;
}

/** Sat on for years: wide and low, and not quite even. */
function pouf(): Model {
  const it = new Model();
  const [SEAMS, WIDEST, R]: [number, number, number] = [14, 0.13, 0.278];
  const [WOOL, THREAD]: [Vec, Vec] = [[0.62, 0.51, 0.35], [0.36, 0.25, 0.14]];
  const place = (u: number, v: number): Vec => {
    const a = u * 2 * PI;
    const b = between(-1.52, 1.569, v);
    const uneven = 0.984 + 0.009 * sin(a + 1) + 0.007 * sin(2 * a + 0.4);
    // Drawn in a little at each seam, and more the nearer to the button.
    const seam = (1 - abs(sin((a * SEAMS) / 2))) ** 2.2;
    const r = R * uneven * max(0, cos(b)) ** (b < 0 ? 0.42 : 0.56) * (1 - 0.013 * seam);
    const middle = Math.exp(-((r / 0.085) ** 2));
    const y = b < 0 ? WIDEST * (1 - abs(sin(b)) ** 0.58) : WIDEST + max(0, sin(b)) ** 0.62 * (0.212 + 0.012 * sin(a + 2.2) * (r / R) - 0.05 * middle - (0.006 + 0.01 * middle) * seam * min(1, r / 0.03));
    return [sin(a) * r, max(0, y), cos(a) * r];
  };
  it.of('knit').sheet(SEAMS * 8, 26, place, (u, v) => mixed(WOOL, THREAD, 0.55 * max(0, 1 - abs(sin(u * PI * SEAMS)) / 0.3) * soft(0, 1, v / 0.2)));
  // A cord where the top is sewn to the sides.
  it.of('knit', THREAD).rod((t) => place(t, 0.71), 0.0032, SEAMS * 6, 5);
  it.of('fabric', THREAD, moved([0, place(0, 1)[1] - 0.004, 0])).lathe([[0.02, 0], [0.024, 0.003], [0.024, 0.007], [0.02, 0.0115], [0.011, 0.014], [0, 0.0145]], circle(24));
  return it;
}

export const lounge: Record<string, () => Model> = { cabinet, turntable, globe, tea, pouf };

/** Jute, before the door to the plaza. */
export function mat(it: Model): void {
  const [x0, x1, z0, z1] = [59.36, 61.54, 42.17, 43.83];
  const [JUTE, DARK]: [Vec, Vec] = [[0.5, 0.335, 0.165], [0.33, 0.2, 0.09]];
  const ROWS = 90;
  const wide = (x1 - x0) / ROWS;
  // Woven in thick rows, some of them cream, the same from both ends.
  const cream = (i: number): boolean => [7, 8, 11, 14, 15].includes(min(i, ROWS - 1 - i));
  for (let i = 0; i < ROWS; i++) {
    const tint = plus([0, 0, 0], cream(i) ? CREAM : JUTE, between(0.9, 1.08, shaken(i, 12)));
    // No higher than that, or the rows would flicker from the other end of the room.
    it.of('knit', tint).sheet(4, 1, (u, v) => [x0 + (i + u) * wide, 0.0085 + 0.0016 * sin(PI * u), between(z1, z0, v)]);
  }
  for (const z of [z0, z1]) it.of('knit', DARK).rod((t) => [between(x0, x1, t), 0.0055, z], 0.0055, 1, 8);
  for (const [x, out] of [[x0, -1], [x1, 1]] as const) {
    it.of('knit', DARK).rod((t) => [x, 0.0055, between(z0, z1, t)], 0.0055, 1, 8);
    for (let i = 0; i < 76; i++) {
      const z = between(z0 + 0.01, z1 - 0.01, i / 75);
      const [aside, long] = [0.016 * (shaken(i, out, 1) - 0.5), between(0.035, 0.05, shaken(i, out, 2))];
      it.of('knit', JUTE).rod((t) => [x + out * long * t, 0.0052, z + aside * t], (t) => 0.0036 + 0.0012 * t, 1, 4);
    }
  }
}
