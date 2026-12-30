import type { Vec } from '../sim/world';
import { shaken } from '../sim/world';
import type { Bend } from './forms';
import { chain, circle, Model, soft, square, turned, unit, X, Z } from './forms';
import { between } from './scenery';

const { PI, sin, cos, sqrt, abs, max } = Math;

/** Solid, of boards glued side by side. Its edge is cut away below, which makes it look thinner than it is. */
function table(): Model {
  const it = new Model();
  const [W, D, CORNER, TOP, BOARDS] = [0.8, 0.42, 0.045, 0.74, 6];
  const seam = (i: number): number => between(-D, D, i / BOARDS);
  // The shader begins the grain somewhere else for every length of the tint, so no two boards look alike.
  const boards = [1.33, 1.44, 1.29, 1.39, 1.27, 1.42];
  // Along the outline, once round. At a seam there are two points, one for each board, or the colours would run into one another.
  const quarter = Array.from({ length: 9 }, (_, i) => (i / 8) * (PI / 2));
  const outline: { from: Vec; way: Vec; tint: Vec }[] = [];
  for (const side of [1, -1]) {
    const [cx, cz] = [side * (W - CORNER), side * (D - CORNER)];
    const end = [...Array(BOARDS - 1).keys()].map((i) => (side > 0 ? i + 1 : BOARDS - 1 - i));
    const corner = (z: number, angles: number[]): void => {
      for (const a of angles) outline.push({ from: [cx, 0, z], way: [side * cos(a), 0, side * sin(a)], tint: [boards[z < 0 ? 0 : BOARDS - 1]!, 0, 0] });
    };
    corner(-cz, quarter.map((a) => a - PI / 2));
    for (const i of end) for (const board of side > 0 ? [i - 1, i] : [i, i - 1]) outline.push({ from: [cx, 0, seam(i)], way: [side, 0, 0], tint: [boards[board]!, 0, 0] });
    corner(cz, quarter);
  }
  outline.push(outline[0]!);
  const top = it.of('timber', X);
  // How far in from the outline, how high, and which way it faces there: out and up.
  const edge: [number, number, number, number][] = [
    ...[0, 1, 2, 3, 4].map((i): [number, number, number, number] => {
      const a = (1 - i / 4) * (PI / 2);
      return [0.007 * (1 - cos(a)), TOP - 0.007 * (1 - sin(a)), cos(a), sin(a)];
    }),
    [0, 0.7275, 1, -0.1],
    [0.003, 0.724, 0.7, -0.7],
    [0.034, 0.713, 0.33, -0.94],
  ];
  const at = (p: (typeof outline)[number], inside: number, y: number): Vec => [p.from[0] + p.way[0] * (CORNER - inside), y, p.from[2] + p.way[2] * (CORNER - inside)];
  top.rows(edge.map(([inside, y, out, up]) => outline.map((p) => ({ at: at(p, inside, y), out: unit([p.way[0] * out, up, p.way[2] * out]), tint: p.tint }))));
  for (const [y, inside, up] of [[TOP, 0.007, 1], [0.713, 0.034, -1]] as const) {
    for (const [i, board] of boards.entries()) {
      const [a, b] = [seam(i), seam(i + 1)];
      const inner = quarter.map((q) => D - CORNER + sin(q) * (CORNER - inside));
      const zs = i === 0 ? [...inner.map((z) => -z).reverse(), b] : i === BOARDS - 1 ? [a, ...inner] : [a, b];
      const half = (z: number): number => W - CORNER + sqrt(max(0, (CORNER - inside) ** 2 - max(0, abs(z) - D + CORNER) ** 2));
      top.rows(zs.map((z) => [-1, 1].map((x) => ({ at: [x * half(z), y, z] as const, out: [0, up, 0] as const, tint: [board, 0, 0] as const }))));
    }
  }

  // They are let into the legs, a little behind their faces.
  for (const z of [-0.36, 0.36]) it.of('timber', [1.15, 0, 0]).pad([-0.72, 0.6815, z - 0.012], [0.72, 0.716, z + 0.012], 0.003, 1);
  for (const x of [-0.74, 0.74]) it.of('timber', [0, 0, 1.15]).pad([x - 0.012, 0.6815, -0.34], [x + 0.012, 0.716, 0.34], 0.003, 1);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const splay: Bend = ([x, y, z]) => [x + sx * (0.74 + 0.019 * (1 - y / 0.7)), y, z + sz * (0.36 + 0.019 * (1 - y / 0.7))];
      it.of('timber', [0, 1.25 + 0.03 * sx + 0.02 * sz, 0], splay).lathe([[0, 0], [0.0155, 0], [0.0185, 0.003], [0.0215, 0.12], [0.0375, 0.64], [0.0385, 0.68], [0.0385, 0.715]], square(0.55));
    }
  }
  return it;
}

