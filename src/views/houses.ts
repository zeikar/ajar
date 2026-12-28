import * as THREE from 'three';
import type { Area, Vec } from '../sim/world';
import { shaken } from '../sim/world';
import { between } from './scenery';

export type Tint = Vec;
/** What the skin of the city makes of a side. The numbers are what it goes by. */
export const MADE = { stone: 0, room: 1, flats: 2, ribs: 3, paint: 4, ground: 5, wall: 6 } as const;
export interface Paint {
  made: number;
  tint: Tint;
  /** Up to 255. Which of all the rooms and balconies that there are these are. */
  seed?: number;
  /** How far in from the front of the house it lies, in metres. */
  deep?: number;
}
/** What the pattern goes by, in metres: from where to where the side reaches across and up, and how large a flat is on it. */
export type Cell = readonly [u0: number, v0: number, u1: number, v1: number, wide: number, high: number];

/** Sides with four corners each, as small as they can be told: there are hundreds of thousands of them. */
export class Shell {
  private places = new Float32Array(3 << 12);
  private ways = new Int8Array(4 << 12);
  private tints = new Uint8Array(4 << 12);
  private cells = new Uint16Array(4 << 12);
  private kinds = new Uint8Array(4 << 12);
  private corners = 0;
  private order = new Uint32Array(3 << 12);
  private used = 0;
  /** Where whatever is added stands, and how it is turned. */
  private at = { x: 0, z: 0, c: 1, s: 0 };

  /** Told from there on, as `turn` would turn it. */
  place(x: number, z: number, yaw: number): void {
    this.at = { x, z, c: Math.cos(yaw), s: Math.sin(yaw) };
  }

  corner(p: Vec, n: Vec, tint: Tint, shade: number, u: number, v: number, wide: number, high: number, made: number, seed: number, deep: number): number {
    const i = this.corners++;
    if (3 * i + 3 > this.places.length) {
      const twice = <T extends { length: number; set(of: T): void }>(old: T, made: new (n: number) => T): T => {
        const all = new made(old.length * 2);
        all.set(old);
        return all;
      };
      this.places = twice(this.places, Float32Array);
      this.ways = twice(this.ways, Int8Array);
      this.tints = twice(this.tints, Uint8Array);
      this.cells = twice(this.cells, Uint16Array);
      this.kinds = twice(this.kinds, Uint8Array);
    }
    const { x, z, c, s } = this.at;
    // One by one: a list for each of them takes twice as long.
    const [j, k] = [3 * i, 4 * i];
    this.places[j] = x + p[0] * c + p[2] * s;
    this.places[j + 1] = p[1];
    this.places[j + 2] = z + p[2] * c - p[0] * s;
    this.ways[k] = (n[0] * c + n[2] * s) * 127;
    this.ways[k + 1] = n[1] * 127;
    this.ways[k + 2] = (n[2] * c - n[0] * s) * 127;
    this.tints[k] = tint[0] * shade * 255;
    this.tints[k + 1] = tint[1] * shade * 255;
    this.tints[k + 2] = tint[2] * shade * 255;
    this.cells[k] = u * 100;
    this.cells[k + 1] = v * 100;
    this.cells[k + 2] = wide * 100;
    this.cells[k + 3] = high * 100;
    this.kinds[k] = made;
    this.kinds[k + 1] = seed;
    this.kinds[k + 2] = deep * 50;
    return i;
  }

  triangle(a: number, b: number, c: number): void {
    if (this.used + 3 > this.order.length) {
      const all = new Uint32Array(this.order.length * 2);
      all.set(this.order);
      this.order = all;
    }
    this.order[this.used++] = a;
    this.order[this.used++] = b;
    this.order[this.used++] = c;
  }

