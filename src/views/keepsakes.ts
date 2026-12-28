import { homeDoorway, inside } from '../sim/home';
import type { Vec } from '../sim/world';
import { shaken } from '../sim/world';
import type { Bend, Form } from './forms';
import { across, chain, circle, dot, Model, MOSS, moved, plus, soft, turned, unit } from './forms';
import { NEON, PENDANT } from './room';
import { between } from './scenery';

const { PI, sin, cos, abs, min, max } = Math;

const DARK: Vec = [0, 0.42, 0];
const COTTON: Vec = [0.66, 0.585, 0.47];
const RATTAN: Vec = [0.47, 0.245, 0.085];
const HEMP: Vec = [0.60, 0.46, 0.28];
/** What decor is told in goes from the floor up. */
const low = ([x, y, z]: Vec): Vec => [x, y - homeDoorway.at[1], z];

interface Cane {
  thick: number | ((t: number) => number);
  along: number;
  round?: number;
  tint?: (t: number) => Vec;
}
/** Something round and thin along a line that bends every way, open at its ends. It goes round a middle, and is told from there, so that it never twists. */
function cane(to: Form, way: (t: number) => Vec, middle: Vec, { thick, along, round = 5, tint }: Cane): void {
  to.rows(
    Array.from({ length: along + 1 }, (_, i) => {
      const t = i / along;
      const at = way(t);
      const on = unit(plus(way(t + 0.004), way(t - 0.004), -1));
      const u = unit(across(on, plus(at, middle, -1)));
      const v = across(on, u);
      const r = typeof thick === 'number' ? thick : thick(t);
      return circle(round).map(([a, b]) => {
        const out = plus(plus([0, 0, 0], u, a), v, b);
        return { at: plus(at, out, r), out, tint: tint?.(t) };
      });
    }),
  );
}

/** Three strands laid round each other: the points go along with them, and lie by turns on a strand and in the dark between two. */
function rope(to: Form, a: Vec, b: Vec, thick: number): void {
  const on = plus(b, a, -1);
  const u = unit(across(on, [0.31, 0.2, 0.93]));
  const v = across(unit(on), u);
  const steps = Math.ceil(Math.hypot(...on) / 0.022);
  const dark: Vec = [to.tint[0] * 0.42, to.tint[1] * 0.40, to.tint[2] * 0.38];
  to.rows(
    Array.from({ length: steps + 1 }, (_, i) =>
      Array.from({ length: 7 }, (_, k) => {
        const turn = (k * PI) / 3 + i * 0.95;
        const out = plus(plus([0, 0, 0], u, cos(turn)), v, sin(turn));
        return { at: plus(plus(a, on, i / steps), out, thick * (k % 2 ? 0.86 : 1.14)), out, tint: k % 2 ? dark : to.tint };
      }),
    ),
  );
}

const ring = (at: Vec, r: number, u: Vec, v: Vec) => (t: number): Vec => plus(plus(at, u, r * cos(t * 2 * PI)), v, r * sin(t * 2 * PI));

