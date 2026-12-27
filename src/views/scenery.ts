import * as THREE from 'three';
import { OPENING } from '../sim/door';
import type { Box, Vec } from '../sim/world';
import { box, shaken } from '../sim/world';
import { NOISE } from './air';
import type { Warp } from './boxes';
import { Triangles } from './boxes';

// What only the picture has: nobody can get there or bump into it.

const between = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A box without a bottom, since nobody sees one from the terrace unless it hangs overhead. */
function block(to: Triangles, { min: a, max: b }: Pick<Box, 'min' | 'max'>): void {
  const quad = (p: Vec, q: Vec, r: Vec, s: Vec): void => (to.add(p, q, r), to.add(p, r, s));
  quad([a[0], a[1], b[2]], [b[0], a[1], b[2]], [b[0], b[1], b[2]], [a[0], b[1], b[2]]);
  quad([b[0], a[1], a[2]], [a[0], a[1], a[2]], [a[0], b[1], a[2]], [b[0], b[1], a[2]]);
  quad([b[0], a[1], b[2]], [b[0], a[1], a[2]], [b[0], b[1], a[2]], [b[0], b[1], b[2]]);
  quad([a[0], a[1], a[2]], [a[0], a[1], b[2]], [a[0], b[1], b[2]], [a[0], b[1], a[2]]);
  quad([a[0], b[1], b[2]], [b[0], b[1], b[2]], [b[0], b[1], a[2]], [a[0], b[1], a[2]]);
  quad([a[0], a[1], a[2]], [b[0], a[1], a[2]], [b[0], a[1], b[2]], [a[0], a[1], b[2]]);
}

/** Boxes as they are, for what stands so far from any door that a pixel left open where two of them meet shows only the sky. */
export function blocks(boxes: readonly Box[]): THREE.BufferGeometry {
  const to = new Triangles();
  for (const b of boxes) block(to, b);
  return to.geometry();
}

/** The rest of the city that never sleeps, further off than anybody gets. */
export function skyline(): Box[] {
  const all: Box[] = [];
  for (const [ring, [far, count]] of ([[215, 22], [290, 30], [390, 38], [520, 46]] as const).entries()) {
    for (let i = 0; i < count; i++) {
      const round = ((i + 0.6 * shaken(ring, i, 11)) / count) * 2 * Math.PI;
      const off = far * between(0.9, 1.1, shaken(ring, i, 12));
      const [x, z] = [95 + Math.cos(round) * off, 42 + Math.sin(round) * off];
      const [w, d] = [between(9, 17, shaken(ring, i, 13)) * (1 + ring * 0.25), between(9, 17, shaken(ring, i, 14)) * (1 + ring * 0.25)];
      // Low where the tower of light stands.
      const inTheWay = x > 95 && Math.abs(z) < 0.16 * x + 20;
      const high = inTheWay ? between(-24, 4, shaken(ring, i, 15)) : between(-10, 60 + 32 * ring, shaken(ring, i, 15) ** 1.6);
      all.push(box('tower', [x - w, -90, z - d], [x + w, high, z + d]));
      if (!inTheWay) all.push(box('tower', [x - w * 0.6, high, z - d * 0.6], [x + w * 0.5, high + between(8, 30, shaken(ring, i, 16)), z + d * 0.6]));
    }
  }
  return all;
}

/** Higher than a pad throws anyone, in metres. */
const BEYOND = 10;

/**
 * Lines of light round some of the roofs that nobody gets onto: on the others it would look as if they held you. They
 * are thicker the further off they are, or they would come and go between the pixels.
 */
export function outlines(boxes: readonly Box[]): THREE.BufferGeometry {
  const to = new Triangles();
  for (const { min: a, max: b } of boxes) {
    if (b[1] < BEYOND || shaken(a[0], a[2], b[1]) < 0.45) continue;
    const t = 0.09 + 0.0011 * Math.hypot((a[0] + b[0]) / 2 - 95, (a[2] + b[2]) / 2 - 42);
    const [low, high] = [b[1] - t, b[1] + t];
    for (const x of [a[0], b[0]]) block(to, { min: [x - t, low, a[2] - t], max: [x + t, high, b[2] + t] });
    for (const z of [a[2], b[2]]) block(to, { min: [a[0] + t, low, z - t], max: [b[0] - t, high, z + t] });
  }
  return to.geometry();
}

