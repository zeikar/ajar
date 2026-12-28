import type { Vec } from '../sim/world';
import type { Part } from './city';
import type { Bend, Form } from './forms';
import { across, chain, circle, Model, moved, plus, soft, turned, unit, X, Z } from './forms';
import { between } from './scenery';

const { PI, abs, acos, asin, cos, max, min, sign, sin, sqrt } = Math;

/** Where the middles of the wheels are, told from the middle of the car on the ground, with -z ahead: those in front, then those behind. */
export const HUBS: readonly Vec[] = [[-0.545, 0.31, -0.85], [0.545, 0.31, -0.85], [-0.545, 0.31, 0.85], [0.545, 0.31, 0.85]];
/** How big a wheel is, which stands on the ground. */
export const TYRE = 0.31;
/** The middle of the steering wheel, how far it leans back from upright, in radians, and how big round it is to the middle of its rim. */
export const HELM = { at: [0, 0.87, -0.43] as Vec, lean: 0.55, round: 0.16 };

const TEAL: Vec = [0.021, 0.16, 0.128];
/** Warmer than what else is cream, since half of it is always in the shade, where all is blue. */
const CREAM: Vec = [0.75, 0.54, 0.32];
const RUBBER: Vec = [0.018, 0.018, 0.02];
/** What nobody looks at: the floor, the wheel arches and all that is below. */
const DARK: Vec = [0.026, 0.027, 0.03];
const SOOT: Vec = [0.012, 0.012, 0.013];
const LEATHER: Vec = [0.21, 0.075, 0.026];
const CANVAS: Vec = [0.8, 0.7, 0.55];
const SIDES = [-1, 1] as const;

// The body is one curved thing, cut open for the wheels and for whoever sits in it. Its panels are all taken from the few functions here, so they fit.

const pow = (x: number, n: number): number => sign(x) * abs(x) ** n;
const steps = (a: number, b: number, n: number): number[] => Array.from({ length: n + 1 }, (_, i) => between(a, b, i / n));
/** Between a circle and a square, the squarer the higher `n`. */
const oval = (points: number, n: number): ReturnType<typeof circle> =>
  circle(points).map(([c, s]) => {
    const [x, z] = [pow(c, 2 / n), pow(s, 2 / n)];
    const [nx, , nz] = unit([pow(x, n - 1), 0, pow(z, n - 1)]);
    return [x, z, nx, nz];
  });

/** How square it is, seen from ahead. */
const N = 3.8;
/** How square its two ends are, seen from the side and from above. */
const Q = 2.6;
/** Where the painted body stops and the bumpers begin. */
const SEAM = 0.5;
/** Its nose and its tail: where they begin to close, and how long that takes. */
const ENDS = [{ from: 1.185, long: 0.138 }, { from: 1.2, long: 0.13 }] as const;
/** The wheel arches: as wide as the springs give, and how far in they go. Those in front leave room for the wheels to turn. */
const ARCH = { y: 0.355, r: 0.368, z: 0.85, front: 0.3, back: 0.42 };
const [SILL, FLOOR] = [0.27, 0.25];
/** The end of the hood, and that of the opening behind the seats. */
const [COWL, DECK] = [-0.66, 1.0];

const wide = (z: number): number => (z < 0 ? soft(0.485, 0.555, (z + 1.35) / 0.75) : soft(0.555, 0.49, (z - 0.95) / 0.4));
const high = (z: number): number => (z < COWL ? 0.83 - 0.1 * ((COWL - z) / 0.6) ** 1.5 : soft(0.83, 0.87, (z + 0.3) / 0.6));
/** How much of its size is left, from 1 to 0 at the tip. */
function left(z: number): number {
  const { from, long } = ENDS[z < 0 ? 0 : 1];
  const off = min(1, max(0, (abs(z) - from) / long));
  return (1 - off ** Q) ** (1 / Q);
}
/** How far out the body is. */
function aside(z: number, y: number): number {
  if (y < SEAM) return wide(z) - 0.2 * (SEAM - y) ** 2;
  const much = left(z);
  return much * wide(z) * max(0, 1 - ((y - SEAM) / (much * (high(z) - SEAM))) ** N) ** (1 / N);
}
/** How high its top is. */
function above(z: number, x: number): number {
  const much = left(z);
  return SEAM + much * (high(z) - SEAM) * max(0, 1 - (abs(x) / (much * wide(z))) ** N) ** (1 / N);
}
/** How high the wheels reach there, or nothing. What ends there keeps a little off, or it would show through the lining. */
function arch(z: number, off = 0): number {
  const [from, r] = [abs(abs(z) - ARCH.z), ARCH.r + off];
  return from < r ? ARCH.y + sqrt(r ** 2 - from ** 2) : 0;
}
const OFF = 0.005;
/** Places along the car over a wheel, told by how far they are from the middle, and evenly round the arch, so that whatever ends there has the same corners. */
const over = (a: number, b: number, n: number): number[] => {
  const round = (off: number): number => acos(max(-1, min(1, (ARCH.z - off) / ARCH.r)));
  return steps(round(a), round(b), n).map((at) => ARCH.z - ARCH.r * cos(at));
};
/** The edge that you step over. */
const edge = (z: number): number => (z < -0.1 ? soft(0.788, 0.495, (z + 0.63) / 0.3) : soft(0.495, 0.835, (z - 0.12) / 0.4));

