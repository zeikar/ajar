import * as THREE from 'three';
import type { Vec } from '../sim/world';
import { shaken } from '../sim/world';
import type { Part } from './city';
import { between } from './scenery';
import type { Look } from './surfaces';

// Shapes for what stands close to the eye: rounded where they are in life, with a way out for every corner, so that edges catch the light.

const { PI, sin, cos, tan, hypot, abs, min, max } = Math;

export const plus = (a: Vec, b: Vec, much = 1): Vec => [a[0] + b[0] * much, a[1] + b[1] * much, a[2] + b[2] * much];
const less = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const across = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const long = (a: Vec): number => Math.sqrt(dot(a, a));
export const unit = (a: Vec): Vec => {
  const far = long(a) || 1;
  return [a[0] / far, a[1] / far, a[2] / far];
};
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const same = (a: Vec, b: Vec): boolean => long(less(a, b)) < 1e-6;
/** Two ways square to one and to each other. */
function beside(way: Vec): [Vec, Vec] {
  const u = unit(across(abs(way[0]) < 0.8 ? [1, 0, 0] : [0, 0, 1], way));
  return [u, across(way, u)];
}

/** Moves the points of a shape, such as to turn it or to let it sag. It has to be smooth, since the ways out follow it. */
export type Bend = (p: Vec) => Vec;
/** Turns round an axis through a point. */
export function turned(axis: 0 | 1 | 2, angle: number, about: Vec = [0, 0, 0]): Bend {
  const [u, v] = [(axis + 1) % 3, (axis + 2) % 3] as [0 | 1 | 2, 0 | 1 | 2];
  return (p) => {
    const q: [number, number, number] = [...p];
    const [a, b] = [p[u] - about[u], p[v] - about[v]];
    q[u] = about[u] + a * cos(angle) - b * sin(angle);
    q[v] = about[v] + a * sin(angle) + b * cos(angle);
    return q;
  };
}

/** One after the other. */
export const chain = (...bends: readonly Bend[]): Bend => (p) => bends.reduce((q, bend) => bend(q), p);
export const moved = (by: Vec): Bend => (p) => plus(p, by);
/** From one number to the next, softly. */
export const soft = (a: number, b: number, t: number): number => {
  const s = min(1, max(0, t));
  return between(a, b, s * s * (3 - 2 * s));
};

interface Point {
  at: Vec;
  out: Vec;
  tint?: Vec | undefined;
}

/** What something looks like from above, one across: points with their way out, and the first one again at the end. */
type Outline = readonly (readonly [x: number, z: number, nx: number, nz: number])[];
export const circle = (points: number): Outline =>
  Array.from({ length: points + 1 }, (_, i) => {
    const a = ((i % points) / points) * 2 * PI;
    return [cos(a), sin(a), cos(a), sin(a)];
  });
/** With corners rounded by a share of its half. */
export function square(round: number): Outline {
  const points = [0, 1, 2, 3].flatMap((side) =>
    [0, 1, 2, 3, 4].map((i) => {
      const a = ((side + i / 4) * PI) / 2;
      const [mx, mz] = [[1, 1], [-1, 1], [-1, -1], [1, -1]][side] as [number, number];
      return [mx * (1 - round) + cos(a) * round, mz * (1 - round) + sin(a) * round, cos(a), sin(a)] as const;
    }),
  );
  return [...points, points[0]!];
}

/** What much of it is dyed with. */
export const CREAM: Vec = [0.72, 0.65, 0.53];
export const MOSS: Vec = [0.115, 0.175, 0.035];
export const TERRACOTTA: Vec = [0.5, 0.19, 0.09];
export const SOIL: Vec = [0.05, 0.03, 0.018];
/** Which way the grain runs, the longer the lighter the wood. */
const OAK = 1.12;
export const X: Vec = [OAK, 0, 0];
export const Y: Vec = [0, OAK, 0];
export const Z: Vec = [0, 0, OAK];

/** Everything of one look in one thing. `tint` and `bend` hold for whatever is added after they are set. */
export class Form {
  tint: Vec = [1, 1, 1];
  bend: Bend | null = null;
  private readonly points: number[] = [];
  private readonly outs: number[] = [];
  private readonly tints: number[] = [];
  private readonly corners: number[] = [];

  private bent({ at, out, tint }: Point): Point {
    const { bend } = this;
    if (!bend) return { at, out, tint };
    const E = 1e-4;
    const [u, v] = beside(out);
    const to = bend(at);
    return { at: to, out: unit(across(less(bend(plus(at, u, E)), to), less(bend(plus(at, v, E)), to))), tint };
  }

