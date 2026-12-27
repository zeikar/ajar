import * as THREE from 'three';
import type { Box, Stuff, Vec } from '../sim/world';

/** Triangles without shared corners: three numbers a corner. */
export class Triangles {
  private readonly points: number[] = [];
  private readonly normals: number[] = [];

  /** The normal is that of the triangle, unless one is given, or one for each corner. */
  add(a: Vec, b: Vec, c: Vec, normal?: Vec | readonly [Vec, Vec, Vec]): void {
    this.points.push(...a, ...b, ...c);
    const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const given: Vec | readonly [Vec, Vec, Vec] = normal ?? [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (let i = 0; i < 3; i++) {
      const [x, y, z] = typeof given[0] === 'number' ? (given as Vec) : (given[i] as Vec);
      const far = Math.hypot(x, y, z) || 1;
      this.normals.push(x / far, y / far, z / far);
    }
  }

  geometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.points, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    return geometry;
  }
}

/** Something that moves the corners of boxes, and how finely their sides are cut for it. It goes by the place alone, so that sides that share a corner keep sharing it. */
export interface Warp {
  every: number;
  move(point: Vec): Vec;
}

/**
 * All boxes of one stuff as one shape, without the parts of their sides that are buried in other boxes: where two boxes
 * meet, those would show as a line. Every side is cut along the edges of all boxes, so that sides that meet share their
 * corners; without that, pixels between them stay open and the other world shows through.
 */
export function boxesShape(of: Stuff, all: readonly Box[], warp?: Warp): THREE.BufferGeometry {
  const triangles = new Triangles();
  const edges = ([0, 1, 2] as const).map((i) => {
    const at = new Set(all.flatMap((o) => [o.min[i], o.max[i]]));
    if (warp) for (let c = Math.ceil(Math.min(...at) / warp.every) * warp.every; c < Math.max(...at); c += warp.every) at.add(c);
    return [...at].sort((p, q) => p - q);
  });
  for (const b of all) {
    if (b.of !== of) continue;
    for (const [axis, u, v] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]] as const) {
      for (const side of [b.min, b.max]) {
        const at = side[axis];
        const out = side === b.max ? 1 : -1;
        const over = all.filter(
          (o) =>
            o !== b &&
            (out > 0 ? o.min[axis] <= at && o.max[axis] > at : o.min[axis] < at && o.max[axis] >= at) &&
            [u, v].every((i) => o.min[i]! < b.max[i]! && o.max[i]! > b.min[i]!),
        );
        const [us, vs] = [u, v].map((i) => edges[i]!.filter((c) => c >= b.min[i]! && c <= b.max[i]!));
        for (let i = 1; i < us!.length; i++) {
          for (let j = 1; j < vs!.length; j++) {
            const [u0, u1, v0, v1] = [us![i - 1]!, us![i]!, vs![j - 1]!, vs![j]!];
            const [um, vm] = [(u0 + u1) / 2, (v0 + v1) / 2];
            if (over.some((o) => o.min[u] < um && o.max[u] > um && o.min[v] < vm && o.max[v] > vm)) continue;
            const corner = (cu: number, cv: number): Vec => {
              const p: [number, number, number] = [0, 0, 0];
              [p[axis], p[u], p[v]] = [at, cu, cv];
              return warp ? warp.move(p) : p;
            };
            const [p, q, r, s] = [corner(u0, v0), corner(u1, v0), corner(u1, v1), corner(u0, v1)];
            if (out > 0) (triangles.add(p, q, r), triangles.add(p, r, s));
            else (triangles.add(r, q, p), triangles.add(s, r, p));
          }
        }
      }
    }
  }
  return triangles.geometry();
}