/** The tower of light that the first road leads to. It stands in the sky, so nobody gets nearer. */
export function beacon(): THREE.Mesh {
  const to = new Triangles();
  for (const [half, from, high] of [[46, -140, 40], [34, 40, 95], [25, 95, 145], [16, 145, 185], [8, 185, 215]] as const) block(to, { min: [700 - half, from, -half], max: [700 + half, high, half] });
  const geometry = to.geometry();
  const at = geometry.getAttribute('position');
  const colours = new Float32Array(at.count * 3);
  // It comes out of the haze.
  for (let i = 0; i < at.count; i++) new THREE.Color(0.16, 0.022, 0.16).lerp(new THREE.Color(1.9, 0.85, 1.5), Math.min(1, Math.max(0, (at.getY(i) + 20) / 170))).toArray(colours, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
  // After the sky, which knows nothing of how far off things are.
  mesh.renderOrder = 2;
  return mesh;
}

/** Where every tower's foot is. The haze hides it. */
const FOOT = -90;

/** The city round the terrace: towers in steps, with gardens on them, and bridges between. */
export function city(): { towers: THREE.BufferGeometry; gardens: THREE.BufferGeometry; bridges: THREE.BufferGeometry } {
  const [stone, green, spans] = [new Triangles(), new Triangles(), new Triangles()];
  const tower = (x: number, z: number, wide: number, high: number): void => {
    const steps = 3 + Math.floor(shaken(x, z, 1) * 3);
    let [w, d, from] = [wide, wide * between(0.7, 1.2, shaken(x, z, 2)), FOOT];
    let [mx, mz] = [x, z];
    for (let i = 0; i < steps; i++) {
      const to = i === steps - 1 ? high : between(from, high, between(0.4, 0.75, shaken(x, z, 3 + i)));
      block(stone, { min: [mx - w / 2, from, mz - d / 2], max: [mx + w / 2, to, mz + d / 2] });
      // Piers on the corners go a little higher, and stand out.
      const pier = Math.max(1.2, w * 0.09);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const [cx, cz] = [mx + (sx * w) / 2, mz + (sz * d) / 2];
        block(stone, { min: [cx - pier / 2, from, cz - pier / 2], max: [cx + pier / 2, to + pier * 1.4, cz + pier / 2] });
      }
      if (i < steps - 1 && shaken(x, z, 20 + i) > 0.35) block(green, { min: [mx - w * 0.46, to, mz - d * 0.46], max: [mx + w * 0.46, to + 1.6, mz + d * 0.46] });
      const [nw, nd] = [w * between(0.55, 0.82, shaken(x, z, 30 + i)), d * between(0.55, 0.82, shaken(x, z, 40 + i))];
      mx += ((w - nw) / 2) * (shaken(x, z, 50 + i) - 0.5);
      mz += ((d - nd) / 2) * (shaken(x, z, 60 + i) - 0.5);
      [w, d, from] = [nw, nd, to];
    }
  };
  // In rings, the nearest ones lower than they are far, and the way past the door left open.
  for (const [ring, [far, count, low, high]] of ([[62, 11, -8, 40], [105, 15, 5, 95], [170, 22, 10, 150], [270, 30, 10, 190], [410, 40, 0, 230]] as const).entries()) {
    for (let i = 0; i < count; i++) {
      const round = ((i + 0.6 * (shaken(ring, i, 1) - 0.5)) / count) * 2 * Math.PI;
      const off = far * between(0.88, 1.14, shaken(ring, i, 2));
      const [x, z] = [Math.sin(round) * off, -Math.cos(round) * off];
      // How far to the side of the way ahead.
      const aside = Math.abs(Math.atan2(x, -z));
      if (aside < 0.3 && ring < 3) continue;
      const top = between(low, high, shaken(ring, i, 3) ** 1.4);
      tower(x, z, between(0.13, 0.22, shaken(ring, i, 4)) * far ** 0.86 + 4, aside < 0.36 ? Math.min(top, 14) : top);
    }
  }
  for (const [x0, x1, z, y] of [[-150, -34, -52, 16], [36, 160, -64, 24], [-130, -40, 66, 10], [30, 150, 58, 20]] as const) bridge(spans, x0, x1, z, y);
  return { towers: stone.geometry(), gardens: green.geometry(), bridges: spans.geometry() };
}

