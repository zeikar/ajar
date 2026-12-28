import { homeDoorway } from '../sim/home';
import type { Vec } from '../sim/world';
import { shaken } from '../sim/world';
import type { Part } from './city';
import { COATS } from './coats';
import { tools } from './desk';
import type { Bend, Form } from './forms';
import { chain, CREAM, leaflet, Model, moved, plus, soft, unit, X, Y, Z } from './forms';
import { hanging } from './greenery';
import { neon, pendant, swing } from './keepsakes';
import { mat } from './lounge';
import { between, blocks } from './scenery';

const { PI, sin, cos, abs, max } = Math;

/** The wall away from the doors. */
const NORTH = 34.5;
const TAN: Vec = [0.3, 0.15, 0.06];

function rug(it: Model): void {
  const [x0, z0, x1, z1] = [56.6, 36.2, 61, 40.6];
  // One lies on the other, far enough above it to be told apart from the other end of the room.
  for (const [inset, high, tint] of [[0, 0.008, CREAM], [0.1, 0.011, [0.19, 0.22, 0.085]], [0.4, 0.0135, [0.6, 0.51, 0.39]]] as const) it.of('knit', tint).pad([x0 + inset, 0, z0 + inset], [x1 - inset, high, z1 - inset], 0.0015, 1);
  const fringe = it.of('knit', CREAM);
  for (const [z, out] of [[z0, -1], [z1, 1]] as const) {
    for (let i = 0; i < 90; i++) {
      const x = between(x0 + 0.015, x1 - 0.015, i / 89);
      const [aside, long] = [0.014 * (shaken(i, out, 1) - 0.5), between(0.045, 0.06, shaken(i, out, 2))];
      fringe.rod((t) => [x + aside * t, 0.0045, z + out * (long * t - 0.004)], (t) => 0.0036 + 0.0012 * t, 1, 3);
    }
  }
}

/** The sail, folded along its spar and tied, on two brackets. */
function rack(it: Model, x: number, y: number): void {
  const [HALF, z] = [1.4, NORTH + 0.135];
  const ties = [-0.86, -0.3, 0.3, 0.86];
  const place = (u: number, v: number): Vec => {
    // Aslant, so that the stripe is too.
    const a = v * 2 * PI;
    const s = u + 0.10 * sin(a);
    const end = max(0, 1 - abs(s / HALF) ** 2.4);
    const tied = Math.min(1, ...ties.map((t) => 0.8 + 0.2 * soft(0, 1, abs(s - t) / 0.13)));
    const folds = 1 + 0.07 * sin(a * 5 + s * 2.2 + 1.3 * sin(s * 3)) * end + 0.02 * sin(a * 9 - s * 5);
    const [high, deep] = [(0.018 + 0.23 * end ** 0.7) * tied * folds, (0.016 + 0.068 * end ** 0.5) * folds];
    return [x + s, y + sin(a) * high - 0.03 * end * (1 + sin(s * 11)) * max(0, -sin(a)), z + cos(a) * deep];
  };
  const [WHITE, STRIPE]: Vec[] = [[0.68, 0.63, 0.54], COATS[1]!.lining];
  const L = HALF - 0.1;
  for (const [a, b, tint, steps] of [[-L, 0.4, WHITE!, 34], [0.4, 0.66, STRIPE!, 6], [0.66, L, WHITE!, 14]] as const) it.of('fabric', tint).sheet(steps, 36, (u, v) => place(between(a, b, u), v));
  // The spar sticks out at both ends.
  it.of('timber', X).rod((t) => [between(x - HALF - 0.06, x + HALF + 0.06, t), y, z], 0.014, 1, 10);
  for (const t of ties) {
    it.of('fabric', TAN).sheet(2, 36, (u, v) => {
      const s = t + (u - 0.5) * 0.028;
      const p = place(s - 0.10 * sin(v * 2 * PI), v);
      return plus(p, unit([0, p[1] - y, p[2] - z]), 0.005);
    });
  }
  for (const t of [-0.6, 0.6]) {
    const wood = it.of('timber', Y);
    wood.pad([x + t - 0.03, y - 0.34, NORTH], [x + t + 0.03, y + 0.02, NORTH + 0.024], 0.006);
    // From the wall under it, and up before it.
    const under = place(t, 0.75)[1] - 0.026;
    it.of('timber', Z).pad([x + t - 0.02, under - 0.02, NORTH + 0.02], [x + t + 0.02, under + 0.02, NORTH + 0.235], 0.008);
    it.of('timber', Y).pad([x + t - 0.02, under - 0.01, NORTH + 0.21], [x + t + 0.02, under + 0.075, NORTH + 0.238], 0.008);
  }
}

