import * as THREE from 'three';
import { ease, facing, JOINT, LIMB, limb, mix, put } from './bones';
import type { Dye } from './coats';
import type { Bearing } from './posture';

const { sin, cos, min, abs, hypot, PI } = Math;

/** Points across it, and from its front edge to the back. */
const [WIDE, DEEP] = [25, 11];
/** Half its width and its depth in the middle, in metres. */
const SIZE = { half: 1.5, deep: 1.3 };
const THICK = 0.012;
/** The spar along the front edge, and the two straps down to the hands. */
const SPAR = { round: 7, thick: 0.02 };
const STRAP = { rows: 4, round: 5, thick: 0.011, at: 0.3 };
const SHEET = WIDE * DEEP;
const [UNDER, ROD, STRAPS] = [SHEET, 2 * SHEET, 2 * SHEET + WIDE * SPAR.round];
const COUNT = STRAPS + 2 * STRAP.rows * STRAP.round;

const LEATHER = [0.07, 0.035, 0.02] as const;

const corners: number[] = [];
/** Rows of points with triangles between them. */
function weave(from: number, rows: number, points: number, round: boolean, turned = false): void {
  for (let r = 1; r < rows; r++) {
    for (let c = 0; c < (round ? points : points - 1); c++) {
      const [a, b] = [from + (r - 1) * points + c, from + (r - 1) * points + ((c + 1) % points)];
      const [p, q] = [a + points, b + points];
      corners.push(...(turned ? [a, b, p, b, q, p] : [a, p, b, b, p, q]));
    }
  }
}
weave(0, DEEP, WIDE, false);
weave(UNDER, DEEP, WIDE, false, true);
weave(ROD, WIDE, SPAR.round, true);
for (const side of [0, 1]) weave(STRAPS + side * STRAP.rows * STRAP.round, STRAP.rows, STRAP.round, true);

/** Where a pattern on it goes by, since the cloth itself moves: as it lies flat. What holds it lies above that. */
const rest = new Float32Array(COUNT * 3).fill(1);
for (let i = 0; i < SHEET; i++) {
  for (const from of [0, UNDER]) rest.set([((i % WIDE) / (WIDE - 1) - 0.5) * 2 * SIZE.half, 0, (Math.floor(i / WIDE) / (DEEP - 1)) * SIZE.deep], (from + i) * 3);
}

/** A sail as somebody holds it up: a piece of cloth like a small wing, told as their look sees it, as the body is. */
export class Sail {
  readonly geometry = new THREE.BufferGeometry();
  /** From 0 to 1. */
  open = 0;
  private readonly points = new Float32Array(COUNT * 3);
  private readonly normals = new Float32Array(COUNT * 3);
  private readonly colours = new Float32Array(COUNT * 3);
  private readonly hands = [new Float32Array(3), new Float32Array(3)] as const;

  constructor() {
    const { geometry } = this;
    for (const [name, of] of [['position', this.points], ['normal', this.normals]] as const) geometry.setAttribute(name, new THREE.BufferAttribute(of, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colours, 3));
    geometry.setAttribute('rest', new THREE.BufferAttribute(rest, 3));
    geometry.setIndex(corners);
  }

  /** The band across it is what the coat is lined with. */
  wear({ lining }: Dye): void {
    for (let i = 0; i < COUNT; i++) this.colours.set(i < ROD ? lining : LEATHER, i * 3);
    this.geometry.getAttribute('color').needsUpdate = true;
  }

  fit({ bones, sails, air, time }: Bearing): void {
    // The hands are up before it opens, and stay there until it is folded, or it would come down through the eyes.
    const out = (this.open = ease(0.6, 1, sails));
    if (!out) return;
    const { points, normals, hands } = this;
    const [x0, y0, z0] = JOINT.wrist;
    for (const side of [0, 1] as const) put(bones, limb(LIMB.hand, side), [side ? x0 : -x0, y0 - 0.07, z0], hands[side], 0);
    const [l, r] = hands;
    const middle = [0, 1, 2].map((k) => (l[k]! + r[k]!) / 2);
    const fast = min(1, air.length() / 30);
    // Full of air it stands round, and otherwise it hangs a little and only flutters.
    const full = mix(0.45, 1, min(1, hypot(air.y * 2, air.x, air.z) / 7));
    /** The place on it, `u` from -1 on the left to 1, `v` from the front to the back. */
    const place = (u: number, v: number): [number, number, number] => {
      const deep = SIZE.deep * (1 - 0.42 * abs(u) ** 2.5);
      const swept = 0.34 * u * u;
      const ripple = (0.012 + 0.035 * fast) * v * v * sin(time * mix(6, 34, fast) - v * 5 + u * 4) + (1 - full) * 0.03 * sin(time * 3.1 + u * 5) * v;
      const z = swept - 0.5 + v * deep;
      const y = 0.62 - 0.44 * abs(u) ** 2.2 * mix(0.7, 1, full) + full * 0.2 * sin(PI * min(1, v * 1.15) ** 0.75) * (1 - 0.5 * u * u) - 0.16 * v + ripple;
      return [middle[0]! + out * SIZE.half * u, middle[1]! + out * y, middle[2]! + out * z];
    };
    for (let i = 0; i < SHEET; i++) points.set(place(((i % WIDE) / (WIDE - 1)) * 2 - 1, Math.floor(i / WIDE) / (DEEP - 1)), i * 3);
    facing(points, normals, 0, DEEP, WIDE, false);
    for (let i = 0; i < SHEET * 3; i++) {
      points[UNDER * 3 + i] = points[i]! - normals[i]! * THICK;
      normals[UNDER * 3 + i] = -normals[i]!;
    }
    for (let c = 0; c < WIDE; c++) this.ring(ROD + c * SPAR.round, SPAR.round, points.subarray(c * 3, c * 3 + 3), SPAR.thick, 0);
    for (const side of [0, 1] as const) {
      const to = place((side ? 1 : -1) * STRAP.at, 0.4);
      const from = hands[side];
      for (let n = 0; n < STRAP.rows; n++) {
        const t = n / (STRAP.rows - 1);
        this.ring(STRAPS + (side * STRAP.rows + n) * STRAP.round, STRAP.round, [0, 1, 2].map((k) => mix(from[k]!, to[k]!, t)), STRAP.thick, 1);
      }
    }
    for (const name of ['position', 'normal']) this.geometry.getAttribute(name).needsUpdate = true;
  }

  /** Points round a place, across x or across y. */
  private ring(from: number, count: number, at: ArrayLike<number>, thick: number, axis: 0 | 1): void {
    for (let i = 0; i < count; i++) {
      const a = (2 * PI * i) / count;
      const way = axis ? [cos(a), 0, -sin(a)] : [0, cos(a), sin(a)];
      for (let k = 0; k < 3; k++) {
        this.normals[(from + i) * 3 + k] = way[k]!;
        this.points[(from + i) * 3 + k] = at[k]! + way[k]! * thick;
      }
    }
  }
}
