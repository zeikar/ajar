import * as THREE from 'three';
import type { Area, Vec } from '../sim/world';
import { shaken } from '../sim/world';
import { LIGHTS } from './air';
import type { House, Much, Paint, Tint, Yard } from './houses';
import { balconies, flats, garden, GREENS, MADE, pool, Shell, sides, STOREY, tree } from './houses';
import { between } from './scenery';
import type { Look } from './surfaces';
import { DECK, LANES, traffic } from './traffic';

/** Some shape and what it is made of. */
export interface Part {
  look: Look;
  shape: THREE.BufferGeometry;
}

let made: readonly Part[] | null = null;
/** The city, as it is seen from the plaza and from your place in it. */
export const city = (): readonly Part[] => (made ??= build());

/** Where the streets are, and the water between them. */
const [GROUND, WATER] = [-31, -30];
/** Below that, no balcony is seen well enough to be built. */
const PLAIN = -24;

/** Pale stone, a little different from house to house. */
const STONES: readonly Tint[] = [[1, 1, 1], [0.98, 0.93, 0.86], [0.88, 0.89, 0.92], [1, 0.96, 0.9], [0.92, 0.84, 0.76]];
const stoneOf = (seed: number): Tint => STONES[Math.floor(shaken(seed, 77) * STONES.length)]!;

/** The canal: past the house you live in, between it and the plaza, and then away straight ahead of whoever faces the doors. */
const CANAL = new THREE.CatmullRomCurve3(([[52, 420], [44, 260], [36, 120], [37, 60], [35, 25], [27, -5], [14, -38], [4, -80], [-2, -140], [4, -220], [-4, -330], [0, -520]] as const).map(([x, z]) => new THREE.Vector3(x, 0, z)));
const COURSE = Array.from({ length: 121 }, (_, i) => CANAL.getPoint(i / 120));
const offCanal = (x: number, z: number): number => Math.min(...COURSE.map((p) => Math.hypot(p.x - x, p.z - z)));

/** One part of a house on top of another: from its ground plan up to a height. */
type Step = readonly [area: Area, to: number];

/** From where the city is looked at: the middle of the plaza and its corners, and your terrace. */
const SEEN = [[0, 4], [-16, -13], [16, -13], [-16, 21], [16, 21], [49, 40]] as const;
/** A house that is near enough for real balconies, on the sides that are ever seen. */
function near(yard: Yard, from: number, parts: readonly Step[], seed: number, reach = 1.3, bare: readonly Area[] = []): void {
  const house: House = { tint: stoneOf(seed), seed, reach };
  let y = from;
  for (const [i, [area, to]] of parts.entries()) {
    for (const [k, side] of sides(area).entries()) {
      if (!SEEN.some(([x, z]) => side.before(x, z))) {
        flats(yard, side, y, to, house, k);
        continue;
      }
      if (y < PLAIN) flats(yard, side, y, PLAIN, house, k);
      balconies(yard, side, Math.max(y, PLAIN), to, house, i * 4 + k);
    }
    garden(yard, area, to, parts[i + 1]?.[0] ?? null, { ...house, seed: seed + i }, 2, bare);
    y = to;
  }
}

/** The house you live in. Your terrace is one of its balconies. */
function own(yard: Yard): void {
  const house: House = { tint: STONES[3]!, seed: 11, reach: 0.28 };
  const [floor, ceiling] = [11.6, 16.4];
  const front: Area = [48.5, 34.1, 54, 45.9];
  const wings: readonly Area[] = [[54, 28, 72, 34.1], [54, 45.9, 72, 52]];
  const whole: Area = [54, 28, 72, 52];
  const [south, , north, west] = sides(front);
  for (const [k, side] of [south!, north!, west!].entries()) {
    flats(yard, side, GROUND, PLAIN, house, k);
    balconies(yard, side, PLAIN, floor, house, k);
  }
  for (const [i, wing] of wings.entries()) {
    const [s, e, n, w] = sides(wing);
    for (const [k, side] of [w!, i ? s! : n!].entries()) {
      flats(yard, side, GROUND, PLAIN, house, 10 + i * 4 + k);
      balconies(yard, side, PLAIN, floor, house, 10 + i * 4 + k);
      balconies(yard, side, floor, ceiling, house, 20 + i * 4 + k);
    }
    // The side towards your terrace, over its floor.
    flats(yard, e!, floor, ceiling, house, 28);
  }
  flats(yard, sides(whole)[1]!, GROUND, ceiling, house, 30);
  let y = ceiling;
  const parts: readonly Step[] = [[whole, 27], [[58, 30, 72, 50], 37.5], [[62, 30, 72, 44], 48]];
  for (const [i, [area, to]] of parts.entries()) {
    for (const [k, side] of sides(area).entries()) balconies(yard, side, y, to, { ...house, reach: i ? 1.3 : 0.28 }, 40 + i * 4 + k);
    garden(yard, area, to, parts[i + 1]?.[0] ?? null, house, 2);
    y = to;
  }
}