  /** Rows of points with a skin between them, whichever way round they come. */
  rows(rows: readonly (readonly Point[])[]): void {
    const all = rows.map((row) => row.map((p) => this.bent(p)));
    const [first, wide] = [this.points.length / 3, all[0]!.length];
    for (const { at, out, tint = this.tint } of all.flat()) {
      this.points.push(at[0], at[1], at[2]);
      this.outs.push(out[0], out[1], out[2]);
      this.tints.push(tint[0], tint[1], tint[2]);
    }
    for (let i = 1; i < all.length; i++) {
      for (let k = 1; k < wide; k++) {
        const [a, b, c, d] = [all[i - 1]![k - 1]!, all[i - 1]![k]!, all[i]![k]!, all[i]![k - 1]!];
        const at = first + i * wide + k;
        const [p, q, r, s] = [at - wide - 1, at - wide, at, at - 1];
        const way = across(less(c.at, a.at), less(d.at, b.at));
        const turns = dot(way, a.out) + dot(way, b.out) + dot(way, c.out) + dot(way, d.out) < 0;
        // Where a row comes to a point there is only one of the two.
        if (!same(a.at, b.at)) this.corners.push(...(turns ? [q, p, r] : [p, q, r]));
        if (!same(c.at, d.at)) this.corners.push(...(turns ? [r, p, s] : [p, r, s]));
      }
    }
  }

  /** A box with rounded edges. `flat` is into how many pieces its sides are cut, for what is bent. */
  pad(from: Vec, to: Vec, round: number, steps = 2, flat: number | Vec = 1): void {
    const r = min(round, ...[0, 1, 2].map((i) => (to[i]! - from[i]!) / 2));
    const cuts = [0, 1, 2].map((i) => {
      const [a, b, n] = [from[i]! + r, to[i]! - r, typeof flat === 'number' ? flat : flat[i]!];
      const bows = Array.from({ length: steps }, (_, k) => r * tan(((k + 1) / steps) * (PI / 4)));
      return [
        ...[...bows].reverse().map((off) => [a, -off]),
        ...Array.from({ length: n + 1 }, (_, k) => [a + ((b - a) * k) / n, 0]),
        ...bows.map((off) => [b, off]),
      ] as [number, number][];
    });
    for (const [axis, u, v] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]] as const) {
      for (const side of [-1, 1]) {
        this.rows(
          cuts[u]!.map(([cu, ou]) =>
            cuts[v]!.map(([cv, ov]) => {
              const [core, off]: [number[], number[]] = [[0, 0, 0], [0, 0, 0]];
              [core[axis], core[u], core[v]] = [side > 0 ? to[axis] - r : from[axis] + r, cu, cv];
              [off[axis], off[u], off[v]] = [side * r, ou, ov];
              const out = unit(off as unknown as Vec);
              return { at: plus(core as unknown as Vec, out, r), out };
            }),
          ),
        );
      }
    }
  }

  /** What comes off a lathe, or what would if its outline were round. The profile goes from the foot up the outside, and may go down again inside. */
  lathe(profile: readonly (readonly [r: number, y: number])[], outline: Outline, foot: Vec = [0, 0, 0]): void {
    const ways = profile.slice(1).map(([r, y], i) => {
      const [dr, dy] = [r - profile[i]![0], y - profile[i]![1]];
      const far = hypot(dr, dy);
      return [dy / far, -dr / far] as const;
    });
    /** Edges sharper than that stay edges. */
    const at = (i: number, own: readonly [number, number], other?: readonly [number, number]): Point[] => {
      const soft = other && own[0] * other[0] + own[1] * other[1] > 0.6;
      const [side, up] = soft ? [own[0] + other[0], own[1] + other[1]] : own;
      const [r, y] = profile[i]!;
      return outline.map(([x, z, nx, nz]) => ({ at: plus(foot, [x * r, y, z * r]), out: unit([nx * side, up, nz * side]) }));
    };
    for (const [i, own] of ways.entries()) this.rows([at(i, own, ways[i - 1]), at(i + 1, own, ways[i + 1])]);
  }

  /** Something round and thin along a line, closed at both ends. */
  rod(way: (t: number) => Vec, thick: number | ((t: number) => number), along = 1, round = 8): void {
    const ring = (t: number, close: number): Point[] => {
      const at = way(t);
      const on = unit(less(way(min(1, t + 0.01)), way(max(0, t - 0.01))));
      const [u, v] = beside(on);
      const r = typeof thick === 'number' ? thick : thick(t);
      return circle(round).map(([a, b]) => {
        const out = plus(plus([0, 0, 0], u, a), v, b);
        return { at: close ? at : plus(at, out, r), out: close ? plus([0, 0, 0], on, close) : out };
      });
    };
    this.rows(Array.from({ length: along + 1 }, (_, i) => ring(i / along, 0)));
    for (const [t, close] of [[0, -1], [1, 1]] as const) {
      const end = ring(t, close);
      this.rows([end, ring(t, 0).map(({ at }, i) => ({ at, out: end[i]!.out }))]);
    }
  }

  /** Any skin, told by two numbers from 0 to 1. It faces the way of its first one crossed with its second. */
  sheet(us: number, vs: number, place: (u: number, v: number) => Vec, tint?: (u: number, v: number) => Vec): void {
    const E = 1e-3;
    const out = (u: number, v: number): Vec => {
      const by = (a: number, b: number): Vec => less(place(u + a, v + b), place(u - a, v - b));
      return unit(across(by(E, 0), by(0, E)));
    };
    this.rows(
      Array.from({ length: us + 1 }, (_, i) =>
        Array.from({ length: vs + 1 }, (_, k) => {
          const [u, v] = [i / us, k / vs];
          return { at: place(u, v), out: out(u, v), tint: tint?.(u, v) };
        }),
      ),
    );
  }

  geometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry().setIndex(this.corners);
    for (const [name, of] of [['position', this.points], ['normal', this.outs], ['color', this.tints]] as const) geometry.setAttribute(name, new THREE.Float32BufferAttribute(of, 3));
    return geometry;
  }
}

