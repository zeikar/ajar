import type { Vec } from '../sim/world';
import { shaken } from '../sim/world';
import type { Bend } from './forms';
import { chain, circle, CREAM, Model, moved, plus, soft, turned, X, Y } from './forms';
import { between } from './scenery';

const { PI, sin, cos, abs, atan2, min, max } = Math;

const [SHEET, LINEN, LINING]: [Vec, Vec, Vec] = [[0.76, 0.72, 0.64], [0.6, 0.52, 0.415], [0.72, 0.66, 0.56]];
/** That of the cushions on the sofa. Wool comes out lighter, so it is dyed darker. */
const OLIVE: Vec = [0.15, 0.185, 0.045];

/** The mattress: half as wide, from its head to its foot, and from the boards up. */
const [WIDE, HEAD, FOOT, BOARDS, TOP] = [0.755, -0.96, 0.985, 0.17, 0.4];
/** How round it is at its corners, and at its edge. */
const [CORNER, EDGE] = [0.09, 0.055];
/** How far a cover reaches past where the mattress begins to be round. */
const DROP = 0.25;

/**
 * Lays something over the mattress that is `a` from its middle and `b` along it, `lift` above it. What reaches past the edge hangs down.
 * At a corner it goes round, with its hem as high as elsewhere.
 */
function laid(a: number, b: number, lift: (hangs: number, aside: number) => number): Vec {
  const [past, beyond] = [max(0, abs(a) - (WIDE - CORNER)), max(0, b - (FOOT - CORNER))];
  const far = (past ** 6 + beyond ** 6) ** (1 / 6);
  const aside = far > 0 ? atan2(beyond, past) : 0;
  const [flat, bow] = [CORNER - EDGE, (PI / 2) * EDGE];
  const angle = min(1, max(0, (far - flat) / bow)) * (PI / 2);
  const down = max(0, far - flat - bow);
  const high = lift(down, aside);
  const out = min(far, flat) + sin(angle) * (EDGE + high);
  const side = Math.sign(a);
  return [
    side * (min(abs(a), WIDE - CORNER) + cos(aside) * out),
    TOP - EDGE + cos(angle) * (EDGE + high) - down,
    min(b, FOOT - CORNER) + sin(aside) * out,
  ];
}

/** How thick the duvet is there. Where it hangs it falls into folds, no two of them alike, with the deepest at the corners. */
function down(a: number, b: number): (hangs: number, aside: number) => number {
  const full = 0.011 * sin(a * 8.1 + 1.6 * sin(b * 3.7)) * sin(b * 8.3 + 0.8 * sin(a * 5));
  // Where it was pulled straight it lies in long low creases, which run aslant.
  const crease = (1 - abs(sin(a * 4.4 + b * 6.1 + 1.3 * sin(a * 3.1 - b * 2.3)))) ** 3 * (0.5 + 0.5 * sin(b * 5.2 - a * 4.7));
  const puffed = 0.037 + full + 0.018 * crease;
  return (hangs, aside) => {
    const loose = soft(0, 1, hangs / 0.17);
    const round = sin(2 * aside);
    const s = b + (a > 0 ? 3.1 : 0) - a * sin(aside) ** 2;
    const fold = 0.5 + 0.5 * sin(s * 21 + 2.2 * sin(s * 5.3));
    const straight = (1 - round) * 0.032 * (fold ** 1.6 - 0.4);
    return puffed + loose * (straight + round * (0.012 + 0.028 * cos(6 * (aside - PI / 4))));
  };
}

/** From 0 to 1, but the closer together the nearer to both ends, where a hem is round. */
const hem = (t: number): number => between(t, (1 - cos(PI * t)) / 2, 0.65);
/** How much of its thickness something soft has near its hem, `off` away from it. */
const thin = (off: number, wide: number): number => (1 - (1 - min(1, max(0, off) / wide)) ** 2) ** 0.5;

/** Where it is turned down, and how much of it. */
const [TURN, BACK] = [-0.44, 0.3];

function bedding(it: Model): void {
  const linen = it.of('fabric', SHEET);
  linen.pad([-WIDE, BOARDS, HEAD], [WIDE, TOP, FOOT], 0.05);

  // The duvet, but for where it is turned down.
  linen.tint = LINEN;
  const across = WIDE - CORNER + DROP;
  const along = FOOT - CORNER + DROP;
  linen.sheet(48, 34, (u, v) => {
    const [a, b] = [between(across, -across, hem(u)), between(TURN + 0.1, along, soft(0, 0.35, v) + 0.65 * v)];
    const off = min(across - abs(a), along - b);
    return laid(a, b, (hangs, aside) => down(a, b)(hangs, aside) * thin(off, 0.02));
  });
  // What is turned back lies double: up from the sheet, round, and on top of the rest.
  linen.tint = LINING;
  linen.sheet(40, 14, (u, v) => {
    const a = between(across + 0.004, -across - 0.004, hem(u));
    const uneven = 0.014 * sin(a * 4.3 + 1) + 0.006 * sin(a * 11);
    const round = min(1, v / 0.4) * PI;
    const t = max(0, (v - 0.4) / 0.6);
    const b = TURN + uneven * (1 + t) + 0.036 * (1 - sin(round / 2)) * (v < 0.4 ? 1 : 0) - 0.036 * (v < 0.4 ? sin(round) : 0) + BACK * t;
    const end = thin(BACK * (1 - t), 0.022) * thin(across + 0.004 - abs(a), 0.02);
    const high = v < 0.4 ? (1 - cos(round)) / 2 : 1;
    return laid(a, b, (hangs, aside) => {
      const under = down(a, b)(hangs, aside);
      return high * (under + end * (0.026 + 0.004 * sin(a * 13 + b * 9)));
    });
  });
}

