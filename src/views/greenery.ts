import * as THREE from 'three';
import type { Vec } from '../sim/world';
import { shaken } from '../sim/world';
import type { Bend, Form } from './forms';
import { across, blade, circle, CREAM, leaflet, Model, moved, plus, soft, SOIL, TERRACOTTA, unit, X, Z } from './forms';
import { between } from './scenery';

const { PI, sin, cos, abs, max, min, sign, tanh } = Math;

/** One after the other round a stem, so that no two are above each other. */
const GOLDEN = 2.39996;

/** Nothing gets further than `half` and `out` to a side: what would is bent back, as leaves turn away from a wall. */
const within = (half: number, out: number): Bend => {
  const held = (a: number): number => (abs(a) < half ? a : sign(a) * (half + out * tanh((abs(a) - half) / out)));
  return ([x, y, z]) => [held(x), y, held(z)];
};
/** Softly through all of the points. */
const through = (points: readonly Vec[]): ((t: number) => Vec) => {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  return (t) => curve.getPoint(t).toArray();
};
/** From one point to another by way of a third, which it only leans to. */
const bow = (a: Vec, via: Vec, b: Vec) => (t: number): Vec => plus(plus(plus([0, 0, 0], a, (1 - t) ** 2), via, 2 * t * (1 - t)), b, t * t);
/** Higher in the middle, and never quite even. */
const soil = (it: Model, r: number, y: number, points: number, foot: Vec = [0, 0, 0]): void => it.of('knit', SOIL).lathe([[r, y], [r * 0.45, y + r * 0.09], [0, y + r * 0.1]], circle(points), foot);

/** Half of the edge of a heart, from the notch round to the tip, with the leaf one long and one wide. */
const heart = (s: number): readonly [x: number, y: number] => [0.5 * max(0, sin(PI * min(1, max(0, s)))) ** 0.7, -0.15 + 1.15 * s * s * (1.6 - 0.6 * s)];
/** Where on its middle rib the vein begins that ends there. */
const rib = (s: number): number => 0.85 * max(0, s) ** 1.6;

interface Laid {
  foot: Vec;
  way: Vec;
  long: number;
  wide: number;
  /** How far it bows down along its length, as an angle. */
  sag: number;
  /** To one side, as an angle. */
  roll?: number;
}
/** Puts what is told flat, x across and y along, where a leaf is. */
function laid({ foot, way, long, wide, sag, roll = 0 }: Laid): (x: number, y: number, lift: number) => Vec {
  const on = unit(way);
  const level = unit([-on[2], 0, on[0]]);
  const flat = unit(plus(plus([0, 0, 0], level, cos(roll)), across(level, on), sin(roll)));
  const up = across(flat, on);
  return (x, y, lift) => {
    const [ahead, down] = [sin(sag * y) / sag, (1 - cos(sag * y)) / sag];
    return plus(plus(plus(foot, on, long * ahead), up, long * (lift - down)), flat, x * wide);
  };
}

/** A heart of a leaf, for where there are many. */
function ivy(to: Form, how: Laid, light: number): void {
  const place = laid(how);
  for (const side of [-1, 1]) {
    to.sheet(4, 1, (s, u) => {
      const [x, y] = heart(s);
      return place(side * x * u, between(rib(s), y, u), 0.12 * u - 0.05 * u * u);
    }, (s, u) => [light, 0.5 + 0.5 * side * u, s]);
  }
}