  /** Its corners go round against the clock, from the lower left. `shades` is how much light gets to the lower and the upper edge. */
  quad(a: Vec, b: Vec, c: Vec, d: Vec, { made, tint, seed = 0, deep = 0 }: Paint, cell: Cell = [0, 0, 0, 0, 0, 0], shades: readonly [number, number] = [1, 1]): void {
    const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const far = Math.hypot(x, y, z) || 1;
    const n: Vec = [x / far, y / far, z / far];
    const [u0, v0, u1, v1, wide, high] = cell;
    const i = this.corner(a, n, tint, shades[0], u0, v0, wide, high, made, seed, deep);
    this.corner(b, n, tint, shades[0], u1, v0, wide, high, made, seed, deep);
    this.corner(c, n, tint, shades[1], u1, v1, wide, high, made, seed, deep);
    this.corner(d, n, tint, shades[1], u0, v1, wide, high, made, seed, deep);
    this.triangle(i, i + 1, i + 2);
    this.triangle(i, i + 2, i + 3);
  }

  /** Something thin, seen from either side. */
  sheet(a: Vec, b: Vec, c: Vec, d: Vec, paint: Paint, shades?: readonly [number, number]): void {
    this.quad(a, b, c, d, paint, undefined, shades);
    this.quad(b, a, d, c, paint, undefined, shades);
  }

  /** Without its underside, which hardly anybody sees. */
  box([x0, y0, z0]: Vec, [x1, y1, z1]: Vec, paint: Paint): void {
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], paint);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], paint);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], paint);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], paint);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], paint);
  }

  /** Something round and a little uneven, such as a bush. Darker below. */
  blob([x, y, z]: Vec, [rx, ry, rz]: Vec, tint: Tint, seed: number, fine = false): void {
    const { points, faces } = fine ? round.fine : round.coarse;
    const first = this.corners;
    for (const [i, [px, py, pz]] of points.entries()) {
      const r = between(0.8, 1.15, shaken(seed, i));
      this.corner([x + px * rx * r, y + py * ry * r, z + pz * rz * r], [px, py, pz], tint, between(0.62, 1, py * 0.5 + 0.5), 0, 0, 0, 0, MADE.paint, 0, 0);
    }
    for (let i = 0; i < faces.length; i += 3) this.triangle(first + faces[i]!, first + faces[i + 1]!, first + faces[i + 2]!);
  }

  /** How many corners there are so far. */
  get size(): number {
    return this.corners;
  }

  /** `celled` is with what the patterns go by. */
  geometry(celled: boolean): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    const n = this.corners;
    geometry.setAttribute('position', new THREE.BufferAttribute(this.places.slice(0, 3 * n), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(this.ways.slice(0, 4 * n), 4, true));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.tints.slice(0, 4 * n), 4, true));
    if (celled) {
      geometry.setAttribute('cell', new THREE.BufferAttribute(this.cells.slice(0, 4 * n), 4));
      geometry.setAttribute('kind', new THREE.BufferAttribute(this.kinds.slice(0, 4 * n), 4));
    }
    geometry.setIndex(new THREE.BufferAttribute(this.order.slice(0, this.used), 1));
    return geometry;
  }
}

/** Balls of few triangles, with corners that those share. */
const round = { coarse: ball(0), fine: ball(1) };
function ball(detail: number): { points: Vec[]; faces: number[] } {
  const at = new THREE.IcosahedronGeometry(1, detail).getAttribute('position');
  const points: Vec[] = [];
  const known = new Map<string, number>();
  const faces: number[] = [];
  for (let i = 0; i < at.count; i++) {
    const p: Vec = [at.getX(i), at.getY(i), at.getZ(i)];
    const name = p.map((c) => Math.round(c * 100)).join();
    if (!known.has(name)) known.set(name, points.push(p) - 1);
    faces.push(known.get(name)!);
  }
  return { points, faces };
}

/** What the city is made of, by its looks. */
export interface Yard {
  stone: Shell;
  green: Shell;
  glass: Shell;
  water: Shell;
}