/** A house further off: in steps, with gardens on them, and the high ones with a slender tower on top. */
function tower(yard: Yard, x: number, z: number, yaw: number, wide: number, top: number, seed: number, much: Much | null): void {
  yard.stone.place(x, z, yaw);
  yard.green.place(x, z, yaw);
  const any = (...k: number[]): number => shaken(seed, ...k);
  const house: House = { tint: stoneOf(seed), seed, reach: 1 };
  const slender = top > 55;
  const steps = 2 + Math.floor(any(1) * 3);
  let area: Area = [-wide / 2, (-wide / 2) * between(0.7, 1.15, any(2)), wide / 2, (wide / 2) * between(0.7, 1.15, any(3))];
  let y = GROUND;
  const body = slender ? between(12, top * 0.5, any(4)) : top;
  for (let i = 0; i < steps; i++) {
    const to = i === steps - 1 ? body : y + Math.max(STOREY, Math.round(((body - y) * between(0.45, 0.7, any(5, i))) / STOREY) * STOREY);
    if (to > body) break;
    for (const [k, side] of sides(area).entries()) flats(yard, side, y, to, house, i * 4 + k);
    // Each step back leaves room for a garden, on some sides more and on some none.
    const [w, d] = [area[2] - area[0], area[3] - area[1]];
    const back = (k: number, long: number): number => (any(6, i, k) < 0.25 ? 0 : long * between(0.12, 0.26, any(7, i, k)));
    const next: Area = [area[0] + back(0, w), area[1] + back(1, d), area[2] - back(2, w), area[3] - back(3, d)];
    const last = i === steps - 1 && !slender;
    if (much !== null) garden(yard, area, to, last ? null : next, { ...house, seed: seed + i }, much);
    else roof(yard, area, to, house.tint);
    [y, area] = [to, next];
  }
  if (!slender) return;
  // The tower: ribs all the way up, and a crown in two steps.
  for (const [i, share] of [1, 0.8, 0.55].entries()) {
    const [mx, mz, w, d] = [(area[0] + area[2]) / 2, (area[1] + area[3]) / 2, (area[2] - area[0]) * share * 0.5, (area[3] - area[1]) * share * 0.5];
    const part: Area = [mx - w, mz - d, mx + w, mz + d];
    const to = i === 0 ? between(y, top, 0.86) : i === 1 ? between(y, top, 0.95) : top;
    const from = i === 0 ? y : between(y, top, i === 1 ? 0.86 : 0.95);
    for (const [k, side] of sides(part).entries()) flats(yard, side, from, to, house, 50 + k, MADE.ribs);
    roof(yard, part, to, house.tint);
  }
}

function roof({ stone }: Yard, [x0, z0, x1, z1]: Area, y: number, tint: Tint): void {
  stone.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], { made: MADE.stone, tint });
}