interface Rock {
  at: Vec;
  /** Half of it, each way. */
  size: Vec;
  turn: number;
  seed: number;
  grid: readonly [number, number];
}
/** A lump that has been knocked about: flat where something broke off, and with a hollow wherever something small hit it. It lies on a flat side. */
function rock(to: Form, { at, size, turn, seed, grid: [us, vs] }: Rock): void {
  const any = (i: number, k: number): number => shaken(seed, i, k);
  const way = (i: number, k: number): Vec => {
    const [y, a] = [2 * any(i, k) - 1, any(i, k + 1) * 2 * PI];
    return [Math.sqrt(1 - y * y) * cos(a), y, Math.sqrt(1 - y * y) * sin(a)];
  };
  const sides = Array.from({ length: 17 }, (_, i) => ({ n: way(i, 1), far: between(0.80, 1.0, any(i, 3)) }));
  // Most of them where they can be seen.
  const hits = Array.from({ length: 13 }, (_, i) => ({ n: unit(plus(way(i, 11), [0, 0.35, 0])), r: between(0.17, 0.52, any(i, 13) ** 1.7) }));
  const dir = (u: number, v: number): Vec => {
    const [a, b] = [-u * 2 * PI, between(0.004, PI - 0.004, v)];
    return [cos(b), sin(b) * cos(a), sin(b) * sin(a)];
  };
  const hollow = (d: Vec): number => {
    let deep = 0;
    for (const { n, r } of hits) {
      const off = Math.hypot(...plus(d, n, -1)) / r;
      if (off < 1.6) deep = max(deep, r * 0.40 * soft(1, 0, (off - 0.25) / 0.75)) - r * 0.12 * soft(0, 1, (off - 0.55) / 0.4) * soft(1, 0, (off - 0.95) / 0.6);
    }
    return deep;
  };
  const far = (d: Vec): number => {
    // The nearest side counts, and a little the next ones, so that the edges are worn.
    let sum = 1;
    for (const { n, far } of sides) sum += (max(0, dot(d, n)) / far) ** 36;
    const grit = 0.015 * sin(d[0] * 9 + seed) * sin(d[1] * 11 + 2 * seed) + 0.006 * sin(d[2] * 23 + d[0] * 17) * sin(d[1] * 19 - d[2] * 7);
    return sum ** (-1 / 36) + grit - hollow(d);
  };
  const FOOT = 0.72;
  to.bend = chain(([x, y, z]) => [x * size[0], (max(y, -FOOT) + FOOT) * size[1], z * size[2]], turned(1, turn), moved(at));
  const shade = to.tint;
  to.sheet(us, vs, (u, v) => plus([0, 0, 0], dir(u, v), far(dir(u, v))), (u, v) => {
    const d = dir(u, v);
    const much = 1 - 3.2 * max(0, hollow(d)) + 3 * max(0, -hollow(d)) + 0.09 * sin(d[0] * 5 + seed) * sin(d[2] * 6 + d[1] * 4);
    return [shade[0] * much, shade[1] * much, shade[2] * much];
  });
}

function rocks(): Model {
  const it = new Model();
  const wood = it.of('timber', [0.62, 0, 0]);
  wood.pad([-0.195, 0.012, -0.105], [0.195, 0.028, 0.105], 0.005, 3);
  for (const x of [-0.15, 0.15]) it.of('timber', [0, 0, 0.55]).pad([x - 0.016, 0, -0.092], [x + 0.016, 0.014, 0.092], 0.004);
  const H = 0.0275;
  rock(it.of('clay', [0.29, 0.34, 0.425]), { at: [-0.098, H, -0.008], size: [0.092, 0.081, 0.085], turn: 0.5, seed: 4, grid: [46, 34] });
  rock(it.of('clay', [0.37, 0.41, 0.48]), { at: [0.066, H, -0.03], size: [0.07, 0.066, 0.064], turn: 2.1, seed: 12, grid: [40, 30] });
  rock(it.of('clay', [0.235, 0.285, 0.38]), { at: [0.136, H, 0.048], size: [0.05, 0.042, 0.046], turn: 1.2, seed: 23, grid: [34, 26] });
  return it;
}