/** One side of a house: `u` goes to the right for whoever stands before it, `out` comes towards them. */
export class Side {
  constructor(private readonly x: number, private readonly z: number, private readonly ux: number, private readonly uz: number, readonly wide: number) {}
  at(u: number, y: number, out: number): Vec {
    return [this.x + this.ux * u - this.uz * out, y, this.z + this.uz * u + this.ux * out];
  }
  /** Whether whoever stands there is before it. */
  before(x: number, z: number): boolean {
    return (x - this.x) * -this.uz + (z - this.z) * this.ux > 0;
  }
  /** What reaches so far along the side and so far out from it, told by x and z. */
  spread(along: number, out: number): [x: number, z: number] {
    return this.ux ? [along, out] : [out, along];
  }
  front(to: Shell, u0: number, u1: number, y0: number, y1: number, out: number, paint: Paint, cell?: Cell, shades?: readonly [number, number]): void {
    to.quad(this.at(u0, y0, out), this.at(u1, y0, out), this.at(u1, y1, out), this.at(u0, y1, out), paint, cell, shades);
  }
  /** Seen from above. */
  top(to: Shell, u0: number, u1: number, y: number, back: number, front: number, paint: Paint, shades?: readonly [number, number]): void {
    to.quad(this.at(u0, y, front), this.at(u1, y, front), this.at(u1, y, back), this.at(u0, y, back), paint, undefined, shades);
  }
  /** Seen from below. */
  under(to: Shell, u0: number, u1: number, y: number, back: number, front: number, paint: Paint, shades?: readonly [number, number]): void {
    to.quad(this.at(u0, y, back), this.at(u1, y, back), this.at(u1, y, front), this.at(u0, y, front), paint, undefined, shades && [shades[1], shades[0]]);
  }
  /** Seen from the right, or from the left if `front` is behind `back`. */
  cheek(to: Shell, u: number, y0: number, y1: number, front: number, back: number, paint: Paint): void {
    to.quad(this.at(u, y0, front), this.at(u, y0, back), this.at(u, y1, back), this.at(u, y1, front), paint);
  }
  /** Without its back. */
  box(to: Shell, u0: number, u1: number, y0: number, y1: number, back: number, front: number, paint: Paint): void {
    this.front(to, u0, u1, y0, y1, front, paint);
    this.top(to, u0, u1, y1, back, front, paint);
    this.under(to, u0, u1, y0, back, front, paint, [0.6, 0.6]);
    this.cheek(to, u1, y0, y1, front, back, paint);
    this.cheek(to, u0, y0, y1, back, front, paint);
  }
}

export const sides = ([x0, z0, x1, z1]: Area): readonly Side[] => [
  new Side(x0, z1, 1, 0, x1 - x0),
  new Side(x1, z1, 0, -1, z1 - z0),
  new Side(x1, z0, -1, 0, x1 - x0),
  new Side(x0, z0, 0, 1, z1 - z0),
];

export const STOREY = 3.5;
/** How thick floors are, how deep a balcony is, and how high what one leans on. */
const [SLAB, DEEP, SILL] = [0.4, 1.9, 1.05];

const paint = (r: number, g: number, b: number): Paint => ({ made: MADE.paint, tint: [r, g, b] });
const pick = <T>(from: readonly T[], by: number): T => from[Math.floor(by * from.length)]!;
const AWNINGS = [paint(0.12, 0.30, 0.15), paint(0.62, 0.17, 0.09), paint(0.80, 0.50, 0.14), paint(0.78, 0.70, 0.55), paint(0.16, 0.30, 0.42)];
const WASHING = [paint(0.86, 0.84, 0.80), paint(0.82, 0.45, 0.42), paint(0.30, 0.46, 0.66), paint(0.86, 0.84, 0.80), paint(0.80, 0.62, 0.28)];
const POTS = [paint(0.50, 0.22, 0.12), paint(0.62, 0.56, 0.48), paint(0.12, 0.13, 0.14)];
const WICKER = [paint(0.34, 0.19, 0.09), paint(0.60, 0.50, 0.36), paint(0.10, 0.10, 0.11)];
const WOOD = paint(0.22, 0.12, 0.06);
const RAIL = paint(0.07, 0.065, 0.06);
export const GREENS: readonly Tint[] = [[0.27, 0.52, 0.07], [0.40, 0.60, 0.09], [0.20, 0.44, 0.09], [0.46, 0.56, 0.08]];
const FLOWERS: readonly Tint[] = [[0.85, 0.20, 0.38], [0.95, 0.60, 0.16], [0.60, 0.32, 0.75]];
/** For the look of glass, which goes by the cell alone. */
const railing = (seed: number): Paint => ({ made: MADE.stone, tint: [1, 1, 1], seed });

