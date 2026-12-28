import type * as THREE from 'three';
import type { Vec } from '../sim/world';
import { BONE, JOINT, LIMB, limb, mix, put } from './bones';

const { sin, cos, min, max, hypot, abs, PI, ceil } = Math;

/** Where the skirt of the coat begins, how low it reaches behind, and how low where it opens in front. */
export const WAIST = 1.07;
const HEM = { back: 0.4, front: 0.5 };
/** How the skirt is told: so many points round it, from the left edge in front by the back to the right one, in so many rows from the waist down. */
export const ROUND = 15;
export const ROWS = 7;
/** Seconds between two looks at the cloth, at most. */
const TICK = 1 / 90;

/** The skirt as it hangs on somebody who stands: `u` goes round it from edge to edge, `r` from the waist to the hem. */
export function hanging(u: number, r: number): Vec {
  // Above the waist the edges lie over each other, and from there on they part.
  const edge = mix(-0.17, 0.92, max(0, r) ** 0.75);
  const a = edge + u * 2 * (PI - edge);
  const y = mix(WAIST, mix(HEM.back, HEM.front, abs(1 - 2 * u) ** 5), r);
  const wide = 0.27 * max(0, (WAIST - y) / (WAIST - HEM.back)) ** 0.92;
  const over = 0.012 * max(0, 1 - 12 * u);
  return [-sin(a) * (0.132 + over + wide), y, 0.012 + 0.2 * wide - cos(a) * (0.108 + over + wide)];
}

/** The air that goes by: at a walk hardly any of it, and at the speeds of the neon run not all, or cloth would lie flat. */
const felt = (v: THREE.Vector3): Vec => {
  const fast = v.length();
  const share = -fast / (fast + 7) / (1 + fast / 26);
  return [v.x * share, v.y * share, v.z * share];
};

/** A knock is felt by so much and no more, however hard it is: a pad throws people faster than cloth could stand. */
function knock(v: THREE.Vector3, before: THREE.Vector3, share: number): Vec {
  const [x, y, z] = [v.x - before.x, v.y - before.y, v.z - before.z];
  const by = -share * min(1, 3 / (hypot(x, y, z) + 1e-6));
  return [x * by, y * by, z * by];
}

/** Points that hang on somebody, told as the look sees them, each with the speed it has. */
class Hanging {
  readonly points: Float32Array;
  protected readonly speeds: Float32Array;
  private readonly were: Float32Array;
  private hung = false;

  constructor(count: number) {
    this.points = new Float32Array(count * 3);
    this.speeds = new Float32Array(count * 3);
    this.were = new Float32Array(count * 3);
  }

  /** Takes `step` as often as `dt` needs. At the beginning everything is where `rest` puts it. */
  protected run(dt: number, round: number, blow: Vec, rest: () => void, step: (t: number) => void): void {
    const { points, speeds, were } = this;
    if (!this.hung) rest();
    this.hung = true;
    // What hangs stays behind when somebody turns, but not all the way round.
    const [c, s] = [cos(max(-0.5, min(0.5, -round))), sin(max(-0.5, min(0.5, -round)))];
    for (let i = 0; i < points.length; i += 3) {
      for (const p of [points, speeds]) [p[i], p[i + 2]] = [p[i]! * c + p[i + 2]! * s, p[i + 2]! * c - p[i]! * s];
      for (let k = 0; k < 3; k++) speeds[i + k]! += blow[k]!;
    }
    const times = ceil(dt / TICK - 1e-6);
    const t = dt / times;
    for (let n = 0; n < times; n++) {
      were.set(points);
      step(t);
      for (let i = 0; i < points.length; i++) speeds[i] = (points[i]! - were[i]!) / t;
    }
  }
}