/** The city round the terrace. */
function build(): readonly Part[] {
  const yard: Yard = { stone: new Shell(), green: new Shell(), glass: new Shell(), water: new Shell() };
  own(yard);

  // On the left of whoever faces the doors, ahead of them and behind.
  near(yard, GROUND, [[[-60, -44, -32, -12], 14], [[-60, -44, -37, -17], 28], [[-60, -42, -43, -22], 45.5]], 21);
  const left: Area = [-44, -4, -35.5, 16];
  near(yard, GROUND, [[[-64, -8, -33, 24], 7], [[-64, -6, -50, 20], 21]], 22, 1.3, [[left[0], left[1], left[2] + 5, left[3]]]);
  pool(yard, left, 7);
  near(yard, GROUND, [[[-62, 30, -36, 58], 3.5], [[-62, 36, -46, 56], 10.5]], 23);
  // Behind you.
  near(yard, GROUND, [[[-24, 50, 8, 74], 7], [[-20, 54, 2, 74], 17.5]], 24);
  // On the right, in steps down to the plaza, where the sun gets to the pool.
  const right: Area = [36, -12, 45, 3];
  near(yard, GROUND, [[[33.5, -54, 66, 6], 3.5], [[36, -54, 66, -15], 14], [[44, -52, 66, -24], 28]], 25, 1.3, [[right[0], right[1], right[2] + 5, right[3]]]);
  pool(yard, right, 3.5);
  // Beyond the bridge, on either side of the way ahead.
  near(yard, GROUND, [[[-58, -106, -31, -78], 17.5], [[-54, -104, -35, -84], 31.5]], 26);
  near(yard, GROUND, [[[34, -122, 62, -88], 10.5], [[38, -120, 60, -94], 24.5]], 27);

  const taken: { x: number; z: number; r: number }[] = [[-46, -28, 25], [-48, 8, 26], [-49, 44, 24], [-8, 62, 24], [50, -40, 27], [50, -8, 24], [60, 40, 24], [-45, -92, 24], [48, -105, 26]].map(([x, z, r]) => ({ x: x!, z: z!, r: r! }));
  bridge(yard);
  for (const end of [-1, 1]) {
    // The rails end in a house at either end.
    const [x, z] = [DECK.x + end * (DECK.half + 21) * Math.cos(DECK.yaw), DECK.z - end * (DECK.half + 21) * Math.sin(DECK.yaw)];
    tower(yard, x, z, DECK.yaw, 42, 31, 40 + end, 1);
    taken.push({ x, z, r: 30 });
  }
  // In rings, more loosely the further off.
  for (const [ring, [from, till, count, low, high]] of ([[84, 125, 110, -4, 36], [125, 210, 260, 0, 78], [210, 340, 300, 0, 130], [340, 560, 330, 5, 190]] as const).entries()) {
    for (let i = 0; i < count; i++) {
      const [round, off] = [shaken(ring, i, 1) * 2 * Math.PI, Math.sqrt(between(from ** 2, till ** 2, shaken(ring, i, 2)))];
      const [x, z] = [Math.sin(round) * off, -Math.cos(round) * off];
      const wide = between(17, 27, shaken(ring, i, 3)) + ring * 3;
      const r = wide * 0.6;
      if (offCanal(x, z) < r + 9 || offBridge(x, z) < r + 5 || taken.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r)) continue;
      const top = Math.min(between(low, high, shaken(ring, i, 4) ** 2.2), clear(x, z, r));
      if (top < -12) continue;
      taken.push({ x, z, r });
      tower(yard, x, z, shaken(ring, i, 5) < 0.6 ? 0 : (shaken(ring, i, 6) - 0.5) * 0.9, wide, Math.round(top / STOREY) * STOREY, ring * 1000 + i + 100, ring === 0 ? 1 : ring < 3 ? 0 : null);
    }
  }
  lowTown(yard, taken);
  for (const shell of [yard.stone, yard.green]) shell.place(0, 0, 0);
  land(yard);
  return [
    ...split('city', yard.stone.geometry(true)),
    ...split('foliage', yard.green.geometry(false)),
    { look: 'canal', shape: yard.water.geometry(false) },
    ...split('balustrade', yard.glass.geometry(true)),
    { look: 'traffic', shape: traffic() },
  ];
}