/** Green that hangs down from an edge. */
function hanging(to: Shell, side: Side, u: number, y: number, out: number, long: number, seed: number): void {
  const tint = pick(GREENS, shaken(seed, 1));
  for (let i = 0, down = 0; down < long; i++) {
    const r = between(0.7, 0.34, down / long) * between(0.8, 1.2, shaken(seed, 2, i));
    // Longer than wide, and flat against the wall.
    const [x, , z] = side.at(u + (shaken(seed, 3, i) - 0.5) * 0.35, y, out);
    const [rx, rz] = side.spread(0.16 + r * 0.6 * between(0.7, 1.3, shaken(seed, 4, i)), 0.16);
    to.blob([x, y - down, z], [rx, r, rz], tint, seed + i);
    down += r * 0.95;
  }
}

function chair(to: Shell, side: Side, u: number, y: number, out: number, facing: number, of: Paint): void {
  side.box(to, u - 0.24, u + 0.24, y + 0.32, y + 0.46, out - 0.24, out + 0.24, of);
  const back = u - facing * 0.24;
  to.sheet(side.at(back, y + 0.05, out - 0.24), side.at(back, y + 0.05, out + 0.24), side.at(back, y + 0.92, out + 0.24), side.at(back, y + 0.92, out - 0.24), of);
}

export function umbrella(to: Shell, [x, y, z]: Vec, of: Paint, r = 1.5): void {
  to.box([x - 0.04, y, z - 0.04], [x + 0.04, y + 2.5, z + 0.04], WOOD);
  const N = 8;
  const rim = (i: number): Vec => [x + Math.cos((i / N) * 6.2832) * r, y + 2.05, z - Math.sin((i / N) * 6.2832) * r];
  const tip: Vec = [x, y + 2.65, z];
  for (let i = 0; i < N; i++) {
    const shade = i % 2 ? 1 : 0.86;
    to.quad(rim(i), rim(i + 1), tip, tip, of, undefined, [shade, shade]);
    to.quad(rim(i + 1), rim(i), tip, tip, of, undefined, [0.6, 0.6]);
  }
}