const lengths: number[] = [];
for (let i = 0; i < ROUND * ROWS; i++) {
  const [u, row] = [(i % ROUND) / (ROUND - 1), Math.floor(i / ROUND)];
  const [a, b] = [hanging(u, row / (ROWS - 1)), hanging(u, max(0, row - 1) / (ROWS - 1))];
  lengths.push(hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
}
const rests = lengths.map((_, i) => hanging((i % ROUND) / (ROUND - 1), Math.floor(i / ROUND) / (ROWS - 1)));

/** The skirt of the coat. Every point of it is drawn to where it would hang, less so the further down, and gets there late. */
export class Coat extends Hanging {
  private readonly goals = new Float32Array(ROUND * ROWS * 3);

  constructor() {
    super(ROUND * ROWS);
  }

  follow(bones: Float32Array, legs: readonly Float32Array[], v: THREE.Vector3, before: THREE.Vector3, weight: number, round: number, time: number, dt: number, sits = 0): void {
    const { points, goals, speeds } = this;
    const free = max(0, 1 - weight);
    const [wx, wy, wz] = felt(v);
    const fast = hypot(wx, wy, wz);
    for (let i = 0; i < ROUND * ROWS; i++) {
      const down = Math.floor(i / ROUND) / (ROWS - 1);
      const [x, y, z] = rests[i]!;
      // With less weight it spreads and floats up.
      const lift = free * down * down * (0.13 + 0.03 * sin(time * 0.9 + (i % ROUND) * 0.6));
      const place: Vec = [x * (1 + lift * 0.9), y + lift, z * (1 + lift * 0.9)];
      put(bones, BONE.belly, place, goals, i * 3);
      const share = min(1, down * 2.5);
      put(bones, BONE.pelvis, place, one, 0);
      // Of whoever sits it lies on the legs.
      if (sits) {
        put(bones, limb(LIMB.thigh, x < 0 ? 0 : 1), place, two, 0);
        for (let k = 0; k < 3; k++) one[k] = mix(one[k]!, two[k]!, sits);
      }
      for (let k = 0; k < 3; k++) goals[i * 3 + k] = mix(goals[i * 3 + k]!, one[k]!, share);
    }
    this.run(dt, round, knock(v, before, 0.5), () => points.set(goals), (t) => {
      points.set(goals.subarray(0, ROUND * 3));
      for (let i = ROUND; i < ROUND * ROWS; i++) {
        const down = Math.floor(i / ROUND) / (ROWS - 1);
        const stiff = mix(38, 8.5, down ** 0.5) ** 2 * (0.35 + 0.65 * weight);
        const drag = 4.5 * down;
        const damp = 2 * 0.3 * Math.sqrt(stiff);
        // In the wind it ripples, the waves running down and round it.
        const flap = min(26, fast * 1.7) * down * sin(time * (7 + fast * 0.55) - down * 5 + (i % ROUND) * 1.1);
        const [gx, gz] = [goals[i * 3]!, goals[i * 3 + 2]!];
        const far = hypot(gx, gz) + 1e-6;
        const air = [wx * drag + (gx / far) * flap, wy * drag, wz * drag + (gz / far) * flap];
        for (let k = 0; k < 3; k++) {
          const at = i * 3 + k;
          const speed = (speeds[at]! + t * (stiff * (goals[at]! - points[at]!) + air[k]!)) / (1 + t * (damp + drag) + t * t * stiff);
          points[at]! += speed * t;
        }
        // The first row lies on the hips, which the legs belong to.
        this.out(i, legs, gx / far, gz / far, i < 2 * ROUND ? 0 : 0.025);
        this.tie(i, i - ROUND, lengths[i]!);
      }
      this.even();
    });
  }

  /** What pulls at one point pulls at those beside it, so that a knee lifts a panel and not a corner. */
  private even(): void {
    const { points, goals } = this;
    for (let row = 1; row < ROWS; row++) {
      for (let k = 0; k < 3; k++) {
        const off = (c: number): number => points[(row * ROUND + c) * 3 + k]! - goals[(row * ROUND + c) * 3 + k]!;
        let before = off(1);
        for (let c = 0; c < ROUND; c++) {
          const here = off(c);
          points[(row * ROUND + c) * 3 + k]! += 0.3 * ((before + off(c < ROUND - 1 ? c + 1 : c - 1)) / 2 - here);
          before = here;
        }
      }
    }
  }

  /** Cloth doesn't stretch. */
  private tie(i: number, to: number, long: number): void {
    const p = this.points;
    const [x, y, z] = [p[i * 3]! - p[to * 3]!, p[i * 3 + 1]! - p[to * 3 + 1]!, p[i * 3 + 2]! - p[to * 3 + 2]!];
    const by = long / (hypot(x, y, z) + 1e-9);
    [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]] = [p[to * 3]! + x * by, p[to * 3 + 1]! + y * by, p[to * 3 + 2]! + z * by];
  }

  /** No leg goes through it. What one has reached goes to its outer side, given by the way out from the middle, wherever it was. */
  private out(i: number, legs: readonly Float32Array[], ox: number, oz: number, room: number): void {
    const p = this.points;
    for (const leg of legs) {
      for (let k = 0; k < 6; k += 3) {
        const [ax, ay, az] = [leg[k]!, leg[k + 1]!, leg[k + 2]!];
        const [bx, by, bz] = [leg[k + 3]! - ax, leg[k + 4]! - ay, leg[k + 5]! - az];
        const [px, py, pz] = [p[i * 3]! - ax, p[i * 3 + 1]! - ay, p[i * 3 + 2]! - az];
        const t = max(0, min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
        const wide = (k ? mix(0.075, 0.07, t) : mix(0.1, 0.08, t)) + room;
        let [dx, dy, dz] = [px - bx * t, py - by * t, pz - bz * t];
        if (dx * dx + dy * dy + dz * dz > wide * wide) continue;
        dx += ox * wide;
        dz += oz * wide;
        const by_ = wide / (hypot(dx, dy, dz) + 1e-9);
        [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]] = [ax + bx * t + dx * by_, ay + by * t + dy * by_, az + bz * t + dz * by_];
      }
    }
  }
}
const one = new Float32Array(3);
const two = new Float32Array(3);
const head = new Float32Array(3);
/** The shoulder, elbow and wrist on the side that the scarf hangs on. */
const arm = [new Float32Array(3), new Float32Array(3), new Float32Array(3)] as const;
const joints = [[LIMB.arm, JOINT.shoulder], [LIMB.arm, JOINT.elbow], [LIMB.forearm, JOINT.wrist]] as const;