/** A leaf that is cut from its edge almost to its middle, between the veins. Every finger is a skin of its own, and next to the rib they are one. */
function split(to: Form, how: Laid, light: number, fingers: number, deep: number, seed: number): void {
  const place = laid(how);
  for (const side of [-1, 1]) {
    for (let k = 0; k < fingers; k++) {
      const any = (n: number): number => shaken(seed, k * 2 + side, n);
      const last = k === fingers - 1;
      // The first and the last are longer joined.
      const from = between(0.9, 0.24, deep) + (k === 0 ? 0.12 : 0) + 0.12 * any(1);
      const [reach, droop, narrow] = [between(0.92, 1.04, any(2)), between(0.18, 0.3, any(3)), between(0.36, 0.48, any(4))];
      to.sheet(4, 7, (a, v) => {
        const t = 2 * a - 1;
        const free = soft(0, 1, (v - from) / 0.16);
        // Rounded at its end, but for the tip of the whole leaf.
        const slim = last && t > 0 ? 1 : 1 - narrow * free;
        const s = (k + 0.5 + 0.5 * t * slim) / fingers;
        const [x, y] = heart(s);
        const u = v * (last ? 1 : reach) * (1 - (last ? 0.1 * max(0, -t) : 0.17) * free * t * t);
        return place(side * x * u, between(rib(s), y, u) + 0.05 * sin(PI * u) * (last ? 0 : 1), 0.2 * u - droop * u * u - 0.03 * free * t * t);
      }, (a, v) => [light * between(1, 1.12, v), 0.5 + side * (0.012 + 0.463 * v), 0.1 * (k + 1) + 0.152 * v + 0.045 * (2 * a - 1)]);
    }
  }
}

/** Thinner than a leaflet: one corner of it is the tip. */
function needle(to: Form, foot: Vec, way: Vec, long: number, wide: number, tint: Vec): void {
  const flat = unit([-way[2], 0, way[0]]);
  const out = across(flat, way);
  const tip = plus(foot, way, long);
  to.rows([[-1, 1].map((x) => ({ at: plus(foot, flat, x * wide), out, tint })), [0, 0].map(() => ({ at: tip, out, tint }))]);
}

/** Feathers on a few thin canes. */
function palm(): Model {
  const it = new Model();
  const [R, H] = [0.2, 0.42];
  it.of('clay', CREAM).lathe([[0, 0], [0.128, 0], [0.135, 0.006], [0.158, 0.09], [0.178, 0.19], [0.19, 0.29], [0.194, 0.376], [0.2, 0.384], [R, H - 0.008], [0.194, H], [0.176, H], [0.17, H - 0.007], [0.166, 0.34]], circle(40));
  soil(it, 0.17, 0.372, 24);
  const canes = [1.2, 1.08, 0.96, 0.83, 0.7, 0.6];
  const keep = within(0.22, 0.1);
  for (const [n, high] of canes.entries()) {
    const any = (k: number): number => shaken(n, k, 12);
    const round = n * GOLDEN + 0.5;
    const [c, s] = [cos(round), sin(round)];
    const [from, to] = [0.025 + 0.012 * n, 0.045 + 0.016 * n];
    const top: Vec = [c * to, high, s * to];
    const cane = bow([c * from, 0.36, s * from], [c * from + 0.02 * (any(1) - 0.5), between(0.36, high, 0.6), s * from + 0.02 * (any(2) - 0.5)], top);
    it.of('leaf', [0.6, 0.2, 0.5]).rod(cane, (t) => between(0.0085, 0.0055, t), 6, 6);
    const FRONDS = 5;
    for (let i = 0; i < FRONDS; i++) {
      const by = (k: number): number => shaken(n, i, k);
      // The youngest stands nearly straight.
      const age = (i + 0.6 * by(1)) / FRONDS;
      const turn = round + i * GOLDEN + 0.5 * by(2);
      const [x, z] = [cos(turn), sin(turn)];
      const [reach, rise] = [between(0.09, 0.32, age), between(0.52, 0.34, age) * between(0.9, 1.05, by(3)) * between(1, 0.8, n / 5)];
      const foot = cane(1 - 0.13 * age);
      const way = (t: number): Vec => [foot[0] + x * reach * t ** 1.3, foot[1] + rise * (between(1.5, 2.4, age) * t - between(0.45, 1.75, age) * t * t), foot[2] + z * reach * t ** 1.3];
      const light = between(0.8, 0.3, age) * between(0.85, 1.15, by(4));
      const green = it.of('leaf', [0.75, 0.2, 0.5], keep);
      green.rod((t) => way(max(0, t)), (t) => between(0.0035, 0.0009, t), 7, 4);
      const PAIRS = 15;
      for (let k = 0; k < PAIRS; k++) {
        const t = between(0.24, 0.985, k / (PAIRS - 1));
        const on = unit(plus(way(min(1, t + 0.01)), way(t - 0.01), -1));
        for (const side of [-1, 1]) {
          const a = shaken(n * 10 + i, k, side);
          const out = unit(plus(plus(plus([0, 0, 0], on, between(0.75, 1.5, t)), [-z * side, 0, x * side], 1), [0, 1, 0], between(0.25, -0.15, age) + 0.25 * (a - 0.5)));
          leaflet(green, way(t), out, 0.185 * sin(PI * between(0.26, 0.9, t)) ** 0.7 * between(0.9, 1.08, a), 0.0115, light * between(0.85, 1.15, t));
        }
      }
    }
  }
  return it;
}