/** In pieces, because most of the city is out of the picture at any time. They share their corners. */
function split(look: Look, shape: THREE.BufferGeometry): Part[] {
  const SIZE = 70;
  const at = shape.getAttribute('position').array;
  const order = shape.getIndex()!.array;
  const pieces = new Map<string, { corners: number[]; box: THREE.Box3 }>();
  const p = new THREE.Vector3();
  for (let k = 0; k < order.length; k += 3) {
    const i = 3 * order[k]!;
    // Few are left far off, so there the pieces are as wide as they are far.
    const size = SIZE * Math.max(1, 2 ** Math.floor(Math.log2(Math.hypot(at[i]!, at[i + 2]!) / SIZE)));
    const name = [size, Math.floor(at[i]! / size), Math.floor(at[i + 2]! / size)].join();
    let piece = pieces.get(name);
    if (!piece) pieces.set(name, (piece = { corners: [], box: new THREE.Box3() }));
    for (let n = k; n < k + 3; n++) {
      piece.corners.push(order[n]!);
      piece.box.expandByPoint(p.fromArray(at, 3 * order[n]!));
    }
  }
  return [...pieces.values()].map(({ corners, box }) => {
    const part = new THREE.BufferGeometry();
    for (const [name, of] of Object.entries(shape.attributes)) part.setAttribute(name, of);
    part.setIndex(new THREE.BufferAttribute(new Uint32Array(corners), 1));
    part.boundingBox = box;
    return { look, shape: part };
  });
}

/** How far to the side of the bridge, along all of its way. */
function offBridge(x: number, z: number): number {
  const [dx, dz] = [x - DECK.x, z - DECK.z];
  return Math.abs(dx) > DECK.half + 10 ? 1e3 : Math.abs(dz * Math.cos(DECK.yaw) + dx * Math.sin(DECK.yaw));
}

/** How high something may be there: below whatever flies over it, out of the sun of the plaza and of your place, and low in the way ahead. */
function clear(x: number, z: number, r: number): number {
  let top = 1e3;
  for (const { from: [x0, y0, z0], to: [x1, y1, z1] } of LANES) {
    const [dx, dz] = [x1 - x0, z1 - z0];
    const t = ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz);
    if (t > 0 && t < 1 && Math.hypot(x0 + t * dx - x, z0 + t * dz - z) < r + 5) top = Math.min(top, y0 + t * (y1 - y0) - 6);
  }
  const { x: sx, y: sy, z: sz } = LIGHTS.plaza.towards;
  const flat = Math.hypot(sx, sz);
  for (const [x0, y0, z0] of SUNNY) {
    const along = ((x - x0) * sx + (z - z0) * sz) / flat;
    const aside = Math.abs((x - x0) * sz - (z - z0) * sx) / flat;
    if (along > 0 && aside < r + 4) top = Math.min(top, y0 + ((along - r) * sy) / flat - 3);
  }
  const ahead = Math.abs(Math.atan2(x, -(z - 8)));
  const off = Math.hypot(x, z - 8);
  if (ahead < 0.34 + r / off) top = Math.min(top, off < 330 ? between(-6, 3, shaken(x, z, 9)) : between(8, 48, shaken(x, z, 9)));
  return top;
}
/** From where the sun has to be seen. */
export const SUNNY: readonly Vec[] = [[0, 1.6, 4], [-8, 1.6, 0], [8, 1.6, 10], [54, 12.5, 35.5], [54, 12.5, 40], [54, 12.5, 45]];

/** Small houses far below, on both banks and round the feet of the high ones. */
function lowTown(yard: Yard, taken: readonly { x: number; z: number; r: number }[]): void {
  const EVERY = 17;
  for (let i = -8; i <= 6; i++) {
    for (let k = -9; k <= 7; k++) {
      const any = (n: number): number => shaken(i, k, n);
      const [x, z] = [i * EVERY + (any(1) - 0.5) * 4, k * EVERY + (any(2) - 0.5) * 4];
      const wide = between(9, 14, any(3));
      const r = wide * 0.62;
      const bank = offCanal(x, z);
      if (bank < r + 9 || offBridge(x, z) < r + 1 || any(4) < 0.12 || taken.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r - 4)) continue;
      const top = GROUND + STOREY * (1 + Math.floor(any(5) * Math.min(3, 1 + bank / 14)));
      for (const shell of [yard.stone, yard.green]) shell.place(x, z, any(6) < 0.5 ? 0 : (any(7) - 0.5) * 0.5);
      const area: Area = [-wide / 2, -wide / 2, wide / 2, wide / 2];
      const house: House = { tint: stoneOf(i * 31 + k), seed: 5000 + i * 40 + k, reach: 1 };
      for (const [n, side] of sides(area).entries()) flats(yard, side, GROUND, top, house, n);
      garden(yard, area, top, null, house, 1);
    }
  }
}