/** A deck on round arches, along x. */
function bridge(to: Triangles, x0: number, x1: number, z: number, y: number): void {
  const [half, bay, thick] = [2.6, 22, 1.4];
  block(to, { min: [x0, y - thick, z - half], max: [x1, y, z + half] });
  for (const s of [-1, 1]) block(to, { min: [x0, y, z + s * half - 0.3], max: [x1, y + 1.3, z + s * half + 0.3] });
  for (let x = x0; x < x1; x += bay) {
    block(to, { min: [x - 1.5, FOOT, z - half * 0.8], max: [x + 1.5, y - thick, z + half * 0.8] });
    const [r, mid, top] = [bay / 2 - 1.5, x + bay / 2, y - thick];
    if (mid + r > x1) break;
    const N = 12;
    for (let i = 0; i < N; i++) {
      const [a, b] = [(i / N) * Math.PI, ((i + 1) / N) * Math.PI];
      const [xa, ya, xb, yb] = [mid - Math.cos(a) * r, top - 0.8 - r + Math.sin(a) * r, mid - Math.cos(b) * r, top - 0.8 - r + Math.sin(b) * r];
      for (const s of [-1, 1]) {
        const w = z + s * half * 0.8;
        const [p, q, u, v]: Vec[] = [[xa, ya, w], [xb, yb, w], [xb, top, w], [xa, top, w]];
        if (s > 0) (to.add(p!, q!, u!), to.add(p!, u!, v!));
        else (to.add(u!, q!, p!), to.add(v!, u!, p!));
      }
      const [n, f] = [z + half * 0.8, z - half * 0.8];
      to.add([xa, ya, n], [xa, ya, f], [xb, yb, f]);
      to.add([xa, ya, n], [xb, yb, f], [xb, yb, n]);
    }
  }
}

/** A branch that bends and gets thinner: `via` is where it would like to go, `to` where it ends. */
function branch(wood: Triangles, from: THREE.Vector3, via: THREE.Vector3, to: THREE.Vector3, thick: (t: number) => number): THREE.Curve<THREE.Vector3> {
  const [ALONG, ROUND] = [6, 8];
  const way = new THREE.QuadraticBezierCurve3(from, via, to);
  const ring = (i: number): { at: Vec; out: Vec }[] => {
    const [at, on] = [way.getPoint(i / ALONG), way.getTangent(i / ALONG)];
    const u = new THREE.Vector3(1, 0, 0).cross(on).normalize();
    const v = on.clone().cross(u);
    return Array.from({ length: ROUND + 1 }, (_, k) => {
      const angle = ((k % ROUND) / ROUND) * Math.PI * 2;
      const out = u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(v, Math.sin(angle));
      return { at: at.clone().addScaledVector(out, thick(i / ALONG)).toArray(), out: out.toArray() };
    });
  };
  for (let i = 0; i < ALONG; i++) {
    const [low, high] = [ring(i), ring(i + 1)];
    for (let k = 0; k < ROUND; k++) {
      const [a, b, c, d] = [low[k]!, low[k + 1]!, high[k + 1]!, high[k]!];
      wood.add(a.at, b.at, c.at, [a.out, b.out, c.out]);
      wood.add(a.at, c.at, d.at, [a.out, c.out, d.out]);
    }
  }
  return way;
}