/** The points of the hanging end of the scarf, and how far apart they are. */
export const LINKS = 9;
const LINK = 0.064;
/** How far it stays from the bones of the arm. */
const ARM = 0.06;
/** Where it comes out from under the wraps, by how fast somebody runs: in front, over the shoulder, behind. */
const ways: readonly Vec[] = [[-0.072, 1.44, -0.1], [-0.135, 1.45, -0.03], [-0.085, 1.45, 0.1]];
const fronts: readonly Vec[] = [[-0.1, 0.1, -1], [-0.5, 0.8, -0.5], [-0.1, 1, 0.2]];

/** The hanging end of the scarf. */
export class Tail extends Hanging {
  /** The way its outer side faces where it begins. */
  readonly front = new Float32Array(3);
  private over = 0;

  constructor() {
    super(LINKS);
  }

  follow(bones: Float32Array, v: THREE.Vector3, before: THREE.Vector3, weight: number, round: number, time: number, dt: number): void {
    const { points, speeds, front } = this;
    this.over += (max(0, min(2, (-v.z - 4) / 3)) - this.over) * (1 - Math.exp(-dt * 5));
    const [from, share] = this.over < 1 ? [0, this.over] : [1, this.over - 1];
    const between = (of: readonly Vec[]): Vec => [0, 1, 2].map((k) => mix(of[from]![k]!, of[from + 1]![k]!, share)) as unknown as Vec;
    const [wx, wy, wz] = felt(v);
    const fast = hypot(wx, wy, wz);
    put(bones, BONE.chest, between(ways), one, 0);
    const c = BONE.chest * 12;
    const [fx, fy, fz] = between(fronts);
    for (let k = 0; k < 3; k++) front[k] = bones[c + k * 4]! * fx + bones[c + k * 4 + 1]! * fy + bones[c + k * 4 + 2]! * fz;
    for (const [i, [bone, [x, y, z]]] of joints.entries()) put(bones, limb(bone, 0), [-x, y, z], arm[i]!, 0);
    const rest = (): void => {
      for (let i = 0; i < LINKS; i++) points.set([one[0]!, one[1]! - i * LINK, one[2]! - (i ? 0.05 : 0)], i * 3);
    };
    this.run(dt, round, knock(v, before, 0.6), rest, (t) => {
      points.set(one);
      for (let i = 1; i < LINKS; i++) {
        const drag = 2.6 + 0.12 * i;
        const flap = fast * 1.6 * sin(time * (8 + fast * 0.5) - i * 0.95);
        const air = [wx * drag + flap * 0.35, wy * drag - 9.81 * weight + (1 - weight) * 1.5 + flap * 0.5, wz * drag];
        for (let k = 0; k < 3; k++) points[i * 3 + k]! += (t * (speeds[i * 3 + k]! + t * air[k]!)) / (1 + t * (drag + 1.8));
      }
      for (let n = 0; n < 6; n++) this.pull();
      for (let i = 1; i < LINKS; i++) this.off(i, bones, t);
    });
  }