/** What somebody has put on their balcony. `reach` is how far out over the edge it may go. */
function belongings({ stone, green }: Yard, side: Side, u0: number, u1: number, y: number, high: number, reach: number, seed: number): void {
  const any = (...k: number[]): number => shaken(seed, ...k);
  const wide = u1 - u0;
  if (any(1) < 0.3) {
    // An awning, from under the floor above.
    const [of, top, low] = [pick(AWNINGS, any(2)), y + high - SLAB - 0.03, y + high - SLAB - between(0.55, 0.95, any(3))];
    const [back, front] = [Math.min(-0.15, reach - 1.2), Math.min(reach, between(0.6, 1.2, any(4)))];
    stone.sheet(side.at(u0 + 0.05, low, front), side.at(u1 - 0.05, low, front), side.at(u1 - 0.05, top, back), side.at(u0 + 0.05, top, back), of);
    stone.sheet(side.at(u0 + 0.05, low - 0.22, front), side.at(u1 - 0.05, low - 0.22, front), side.at(u1 - 0.05, low, front), side.at(u0 + 0.05, low, front), of, [0.85, 0.85]);
  } else if (any(1) < 0.5) {
    // Washing on a line.
    let u = u0 + between(0.3, 1, any(5));
    for (let i = 0; i < 4 && u < u1 - 1; i++) {
      const [w, long] = [between(0.4, 0.85, any(6, i)), between(0.5, 1.15, any(7, i))];
      stone.sheet(side.at(u, y + 1.95 - long, -0.35), side.at(u + w, y + 1.95 - long, -0.3), side.at(u + w, y + 1.95, -0.42), side.at(u, y + 1.95, -0.42), pick(WASHING, any(8, i)), [0.88, 1]);
      u += w + between(0.06, 0.3, any(9, i));
    }
    side.front(stone, u0, u1, y + 1.95, y + 1.97, -0.42, RAIL);
  }
  if (any(10) < 0.6) {
    // A table for two.
    const u = between(u0 + 1.2, u1 - 1.2, any(11));
    const of = pick(WICKER, any(12));
    side.box(stone, u - 0.38, u + 0.38, y + 0.68, y + 0.74, -1.25, -0.55, WOOD);
    side.box(stone, u - 0.04, u + 0.04, y, y + 0.68, -0.94, -0.86, RAIL);
    chair(stone, side, u - 0.72, y, -0.9, 1, of);
    chair(stone, side, u + 0.72, y, -0.9, -1, of);
  }
  for (const [i, u] of [u0 + 0.42, u1 - 0.42].entries()) {
    if (any(13, i) > 0.62) continue;
    // Something that grows, in a pot.
    const [r, tall] = [between(0.26, 0.4, any(14, i)), between(0.5, 1.5, any(15, i) ** 2)];
    side.box(stone, u - 0.2, u + 0.2, y, y + 0.42, -0.75, -0.35, pick(POTS, any(16, i)));
    const [x, , z] = side.at(u, y, -0.55);
    green.blob([x, y + 0.42 + tall * 0.7, z], [r, tall * 0.6, r], pick(GREENS, any(17, i)), seed + i);
  }
  if (any(18) < 0.42) {
    // A trough along the edge, with something that hangs over it.
    const [from, to] = any(19) < 0.5 ? [u0 + 0.1, u0 + wide * between(0.4, 0.95, any(20))] : [u1 - wide * between(0.4, 0.95, any(20)), u1 - 0.1];
    const count = Math.max(1, Math.round((to - from) / 0.95));
    const tint = pick(GREENS, any(21));
    for (let i = 0; i < count; i++) {
      const [x, , z] = side.at(from + ((i + 0.5) / count) * (to - from), y, -0.06);
      const [rx, rz] = side.spread(0.6, 0.24);
      const flower = any(23, i) < 0.12;
      green.blob([x, y + SILL + 0.06, z], [rx, between(0.2, 0.32, any(22, i)), rz], flower ? pick(FLOWERS, any(24)) : tint, seed + i);
      if (any(25, i) < 0.45) hanging(green, side, from + ((i + 0.5) / count) * (to - from), y + SILL - 0.1, 0.05, between(0.5, 1.6, any(26, i)), seed + i);
    }
  }
}

/** What you lean on: glass with a rail, or stone. */
function parapet({ stone, glass }: Yard, side: Side, u0: number, u1: number, y: number, out: number, of: Paint, clear: boolean, seed: number): void {
  if (clear) side.front(glass, u0, u1, y, y + SILL, out - 0.04, railing(seed), [0, 0, u1 - u0, SILL, u1 - u0, SILL]);
  else {
    side.front(stone, u0, u1, y, y + SILL, out, of);
    side.top(stone, u0, u1, y + SILL, out - 0.16, out, of);
    stone.quad(side.at(u1, y, out - 0.16), side.at(u0, y, out - 0.16), side.at(u0, y + SILL, out - 0.16), side.at(u1, y + SILL, out - 0.16), of, undefined, [0.6, 0.6]);
  }
}