/** A tree for each trunk among the boxes: it forks low, and every limb carries a cushion of leaves. In the planter something low grows. */
export function trees(trunks: readonly Box[]): { wood: THREE.BufferGeometry; leaves: THREE.BufferGeometry } {
  const [wood, leaves] = [new Triangles(), new Triangles()];
  const shades: number[] = [];
  const shade = (much: number, yellow: number, corners: number): void => {
    for (let i = 0; i < corners; i++) shades.push(much * (1 + 0.5 * yellow), much * (1 + 0.12 * yellow), much * (1 - 0.3 * yellow));
  };
  const leaf = (at: THREE.Vector3, out: THREE.Vector3, seed: number, size: number, much: number): void => {
    const lean = new THREE.Vector3(shaken(seed, 1) - 0.5, shaken(seed, 2) - 0.5, shaken(seed, 3) - 0.5).multiplyScalar(1.6).add(out).normalize();
    const u = new THREE.Vector3(shaken(seed, 4) - 0.5, shaken(seed, 5) - 0.5, shaken(seed, 6) - 0.5).cross(lean).setLength(size);
    const v = lean.clone().cross(u).multiplyScalar(0.75);
    const corner = (a: number, b: number): Vec => at.clone().addScaledVector(u, a).addScaledVector(v, b).toArray();
    const n = out.toArray();
    leaves.add(corner(-1, 0), corner(0.1, -0.8), corner(1, 0), n);
    leaves.add(corner(-1, 0), corner(1, 0), corner(0.1, 0.8), n);
    shade(much * between(0.75, 1.25, shaken(seed, 11)), shaken(seed, 12), 6);
  };

  for (const { min, max } of trunks) {
    const foot = new THREE.Vector3((min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2);
    const any = (...of: number[]): number => shaken(foot.x, foot.z, ...of);
    const from = (x: number, y: number, z: number): THREE.Vector3 => foot.clone().add(new THREE.Vector3(x, y, z));
    const tall = between(0.92, 1.12, any(1));

    const fork = from((any(2) - 0.5) * 0.3, 1.15 * tall, (any(3) - 0.5) * 0.3);
    const trunk = branch(wood, from(0, -0.05, 0), from((any(4) - 0.5) * 0.4, 0.6, (any(5) - 0.5) * 0.4), fork, (t) => (t === 1 ? 0 : 0.13 + 0.05 * (1 - t) + 0.12 * (1 - t) ** 6));

    // Limbs that leave the trunk, and limbs that leave one of those.
    const parents = [null, 0, null, 2, null, 2, 4];
    const limbs: THREE.Curve<THREE.Vector3>[] = [];
    for (const [i, parent] of parents.entries()) {
      // Five all round, and two above them.
      const top = i > 4;
      const turn = any(6) * 6.28 + (top ? i * 3.0 : i * 1.2566 + (any(7, i) - 0.5) * 0.6);
      const wide = top ? 0.42 : between(0.95, 1.25, any(8, i));
      const r = top ? between(0.72, 0.85, any(9, i)) : between(0.6, 0.78, any(9, i));
      const mid = from(Math.cos(turn) * wide, (top ? between(3.2, 3.6, any(10, i)) : between(2.45, 2.95, any(10, i))) * tall, Math.sin(turn) * wide);
      // Well inside what it grows from, and thinner there, because it is hollow and open at the end.
      const start = parent === null ? trunk.getPoint(0.8 - 0.03 * i) : limbs[parent]!.getPoint(top ? 0.25 : 0.4);
      const via = start.clone().lerp(mid, 0.5).add(new THREE.Vector3((any(11, i) - 0.5) * 0.3, top ? 0.1 : -0.18, (any(12, i) - 0.5) * 0.3));
      limbs.push(branch(wood, start, via, mid, (t) => between(parent === null ? 0.105 : 0.065, 0.03, t) * (t === 0 ? 0.5 : 1)));

      const bulge = (o: THREE.Vector3): number => r * (0.93 + 0.09 * Math.sin(o.x * 5 + i * 2 + foot.z) * Math.sin(o.y * 6 + i) + 0.07 * Math.sin(o.z * 7 + foot.x));
      const on = (o: THREE.Vector3, much: number): THREE.Vector3 => mid.clone().add(o.clone().multiply(new THREE.Vector3(1, 0.76, 1)).multiplyScalar(bulge(o) * much));
      // Dark inside, so that no sky shows through between the leaves.
      const inside = new THREE.IcosahedronGeometry(1, 2).getAttribute('position');
      for (let k = 0; k < inside.count; k += 3) {
        const [a, b, c] = [0, 1, 2].map((j) => new THREE.Vector3().fromBufferAttribute(inside, k + j));
        leaves.add(on(a!, 0.84).toArray(), on(b!, 0.84).toArray(), on(c!, 0.84).toArray(), a!.clone().add(b!).add(c!).toArray());
        shade(0.3, 0, 3);
      }
      const COUNT = Math.round(1250 * r * r);
      for (let k = 0; k < COUNT; k++) {
        const y = 1 - (2 * (k + 0.5)) / COUNT;
        const out = new THREE.Vector3(Math.cos(k * 2.39996) * Math.sqrt(1 - y * y), y, Math.sin(k * 2.39996) * Math.sqrt(1 - y * y));
        const seed = Math.round(foot.x * 7 + foot.z * 131) * 9000 + i * 1000 + k;
        const depth = shaken(seed, 7);
        // Deeper in and further down it is darker.
        leaf(on(out, between(0.84, 1.06, depth)), out, seed, between(0.075, 0.105, shaken(seed, 8)), between(0.5, 1.1, depth) * between(0.62, 1.1, y / 2 + 0.5));
      }
    }

    const soil = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([x, z]) => from(x! * 0.8, 0.03, z! * 0.8).toArray());
    leaves.add(soil[0]!, soil[1]!, soil[2]!);
    leaves.add(soil[0]!, soil[2]!, soil[3]!);
    shade(0.22, 0.5, 6);
    for (let k = 0; k < 520; k++) {
      const seed = k + Math.round(foot.x * 11 + foot.z * 17) * 1000;
      const [x, z] = [(shaken(seed, 9) - 0.5) * 1.6, (shaken(seed, 10) - 0.5) * 1.6];
      const high = shaken(seed, 7);
      leaf(from(x, 0.05 + 0.17 * high, z), new THREE.Vector3(x * 0.6, 1, z * 0.6).normalize(), seed, 0.07, between(0.45, 1, high));
    }
  }
  return { wood: wood.geometry(), leaves: leaves.geometry().setAttribute('color', new THREE.Float32BufferAttribute(shades, 3)) };
}