/** Full in the middle and thin at its edges, with its corners pulled out, and pressed in a little where a head was. */
function pillow(it: Model, seed: number, then: Bend): void {
  const [L, D, T] = [0.35, 0.215, 0.082];
  for (const side of [1, -1]) {
    it.of('fabric', SHEET, then).sheet(16, 12, (u, v) => {
      const [a, b] = [side * (2 * hem(u) - 1), 1 - 2 * hem(v)];
      const [p, q] = [max(0, 1 - a * a), max(0, 1 - b * b)];
      const full = p * q;
      const lines = 0.008 * sin(9 * a * b + 5 * a + seed) * (1 - full) + 0.005 * sin(6 * b - 7 * a * a + seed * 2);
      const pressed = side > 0 ? 0.02 * Math.exp(-(((a - 0.1) / 0.4) ** 2) - ((b - 0.1) / 0.55) ** 2) : 0;
      return [a * L * (1 - 0.055 * q * a * a), side * ((T * 1.16 * full) / (full + 0.2) - pressed + lines * min(1, full * 6)), b * D * (1 - 0.08 * p * b * b)];
    });
  }
}

/** Over the foot end, a little askew, with a fringe at both its ends. */
function blanket(it: Model): void {
  const [FROM, BROAD, LONG, RIBS] = [0.4, 0.42, WIDE - CORNER + 0.205, 10];
  const place = (a: number, t: number): Vec => {
    const b = FROM + 0.05 * a + BROAD * t * (1 - 0.03 * sin(a * 3 + 1)) + 0.012 * sin(a * 5.5 + 2 * t);
    const rib = 0.004 * abs(sin(PI * RIBS * t));
    return laid(a, b, (hangs, aside) => down(a, b)(hangs, aside) + (0.007 + rib + 0.004 * (1 + sin(a * 9 + t * 4))) * thin(min(t, 1 - t) * BROAD, 0.012));
  };
  it.of('knit').sheet(36, RIBS * 3, (u, v) => place(between(LONG, -LONG, u), v), (_, v) => {
    const deep = 0.78 + 0.3 * abs(sin(PI * RIBS * v));
    return [OLIVE[0] * deep, OLIVE[1] * deep, OLIVE[2] * deep];
  });
  for (const side of [-1, 1]) {
    for (let i = 0; i < 20; i++) {
      const foot = place(side * (LONG - 0.004), (i + 0.5) / 20);
      const [far, aside] = [between(0.034, 0.045, shaken(i, side, 4)), 0.012 * (shaken(i, side, 5) - 0.5)];
      it.of('knit', OLIVE).rod((t) => plus(foot, [0, -far * t, aside * t]), (t) => 0.0045 + 0.0015 * t, 1, 4);
    }
  }
}

/** Low, of oak, with slats behind the head like those of the cabinet. */
function bed(): Model {
  const it = new Model();
  for (const x of [-0.7, 0.7]) {
    for (const z of [-0.88, 0.9]) {
      it.of('gold', undefined, moved([x, 0, z])).lathe([[0, 0], [0.027, 0], [0.028, 0.001], [0.03, 0.03], [0.027, 0.031]], circle(12));
      it.of('timber', [0, 0.95, 0], moved([x, 0, z])).lathe([[0.029, 0.03], [0.038, 0.1]], circle(12));
    }
  }
  // A frame, and the boards in it.
  for (const x of [-1, 1]) it.of('timber', [0, 0, 1.12]).pad([x * 0.805 - 0.045, 0.085, -1], [x * 0.805 + 0.045, BOARDS + 0.008, 1.08], 0.014);
  it.of('timber', X).pad([-0.762, 0.0852, 0.992], [0.762, BOARDS + 0.0078, 1.0798], 0.014);
  it.of('timber', [0.75, 0, 0]).pad([-0.77, 0.1, -1], [0.77, BOARDS, 1], 0.004, 1);

  const [BEHIND, FRONT, LOW, HIGH] = [-1.08, -0.985, 0.06, 1.05];
  for (const side of [-1, 1]) it.of('timber', Y).pad([side * 0.8225 - 0.0275, LOW, BEHIND], [side * 0.8225 + 0.0275, HIGH - 0.02, FRONT + 0.012], 0.013);
  it.of('timber', [1.2, 0, 0]).pad([-0.85, HIGH - 0.05, BEHIND], [0.85, HIGH, FRONT + 0.022], 0.014);
  it.of('timber', [0, 0.55, 0]).pad([-0.8, LOW + 0.03, BEHIND + 0.012], [0.8, HIGH - 0.04, FRONT - 0.03], 0.002, 1);
  const COUNT = 34;
  const half = 0.795 / COUNT;
  for (let i = 0; i < COUNT; i++) {
    const x = (2 * i + 1 - COUNT) * half;
    it.of('timber', [0, between(0.9, 1.1, shaken(i, 3, 6)), 0]).sheet(6, 1, (u, v) => {
      const a = PI * (1 - u);
      return [x + cos(a) * half * 0.9, between(LOW + 0.04, HIGH - 0.045, v), FRONT - 0.031 + 0.021 * sin(a)];
    });
  }

  bedding(it);
  for (const [n, x] of [-0.375, 0.372].entries()) pillow(it, n * 2.3 + 0.6, chain(turned(0, 0.07), turned(1, n ? -0.05 : 0.035), moved([x, TOP + 0.058, -0.725 + 0.008 * n])));
  blanket(it);
  return it;
}