export interface House {
  tint: Tint;
  seed: number;
  /** How far out anything on it may stand. */
  reach: number;
}

/** Storeys with real balconies: in some of the bays the wall lies far back, and in the others it has windows. */
export function balconies(yard: Yard, side: Side, y0: number, y1: number, { tint, seed, reach }: House, which: number): void {
  const { stone } = yard;
  const floors = Math.max(1, Math.round((y1 - y0) / STOREY));
  const high = (y1 - y0) / floors;
  const bays = Math.max(1, Math.round(side.wide / 5.2));
  const bay = side.wide / bays;
  const plain: Paint = { made: MADE.stone, tint };
  const PIER = 0.32;
  for (let i = 0; i < bays; i++) {
    const [from, to] = [i * bay, (i + 1) * bay];
    const any = (...k: number[]): number => shaken(seed, which, i, ...k);
    // Never two of them side by side, or it would look like a wall.
    if (i % 2 && any(1) < 0.4) {
      side.front(stone, from, to, y0, y1, 0, { made: MADE.wall, tint, seed: Math.floor(any(2) * 255) }, [0, 0, bay, y1 - y0, bay, high]);
      // Some of these have a small balcony that hangs on the wall.
      if (reach < 1.3 || any(3) < 0.4) continue;
      for (let k = 0; k < floors; k++) {
        if (any(4, k) < 0.35) continue;
        const y = y0 + k * high;
        const [u0, u1] = [from + 0.5, to - 0.5];
        side.box(stone, u0, u1, y - 0.22, y, 0, 1.3, plain);
        parapet(yard, side, u0, u1, y, 1.3, plain, true, k);
        for (const [u, a, b] of [[u0, 0, 1.3], [u1, 1.3, 0]] as const) {
          yard.glass.quad(side.at(u, y, a), side.at(u, y, b), side.at(u, y + SILL, b), side.at(u, y + SILL, a), railing(k), [0, 0, 1.3, SILL, 1.3, SILL]);
        }
        for (const [j, u] of [u0 + 0.4, u1 - 0.4].entries()) {
          if (any(5, k, j) > 0.6) continue;
          const [x, , z] = side.at(u, y, 0.8);
          stone.box([x - 0.2, y, z - 0.2], [x + 0.2, y + 0.4, z + 0.2], pick(POTS, any(6, k, j)));
          yard.green.blob([x, y + 0.85, z], [0.36, 0.55, 0.36], pick(GREENS, any(7, k, j)), i * 100 + k * 2 + j);
        }
      }
      continue;
    }
    const [u0, u1] = [from + PIER, to - PIER];
    side.front(stone, from, u0, y0, y1, 0, plain);
    side.front(stone, u1, to, y0, y1, 0, plain);
    side.cheek(stone, u0, y0, y1, 0, -DEEP, { made: MADE.stone, tint: [tint[0] * 0.74, tint[1] * 0.74, tint[2] * 0.74] });
    side.cheek(stone, u1, y0, y1, -DEEP, 0, { made: MADE.stone, tint: [tint[0] * 0.74, tint[1] * 0.74, tint[2] * 0.74] });
    const clear = any(8);
    for (let k = 0; k < floors; k++) {
      const y = y0 + k * high;
      const open = high - SLAB;
      side.front(stone, u0, u1, y, y + open, -DEEP, { made: MADE.room, tint, seed: Math.floor(any(9, k) * 255), deep: DEEP }, [0, 0, u1 - u0, open, u1 - u0, open]);
      side.top(stone, u0, u1, y, -DEEP, 0, plain, [0.85, 0.5]);
      side.under(stone, u0, u1, y + open, -DEEP, 0.1, plain, [0.8, 0.45]);
      side.front(stone, u0, u1, y + open, y + high, 0.1, plain);
      side.top(stone, u0, u1, y + high, 0, 0.1, plain);
      parapet(yard, side, u0, u1, y, 0, plain, any(10, k) < between(0.35, 0.95, clear), k);
      belongings(yard, side, u0, u1, y, high, reach, Math.floor(any(11, k) * 1e6));
    }
  }
}