/**
 * Makes rock out of boxes, seen only: up to a quarter of a metre, which is less than a body stays away from a wall. What
 * you stand on, and everything round the door, stays where it is.
 */
export function crags(boxes: readonly Box[], door: Vec): Warp {
  const rocks = boxes.filter((b) => b.of === 'rock' || b.of === 'ledge' || b.of === 'cliff');
  return {
    every: 1.1,
    move(p) {
      let much = Math.min(1, Math.max(0, (Math.hypot(p[0] - door[0], p[2] - door[2]) - 1.5) / 1.5));
      for (const { min, max } of rocks) {
        if (p[0] < min[0] - 0.3 || p[0] > max[0] + 0.3 || p[2] < min[2] - 0.3 || p[2] > max[2] + 0.3) continue;
        much = Math.min(much, Math.abs(p[1] - max[1]) / 1.1);
      }
      // Smooth between the points of a grid, so that corners near each other move together and nothing gets spiky.
      const cell = p.map((c) => Math.floor(c / 1.1));
      const t = p.map((c, i) => c / 1.1 - cell[i]!);
      const by = (k: number): number => {
        let sum = 0;
        for (let i = 0; i < 8; i++) {
          const o = [i & 1, (i >> 1) & 1, i >> 2];
          sum += o.reduce((share, on, j) => share * (on ? t[j]! : 1 - t[j]!), shaken(cell[0]! + o[0]!, cell[1]! + o[1]!, cell[2]! + o[2]!, k));
        }
        return (sum - 0.5) * 2 * 0.24 * much;
      };
      return [p[0] + by(1), p[1] + by(2), p[2] + by(3)];
    },
  };
}

/** Islands far out in the sky of the low world: flat on top, and coming to a point below. */
export function islands(): THREE.BufferGeometry {
  const to = new Triangles();
  const all: [x: number, y: number, z: number, wide: number][] = [
    [96, 21, -21, 15], [150, 50, -82, 24], [118, 34, 34, 13], [70, 17, 70, 12], [30, 26, -100, 17], [-60, 34, -90, 20], [-110, 24, 30, 18], [20, 40, 130, 24], [210, 30, 40, 30], [190, 62, -10, 14],
  ];
  for (const [x, y, z, wide] of all) {
    const [N, RINGS] = [22, 7];
    const ring = (k: number): Vec[] =>
      Array.from({ length: N }, (_, i) => {
        const down = Math.max(0, k - 1) / (RINGS - 1);
        const a = (i / N) * 2 * Math.PI;
        const r = wide * (k === 0 ? 0.97 : (1 - down) ** 0.75) * between(0.76, 1.1, shaken(x, z, i, k < 2 ? 0 : k)) + 0.2;
        return [x + Math.cos(a) * r * 1.3, y - (k === 0 ? 0 : 0.08 * wide + down ** 1.25 * wide * between(0.85, 1.35, shaken(x, i % 7, 5))), z + Math.sin(a) * r];
      });
    let upper = ring(0);
    for (let i = 0; i < N; i++) to.add([x, y, z], upper[(i + 1) % N]!, upper[i]!);
    for (let k = 1; k <= RINGS; k++) {
      const lower = ring(k);
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        to.add(upper[i]!, upper[j]!, lower[j]!);
        to.add(upper[i]!, lower[j]!, lower[i]!);
      }
      upper = lower;
    }
  }
  return to.geometry();
}