/** One thing made of several stuffs. */
export class Model {
  private readonly forms = new Map<Look, Form>();

  /** What is added to it from there on has this tint. */
  of(look: Look, tint: Vec = [1, 1, 1], bend: Bend | null = null): Form {
    let form = this.forms.get(look);
    if (!form) this.forms.set(look, (form = new Form()));
    return Object.assign(form, { tint, bend });
  }

  parts(): Part[] {
    return [...this.forms].map(([look, form]) => ({ look, shape: form.geometry() }));
  }
}

interface Blade {
  foot: Vec;
  /** Where it goes from there. */
  way: Vec;
  long: number;
  wide: number;
  /** How far its tip comes down, as a share of its length. */
  sag: number;
  /** From 0, dark, to 1. */
  light: number;
  seed?: number;
}
/** A leaf, cut into so many pieces across and along. */
export function blade(to: Form, { foot, way, long, wide, sag, light, seed = 0 }: Blade, us = 4, vs = 8): void {
  const flat = unit([-way[2], 0.25 * (shaken(seed, 31) - 0.5), way[0]]);
  const middle = (v: number): Vec => plus(plus(foot, way, long * v * (1 - 0.3 * sag * v)), [0, -1, 0], long * sag * v * v);
  to.sheet(us, vs, (u, v) => {
    const t = min(1, max(0, v));
    const x = 2 * u - 1;
    const half = wide * (0.03 + 0.97 * max(0, sin(PI * t ** 0.78)) ** 0.8);
    const up = unit(across(plus(middle(t + 0.01), middle(t), -1), flat));
    // Folded a little along the middle, and wavy at the edge.
    const lift = 0.28 * abs(x) * half + 0.10 * wide * x * x * sin(t * 11 + seed * 2.1 + (x > 0 ? 1.7 : 0));
    return plus(plus(middle(v), flat, x * half), up, -lift * (up[1] > 0 ? -1 : 1));
  }, (u, v) => [light * (0.85 + 0.15 * v), u, v]);
}

/** A small leaf, for where there are many. It hangs a little to both sides of its middle. */
export function leaflet(to: Form, foot: Vec, way: Vec, long: number, wide: number, light: number): void {
  const flat = unit([-way[2], 0, way[0]]);
  const up = across(flat, way);
  to.rows(
    ([[0, 0.1], [0.38, 1], [1, 0]] as const).map(([v, much]) =>
      [-1, 0, 1].map((x) => ({
        at: plus(plus(plus(foot, way, long * v), flat, x * much * wide), up, -0.35 * abs(x) * much * wide - 0.25 * long * v * v),
        out: unit(plus(plus(up, flat, 0.35 * x), way, 0.5 * v)),
        tint: [light, (x + 1) / 2, v] as const,
      })),
    ),
  );
}