/** Any skin, at the given numbers. It faces the way of its first one crossed with its second, or the other way. */
function skin(to: Form, us: readonly number[], vs: readonly number[], place: (u: number, v: number) => Vec, way = 1): void {
  const E = 1e-4;
  const by = (u: number, v: number, a: number, b: number): Vec => plus(place(u + a, v + b), place(u - a, v - b), -1);
  to.rows(us.map((u) => vs.map((v) => ({ at: place(u, v), out: plus([0, 0, 0], unit(across(by(u, v, E, 0), by(u, v, 0, E))), way) }))));
}

interface Strip {
  way: (t: number) => Vec;
  /** Which way is its width. */
  side: Vec;
  /** Half its width and half its height. */
  half: readonly [number, number];
  along: number;
  outline: ReturnType<typeof circle>;
  /** How round its ends are. Without that it has none, since they are out of sight or it goes round. */
  blunt?: number;
}
/** Something of the same shape all along a line. */
function strip(to: Form, { way, side, half: [w, h], along, outline, blunt = 0 }: Strip): void {
  const ring = (t: number, inset = 0, shift = 0, lean = 0): { at: Vec; out: Vec }[] => {
    const on = unit(plus(way(t + 1e-3), way(t - 1e-3), -1));
    const v = unit(across(on, side));
    const u = across(v, on);
    const at = plus(way(t), on, shift);
    return outline.map(([x, z, nx, nz]) => {
      const out = unit(plus(plus([0, 0, 0], u, nx / w), v, nz / h));
      return { at: plus(plus(at, u, x * (w - inset)), v, z * (h - inset)), out: unit(plus(plus([0, 0, 0], out, cos(lean)), on, sin(lean))) };
    });
  };
  const end = (t: number, out: number): { at: Vec; out: Vec }[][] => {
    if (!blunt) return [];
    const rings = [PI / 2, PI / 4].map((a) => ring(t, blunt * (1 - cos(a)), out * blunt * (sin(a) - 1), out * a));
    return [rings[0]!.map(({ out: o }) => ({ at: way(t), out: o })), ...rings];
  };
  const inner = blunt ? blunt / Math.hypot(...plus(way(1), way(0), -1)) : 0;
  to.rows([...end(0, -1), ...steps(inner, 1 - inner, along).map((t) => ring(t)), ...end(1, 1).reverse()]);
}

/** The hood with the nose, or the lid behind the seats with the tail. */
function shell(it: Model): void {
  for (const [end, { from, long }] of ENDS.entries()) {
    const way = end ? 1 : -1;
    // Below 0 it is how far round the nose, so that there are enough points where it is round.
    const at = (u: number): [z: number, much: number] => {
      if (u >= 0) return [way * (from - u), 1];
      const a = (-u * PI) / 2;
      return [way * (from + long * sin(a) ** (2 / Q)), cos(a) ** (2 / Q)];
    };
    skin(it.of('clay', TEAL), [-0.9998, ...steps(-0.96, 0, 8), ...over(from, (end ? DECK : -COWL) - 0.015, end ? 4 : 14).slice(1).map((off) => from - off)], steps(-1, 1, end ? 24 : 28), (u, t) => {
      const [z, much] = at(u);
      const tall = much * (high(z) - SEAM);
      const low = asin(min(1, max(0, (arch(z, OFF) - SEAM) / tall)) ** (N / 2));
      const a = PI / 2 - t * (PI / 2 - low);
      return [much * wide(z) * pow(cos(a), 2 / N), SEAM + tall * pow(sin(a), 2 / N), z];
    }, -way);
    // Nobody is to look in between it and the bumper.
    skin(it.of('clay', SOOT), [-0.9998, ...steps(-0.96, 0, 8)], [-1, 1], (u, s) => [s * at(u)[1] * wide(at(u)[0]), SEAM - 0.0005, at(u)[0]], way);
  }
  // The light panel on the hood.
  const [a, b] = [-1.215, -0.755];
  skin(it.of('clay', CREAM), [-1, -0.985, -0.94, -0.85, -0.7, -0.4, 0, 0.4, 0.7, 0.85, 0.94, 0.985, 1], [-1, -0.98, -0.92, -0.6, -0.25, 0.25, 0.6, 0.92, 0.98, 1], (v, s) => {
    const z = between(a, b, (v + 1) / 2);
    const x = s * (soft(0.2, 0.275, (v + 1) / 2) - 0.05 * (1 - (1 - min(1, abs(v)) ** 12) ** 0.5));
    return [x, above(z, x) + 0.006 * (1 - max(abs(v), abs(s)) ** 40) - 0.0005, z];
  }, 1);
}