/** Storeys that only their skin gives any depth. */
export function flats({ stone }: Yard, side: Side, y0: number, y1: number, { tint, seed }: House, which: number, made: number = MADE.flats): void {
  const wide = made === MADE.ribs ? 2.4 : 5;
  const bay = side.wide / Math.max(1, Math.round(side.wide / wide));
  const high = (y1 - y0) / Math.max(1, Math.round((y1 - y0) / STOREY));
  side.front(stone, 0, side.wide, y0, y1, 0, { made, tint, seed: Math.floor(shaken(seed, which) * 255) }, [0, 0, side.wide, y1 - y0, bay, high]);
}

/** How much there is of something: 2 is for what stands near, and 0 for what is hardly more than a few pixels. */
export type Much = 0 | 1 | 2;

export function tree({ stone, green }: Yard, [x, y, z]: Vec, high: number, seed: number, much: Much): void {
  const thick = high * 0.035;
  stone.box([x - thick, y, z - thick], [x + thick, y + high * 0.6, z + thick], WOOD);
  const tint = pick(GREENS, shaken(seed, 1));
  const N = [2, 3, 5][much]!;
  for (let i = 0; i < N; i++) {
    const turn = (i / (N - 1)) * 6.28 + shaken(seed, 2) * 6;
    const off = i === N - 1 ? 0 : high * between(0.16, 0.27, shaken(seed, 3, i));
    const r = high * between(0.2, 0.29, shaken(seed, 4, i));
    green.blob([x + Math.cos(turn) * off, y + high * (i === N - 1 ? 0.84 : between(0.58, 0.72, shaken(seed, 5, i))), z + Math.sin(turn) * off], [r, r * 0.78, r], tint, seed + i, much === 2);
  }
}

const inside = ([x0, z0, x1, z1]: Area, x: number, z: number, by = 0): boolean => x > x0 - by && x < x1 + by && z > z0 - by && z < z1 + by;