/** Six flat sides and a point, each side with corners of its own, so that the edges stay sharp. */
function shard(to: Form, foot: Vec, way: Vec, long: number, thick: number, seed: number): void {
  const u = unit(across(way, [0.3, 0.1, 0.95]));
  const v = across(way, u);
  const tip = plus(foot, way, long);
  const corner = (k: number, share: number, wide: number): Vec => {
    const a = ((k % 6) + 0.5 * shaken(seed, k % 6)) * (PI / 3);
    return plus(plus(plus(foot, way, long * share), u, cos(a) * thick * wide), v, sin(a) * thick * wide);
  };
  const shoulder = (k: number): number => between(0.68, 0.84, shaken(seed, k % 6, 2));
  for (let k = 0; k < 6; k++) {
    // Each side catches the light in its own way.
    const lit = between(0.5, 1.2, shaken(seed, k, 3));
    const tint = (share: number): Vec => {
      const much = lit * between(1.6, 0.62, share ** 0.6);
      return [0.02 + 0.17 * much ** 3, 0.13 + 0.92 * much, 0.55 + 1.55 * much];
    };
    const [a, b] = [shoulder(k), shoulder(k + 1)];
    const face = (p: Vec, q: Vec, r: Vec, s: Vec, foot_: number, head: number): void => {
      const out = unit(across(plus(q, p, -1), plus(s, p, -1)));
      const mid = plus(plus(p, foot, -1), way, -dot(plus(p, foot, -1), way));
      const o = dot(out, mid) < 0 ? plus([0, 0, 0], out, -1) : out;
      to.rows([[{ at: p, out: o, tint: tint(foot_) }, { at: q, out: o, tint: tint(foot_) }], [{ at: s, out: o, tint: tint(head) }, { at: r, out: o, tint: tint(head) }]]);
    };
    face(corner(k, 0, 0.86), corner(k + 1, 0, 0.86), corner(k + 1, b, 1), corner(k, a, 1), 0, 0.75);
    face(corner(k, a, 1), corner(k + 1, b, 1), tip, tip, 0.45, 1);
  }
}

function crystal(): Model {
  const it = new Model();
  const round = circle(40);
  const wood = it.of('timber', DARK);
  wood.lathe([[0, 0], [0.095, 0], [0.0985, 0.0035], [0.0985, 0.011], [0.094, 0.0155], [0.0885, 0.018], [0.087, 0.023], [0.0895, 0.028], [0.0925, 0.031], [0.0925, 0.035], [0.0895, 0.038], [0.083, 0.038]], round);
  wood.lathe([[0.083, 0.038], [0.083, 0.034], [0.0755, 0.034], [0.0735, 0.038], [0.05, 0.044], [0, 0.046]], round);
  const paper = it.of('paper');
  const tall: readonly (readonly [round: number, lean: number, long: number, thick: number])[] = [[0, 0.04, 0.205, 0.0195], [0.5, 0.24, 0.15, 0.015], [2.3, 0.3, 0.165, 0.0155], [3.5, 0.26, 0.122, 0.0165], [4.7, 0.36, 0.138, 0.0125], [5.7, 0.42, 0.105, 0.012], [1.4, 0.46, 0.1, 0.0125]];
  for (const [i, [a, lean, long, thick]] of tall.entries()) {
    const out: Vec = [cos(a), 0, sin(a)];
    shard(paper, plus([0, 0.036, 0], out, lean * 0.055), unit([out[0] * lean, 1, out[2] * lean]), long, thick, i + 3);
  }
  for (let i = 0; i < 11; i++) {
    const [a, lean] = [i * 2.4 + 0.5, between(0.5, 1.1, shaken(i, 61))];
    const out: Vec = [cos(a), 0, sin(a)];
    shard(paper, plus([0, 0.038, 0], out, between(0.026, 0.042, shaken(i, 62))), unit([out[0] * lean, 1, out[2] * lean]), between(0.022, 0.05, shaken(i, 63)), between(0.005, 0.0085, shaken(i, 64)), i + 40);
  }
  const [R, SIDE, TOP] = [0.079, 0.222, 0.301];
  it.of('pane').lathe([[R, 0.035], [R, SIDE], ...Array.from({ length: 10 }, (_, i) => {
    const a = ((i + 1) / 10) * (PI / 2);
    return [R * cos(a), SIDE + (TOP - SIDE) * sin(a)] as const;
  })], round);
  const gold = it.of('gold');
  gold.lathe([[R + 0.0012, 0.0345], [R + 0.0028, 0.036], [R + 0.0028, 0.0405], [R + 0.0012, 0.042], [R - 0.0012, 0.042], [R - 0.0012, 0.0345]], round);
  gold.lathe([[0.0125, 0.2985], [0.0125, 0.3005], [0.0055, 0.3025], [0.004, 0.305], [0.0065, 0.308], [0.0082, 0.3125], [0.0065, 0.317], [0.0035, 0.3192], [0, 0.32]], circle(20));
  return it;
}