/** Through some points, softly. */
const through = (points: readonly (readonly [at: number, much: number])[], at: number): number => {
  const next = points.findIndex(([t]) => t >= at);
  if (next < 1) return points[next ? points.length - 1 : 0]![1];
  const [[a, from], [b, to]] = [points[next - 1]!, points[next]!];
  return soft(from, to, (at - a) / (b - a));
};

/** A coat as people here wear it, on its hook. Told from the middle of it, x to the right, z out of the wall. */
function coat(it: Model, place: Bend): void {
  const { coat: outer, lining, scarf } = COATS[1]!;
  /** Something round that is open in front, by its height: half its width and its depth, how far it is open, and how deep its folds are. */
  const shell = (top: number, foot: number, wide: (y: number) => number, deep: (y: number) => number, open: (y: number) => number, folds: (y: number) => number, rows: number): void => {
    const skin = (much: number) => (u: number, v: number): Vec => {
      const y = between(top, foot, v);
      const a = between(open(y), 2 * PI - open(y), u);
      const r = much * (1 + folds(y) * sin(a * 9 + 1.6 * sin(y * 4)));
      return [sin(a) * wide(y) * r, y, cos(a) * deep(y) * r];
    };
    it.of('fabric', outer, place).sheet(rows, 56, (v, u) => skin(1)(u, v));
    it.of('fabric', lining, place).sheet(56, rows, skin(0.95));
  };
  shell(1.52, 0.56, (y) => through([[0.56, 0.27], [1.05, 0.185], [1.38, 0.195], [1.46, 0.17], [1.52, 0.07]], y), (y) => through([[0.56, 0.085], [1.05, 0.06], [1.4, 0.07], [1.52, 0.045]], y), (y) => through([[0.56, 0.42], [1.1, 0.05], [1.52, 0.25]], y), (y) => through([[0.56, 0.12], [1.2, 0.03], [1.5, 0.01]], y), 26);
  shell(1.85, 1.47, (y) => through([[1.47, 0.085], [1.6, 0.115], [1.72, 0.1], [1.85, 0.008]], y), (y) => through([[1.47, 0.07], [1.62, 0.085], [1.85, 0.01]], y), (y) => through([[1.47, 0.5], [1.6, 0.95], [1.74, 0.75], [1.85, 0.2]], y), () => 0.02, 16);
  for (const side of [-1, 1]) {
    it.of('fabric', outer, place).rod((t) => [side * (0.14 + 0.11 * sin(t * PI * 0.62)), between(1.44, 0.9, t), 0.005 + 0.02 * t], (t) => soft(0.028, 0.052, t / 0.16) + 0.004 * sin(t * 26) * t + 0.006 * t, 18, 14);
  }
  const wool = it.of('knit', scarf, place);
  wool.rod((t) => [sin(t * 2 * PI) * 0.105, 1.5 - 0.03 * cos(t * 2 * PI), 0.01 + cos(t * 2 * PI) * 0.075], (t) => 0.03 + 0.004 * sin(t * 40), 30, 10);
  for (const [x, foot, turn] of [[0.045, 0.98, 0.05], [0.085, 1.12, 0.12]] as const) {
    wool.bend = chain(([a, b, c]) => [x + a + turn * (1.46 - b) + 0.006 * sin(b * 17), b, c + 0.088 + 0.012 * sin(a * 60 + b * 5)], place);
    wool.pad([-0.042, foot, 0], [0.042, 1.47, 0.014], 0.006, 2, [6, 12, 1]);
  }
}

/** Slats up to the ceiling, with hooks on them. */
function wardrobe(it: Model, x0: number, x1: number, top: number): void {
  it.of('timber', [0, 0.42, 0]).pad([x0, 0, NORTH], [x1, top, NORTH + 0.012], 0.003, 1);
  const COUNT = Math.round((x1 - x0) / 0.1);
  for (let i = 0; i < COUNT; i++) {
    const x = between(x0, x1, (i + 0.5) / COUNT);
    it.of('timber', [0, between(1.02, 1.2, shaken(i, 4)), 0]).pad([x - 0.034, 0, NORTH + 0.008], [x + 0.034, top, NORTH + 0.04], 0.005, 1);
  }
  const middle = (x0 + x1) / 2;
  const gold = it.of('gold');
  gold.pad([middle - 0.4, 1.835, NORTH + 0.036], [middle + 0.4, 1.865, NORTH + 0.05], 0.005);
  for (const off of [-0.3, 0, 0.3]) {
    // Out, down and up again.
    gold.rod((t) => {
      const a = between(0, 1.35 * PI, t);
      return [middle + off, 1.835 - 0.028 * (1 - cos(a)), NORTH + 0.05 + 0.03 * t + 0.028 * abs(sin(a)) * (t > 0.7 ? 1.2 : 1)];
    }, 0.0055, 16, 8);
  }
  coat(it, moved([middle, 0, NORTH + 0.14]));
}