function monstera(): Model {
  const it = new Model();
  const H = 0.36;
  it.of('clay', TERRACOTTA).lathe([[0, 0], [0.122, 0], [0.13, 0.007], [0.171, 0.272], [0.182, 0.274], [0.19, 0.282], [0.19, H - 0.008], [0.183, H], [0.168, H], [0.162, H - 0.007], [0.158, 0.29]], circle(40));
  soil(it, 0.162, 0.315, 24);
  const LEAVES = 11;
  const keep = within(0.22, 0.09);
  for (let i = 0; i < LEAVES; i++) {
    const any = (k: number): number => shaken(i, k, 21);
    const outer = i / (LEAVES - 1);
    const round = i * GOLDEN + 0.5 * any(1);
    const [c, s] = [cos(round), sin(round)];
    const [from, reach, high] = [0.02 + 0.05 * outer, between(0.02, 0.15, outer ** 0.7), between(0.93, 0.52, outer) + 0.04 * (any(2) - 0.5)];
    const foot: Vec = [c * reach, high, s * reach];
    it.of('leaf', [0.62, 0.2, 0.5], keep).rod(bow([c * from, 0.3, s * from], [c * from * 0.6, between(0.3, high, 0.85), s * from * 0.6], foot), (t) => between(0.0075, 0.0042, t), 7, 6);
    // The lowest two are young, and hardly cut.
    const young = i > LEAVES - 3;
    const long = young ? 0.15 : between(0.24, 0.285, any(3));
    split(it.of('leaf', undefined, keep), { foot, way: [c, between(-0.1, -0.7, outer) + 0.3 * (any(4) - 0.5), s], long, wide: long * 1.2, sag: between(0.3, 0.6, any(5)), roll: 0.5 * (any(6) - 0.5) }, between(0.2, 0.75, any(7)), young ? 4 : 5, young ? 0.25 : between(0.8, 1, any(8)), i);
  }
  return it;
}