export const keepsakes: Record<string, () => Model> = { rocks, crystal };

/** Two lines of light that flow along the wall and cross once, on clips. */
export function neon(it: Model): void {
  const [mx, my, mz] = low(NEON.at);
  const wall = inside.to[2];
  const lines = [
    { from: 1.2, to: -0.86, front: mz, high: (t: number): number => 0.21 * sin(t * 1.55 * PI + 0.1) - 0.02 + 0.06 * t, clips: [0.13, 0.42, 0.68, 0.9] },
    { from: 0.62, to: -1.2, front: mz + 0.022, high: (t: number): number => -0.12 + 0.24 * sin(t * 1.5 * PI - 0.35) * (0.6 + 0.4 * t) + 0.12 * t, clips: [0.1, 0.36, 0.62, 0.88] },
  ];
  for (const { from, to, front, high, clips } of lines) {
    const way = (t: number): Vec => [mx + between(from, to, t), my + high(t), front];
    // The colours that `lamps` in `room.ts` gives the wall behind it.
    const tint = (t: number): Vec => {
      const pink = between(from, to, t) / (2 * NEON.half) + 0.5;
      return [between(0.04, 3.8, pink), between(1.6, 0.12, pink), between(3.7, 2.4, pink)];
    };
    cane(it.of('paper'), way, [mx, my, front - 9], { thick: 0.0045, along: 96, round: 8, tint });
    for (const end of [0, 1]) {
      // Painted black there, and back into the wall.
      const last = way(end);
      const on = unit(plus(last, way(abs(end - 0.01)), -1));
      const R = 0.012;
      const elbow = (t: number): Vec => {
        const far = between(-0.016, R * (PI / 2) + wall - front - R, t);
        const a = min(PI / 2, max(0, far / R));
        return plus(plus(last, on, far < 0 ? far : R * sin(a)), [0, 0, 1], R * (1 - cos(a)) + max(0, far - R * (PI / 2)));
      };
      cane(it.of('clay', [0.012, 0.012, 0.014]), elbow, plus(last, [0, 9, 0]), { thick: 0.0054, along: 14, round: 8 });
    }
    for (const t of clips) {
      const at = way(t);
      const deep = wall - front;
      const gold = it.of('gold', undefined, chain(turned(0, -PI / 2), moved([at[0], at[1], wall])));
      gold.lathe([[0.0125, 0], [0.0125, 0.0015], [0.0105, 0.0035], [0.0032, 0.0045], [0.0032, deep - 0.0055]], circle(12));
      const beside = unit(across([0, 0, 1], plus(way(t + 0.01), way(t - 0.01), -1)));
      cane(it.of('gold'), ring(at, 0.0062, [0, 0, 1], beside), at, { thick: 0.0019, along: 14, round: 6 });
    }
  }
}