/** What is left of the sides, with the edge that you step over, and the inside of them. */
function sides(it: Model): void {
  const R = ARCH.r;
  const [ahead, behind] = [-ARCH.z + R, ARCH.z - R];
  // Where the arches begin there are two close together, one on either side of the corner.
  const zs = [...over(-COWL, -ahead, 6).map((off) => -off), ahead + OFF - 1e-3, ...steps(ahead + OFF + 1e-3, behind - OFF - 1e-3, 16), behind - OFF + 1e-3, ...over(behind, DECK, 8)];
  const round = oval(8, 2);
  for (const s of SIDES) {
    skin(it.of('clay', TEAL), zs, [0, 0.4, 0.7, 0.88, 1], (z, v) => {
      const y = between(max(SILL, arch(z, OFF)), edge(z), v);
      return [s * aside(z, y), y, z];
    }, -s);
    const inside = (z: number, y: number): number => s * (aside(z, y) - 0.032);
    // Here the corners are seen, so it is in three pieces.
    const pieces = [zs.filter((z) => z < ahead + OFF), steps(ahead, behind, 16), zs.filter((z) => z > behind - OFF)];
    for (const [i, piece] of pieces.entries()) {
      skin(it.of('clay', TEAL), piece, [0, 0.5, 0.85, 1], (z, v) => {
        const y = between(i === 1 ? FLOOR - 0.01 : arch(z, OFF), edge(z), v);
        return [inside(z, y), y, z];
      }, s);
    }
    strip(it.of('clay', CREAM), {
      way: (t) => {
        const z = between(COWL - 0.01, DECK + 0.014, t);
        return [s * (aside(z, edge(z)) - 0.012), edge(z) + 0.004, z];
      },
      side: [1, 0, 0], half: [0.026, 0.018], along: 26, outline: round, blunt: 0.01,
    });
    // Where doors would be there are only their joints.
    for (const [z, to] of [[-0.425, edge(-0.425) - 0.014], [0.43, edge(0.43) - 0.014]] as const) {
      skin(it.of('clay', SOOT), [z - 0.0022, z + 0.0022], steps(SILL, to, 9), (at, y) => [s * (aside(at, y) + 0.0018), y, at], -s);
    }
    strip(it.of('clay', CREAM), { way: (t) => [s * 0.558, 0.237, between(-0.488, 0.488, t)], side: [1, 0, 0], half: [0.03, 0.051], along: 1, outline: oval(16, 5) });
    mudguard(it, s, -1);
    mudguard(it, s, 1);

    // A padded panel to lean the knee on, with a strap to hold on to.
    const panel: Bend = ([x, y, z]) => [inside(z, y) - s * x, y, -0.04 - s * z];
    it.of('clay', DARK, panel).pad([-0.01, 0.285, -0.235], [0.016, 0.455, 0.235], 0.012, 1, [1, 1, 2]);
    strip(it.of('clay', LEATHER, panel), { way: (t) => [0.016 + 0.05 * t * (1 - t), 0.406, between(-0.115, 0.115, t)], side: [0, 1, 0], half: [0.014, 0.0025], along: 5, outline: oval(6, 3) });
    for (const z of [-0.14, 0.06]) it.of('gold', undefined, chain(turned(2, (-s * PI) / 2), moved([s * (inside(z, 0.406) * s - 0.021), 0.406, z]))).lathe([[0.008, -0.004], [0.007, 0.004], [0, 0.006]], circle(8));
  }
  strip(it.of('clay', CREAM), { way: (t) => { const x = between(-0.4, 0.4, t); return [x, above(DECK, x) - 0.002, DECK]; }, side: [0, 0, 1], half: [0.024, 0.018], along: 12, outline: round, blunt: 0.01 });
}

function mudguard(it: Model, s: number, end: number): void {
  const [deep, R] = [end < 0 ? ARCH.front : ARCH.back, ARCH.r];
  const on = (a: number, r: number): [y: number, z: number] => [ARCH.y + r * sin(a), end * (ARCH.z + r * cos(a))];
  // Of its outline only what is not in the body, stretched so that it ends right behind the paint: any further in it would show inside.
  const all = oval(10, 4.5);
  const outline = [...all.slice(7), ...all.slice(1, 4)];
  const [least, most] = [0.55 + 0.1 * outline[0]![0], 0.65];
  const fit: Bend = ([x, y, z]) => [s * (most - ((most - abs(x)) * (most - aside(z, y) + 0.03)) / (most - least)), y, z];
  strip(it.of('clay', CREAM, fit), {
    // From low down at the bumper over the wheel to the sill.
    way: (t) => {
      const [y, z] = on(between(0.36, PI + 0.2, t), ARCH.r + 0.023);
      return [s * 0.55, y, z];
    },
    side: [s, 0, 0], half: [0.1, 0.019], along: 22, outline, blunt: 0.012,
  });
  // Down on both sides it is straight.
  const lining = it.of('clay', SOOT);
  const round = (a: number): [number, number] => {
    const [y, z] = on(min(PI, max(0, a)), ARCH.r);
    return [y - 0.15 * (max(0, -a, a - PI) / 0.4), z];
  };
  // Under the mudguard it is as wide as that is.
  for (const [turn, wider] of [[[-0.4, 0, 0.2, 0.39], 0], [[0.39, ...steps(0.5, PI, 11), PI + 0.16], 1], [[PI + 0.14, PI + 0.4], 0]] as const) {
    skin(lining, turn, [0, 1], (a, v) => {
      const [y, z] = round(a);
      return [s * between(deep - 0.004, wider ? 0.638 : wide(z) - 0.008, v), y, z];
    }, s * end);
  }
  // The two go through each other a little, so that there is no crack.
  skin(lining, [ARCH.z - R - OFF, ...over(ARCH.z - R, ARCH.z + R, 12), ARCH.z + R + OFF], [0, 1], (off, v) => [s * deep, between(0.205, max(ARCH.y, arch(off, 2 * OFF)), v), end * off], -s * end);
  lining.rod((t) => [s * between(deep - 0.01, 0.47, t), HUBS[0]![1], end * ARCH.z], 0.03, 1, 6);
}