/** Three little pots in a trough of wood. */
function herbs(): Model {
  const it = new Model();
  const [L, D, T] = [0.2, 0.08, 0.01];
  it.of('timber', X).pad([-L + 0.004, 0, -D + 0.004], [L - 0.004, 0.012, D - 0.004], 0.002, 1);
  for (const side of [-1, 1]) {
    const [z, x] = [side * (D - T / 2), side * (L - T / 2)];
    it.of('timber', X).pad([-L, 0.004, z - T / 2], [L, 0.052, z + T / 2], 0.003, 1);
    // Set between the long ones, and a little higher.
    it.of('timber', Z).pad([x - T / 2 - side * 0.006, 0.006, -D + T], [x + T / 2 - side * 0.006, 0.058, D - T], 0.003, 1);
  }
  const TOP = 0.088;
  const pots: readonly (readonly [x: number, z: number, tint: Vec])[] = [[-0.122, 0.002, TERRACOTTA], [0.003, -0.003, [0.56, 0.25, 0.13]], [0.123, 0.001, [0.43, 0.155, 0.075]]];
  for (const [x, z, tint] of pots) {
    it.of('clay', tint).lathe([[0, 0], [0.034, 0], [0.0445, 0.052], [0.05, 0.053], [0.0515, 0.074], [0.049, 0.076], [0.0445, 0.076], [0.043, 0.06]], circle(18), [x, 0.012, z]);
    soil(it, 0.044, 0.079, 12, [x, 0, z]);
  }
  const [rosemary, basil, chives] = pots.map(([x, z]) => moved([x, TOP - 0.006, z])) as [Bend, Bend, Bend];

  for (let i = 0; i < 11; i++) {
    const any = (k: number): number => shaken(i, k, 41);
    const round = i * GOLDEN;
    const lean = between(0.004, 0.04, i / 10);
    const high = between(0.152, 0.085, i / 10) * between(0.9, 1.04, any(1));
    const twig = bow([cos(round) * 0.012, 0, sin(round) * 0.012], [cos(round) * (0.02 + lean), high * 0.4, sin(round) * (0.02 + lean)], [cos(round) * (0.012 + lean), high - 0.008, sin(round) * (0.012 + lean)]);
    const green = it.of('leaf', [0.35, 0.2, 0.55], rosemary);
    green.rod(twig, (t) => between(0.0018, 0.0009, t), 4, 3);
    const COUNT = Math.round(high * 420);
    for (let k = 0; k < COUNT; k++) {
      const t = between(0.14, 1, k / (COUNT - 1));
      const a = k * GOLDEN + i;
      needle(green, twig(t), unit([cos(a), between(0.6, 1.8, t ** 3), sin(a)]), between(0.021, 0.013, t), 0.0014, [between(0.12, 0.5, shaken(i, k)) + 0.2 * t ** 4, 0.2, 0.55]);
    }
  }

  for (let i = 0; i < 13; i++) {
    const any = (k: number): number => shaken(i, k, 42);
    const outer = i / 12;
    const round = i * GOLDEN;
    const [r, high] = [between(0.004, 0.036, outer), between(0.108, 0.05, outer ** 1.5)];
    const stem = bow([cos(round) * 0.008, 0, sin(round) * 0.008], [cos(round) * r, high * 0.4, sin(round) * r], [cos(round) * r, high, sin(round) * r]);
    const green = it.of('leaf', [0.8, 0.2, 0.55], basil);
    green.rod(stem, 0.0013, 2, 3);
    // In pairs that cross, as they grow, the upper ones smaller.
    for (let k = 0; k < 4; k++) {
      const a = round + (k >> 1) * (PI / 2) + k * PI + 0.4 * any(k);
      const upper = k > 1;
      blade(green, { foot: stem(upper ? 1 : 0.72), way: unit([cos(a), upper ? 0.75 : 0.25, sin(a)]), long: (upper ? 0.034 : 0.046) * between(0.9, 1.15, any(k + 5)), wide: upper ? 0.0115 : 0.0155, sag: between(0.3, 0.7, any(k + 9)), light: between(0.5, 0.85, any(k + 13)) + (upper ? 0.12 : 0), seed: i + k }, 2, 4);
    }
  }

  const BLADES = 23;
  for (let i = 0; i < BLADES; i++) {
    const any = (k: number): number => shaken(i, k, 43);
    const round = i * GOLDEN;
    const [r, lean, high] = [0.024 * (i / BLADES) ** 0.5, 0.045 * any(1) ** 1.5 + 0.008, between(0.095, 0.155, any(2))];
    const [c, s] = [cos(round), sin(round)];
    const way = bow([c * r, 0, s * r], [c * (r + 0.1 * lean), high * 0.7, s * (r + 0.1 * lean)], [c * (r + lean), high, s * (r + lean)]);
    // Two of them are in bloom.
    const blooms = i === 4 || i === 11;
    it.of('leaf', [between(0.3, 0.7, any(3)), 0.2, 0.55], chives).rod(way, (t) => (blooms ? 0.0011 : between(0.0018, 0.0004, t ** 2)), 3, 3);
    if (!blooms) continue;
    const mauve = it.of('clay', [0.24, 0.1, 0.25], chives);
    mauve.lathe([[0, -0.005], [0.0055, 0], [0, 0.0055]], circle(6), way(1));
    for (let k = 0; k < 44; k++) {
      const [up, a] = [between(-0.75, 0.96, k / 43), k * GOLDEN];
      const out: Vec = [cos(a) * (1 - up * up) ** 0.5, up, sin(a) * (1 - up * up) ** 0.5];
      needle(mauve, plus(way(1), out, 0.003), unit(plus(out, [0, 0.01, 0])), between(0.007, 0.0095, shaken(i, k, 9)), 0.0017, [between(0.3, 0.46, shaken(k, i)), 0.17, 0.4]);
    }
  }
  return it;
}