/** A lantern of paper over hoops of split bamboo, with a light in it. */
export function pendant(it: Model): void {
  const at = low(PENDANT);
  const [WIDE, HIGH, HOOPS, HOLE] = [0.31, 0.235, 21, 0.19];
  const paper = it.of('paper');
  const angle = (v: number): number => between(HOLE, PI - HOLE, v);
  paper.sheet(40, HOOPS * 4, (u, v) => {
    const a = -u * 2 * PI;
    // It sinks in between two hoops, and none of them is quite round or level.
    const taut = abs(sin(v * HOOPS * PI));
    const which = Math.round(v * HOOPS);
    const r = sin(angle(v)) * (1 + 0.004 * sin(a * 2 + which * 1.7)) - 0.021 * taut ** 0.7;
    return plus(at, [r * WIDE * cos(a), -HIGH * cos(angle(v)) + 0.0012 * sin(a + which * 2.4), r * WIDE * sin(a)]);
  }, (_, v) => {
    const hoop = 1 - 0.34 * (1 - abs(sin(v * HOOPS * PI))) ** 2;
    const near = Math.exp(-(((v - 0.42) * 2.6) ** 2));
    return [(1.12 + 0.50 * near) * hoop, (0.74 + 0.46 * near) * hoop, (0.36 + 0.36 * near) * hoop];
  });
  // What shows through the hole under it: its other side, and the light.
  const inner = Array.from({ length: 13 }, (_, i) => angle(1 - i / 12)).map((a) => [sin(a) * WIDE - 0.009, -HIGH * cos(a)] as const);
  it.of('paper', [1.6, 1.15, 0.7]).lathe(inner, circle(28), at);
  it.of('paper', [4, 3.1, 2.1]).lathe(Array.from({ length: 9 }, (_, i) => [0.034 * sin((i / 8) * PI), -0.034 * cos((i / 8) * PI)] as const), circle(14), at);
  const gold = it.of('gold');
  const [hole, top] = [sin(HOLE) * WIDE, at[1] + HIGH * cos(HOLE)];
  for (const y of [top, 2 * at[1] - top]) cane(gold, ring([at[0], y, at[2]], hole, [1, 0, 0], [0, 0, 1]), at, { thick: 0.0032, along: 32, round: 7 });
  gold.lathe([[0.007, top - 0.17], [0.012, top - 0.165], [0.012, top - 0.12], [0.004, top - 0.115], [0.004, top - 0.004], [hole - 0.004, top - 0.002], [hole - 0.004, top + 0.002], [0.011, top + 0.006], [0.0085, top + 0.022], [0.0035, top + 0.028]], circle(24), [at[0], 0, at[2]]);
  gold.lathe([[0.0035, 3.955], [0.009, 3.957], [0.012, 3.966], [0.04, 3.974], [0.049, 3.981], [0.05, 4]], circle(32), [at[0], 0, at[2]]);
  it.of('fabric', [0.10, 0.058, 0.032]).rod((t) => [at[0], between(top + 0.02, 3.96, t), at[2]], 0.0034, 1, 8);
}

/** Full in the middle and thin at its edge, where a seam runs round it. It stands on its lower edge with its back to `-z`. */
function pillow(to: Form, wide: number, high: number, thick: number, then: Bend): void {
  const tint = to.tint;
  const edge = (a: number, b: number): Vec => [(wide / 2) * a * (1 - 0.07 * (1 - b * b)), high / 2 + (high / 2) * b * (1 - 0.07 * (1 - a * a)), 0];
  to.bend = then;
  for (const side of [-1, 1]) {
    to.sheet(9, 9, (u, v) => {
      const [a, b] = [side * (2 * u - 1), 2 * v - 1];
      const full = (max(0, 1 - a * a) * max(0, 1 - b * b)) ** 0.42;
      // Pulled in towards the corners.
      const creases = 1 + 0.09 * sin(6 * a * b + 3 * a + side) * (a * a + b * b);
      return plus(edge(a, b), [0, 0, side], (thick / 2) * full * creases);
    });
  }
  to.tint = [tint[0] * 0.8, tint[1] * 0.8, tint[2] * 0.8];
  cane(to, (t) => {
    const [side, on] = [Math.floor((t + 1) * 4) % 4, (((t + 1) * 4) % 1) * 2 - 1];
    return ([edge(on, -1), edge(1, on), edge(-on, 1), edge(-1, -on)] as const)[side as 0 | 1 | 2 | 3];
  }, [0, high / 2, 0], { thick: 0.0035, along: 36, round: 4 });
}