/** Cold mist that creeps over the sill, in thin layers one above the other. `z` is out from the door, on either side of it the same mist. */
export function mist(time: THREE.IUniform<number>, side: 1 | -1, colour: THREE.ColorRepresentation): THREE.InstancedMesh {
  const LAYERS = 9;
  const [wide, long] = [5, 4.6];
  const geometry = new THREE.PlaneGeometry(wide, long).rotateX(-Math.PI / 2).translate(0, 0, long / 2);
  const material = new THREE.ShaderMaterial({
    uniforms: { time, colour: { value: new THREE.Color(colour) } },
    transparent: true,
    depthWrite: false,
    clipping: true,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
#include <clipping_planes_pars_vertex>
varying vec3 at;
void main() {
  at = (instanceMatrix * vec4(position, 1.0)).xyz;
  vec4 mvPosition = modelViewMatrix * vec4(at, 1.0);
  #include <clipping_planes_vertex>
  gl_Position = projectionMatrix * mvPosition;
}`,
    fragmentShader: /* glsl */ `
#include <clipping_planes_pars_fragment>
uniform float time;
uniform vec3 colour;
varying vec3 at;
${NOISE}
void main() {
  #include <clipping_planes_fragment>
  // Told as the inner side would tell it, so that both sides show the same mist at the sill. It drifts outwards.
  vec3 p = vec3(at.x * ${side}.0, at.y, at.z * ${side}.0);
  float wisps = fbm(vec3(p.x * 1.1, p.y * 2.5 + time * 0.05, p.z * 0.9 + time * 0.22) + 1.3 * noise(p * 0.8 + time * 0.07));
  float spread = ${(OPENING.width / 2).toFixed(2)} * 0.95 + at.z * 0.45;
  float inside = smoothstep(spread, spread * 0.35, abs(at.x)) * smoothstep(${long.toFixed(1)}, 0.3, at.z);
  float high = at.y / (0.34 - 0.05 * at.z);
  float much = smoothstep(0.30 + 0.38 * high, 0.85, wisps) * inside;
  gl_FragColor = vec4(colour, much * 0.20);
}`,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, LAYERS);
  for (let i = 0; i < LAYERS; i++) mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, 0.012 + 0.33 * (i / LAYERS) ** 1.3, 0));
  return mesh;
}

/** Motes that hang in the air and catch the light. */
export function motes(time: THREE.IUniform<number>, from: Vec, to: Vec, count: number, colour: THREE.ColorRepresentation): THREE.Points {
  const points = new Float32Array(count * 3);
  for (let i = 0; i < count * 3; i++) points[i] = between(from[i % 3]!, to[i % 3]!, shaken(i, 71));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
  const material = new THREE.PointsMaterial({ color: colour, size: 0.018, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float time; varying float shine;')
      .replace('#include <begin_vertex>', 'vec3 transformed = position + 0.35 * sin(time * vec3(0.23, 0.31, 0.19) + position.yzx * 5.0); shine = pow(0.5 + 0.5 * sin(time * 1.3 + position.x * 40.0), 3.0);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float shine;')
      .replace('#include <map_particle_fragment>', 'diffuseColor.a *= shine * smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));');
  };
  return new THREE.Points(geometry, material);
}

/** The surface of the water in a pool, a hand's breadth below its edge. */
export const water = (pool: Box): THREE.BufferGeometry => {
  const top = new Triangles();
  const { min: a, max: b } = box('pool', [pool.min[0], 0, pool.min[2]], [pool.max[0], -0.07, pool.max[2]]);
  top.add([a[0], b[1], b[2]], [b[0], b[1], b[2]], [b[0], b[1], a[2]]);
  top.add([a[0], b[1], b[2]], [b[0], b[1], a[2]], [a[0], b[1], a[2]]);
  return top.geometry();
};