/** What feet and seats stand in. */
function tub(it: Model): void {
  const dark = it.of('clay', DARK);
  const { front, back, z, r } = ARCH;
  dark.pad([-0.53, 0.185, -0.49], [0.53, FLOOR, 0.49], 0.004, 1);
  dark.pad([-front, 0.205, -1.225], [front, FLOOR - 0.001, -0.47], 0.004, 1);
  dark.pad([-back, 0.205, 0.47], [back, FLOOR - 0.001, 1.225], 0.004, 1);
  // Ribs, so that nobody slips.
  for (let i = 0; i < 9; i++) strip(dark, { way: (t) => [-0.24 + i * 0.06, FLOOR - 0.02 * (2 * t - 1) ** 8, between(-0.92, -0.32, t)], side: [1, 0, 0], half: [0.017, 0.005], along: 5, outline: oval(6, 3) });
  for (const s of SIDES) {
    for (const [end, deep] of [[-1, front - 0.018], [1, back - 0.018]] as const) {
      const [near, far] = end < 0 ? [z - r - 0.012, 0.99] : [z - r - 0.012, DECK];
      const lid = (at: number): number => arch(at, 3 * OFF);
      const zs = [near, ...over(near, far, 8)].map((at) => end * at);
      skin(dark, zs, [0, 1], (at, v) => [s * deep, between(FLOOR - 0.01, lid(at), v), at], s);
      skin(dark, zs, [0, 1], (at, v) => [s * between(deep, wide(at) - 0.02, v), lid(at), at], s);
      skin(dark, [deep, wide(near) - 0.02], [FLOOR - 0.01, lid(near)], (x, y) => [s * x, y, end * near], -s * end);
    }
  }
  skin(dark, [-1, 1], [FLOOR - 0.01, 0.4, 0.6, 0.71, 0.711, 0.75, 0.79, 0.82], (s, y) => [s * (y < 0.7105 ? back - 0.018 : aside(DECK, y) - 0.03), y, DECK - 0.002], -1);
  skin(dark, [-0.29, 0.29], [FLOOR - 0.01, 0.75], (x, y) => [x, y, -0.93 - 0.12 * (y - FLOOR)], 1);
  skin(dark, [-0.4, 0.4], [-1.02, -0.6], (x, at) => [x, 0.745, at], 1);
}

/** Two dials, and a shelf on both sides of them. */
function dash(it: Model): void {
  // Narrower to the top, as the hood is.
  const fit: Bend = ([x, y, z]) => [x * (1 - 2.1 * max(0, y - 0.74)), y + 0.022 * (1 - (x / 0.47) ** 2), z];
  strip(it.of('clay', DARK, fit), { way: (t) => [between(-0.47, 0.47, t), 0.772, -0.585], side: [0, 0, 1], half: [0.11, 0.022], along: 8, outline: oval(14, 5) });
  it.of('clay', TEAL).pad([-0.46, 0.69, -0.66], [0.46, 0.775, -0.61], 0.004, 1);
  it.of('timber', X).pad([-0.462, 0.694, -0.63], [0.462, 0.708, -0.478], 0.005, 1);
  it.of('clay', CREAM).pad([-0.462, 0.69, -0.484], [0.462, 0.724, -0.472], 0.005, 1);

  const lean: Bend = chain(turned(0, -HELM.lean), moved([0, 0.796, -0.565]));
  it.of('clay', DARK, lean).pad([-0.175, -0.075, -0.06], [0.175, 0.06, 0.06], 0.034, 2);
  for (const s of SIDES) {
    const place = chain(turned(0, PI / 2), moved([s * 0.092, 0.008, 0.06]), lean);
    it.of('gold', undefined, place).lathe([[0.053, -0.004], [0.053, 0.005], [0.049, 0.008], [0.046, 0.005], [0.046, 0]], circle(18));
    it.of('clay', CREAM, place).lathe([[0.047, 0.002], [0, 0.002]], circle(18));
    const face = (turn: number, tint: Vec, from: number, to: number, half: number, up: number): void => {
      it.of('clay', tint, chain(turned(2, turn), moved([s * 0.092, 0.008, 0.06 + up]), lean)).sheet(1, 1, (u, v) => [between(-half, half, u) * (v > 0.5 && tint !== DARK ? 0.4 : 1), between(from, to, v), 0]);
    };
    for (let i = 0; i <= 8; i++) face(2.2 - i * 0.55, DARK, i % 4 ? 0.036 : 0.031, 0.042, 0.0012, 0.003);
    face(s < 0 ? 1.9 : 0.5, [0.5, 0.06, 0.02], -0.01, 0.036, 0.0025, 0.005);
    it.of('clay', DARK, place).lathe([[0.006, 0.002], [0.006, 0.006], [0, 0.007]], circle(8));
    for (const x of [0.235, 0.275]) it.of('gold', undefined, chain(turned(0, PI / 2), moved([s * x, 0.774, -0.474]))).lathe([[0.006, 0], [0.011, 0.006], [0.011, 0.014], [0, 0.017]], circle(10));
  }
  const back: Vec = [0, -sin(HELM.lean), -cos(HELM.lean)];
  it.of('clay', RUBBER).rod((t) => plus(HELM.at, back, between(0.018, 0.14, t)), (t) => 0.02 + 0.012 * t, 1, 12);
}