/** The ceiling is lower along the walls, and light comes out from over the edge. */
function cove(it: Model): Part {
  const [x0, z0, x1, z1] = [55.35, 35.4, 61.55, 44.6];
  const [low, top] = [3.74, 4];
  const shine = it.of('paper', [3.1, 2.15, 1.25]);
  for (const [a, b] of [[[x0, z0], [x1, z0 + 0.012]], [[x0, z1 - 0.012], [x1, z1]], [[x0, z0], [x0 + 0.012, z1]], [[x1 - 0.012, z0], [x1, z1]]] as const) shine.pad([a[0], top - 0.07, a[1]], [b[0], top - 0.025, b[1]], 0.002, 1);
  const [wx0, wz0, wx1, wz1] = [54.4, NORTH, homeDoorway.at[0], 45.5];
  return {
    look: 'plaster',
    shape: blocks([
      { of: 'plaster', min: [wx0, low, wz0], max: [wx1, top, z0] },
      { of: 'plaster', min: [wx0, low, z1], max: [wx1, top, wz1] },
      { of: 'plaster', min: [wx0, low, z0], max: [x0, top, z1] },
      { of: 'plaster', min: [x1, low, z0], max: [wx1, top, z1] },
    ]),
  };
}

/** Over the window outside, where something green hangs down out of a trough. */
function vines(it: Model): void {
  const [x, z0, z1] = [53.8, 35, 45];
  it.of('marble').pad([x - 0.11, 3.62, z0], [54.01, 3.9, z1], 0.012);
  const green: Form = it.of('leaf');
  const leaf = (foot: Vec, way: Vec, seed: number, size: number): void => leaflet(green, foot, unit(way), size, size * 0.36, between(0.35, 1, shaken(seed, 1)));
  const STRANDS = 90;
  for (let i = 0; i < STRANDS; i++) {
    const any = (k: number): number => shaken(i, k, 77);
    const z = between(z0 + 0.1, z1 - 0.1, (i + any(1)) / STRANDS);
    // Longer to the sides, and in tufts.
    const long = (0.2 + 0.85 * any(2) ** 1.7) * (0.55 + 0.75 * abs((z - 40) / 5) ** 1.5) + 0.1;
    const out = 0.1 + 0.05 * any(3);
    const way = (t: number): Vec => [x - out * Math.min(1, t * 5) - 0.03 - 0.02 * sin(t * 6 + i), 3.9 + 0.05 * sin(Math.min(1, t * 5) * PI) - long * max(0, t - 0.1), z + 0.05 * sin(t * 4 + i * 2)];
    it.of('leaf', [0.4, 0.2, 0.5]).rod(way, 0.0025, 6, 3);
    const COUNT = Math.ceil(long / 0.036) + 3;
    for (let k = 1; k <= COUNT; k++) {
      const seed = i * 100 + k;
      const a = k * 2.4 + i;
      leaf(way(k / COUNT), [cos(a) * 0.8 - 0.25, -0.35, sin(a)], seed, between(0.075, 0.11, shaken(seed, 2)) * between(1, 0.7, k / COUNT));
    }
  }
  for (let i = 0; i < 700; i++) {
    const a = shaken(i, 5) * 2 * PI;
    leaf([x - 0.09 + 0.14 * shaken(i, 6), 3.88 + 0.08 * shaken(i, 7), between(z0 + 0.05, z1 - 0.05, (i + shaken(i, 8)) / 700)], [cos(a) - 0.3, 0.6 * shaken(i, 9), sin(a)], 9000 + i, between(0.07, 0.11, shaken(i, 10)));
  }
}

let made: readonly Part[] | null = null;
/** What is only to look at at home, such as the rug. */
export const decor = (): readonly Part[] => (made ??= build());

function build(): readonly Part[] {
  const it = new Model();
  rug(it);
  rack(it, 57.35, 2.62);
  wardrobe(it, 59.25, 60.55, 3.74);
  const ceiling = cove(it);
  vines(it);
  for (const add of [tools, hanging, neon, pendant, swing, mat]) add(it);
  const parts = [...it.parts(), ceiling];
  for (const { shape } of parts) shape.translate(0, homeDoorway.at[1], 0);
  return parts;
}