/** Thick leaves full of water, the outer ones flat and the inner ones closed. */
function succulent(): Model {
  const it = new Model();
  const [GLAZE, BARE]: Vec[] = [[0.1, 0.17, 0.115], TERRACOTTA];
  // It was held by its foot when it was dipped.
  it.of('clay', BARE).lathe([[0, 0], [0.041, 0], [0.044, 0.003], [0.047, 0.016]], circle(32));
  it.of('clay', GLAZE).lathe([[0.047, 0.014], [0.0495, 0.0155], [0.058, 0.035], [0.0625, 0.056], [0.0615, 0.076]], circle(32));
  // Thin over the edge, where the clay comes through.
  it.of('clay', [0.27, 0.185, 0.1]).lathe([[0.0615, 0.076], [0.063, 0.081], [0.061, 0.085], [0.057, 0.085], [0.055, 0.08], [0.054, 0.07]], circle(32));
  soil(it, 0.055, 0.074, 16);
  const LEAVES = 38;
  for (let i = 0; i < LEAVES; i++) {
    const any = (k: number): number => shaken(i, k, 51);
    const outer = (i + 0.5) / LEAVES;
    const round = i * GOLDEN;
    const long = between(0.024, 0.069, outer ** 0.7) * between(0.94, 1.04, any(1));
    const wide = between(0.007, 0.017, outer ** 0.7);
    const place = laid({ foot: [cos(round) * 0.012 * outer, between(0.118, 0.089, outer), sin(round) * 0.012 * outer], way: [cos(round), between(4.2, 0.12, outer ** 0.36), sin(round)], long, wide, sag: -between(0.9, 0.35, outer) });
    it.of('clay').sheet(5, 8, (v, u) => {
      const [t, a] = [min(1, max(0, v)), u * 2 * PI];
      // Widest near its end, which is a point.
      const half = (0.42 + 0.95 * t ** 1.3) * max(0.02, 1 - t ** 5) ** 0.6;
      return place(cos(a) * half, t, (sin(a) > 0 ? 0.05 : 0.17) * sin(a) * half);
    }, (v) => {
      const blush = max(0, (v - 0.72) / 0.28) ** 1.6;
      const [r, g, b]: Vec = [0.15, 0.27, 0.165];
      const pale = between(1.45, 0.95, outer) * between(0.9, 1.1, any(2)) * between(0.75, 1.1, v);
      return [between(r * pale, 0.4, blush), between(g * pale, 0.16, blush), between(b * pale, 0.12, blush)];
    });
  }
  return it;
}

export const greenery: Record<string, () => Model> = { palm, monstera, herbs, succulent };

/** The ceiling where it is low. */
const CEILING = 3.74;
const CORD: Vec = [0.62, 0.5, 0.33];

/** In the ceiling, and where a cord goes over it. */
function hook(it: Model, x: number, z: number): Vec {
  const gold = it.of('gold');
  gold.lathe([[0, -0.009], [0.012, -0.009], [0.019, -0.005], [0.02, 0]], circle(18), [x, CEILING, z]);
  gold.rod((t) => {
    const a = PI * (1.9 * max(0, (t - 0.25) / 0.75));
    return t < 0.25 ? [x, CEILING - 0.005 - 0.1 * t, z] : [x + 0.014 * sin(a), CEILING - 0.03 - 0.014 * (1 - cos(a)), z];
  }, 0.0028, 14, 6);
  return [x, CEILING - 0.058, z];
}