/** Between the feet of its frame it follows the hood. */
function windscreen(it: Model): void {
  const foot = (x: number): number => 0.797 + 0.036 * (1 - (x / 0.45) ** 2);
  const pane = (x: number, y: number): Vec => [x, y, -0.675 + 0.571 * (y - 0.8) - 0.03 * (1 - (x / 0.45) ** 2)];
  const on = (a: number, inset: number): Vec => {
    const [c, s] = [pow(cos(a), 2 / 7), pow(sin(a), 2 / 7)];
    const v = (s + 1) / 2;
    const x = c * (between(0.452, 0.388, v) - inset);
    return pane(x, between(foot(x) + inset, 1.146 - inset, v));
  };
  const round = (t: number, inset: number): Vec => on(2 * PI * t, inset);
  strip(it.of('clay', CREAM), { way: (t) => round(t, 0), side: [0, 0, 1], half: [0.014, 0.014], along: 32, outline: oval(8, 2.6) });
  strip(it.of('clay', RUBBER), { way: (t) => round(t, 0.016), side: [0, 0, 1], half: [0.008, 0.006], along: 32, outline: oval(4, 2) });
  // Glass has only one side, so it takes two.
  for (const s of SIDES) {
    it.of('pane').rows([0, 0.6, 1].map((k) => steps(0, 1, 32).map((t) => {
      const [x, y] = round(t, 0.016);
      const [px, py] = [x * k, between(0.975, y, k)];
      const out = plus([0, 0, 0], unit([(-0.06 * px) / 0.45 ** 2, -0.571, 1]), s);
      return { at: plus(pane(px, py), out, 0.002), out };
    })));
  }
  for (const s of SIDES) {
    it.of('clay', RUBBER).rod((t) => [s * between(0.47, 0.606, t), 0.752 + 0.1 * t ** 1.5, -0.6 + 0.02 * t], (t) => 0.013 - 0.004 * t, 4, 8);
    const back = chain(turned(0, PI / 2), moved([s * 0.614, 0.898, -0.54]));
    const plate = oval(18, 3.4).map(([x, z, nx, nz]) => [x, z * 0.76, nx, nz] as const);
    it.of('clay', CREAM, back).lathe([[0, -0.093], [0.024, -0.09], [0.05, -0.08], [0.069, -0.055], [0.074, -0.022], [0.072, 0], [0.066, 0.005], [0.062, 0]], plate);
    it.of('clay', [0.4, 0.5, 0.55], back).lathe([[0.063, 0.001], [0, 0.001]], plate);
  }
}

/** Something let into the bumper: a rounded frame with something else in it. */
function port(it: Model, face: (x: number, y: number) => Vec, [x, y]: readonly [number, number], [w, h]: readonly [number, number], fill: Form, dome: number): void {
  const round = (a: number, much = 1): Vec => face(x + much * w * pow(cos(a), 0.7), y + much * h * pow(sin(a), 0.7));
  const ring = (much: number, up: number): { at: Vec; out: Vec }[] =>
    steps(0, 2 * PI, 12).map((a) => ({ at: plus(round(a, much), [0, 0, -1], up), out: unit([dome * 20 * much * cos(a), dome * 20 * much * sin(a), -1]) }));
  fill.rows([ring(1, 0.002), ...(dome ? [ring(0.7, 0.002 + dome * 0.7)] : []), ring(0, 0.002 + dome)]);
  strip(it.of('clay', CREAM), { way: (t) => round(2 * PI * t), side: [0, 0, 1], half: [0.006, 0.005], along: 12, outline: oval(5, 2) });
}