/** A basket of rattan that hangs by the window, with its open side to the room. Told from under where it hangs, before it is turned that way. */
export function swing(it: Model): void {
  const place = chain(turned(1, -0.3), moved([55.45, 0, 35.9]));
  /** From the lip in front, down and round behind up to the top, and across from the one side of the rim to the other. */
  const shell = (u: number, s: number): Vec => {
    const up = ((1 - cos(s * PI)) / 2) * PI;
    const round = sin(up) ** between(0.45, 0.68, s);
    const deep = 0.63 * round * sin(u * PI);
    return [-0.385 * round * cos(u * PI), 1.09 - 0.58 * (cos(up) + 0.36 * sin(up) ** 2) - 0.24 * deep * soft(1, 0, 2 * s), between(0.3, 0.14, (1 - cos(up)) / 2) - deep];
  };
  const middle: Vec = [0, 1.05, -0.02];
  const rim = (t: number): Vec => {
    const s = ((t % 1) + 1) % 1;
    return s < 0.5 ? shell(0, 2 * s) : shell(1, 2 - 2 * s);
  };
  const wood = (much: number, seed: number) => (t: number): Vec => {
    const shade = much * (0.92 + 0.16 * shaken(seed, Math.floor(t * 9)));
    return [RATTAN[0] * shade, RATTAN[1] * shade, RATTAN[2] * shade];
  };
  const rattan = it.of('clay', RATTAN, place);
  // The rim is two canes, side by side, tied together.
  cane(rattan, rim, middle, { thick: 0.0135, along: 44, round: 8, tint: wood(1, 1) });
  cane(rattan, (t) => plus(rim(t), [0, 0, 1], -0.021), middle, { thick: 0.0085, along: 44, round: 6, tint: wood(0.8, 2) });
  const RIBS = 11;
  for (let i = 1; i < RIBS; i++) cane(rattan, (t) => shell(i / RIBS, between(0.012, 0.988, t)), middle, { thick: 0.0062, along: 16, round: 4, tint: wood(0.95, i) });
  // What is woven through them, in pairs: before one of them and behind the next.
  const PAIRS = 11;
  // How far it is to there round the back.
  const lengths = [0];
  for (let i = 1; i <= 200; i++) lengths.push(lengths[i - 1]! + Math.hypot(...plus(shell(0.5, i / 200), shell(0.5, (i - 1) / 200), -1)));
  for (let i = 0; i < PAIRS; i++) {
    for (const off of [-0.008, 0.008]) {
      const s = lengths.findIndex((far) => far >= between(0.17, 0.93, i / (PAIRS - 1)) * lengths[200]! + off) / 200;
      cane(rattan, (t) => {
        const at = shell(t, s);
        return plus(at, unit(plus(at, middle, -1)), 0.0062 * max(0, sin(t * PI)) ** 0.3 * cos(t * RIBS * PI) * (i % 2 ? 1 : -1));
      }, middle, { thick: 0.0045, along: 2 * RIBS, round: 3, tint: wood(1.12, 30 + i) });
    }
  }
  const HOOK = 3.865;
  const RING = 2.13;
  const hemp = it.of('knit', HEMP, place);
  const whip = (at: Vec, on: Vec, r: number, turns: number): void => {
    const u = unit(across(on, [0.2, 0.1, 0.95]));
    const v = across(on, u);
    cane(hemp, (t) => plus(plus(plus(at, on, (t - 0.5) * turns * 0.0055), u, r * cos(t * turns * 2 * PI)), v, r * sin(t * turns * 2 * PI)), plus(at, on, 9), { thick: 0.003, along: turns * 5, round: 3 });
  };
  for (const [u, s] of [[0, 0.62], [1, 0.62], [0.5, 0.8]] as const) {
    const end = shell(u, s);
    const from = plus([0, RING - 0.028, 0], unit([end[0], 0, end[2]]), 0.014);
    rope(hemp, from, end, 0.0068);
    whip(plus(from, unit(plus(end, from, -1)), 0.045), unit(plus(end, from, -1)), 0.0078, 5);
    whip(end, unit(plus(shell(u, s + 0.01), shell(u, s - 0.01), -1)), u % 1 ? 0.011 : 0.0175, 5);
  }
  rope(hemp, [0, RING + 0.075, 0], [0, HOOK - 0.062, 0], 0.0105);
  // An eye at each end of it, and the rest of the line laid round it.
  for (const [y, way] of [[RING + 0.028, 1], [HOOK - 0.018, -1]] as const) {
    cane(hemp, (t) => [0, y + 0.024 * way * (1 - cos(t * 2 * PI)), 0.017 * sin(t * 2 * PI) * (1 - 0.3 * (1 - cos(t * 2 * PI)) / 2)], [0, y + 0.02 * way, 0], { thick: 0.0075, along: 20, round: 6 });
    whip([0, y + 0.062 * way, 0], [0, 1, 0], 0.012, 6);
  }
  const gold = it.of('gold', undefined, place);
  cane(gold, ring([0, RING, 0], 0.028, [1, 0, 0], [0, 1, 0]), [0, RING, 0], { thick: 0.0048, along: 22, round: 7 });
  gold.lathe([[0.007, 3.94], [0.011, 3.942], [0.013, 3.952], [0.016, 3.962], [0.044, 3.974], [0.054, 3.982], [0.055, 4]], circle(24));
  cane(gold, (t) => {
    // Down, and round almost to where it began.
    const a = between(0, 1.62 * PI, (t - 0.25) / 0.75);
    return t < 0.25 ? [0, between(3.945, HOOK + 0.0225, t * 4), 0] : [0.0225 * sin(a), HOOK + 0.0225 * cos(a), 0];
  }, [0, HOOK, 9], { thick: (t) => (t < 0.9 ? 0.0055 : between(0.0055, 0.0018, (t - 0.9) * 10)), along: 22, round: 7 });

  // As wide as the basket is where it lies, with a little left all round, and its corners worn off.
  const HIGH = 0.56;
  const behind = Array.from({ length: 25 }, (_, i) => {
    let s = 0.5;
    while (s > 0 && shell(i / 24, s)[1] > HIGH) s -= 0.004;
    const [x, , z] = shell(i / 24, s);
    return [0.95 * x, 0.95 * z] as const;
  });
  let edge = [...behind, ...[0.75, 0.5, 0.25, 0, -0.25, -0.5, -0.75].map((x) => [0.29 * x, 0.298 - 0.012 * x * x] as const)];
  const COUNT = edge.length;
  const next = (i: number, by: number): readonly [number, number] => edge[(i + by + COUNT) % COUNT]!;
  for (let i = 0; i < 2; i++) edge = edge.map(([x, z], k) => [x / 2 + (next(k, 1)[0] + next(k, -1)[0]) / 4, z / 2 + (next(k, 1)[1] + next(k, -1)[1]) / 4] as const);
  const outline = [...edge, edge[0]!].map(([x, z], i) => {
    const [[x0, z0], [x1, z1]] = [next(i, -1), next(i, 1)];
    const far = -Math.hypot(x1 - x0, z1 - z0);
    return [x, z, (z1 - z0) / far, (x0 - x1) / far] as const;
  });
  const cotton = it.of('fabric', COTTON, place);
  cotton.lathe([[0, 0.466], [0.66, 0.468], [0.87, 0.484], [0.96, 0.506], [1, 0.538], [0.985, 0.56], [0.93, 0.578], [0.8, 0.59], [0.55, 0.596], [0, 0.6]], outline);
  pillow(cotton, 0.46, 0.43, 0.16, chain(turned(0, -0.12), ([x, y, z]) => [x, y + 0.575, z - 0.245 + 1.8 * x * x], place));
  pillow(it.of('fabric', MOSS), 0.32, 0.32, 0.135, chain(turned(2, 0.1), turned(0, -0.4), turned(1, 0.34), moved([-0.125, 0.585, -0.055]), place));
}