/** Wound round what comes together there. */
const knot = (it: Model, [x, y, z]: Vec, r: number, high: number, tint: Vec): void =>
  it.of('knit', tint).lathe([[0, -high], [r * 0.7, -high], [r, -high * 0.55], [r * 0.86, 0], [r, high * 0.55], [r * 0.7, high], [0, high]], circle(8), [x, y, z]);

/** What grows over the edge all round, longer to one side. `leaf` puts one there. */
function trails(it: Model, [x, y, z]: Vec, r: number, strands: number, long: (round: number, i: number) => number, gap: number, leaf: (green: Form, foot: Vec, out: Vec, i: number, k: number, t: number) => void): void {
  for (let i = 0; i < strands; i++) {
    const any = (k: number): number => shaken(i, k, strands);
    const round = ((i + 0.5 * any(1)) / strands) * 2 * PI;
    const [c, s] = [cos(round), sin(round)];
    const much = long(round, i);
    const off = r + 0.015 + 0.03 * any(2);
    const sway = 0.035 * (any(3) - 0.5);
    const at = (much_: number, down: number): Vec => [x + c * much_ - s * sway * down * 8, y - down, z + s * much_ + c * sway * down * 8];
    const way = through([at(r * 0.45, 0.02), at(r * 0.85, -0.035 - 0.02 * any(4)), at(off, 0.02), at(off + 0.012, much * 0.5), at(off - 0.008 * any(5), much)]);
    it.of('leaf', [0.6, 0.2, 0.5]).rod(way, (t) => between(0.0026, 0.0012, t), 9, 3);
    const count = Math.round((much + r) / gap);
    for (let k = 1; k <= count; k++) {
      const t = k / count;
      const a = round + (k % 2 ? 1 : -1) * between(0.55, 1.1, shaken(i, k, 1));
      leaf(it.of('leaf'), way(t), [cos(a), 0, sin(a)], i, k, t);
    }
  }
}

/** A bowl in a hoop of brass, on three cords. */
export function hangingBowl(it: Model): void {
  const bowl: Vec = [55.1, 2.58, 44];
  it.of('clay', TERRACOTTA).lathe([[0, 0], [0.05, 0], [0.058, 0.004], [0.1, 0.035], [0.13, 0.08], [0.14, 0.128], [0.15, 0.131], [0.153, 0.137], [0.153, 0.156], [0.147, 0.162], [0.139, 0.16], [0.134, 0.13]], circle(36), bowl);
  soil(it, 0.137, bowl[1] + 0.138, 18, [bowl[0], 0, bowl[2]]);
  it.of('gold').rod((t) => [bowl[0] + 0.145 * cos(t * 2 * PI), bowl[1] + 0.1255, bowl[2] + 0.145 * sin(t * 2 * PI)], 0.0045, 26, 5);
  const top = hook(it, bowl[0], bowl[2]);
  const meet: Vec = [bowl[0], 3.42, bowl[2]];
  const cord = it.of('knit', CORD);
  cord.rod((t) => [top[0], between(meet[1], top[1], t), top[2]], 0.0036, 1, 6);
  for (const n of [0, 1, 2]) {
    const a = (n / 3) * 2 * PI + 0.4;
    const [c, s] = [cos(a), sin(a)];
    const hold: Vec = [bowl[0] + c * 0.156, bowl[1] + 0.13, bowl[2] + s * 0.156];
    cord.rod((t) => plus(plus([0, 0, 0], hold, 1 - t), meet, t), 0.0034, 1, 5);
    knot(it, plus(hold, [0, -0.004, 0]), 0.009, 0.011, CORD);
  }
  knot(it, plus(meet, [0, 0.005, 0]), 0.0095, 0.02, CORD);
  trails(it, [bowl[0], bowl[1] + 0.155, bowl[2]], 0.147, 15, (round, i) => between(0.2, 0.62, shaken(i, 61) ** 1.2) * between(1, 0.72, 0.5 + 0.5 * cos(round)), 0.052, (green, foot, out, i, k, t) => {
    const size = between(0.085, 0.052, t) * between(0.85, 1.15, shaken(i, k, 2));
    ivy(green, { foot, way: [out[0], -1.1 + 1.5 * max(0, 0.35 - t), out[2]], long: size, wide: size * 0.86, sag: 0.7, roll: 0.7 * (shaken(i, k, 3) - 0.5) }, between(0.3, 0.8, shaken(i, k, 4)) + 0.25 * t ** 3);
  });
}