function bumpers(it: Model): void {
  const [y, h, n, q, from, long] = [0.35, 0.15, 4.4, 3, 1.215, 0.135];
  const w = (at: number): number => 0.506 - 0.05 * soft(0, 1, (0.42 - at) / 0.22);
  for (const end of SIDES) {
    skin(it.of('clay', CREAM), [-0.12, ...steps(0, 0.94, end < 0 ? 7 : 5), 0.9998], steps(0, 2 * PI, end < 0 ? 32 : 24), (u, a) => {
      const b = (max(0, u) * PI) / 2;
      const much = cos(b) ** (2 / q);
      const at = y + much * h * pow(sin(a), 2 / n);
      return [much * w(at) * pow(cos(a), 2 / n), at, end * (from + long * sin(b) ** (2 / q) + 0.1 * min(0, u))];
    }, -end);
    // At the very tip there is a pinhole.
    skin(it.of('clay', CREAM), [-0.004, 0.004], [y - 0.004, y + 0.004], (x, at) => [x, at, end * (from + long - 0.0005)], end);
  }
  const face = (x: number, at: number): Vec => {
    const much = (abs(x / w(at)) ** n + abs((at - y) / h) ** n) ** (1 / n);
    return [x, at, -from - long * max(0, 1 - much ** q) ** (1 / q)];
  };
  for (const x of [-0.144, -0.048, 0.048, 0.144]) port(it, face, [x, 0.33], [0.025, 0.062], it.of('clay', SOOT), 0);
  for (const s of SIDES) port(it, face, [s * 0.352, 0.362], [0.029, 0.076], it.of('paper', [1.8, 1.55, 1.25]), 0.006);
}

function lamps(it: Model): void {
  /** Where the paint is, found from ahead or from behind. */
  const paint = (x: number, y: number, end: number): number => {
    let [near, far] = [1, 1.34];
    for (let i = 0; i < 24; i++) {
      const z = (near + far) / 2;
      if (above(end * z, x) > y && left(end * z) > 0) near = z;
      else far = z;
    }
    return end * near;
  };
  for (const s of SIDES) {
    const front = chain(turned(0, -PI / 2 + 0.06), turned(1, -s * 0.1), moved([s * 0.325, 0.614, paint(0.325, 0.614, -1) - 0.004]));
    const R = 0.09;
    it.of('clay', CREAM, front).lathe([[R, -0.07], [R, 0.008], [R - 0.004, 0.016], [R - 0.011, 0.019], [R - 0.018, 0.015], [R - 0.02, 0.002]], circle(20));
    it.of('clay', [0.34, 0.32, 0.28], front).lathe([[R - 0.019, 0.003], [0.05, 0.012], [0, 0.017]], circle(18));
    it.of('paper', [2.1, 1.8, 1.4], front).lathe([[0.054, 0.0125], [0.05, 0.0165], [0, 0.021]], oval(16, 3).map(([x, z, nx, nz]) => [x, z * 0.62, nx, nz]));
    const back = chain(turned(0, PI / 2 - 0.06), turned(1, s * 0.12), moved([s * 0.355, 0.62, paint(0.355, 0.62, 1)]));
    it.of('clay', CREAM, back).lathe([[0.044, -0.05], [0.044, 0.006], [0.04, 0.011], [0.034, 0.011], [0.033, 0.002]], circle(14));
    it.of('paper', [1.5, 0.12, 0.05], back).lathe([[0.034, 0.004], [0.022, 0.011], [0, 0.014]], circle(14));
  }
}

/** Leather over something soft, sewn together along a line on both sides, at `seam`, and along those at `across`. It is told flat, 1 to each side and 1 up, with its front towards +z. */
function quilt(to: Form, half: number, long: number, thick: number, seam: number, rows: readonly number[]): void {
  const near = (x: number, wide: number): number => Math.exp(-((x / wide) ** 2));
  const sewn = (at: readonly number[], ends: readonly number[], off: number): number[] => [...ends, ...at.flatMap((x) => [x - off, x, x + off])].sort((a, b) => a - b);
  const us = sewn([-seam, seam], [-1, -0.985, -0.93, -0.8, 0, 0.8, 0.93, 0.985, 1], 0.045);
  const vs = sewn(rows, [0, 0.015, 0.06, 0.92, 0.98, 1], 0.028);
  skin(to, us, vs, (u, v) => {
    const [a, b] = [min(1, abs(u)), min(1, abs(2 * v - 1))];
    const full = thick * (1 - a ** 9) ** 0.5 * (1 - b ** 14) ** 0.5;
    const bolster = 0.024 * soft(0, 1, (a - seam + 0.04) / 0.25);
    const stitched = near(a - seam, 0.045) + rows.reduce((sum, row) => sum + near(v - row, 0.024) * (a < seam ? 1 : 0.35), 0);
    return [u * half, v * long, full * (1 + (bolster - 0.009 * min(1, stitched)) / thick)];
  });
}