/** The ground, the canal with its banks, small bridges over it, and trees along it. */
function land(yard: Yard): void {
  const { stone, water } = yard;
  const far = 700;
  stone.quad([-far, GROUND, far], [far, GROUND, far], [far, GROUND, -far], [-far, GROUND, -far], { made: MADE.ground, tint: [1, 1, 1] });
  const of: Paint = { made: MADE.stone, tint: [0.95, 0.92, 0.86] };
  const HALF = 6.5, BANK = 4;
  const at = (i: number, off: number, y: number): Vec => {
    const [a, b] = [COURSE[Math.max(0, i - 1)]!, COURSE[Math.min(COURSE.length - 1, i + 1)]!];
    const long = Math.hypot(b.x - a.x, b.z - a.z);
    // To the right of whoever goes along it.
    return [COURSE[i]!.x - ((b.z - a.z) / long) * off, y, COURSE[i]!.z + ((b.x - a.x) / long) * off];
  };
  for (let i = 0; i + 1 < COURSE.length; i++) {
    const strip = (to: Shell, a: number, ya: number, b: number, yb: number): void => to.quad(at(i, b, yb), at(i + 1, b, yb), at(i + 1, a, ya), at(i, a, ya), of);
    strip(water, -HALF, WATER, HALF, WATER);
    for (const s of [-1, 1]) {
      const [inner, outer] = [s * HALF, s * (HALF + BANK)];
      strip(stone, Math.min(inner, outer), WATER + 1.3, Math.max(inner, outer), WATER + 1.3);
      if (s < 0) (strip(stone, inner, WATER + 1.3, inner + 0.01, WATER - 1), strip(stone, outer - 0.01, GROUND, outer, WATER + 1.3));
      else (strip(stone, inner - 0.01, WATER - 1, inner, WATER + 1.3), strip(stone, outer, WATER + 1.3, outer + 0.01, GROUND));
      const p = at(i, s * (HALF + 2.6), WATER + 1.3);
      if (Math.hypot(p[0], p[2]) < 190 && shaken(i, s) < 0.8) tree(yard, p, between(4, 6.5, shaken(i, s, 1)), i * 2 + s + 900, 1);
    }
  }
  for (const i of [36, 48, 58, 66, 74, 84]) {
    const [a, b] = [at(i, 0, 0), at(i, 1, 0)];
    const yaw = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
    yard.stone.place(a[0], a[2], yaw);
    arches(stone, [-HALF - 2, HALF + 2], [WATER - 1, WATER + 3.4], 1.8, 2 * HALF, of);
    yard.stone.place(0, 0, 0);
  }
}