const CORD: Vec = [0.66, 0.455, 0.235];
/** A cord goes over a rail, and as far into the seat as it is away from the corner. There it meets the one from the next rail, so the seat falls into four triangles. */
function weave(it: Model, half: number, high: number, then: Bend): void {
  const [ROUND, COUNT, LEGS] = [0.0145, 45, 0.02];
  const wide = (half - LEGS) / COUNT;
  /** It gives a little, the most in the middle. */
  const sag = (deep: number): number => high - 0.013 * soft(0, 1, deep / half);
  for (let side = 0; side < 4; side++) {
    const cord = it.of('fabric', CORD, chain(turned(1, (side * PI) / 2), then));
    for (let i = 0; i < COUNT; i++) {
      const x = (2 * i + 1 - COUNT) * wide;
      const long = half - abs(x);
      const any = shaken(i, side, 3);
      const light = between(0.88, 1.08, any);
      // The middle of the cord, and which way is up for it: from below round the rail, then inwards, and down where the two meet.
      const line: [y: number, z: number, uy: number, uz: number][] = [-0.9, -0.25, 0.35, 0.95].map((a) => [high - ROUND + ROUND * sin(a), half + ROUND * cos(a), sin(a), cos(a)]);
      line.push([high, half, 1, 0], [sag(long * 0.5), half - long * 0.5, 1, 0], [sag(long) - 0.0005, half - long + 0.004, 1, 0], [sag(long) - 0.004, half - long - 0.001, 0.7, -0.7]);
      cord.rows(
        line.map(([y, z, uy, uz]) =>
          [0.15, PI / 2, PI - 0.15].map((a) => {
            const [c, s] = [cos(a), sin(a)];
            const thick = wide * (1.02 + 0.12 * any);
            return { at: [x + c * thick, y + uy * s * thick, z + uz * s * thick] as const, out: unit([c, uy * s, uz * s]), tint: CORD.map((v) => v * light * (abs(c) > 0.5 ? 0.62 : 1)) as unknown as Vec };
          }),
        ),
      );
    }
  }
  // The same from below, and what is dark between the cords.
  it.of('fabric', [0.3, 0.22, 0.12], chain(([x, y, z]) => [x, y + sag(half - max(abs(x), abs(z))) - high, z], then)).pad([-half, high - 0.014, -half], [half, high - 0.002, half], 0.004, 1, [6, 1, 6]);
}

/** Turned legs, of which those at the back go on up to a bent rail, and a seat of cord. */
function chair(): Model {
  const it = new Model();
  const [HALF, SEAT] = [0.2, 0.452];
  const round = circle(14);
  // It is narrower at the back. Everything that meets the seat goes by that.
  const wide = (z: number): number => between(0.93, 1.02, (z + HALF) / (2 * HALF));
  /** From the foot, which stands further out, to the seat. */
  const splay = (y: number): number => 0.03 * soft(0, 1, 1 - y / 0.5);
  const front = (y: number): Vec => [HALF * wide(HALF) + 0.4 * splay(y), y, HALF + 0.8 * splay(y)];
  const back = (y: number): Vec => [HALF * wide(-HALF) + 0.8 * splay(y) + 0.006 * soft(0, 1, (y - 0.45) / 0.3), y, -HALF - splay(y) + 0.004 * soft(0, 1, (y - 0.45) / 0.3)];
  for (const s of [-1, 1]) {
    const on = (of: (y: number) => Vec): Bend => ([x, y, z]) => [x + s * of(y)[0], y, z + of(y)[2]];
    const foot = [[0, 0], [0.009, 0], [0.0105, 0.002], [0.0125, 0.1], [0.0152, 0.22], [0.0168, 0.34]] as const;
    it.of('timber', [0, 1.3 + 0.03 * s, 0], on(front)).lathe([...foot, [0.0168, 0.42], [0.016, 0.452], [0.013, 0.4565], [0, 0.458]], round);
    it.of('timber', [0, 1.27 - 0.03 * s, 0], on(back)).lathe([...foot, [0.0168, 0.45], [0.0145, 0.54], [0.0115, 0.65], [0.0088, 0.73], [0.0082, 0.762]], round);
    // Thickest in the middle, as whatever is let in at both ends.
    const [a, b] = [front(0.21), back(0.21)];
    it.of('timber', Z).rod((t) => [s * between(a[0], b[0], t), 0.21, between(a[2], b[2], t)], (t) => 0.0068 + 0.004 * sin(PI * t), 6, 10);
  }
  const mid = between(front(0.21)[0], back(0.21)[0], 0.5);
  it.of('timber', X).rod((t) => [between(-mid, mid, t), 0.21, 0], (t) => 0.0062 + 0.0036 * sin(PI * t), 6, 10);

  weave(it, HALF, SEAT, ([x, y, z]) => [x * wide(z), y, z]);

  // Bent round the back of whoever sits there, and highest in the middle.
  const RAIL = 0.226;
  it.of('timber', [1.36, 0, 0], ([x, y, z]) => {
    const s = x / RAIL;
    return [x, 0.767 + y * (1 - 0.36 * s * s - 0.26 * s ** 8), z - 0.228 + 0.044 * s * s - 0.09 * y];
  }).pad([-RAIL, -0.051, -0.0105], [RAIL, 0.051, 0.0105], 0.0098, 4, [18, 4, 1]);
  const post = back(0.61);
  it.of('timber', [1.26, 0, 0], ([x, y, z]) => {
    const s = x / post[0];
    return [x, 0.61 + y * (1 - 0.4 * s * s), z + post[2] - 0.03 * (1 - s * s)];
  }).pad([-post[0], -0.021, -0.0065], [post[0], 0.021, 0.0065], 0.006, 3, [14, 1, 1]);
  return it;
}

export const dining: Record<string, () => Model> = { 'dining table': table, 'dining chair': chair };