/** `at` is where the cushion meets the back rest, on top. `deep` is how long the cushion is and `tall` how high the back rest. */
function seat(it: Model, at: Vec, deep: number, tall: number, lean: number): void {
  const here = moved(at);
  const slim: Bend = ([x, y, z]) => [x * (1 - 0.22 * soft(0, 1, (y / tall - 0.4) / 0.6)), y, z];
  const back: Bend = chain(slim, turned(0, lean), here);
  const top = tall * 0.7;
  quilt(it.of('clay', CREAM, chain(turned(0, -PI / 2), moved([0, -0.09, 0.03]), here)), 0.212, deep + 0.03, 0.09, 0.58, [0.45]);
  quilt(it.of('clay', CREAM, chain(turned(1, PI), moved([0, -0.05, 0.075]), back)), 0.212, top + 0.05, 0.075, 0.58, [0.55]);
  it.of('clay', CREAM, back).pad([-0.206, top - 0.004, -0.006], [0.206, tall, 0.08], 0.036, 3, [2, 1, 1]);
  it.of('clay', RUBBER, back).pad([-0.217, -0.13, 0.04], [0.217, tall - 0.014, 0.115], 0.036, 2);
  it.of('clay', RUBBER, here).pad([-0.205, -0.15, -deep + 0.012], [0.205, -0.075, 0.06], 0.02, 1);
  it.of('clay', DARK).pad([-0.17, FLOOR - 0.01, at[2] - deep + 0.06], [0.17, at[1] - 0.13, at[2] + 0.04], 0.02, 1);
}

function luggage(it: Model): void {
  const [Y0, Z0] = [0.892, 1.185];
  for (const x of [-0.27, 0.27]) {
    it.of('timber', Z).pad([x - 0.018, Y0 - 0.022, 1.05], [x + 0.018, Y0, 1.325], 0.004, 1);
    for (const z of [1.08, 1.27]) it.of('clay', RUBBER).rod((t) => [x, between(above(z, x) - 0.01, Y0 - 0.015, t), z], 0.011, 1, 6);
  }
  for (const z of [1.09, 1.153, 1.217, 1.28]) it.of('timber', X).pad([-0.4, Y0, z - 0.024], [0.4, Y0 + 0.014, z + 0.024], 0.004, 1);
  for (const z of [1.043, 1.332]) it.of('timber', X).pad([-0.4, Y0 - 0.016, z - 0.008], [0.4, Y0 + 0.036, z + 0.008], 0.004, 1);

  const [R, K, LONG] = [0.09, 0.87, 0.365];
  const middle: Vec = [0, Y0 + 0.014 + R * 0.98, Z0];
  const roll = chain(turned(1, -0.9), turned(2, -PI / 2), moved(middle));
  const canvas = it.of('fabric', CANVAS, roll);
  const turns = 18;
  canvas.lathe([[0, 0.008 - LONG], [R, 0.008 - LONG], [R, LONG - 0.008], [0, LONG - 0.008]], circle(turns));
  // Each ring at its ends begins where the one round it stops, which makes one long spiral.
  const spiral = circle(turns).map(([c, s], i) => {
    const r = K ** (1 - i / turns);
    return [c * r, s * r, c, s] as const;
  });
  const end = [0, 1, 2, 3].flatMap((i) => [[R * K ** i, LONG - 0.008], [R * K ** i * 0.94, LONG], [R * K ** (i + 1) * 1.04, LONG]] as const);
  canvas.lathe(end, spiral);
  canvas.lathe(end.map(([r, y]) => [r, -y] as const).reverse(), spiral);
  for (const x of [-0.2, 0.2]) {
    const r = R + 0.002;
    const [low, bow] = [middle[1] - Y0 - 0.01, PI * r];
    const all = 2 * low + bow;
    strip(it.of('clay', LEATHER), {
      way: (t) => {
        const far = t * all;
        if (far < low) return [x, Y0 + 0.01 + far, Z0 - r];
        if (far > low + bow) return [x, middle[1] - (far - low - bow), Z0 + r];
        const a = (far - low) / r;
        return [x, middle[1] + r * sin(a), Z0 - r * cos(a)];
      },
      side: [1, 0, 0], half: [0.017, 0.003], along: 15, outline: oval(6, 5),
    });
    const tip = 0.7;
    it.of('gold', undefined, chain(turned(0, -tip), moved([x, middle[1] + (r + 0.001) * sin(tip), Z0 - (r + 0.001) * cos(tip)]))).pad([-0.023, -0.017, -0.003], [0.023, 0.017, 0.002], 0.002, 1);
  }
}

/** All of it but the wheels and what it is steered with. */
export function bodywork(): Part[] {
  const it = new Model();
  shell(it);
  sides(it);
  tub(it);
  dash(it);
  windscreen(it);
  bumpers(it);
  lamps(it);
  seat(it, [0, 0.52, 0.165], 0.47, 0.46, 0.13);
  seat(it, [0, 0.55, 0.85], 0.36, 0.555, 0.03);
  luggage(it);
  const bar = (t: number): Vec => {
    const a = PI * t;
    const up = pow(sin(a), 0.8);
    return [0.352 * pow(cos(a), 0.8), 0.835 + 0.347 * up, 0.95 + 0.07 * up];
  };
  strip(it.of('gold'), { way: bar, side: [0, 0, 1], half: [0.018, 0.018], along: 20, outline: oval(8, 2) });
  for (const s of SIDES) it.of('gold', undefined, moved([s * 0.352, 0.838, 0.95])).lathe([[0.03, -0.01], [0.03, 0.012], [0.026, 0.016], [0.018, 0.016]], circle(12));
  return it.parts();
}