/** What lies on top of a house, round the next part of it: a garden. */
export function garden(yard: Yard, area: Area, y: number, rest: Area | null, { tint, seed, reach }: House, much: Much, bare: readonly Area[] = []): void {
  const { stone, green } = yard;
  const fine = much === 2;
  const [x0, z0, x1, z1] = area;
  const any = (...k: number[]): number => shaken(seed, y, ...k);
  const plain: Paint = { made: MADE.stone, tint };
  stone.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], much ? { made: MADE.ground, tint } : plain);
  for (const [k, side] of sides(area).entries()) {
    // No garden where the next part goes straight on.
    const strip = rest ? [area[3] - rest[3], area[2] - rest[2], rest[1] - area[1], rest[0] - area[0]][k]! : 9;
    if (strip < 1.4) {
      side.front(stone, 0, side.wide, y, y + 0.4, 0, plain);
      continue;
    }
    const trough = fine ? 0.9 : 0.7;
    if (!fine || any(1, k) < 0.6) {
      side.front(stone, 0, side.wide, y, y + trough, 0, plain);
      side.top(stone, 0, side.wide, y + trough, -0.8, 0, plain, [1, 0.8]);
      stone.quad(side.at(side.wide, y, -0.8), side.at(0, y, -0.8), side.at(0, y + trough, -0.8), side.at(side.wide, y + trough, -0.8), plain);
    } else parapet(yard, side, 0, side.wide, y, 0, plain, true, k);
    const every = [7, 3.2, 1.3][much]!;
    for (let u = every / 2, i = 0; u < side.wide; u += every, i++) {
      if (any(2, k, i) < (much ? 0.22 : 0.45)) continue;
      const [x, , z] = side.at(u, y, -0.45);
      const r = between(0.35, 0.62, any(3, k, i));
      const [rx, rz] = side.spread(every * 0.62, 0.4);
      green.blob([x, y + trough + r * 0.5, z], [rx, r * [2, 1.4, 1][much]!, rz], any(4, k, i) < 0.06 ? pick(FLOWERS, any(5, k)) : pick(GREENS, any(6, k, Math.floor(i / 3))), seed * 7 + k * 100 + i);
      if (any(7, k, i) < [0, 0.14, 0.2][much]!) hanging(green, side, u, y + trough - 0.2, Math.min(reach, 0.3) - 0.2, between(1.5, fine ? 6 : 4.5, any(8, k, i) ** 1.5), seed + k * 50 + i);
    }
  }
  const room = (x1 - x0) * (z1 - z0) - (rest ? (rest[2] - rest[0]) * (rest[3] - rest[1]) : 0);
  const count = Math.min([2, 5, 26][much]!, Math.round(room / [80, 40, 22][much]!));
  for (let i = 0; i < count; i++) {
    const [x, z] = [between(x0 + 1.6, x1 - 1.6, any(9, i)), between(z0 + 1.6, z1 - 1.6, any(10, i))];
    if ((rest && inside(rest, x, z, 1.3)) || bare.some((b) => inside(b, x, z, 1))) continue;
    if (fine && any(11, i) < 0.35) {
      umbrella(stone, [x, y, z], pick([AWNINGS[2]!, AWNINGS[3]!, AWNINGS[3]!], any(12, i)));
      stone.box([x - 0.5, y + 0.6, z - 0.5], [x + 0.5, y + 0.72, z + 0.5], WOOD);
      for (const s of [-1, 1]) stone.box([x + s * 0.95 - 0.24, y, z - 0.24], [x + s * 0.95 + 0.24, y + 0.45, z + 0.24], WICKER[1]!);
    } else tree(yard, [x, y, z], between(2.6, 5, any(13, i)), seed * 31 + i, much);
  }
}

/** A pool that stands on a roof, with glass round it, and a deck to lie on along its longer side. */
export function pool({ stone, water, glass }: Yard, area: Area, y: number): void {
  const [x0, z0, x1, z1] = area;
  const top = y + 1.25;
  const deep: Paint = { made: MADE.stone, tint: [1, 1, 1] };
  water.quad([x0, top, z1], [x1, top, z1], [x1, top, z0], [x0, top, z0], deep);
  for (const side of sides(area)) {
    side.front(water, 0, side.wide, y, top, 0, deep);
    side.front(glass, 0, side.wide, top, top + SILL, 0, railing(0), [0, 0, side.wide, SILL, side.wide, SILL]);
    side.box(stone, 0, side.wide, y, y + 0.14, 0, 0.14, deep);
  }
  const deck: Area = [x1 + 0.14, z0, x1 + 5, z1];
  stone.box([deck[0], y, deck[1]], [deck[2], y + 0.12, deck[3]], paint(0.42, 0.25, 0.13));
  for (let z = z0 + 1.6, i = 0; z < z1 - 1; z += 2.4, i++) {
    // Somewhere to lie, with its end up.
    stone.box([x1 + 1.4, y + 0.12, z - 0.35], [x1 + 2.7, y + 0.45, z + 0.35], WASHING[0]!);
    stone.sheet([x1 + 2.7, y + 0.45, z + 0.35], [x1 + 2.7, y + 0.45, z - 0.35], [x1 + 3.2, y + 0.95, z - 0.35], [x1 + 3.2, y + 0.95, z + 0.35], WASHING[0]!);
    if (i % 2) umbrella(stone, [x1 + 3, y + 0.12, z - 1.2], AWNINGS[i % 4 === 1 ? 2 : 3]!, 1.6);
  }
}