/** A deck on round arches along x, from the one height up to the other. */
function arches(to: Shell, [x0, x1]: readonly [number, number], [foot, y]: readonly [number, number], half: number, span: number, of: Paint): void {
  const count = Math.max(1, Math.round((x1 - x0) / (span + 3)));
  const bay = (x1 - x0) / count;
  const r = (bay - (count > 1 ? 3 : 4)) / 2;
  // Flat arches where there is no room for round ones.
  const [thick, rise] = [Math.min(1.4, (y - foot) * 0.2), Math.min(r, (y - foot) * 0.62)];
  const under: Paint = { ...of, tint: [of.tint[0] * 0.8, of.tint[1] * 0.8, of.tint[2] * 0.8] };
  to.quad([x0, y, half], [x1, y, half], [x1, y, -half], [x0, y, -half], of);
  for (const s of [-1, 1]) {
    const w = s * half;
    const face = (ax: number, ay: number, bx: number, by: number, cy: number, dy: number): void => {
      if (s > 0) to.quad([ax, ay, w], [bx, by, w], [bx, cy, w], [ax, dy, w], of);
      else to.quad([bx, by, w], [ax, ay, w], [ax, dy, w], [bx, cy, w], of);
    };
    // The edge stands out, and one leans on it.
    to.box([x0, y - 0.5, Math.min(w, w + s * 0.35)], [x1, y + 0.6, Math.max(w, w + s * 0.35)], of);
    for (let i = 0; i < count; i++) {
      const mid = x0 + (i + 0.5) * bay;
      face(mid - bay / 2, foot, mid - r, foot, y, y);
      face(mid + r, foot, mid + bay / 2, foot, y, y);
      const N = 20;
      for (let k = 0; k < N; k++) {
        const [a, b] = [(k / N) * Math.PI, ((k + 1) / N) * Math.PI];
        const [xa, ya, xb, yb] = [mid - Math.cos(a) * r, y - thick - rise + Math.sin(a) * rise, mid - Math.cos(b) * r, y - thick - rise + Math.sin(b) * rise];
        face(xa, ya, xb, yb, y, y);
        if (s < 0) continue;
        // Round, and so with a way to face for each edge.
        const [first, , third] = ([[a, xa, ya], [b, xb, yb]] as const).flatMap(([t, px, py]) => [-half, half].map((pz) => to.corner([px, py, pz], [Math.cos(t), -Math.sin(t), 0], under.tint, 1, 0, 0, 0, 0, MADE.stone, 0, 0)));
        to.triangle(first!, third!, third! + 1);
        to.triangle(first!, third! + 1, first! + 1);
      }
      if (s > 0) for (const e of [-1, 1]) {
        const [x, top] = [mid + e * r, y - thick - rise];
        if (e < 0) to.quad([x, foot, half], [x, foot, -half], [x, top, -half], [x, top, half], under);
        else to.quad([x, foot, -half], [x, foot, half], [x, top, half], [x, top, -half], under);
      }
    }
  }
}

/** The one with the rails, and green on both of its edges. */
function bridge(yard: Yard): void {
  const { stone, green } = yard;
  const { x, y, z, yaw, half } = DECK;
  for (const shell of [stone, green]) shell.place(x, z, yaw);
  arches(stone, [-half - 1, half + 1], [GROUND, y], 4.4, 24, { made: MADE.stone, tint: [0.98, 0.96, 0.92] });
  for (const s of [-1, 1]) {
    for (const w of [1, 2.5]) stone.box([-half, y + 0.5, s * w - 0.06], [half, y + 0.62, s * w + 0.06], { made: MADE.paint, tint: [0.2, 0.18, 0.16] });
    stone.box([-half, y, s * 1.75 - 1.2], [half, y + 0.5, s * 1.75 + 1.2], { made: MADE.stone, tint: [0.8, 0.8, 0.8] });
    // The mouth it goes into, dark, with a frame.
    const [out, at] = [-s, s * (half + 0.4)];
    const side = [[at, y, -4 * out], [at, y, 4 * out], [at, y + 5.5, 4 * out], [at, y + 5.5, -4 * out]] as unknown as [Vec, Vec, Vec, Vec];
    if (out > 0) side.reverse();
    stone.sheet(...side, { made: MADE.paint, tint: [0.02, 0.022, 0.03] });
    for (let i = 0; i < 60; i++) {
      const at = -half + 2 + i * 4;
      if (shaken(i, s, 1) < 0.35) continue;
      const tint = GREENS[Math.floor(shaken(i, s, 2) * GREENS.length)]!;
      green.blob([at, y + 0.7, s * 4.4], [between(1, 2.1, shaken(i, s, 3)), between(0.4, 0.75, shaken(i, s, 4)), 0.55], tint, i * 2 + s);
      if (shaken(i, s, 5) < 0.3) green.blob([at, y - 0.7, s * 4.75], [0.8, between(1, 2.6, shaken(i, s, 6)), 0.3], tint, i * 2 + s + 200);
      else if (shaken(i, s, 5) > 0.55) tree(yard, [at, y + 0.4, s * 3.75], between(2.6, 3.6, shaken(i, s, 7)), i * 2 + s, 1);
    }
  }
}