/** Thin, of brass, with a drum of paper round its bulb. */
function floorLamp(): Model {
  const it = new Model();
  const gold = it.of('gold');
  gold.lathe([[0, 0], [0.156, 0], [0.16, 0.004], [0.16, 0.012], [0.157, 0.0165], [0.15, 0.019], [0.06, 0.0245], [0.03, 0.028], [0.017, 0.035], [0.013, 0.046], [0.0125, 0.06], [0.009, 0.063]], circle(48));
  gold.lathe([[0.008, 0.06], [0.008, 1.36]], circle(14));
  // Of oak where one takes hold of it.
  const [GRIP, UP] = [0.93, 0.17];
  it.of('timber', [0, 1.05, 0]).lathe([[0.0125, GRIP], [0.0145, GRIP + 0.02], [0.0145, GRIP + UP - 0.02], [0.0125, GRIP + UP]], circle(18));
  for (const y of [GRIP - 0.012, GRIP + UP - 0.001]) it.of('gold').lathe([[0.008, y], [0.0125, y + 0.0015], [0.0138, y + 0.005], [0.0138, y + 0.009], [0.0125, y + 0.0115], [0.008, y + 0.013]], circle(18));

  const [LOW, HIGH, R, NARROW] = [1.305, 1.598, 0.196, 0.172];
  const paper = it.of('paper');
  const wide = (y: number): number => between(R, NARROW, (y - LOW) / (HIGH - LOW));
  // Brightest at the height of the bulb.
  const shine = (y: number, much: number): Vec => {
    const near = Math.exp(-(((y - 1.44) / 0.1) ** 2)) * much;
    return [1.1 + 0.85 * near, 0.78 + 0.52 * near, 0.48 + 0.3 * near];
  };
  for (const [inside, much] of [[0, 1], [0.003, 1.5]] as const) {
    paper.sheet(56, 10, (u, v) => {
      const [a, y] = [(inside ? -u : u) * 2 * PI, between(LOW, HIGH, v)];
      return [sin(a) * (wide(y) - inside), y, cos(a) * (wide(y) - inside)];
    }, (_, v) => shine(between(LOW, HIGH, v), much));
  }
  // Tape round both its edges.
  for (const [y, r] of [[LOW, R], [HIGH, NARROW]] as const) it.of('fabric', CREAM).lathe([[r - 0.004, y - 0.005], [r + 0.0015, y - 0.005], [r + 0.0015, y + 0.006], [r - 0.004, y + 0.006], [r - 0.004, y - 0.005]], circle(56));
  // What carries it, and the bulb.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * 2 * PI + 0.4;
    it.of('gold').rod((t) => [cos(a) * 0.17 * t, HIGH - 0.012 + 0.006 * t, sin(a) * 0.17 * t], 0.0026, 1, 6);
  }
  it.of('gold').lathe([[0.0035, 1.5], [0.0035, HIGH - 0.018], [0.013, HIGH - 0.017], [0.013, HIGH - 0.007], [0.005, HIGH - 0.005], [0.005, HIGH], [0.009, HIGH + 0.006], [0.0095, HIGH + 0.012], [0.006, HIGH + 0.019], [0, HIGH + 0.021]], circle(16));
  it.of('gold').lathe([[0.008, 1.345], [0.019, 1.35], [0.019, 1.385], [0.015, 1.39]], circle(18));
  it.of('paper', [3, 2.3, 1.5]).lathe([[0.014, 1.388], [0.018, 1.4], [0.034, 1.425], [0.038, 1.446], [0.033, 1.47], [0.018, 1.485], [0, 1.489]], circle(18));
  // To pull at, with a little ball.
  it.of('gold').rod((t) => [0.024, between(1.355, 1.24, t), 0.012], 0.0011, 1, 5);
  it.of('gold').lathe([[0, -0.008], [0.005, -0.006], [0.0065, 0], [0.005, 0.005], [0, 0.0075]], circle(12), [0.024, 1.236, 0.012]);
  return it;
}

export const bedroom: Record<string, () => Model> = { bed, 'floor lamp': floorLamp };