/** The wheel on the right, told from its middle, with its outside towards +x. */
export function wheel(): Part[] {
  const it = new Model();
  const out = turned(2, -PI / 2);
  const circled = circle(26);
  const [IN, OUT, HALF] = [0.182, 0.288, 0.09];
  /** The tyre without its tread, from one side over the top to the other. */
  const skinned = (b: number): [r: number, y: number] => {
    const a = (b * PI) / 2;
    return [IN + (OUT - IN) * pow(cos(a), 0.75), HALF * pow(sin(a), 0.75)];
  };
  it.of('clay', RUBBER, out).lathe(steps(-1, 1, 10).map(skinned), circled);

  /** On the tyre: how far round, how far across, and how far off it. */
  const on = (a: number, b: number, up: number): [at: Vec, out: Vec] => {
    const [r, y] = skinned(b);
    const [r1, y1] = skinned(b + 0.01);
    const [r0, y0] = skinned(b - 0.01);
    const [nr, ny] = unit([y1 - y0, r0 - r1, 0]);
    const n: Vec = [ny, nr * cos(a), nr * sin(a)];
    return [plus([y, r * cos(a), r * sin(a)], n, up), n];
  };
  /** Seen from above, clockwise: how far round and how far across. */
  const lug = (a: number, b: number, corners: readonly (readonly [number, number])[]): void => {
    const ring = (much: number, up: number, lean: number): { at: Vec; out: Vec }[] =>
      [...corners, corners[0]!].map(([da, db]) => {
        const [at, n] = on(a + da * much, b + db * much, up);
        const [middle] = on(a, b, up);
        return { at, out: unit(plus(plus([0, 0, 0], unit(plus(at, middle, -1)), 1 - lean), n, lean)) };
      });
    it.of('clay', [0.03, 0.03, 0.033]).rows([ring(1.08, -0.002, 0.1), ring(1, 0.016, 0.45), ring(0.84, TYRE - OUT, 0.95), ring(0, TYRE - OUT, 1)]);
  };
  const ROUND = 16;
  const each = (2 * PI) / ROUND;
  for (let i = 0; i < ROUND; i++) {
    for (const s of SIDES) {
      const a = (i + (s > 0 ? 0.5 : 0)) * each;
      const at = (corners: readonly (readonly [number, number])[]): (readonly [number, number])[] => corners.map(([x, y]) => [x * each, s * y]);
      lug(a, s * 0.2, at([[-0.4, -0.1], [-0.12, -0.17], [0.38, -0.1], [0.42, 0.1], [0.1, 0.17], [-0.38, 0.08]]));
      lug(a + each * 0.5, s * 0.6, at([[-0.4, -0.12], [0, -0.2], [0.4, -0.12], [0.4, 0.2], [0, 0.26], [-0.4, 0.2]]));
    }
  }

  // The outside: a lip, a dish and a cap. The inside is only dark.
  it.of('clay', CREAM, out).lathe([[0.176, 0.03], [0.19, 0.076], [0.187, 0.084], [0.179, 0.085], [0.17, 0.078], [0.163, 0.05], [0.15, 0.04], [0.095, 0.046], [0.085, 0.064], [0.074, 0.07], [0.056, 0.07], [0.052, 0.078], [0.03, 0.084], [0, 0.085]], circled);
  it.of('clay', DARK, out).lathe([[0, -0.04], [0.06, -0.04], [0.07, -0.02], [0.165, -0.02], [0.175, -0.07], [0.187, -0.078]], circle(16));
  for (let i = 0; i < 6; i++) {
    it.of('clay', SOOT, chain(turned(1, (i * PI) / 3), out)).lathe([[0.017, 0], [0.015, 0.0035], [0, 0.0035]], circle(8).map(([x, z, nx, nz]) => [x * 0.62, z * 1.25, nx, nz]), [0.123, 0.0415, 0]);
  }
  return it.parts();
}

/** What it is steered with, told from its middle, flat against z. Its front is towards +z. */
export function helm(): Part[] {
  const it = new Model();
  const R = HELM.round;
  strip(it.of('clay', RUBBER), { way: (t) => [R * cos(2 * PI * t), R * sin(2 * PI * t), 0], side: [0, 0, 1], half: [0.014, 0.0145], along: 36, outline: oval(8, 2) });
  for (const a of [-0.12, PI + 0.12, -PI / 2]) {
    strip(it.of('clay', RUBBER), { way: (t) => [cos(a) * between(0.03, R - 0.004, t), sin(a) * between(0.03, R - 0.004, t), -0.016 * (1 - t ** 2)], side: [0, 0, 1], half: [0.005, 0.014], along: 4, outline: oval(8, 3) });
  }
  const front = turned(0, PI / 2);
  it.of('clay', CREAM, front).lathe([[0.034, -0.03], [0.045, -0.022], [0.047, -0.008], [0.042, 0.002], [0.024, 0.006], [0, 0.007]], circle(20));
  it.of('gold', undefined, front).lathe([[0.022, 0.004], [0.021, 0.0095], [0.017, 0.0105], [0.015, 0.007]], circle(16));
  return it.parts();
}