  /** Every link pulls at both its ends alike, but for the first, which is sewn on. If only the lower end gave way, it would crack like a whip. */
  private pull(): void {
    const p = this.points;
    for (let i = 1; i < LINKS; i++) {
      const [a, b] = [i * 3 - 3, i * 3];
      const [x, y, z] = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
      const by = LINK / (hypot(x, y, z) + 1e-9) - 1;
      const share = i === 1 ? 1 : 0.5;
      for (const [at, way] of [[a, share - 1], [b, share]] as const) {
        p[at]! += x * by * way;
        p[at + 1]! += y * by * way;
        p[at + 2]! += z * by * way;
      }
    }
  }

  /** It lies on the chest, the coat and the arm, not in them, and doesn't hang in front of the face for long. */
  private off(i: number, bones: Float32Array, t: number): void {
    const p = this.points;
    const at = i * 3;
    put(bones, BONE.head, [0, 1.6, -0.02], head, 0);
    const [hx, hy, hz] = [p[at]! - head[0]!, p[at + 1]! - head[1]!, p[at + 2]! - head[2]!];
    const deep = 0.2 - hypot(hx, hy, hz);
    if (deep > 0) {
      // It slips off to the side it hangs on, the more the deeper it is: all at once would throw it across the throat.
      const aside = hx - min(0.08, deep);
      const out = 0.2 / (hypot(aside, hy, hz) + 1e-6);
      for (const [k, off] of [aside, hy, hz].entries()) p[at + k]! = head[k]! + off * out;
    }
    for (const k of [0, 1]) {
      const [a, b] = [arm[k]!, arm[k + 1]!];
      const [wx, wy, wz] = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
      const [px, py, pz] = [p[at]! - a[0]!, p[at + 1]! - a[1]!, p[at + 2]! - a[2]!];
      const along = max(0, min(1, (px * wx + py * wy + pz * wz) / (wx * wx + wy * wy + wz * wz)));
      const [x, y, z] = [px - wx * along, py - wy * along, pz - wz * along];
      const far = hypot(x, y, z) + 1e-6;
      if (far >= ARM) continue;
      // No faster than that, or an arm that swings would crack it like a whip.
      const by = min(ARM - far, 1.8 * t) / far;
      for (const [k, off] of [x, y, z].entries()) p[at + k]! += off * by;
    }
    const c = BONE.chest * 12;
    const m = (k: number): number => bones[c + k]!;
    // The place as the chest that stands straight has it.
    const [dx, dy, dz] = [p[at]! - m(3), p[at + 1]! - m(7), p[at + 2]! - m(11)];
    const [x, y, z] = [m(0) * dx + m(4) * dy + m(8) * dz, m(1) * dx + m(5) * dy + m(9) * dz, m(2) * dx + m(6) * dy + m(10) * dz];
    if (y > 1.47) return;
    const wide = y > WAIST ? 0 : (WAIST - y) * 0.42;
    const [rx, rz] = [0.185 + wide, 0.148 + wide];
    const far = hypot(x / rx, (z - 0.01) / rz);
    if (far >= 1 || far < 1e-6) return;
    const [ox, oz] = [x / far - x, (z - 0.01) / far + 0.01 - z];
    p[at]! += m(0) * ox + m(2) * oz;
    p[at + 1]! += m(4) * ox + m(6) * oz;
    p[at + 2]! += m(8) * ox + m(10) * oz;
  }
}