/** A pot in knotted cords, which come together again under it. */
export function hangingPot(it: Model): void {
  const pot: Vec = [55.9, 2.3, 44.9];
  it.of('clay', CREAM).lathe([[0, 0], [0.074, 0], [0.082, 0.006], [0.104, 0.06], [0.116, 0.13], [0.119, 0.165], [0.119, 0.18], [0.114, 0.185], [0.106, 0.184], [0.102, 0.155]], circle(32), pot);
  soil(it, 0.105, pot[1] + 0.162, 16, [pot[0], 0, pot[2]]);
  const above = hook(it, pot[0], pot[2]);
  const at = (a: number, r: number, y: number): Vec => [pot[0] + cos(a) * r, pot[1] + y, pot[2] + sin(a) * r];
  const [FOLD, UNDER] = [above[1] - 0.06 - pot[1], -0.035];
  for (let n = 0; n < 8; n++) {
    // Two and two to a knot, and each with its other neighbour to the next one.
    const pair = ((n >> 1) / 4) * 2 * PI + 0.3;
    const side = n % 2 ? 1 : -1;
    const next = pair + (side * PI) / 4;
    const near = (r: number): number => pair + (side * 0.004) / r;
    it.of('knit', CREAM).rod(through([at(near(0.02), 0.006, FOLD), at(near(0.07), 0.07, 0.75), at(near(0.1), 0.104, 0.42), at(near(0.12), 0.126, 0.25), at(pair + side * 0.42, 0.1265, 0.16), at(next - side * 0.04, 0.1135, 0.085), at(next - side * 0.05, 0.087, -0.001), at(next, 0.045, -0.018), at(next, 0.006, UNDER)]), 0.0038, 18, 4);
    if (side < 0) continue;
    for (const [angle, r, y] of [[pair, 0.1, 0.44], [pair, 0.126, 0.25], [next, 0.1165, 0.085]] as const) knot(it, at(angle, r, y), 0.0082, 0.011, CREAM);
  }
  knot(it, plus(above, [0, -0.055, 0]), 0.011, 0.02, CREAM);
  it.of('knit', CREAM).rod((t) => [above[0], between(FOLD + pot[1], above[1], t), above[2]], 0.005, 1, 6);
  knot(it, at(0, 0, UNDER - 0.012), 0.013, 0.018, CREAM);
  for (let i = 0; i < 14; i++) {
    const a = i * GOLDEN;
    const r = 0.011 * ((i + 0.5) / 14) ** 0.5;
    it.of('knit', CREAM).rod((t) => at(a, r * (0.8 + 0.9 * t), UNDER - 0.026 - between(0.1, 0.125, shaken(i, 71)) * t), 0.0022, 1, 3);
  }
  trails(it, [pot[0], pot[1] + 0.178, pot[2]], 0.114, 20, (_, i) => between(0.12, 0.5, shaken(i, 62) ** 1.4), 0.026, (green, foot, out, i, k, t) => {
    const on = unit([out[0], -0.75 + max(0, 0.7 - 2.6 * t), out[2]]);
    leaflet(green, foot, on, between(0.062, 0.036, t) * between(0.85, 1.15, shaken(i, k, 5)), 0.0155, between(0.15, 0.55, shaken(i, k, 6)) + 0.35 * t ** 3);
  });
}
