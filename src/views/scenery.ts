import * as THREE from 'three';
import { OPENING } from '../sim/door';
import type { Box, Vec } from '../sim/world';
import { box } from '../sim/world';
import { NOISE } from './air';
import type { Warp } from './boxes';
import { Triangles } from './boxes';

// What only the picture has: nobody can get there or bump into it.

/** From 0 to 1, by any numbers, the same every time. */
export function shaken(...by: number[]): number {
  let sum = 0;
  for (const n of by) sum = Math.imul(sum ^ Math.round(n * 1000), 0x5bd1e995) ^ (sum >>> 13);
  sum = Math.imul(sum ^ (sum >>> 15), 0x2c1b3c6d);
  return ((sum ^ (sum >>> 14)) >>> 0) / 2 ** 32;
}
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

/** Leaves all over a few round heaps that fill the box, and over the soil of the planter below it. */
export function foliage(boxes: readonly Box[]): THREE.BufferGeometry {
  const to = new Triangles();
  const leaf = (at: THREE.Vector3, out: THREE.Vector3, seed: number, size: number): void => {
    const lean = new THREE.Vector3(shaken(seed, 1) - 0.5, shaken(seed, 2) - 0.5, shaken(seed, 3) - 0.5).multiplyScalar(1.5).add(out).normalize();
    const u = new THREE.Vector3(shaken(seed, 4) - 0.5, shaken(seed, 5) - 0.5, shaken(seed, 6) - 0.5).cross(lean).setLength(size);
    const v = lean.clone().cross(u).multiplyScalar(0.62);
    const corner = (a: number, b: number): Vec => at.clone().addScaledVector(u, a).addScaledVector(v, b).toArray();
    const n = out.toArray();
    // A pointed leaf.
    to.add(corner(-1, 0), corner(0, -0.8), corner(1, 0), n);
    to.add(corner(-1, 0), corner(1, 0), corner(0, 0.8), n);
  };
  for (const { min, max } of boxes) {
    const mid = new THREE.Vector3().addVectors(new THREE.Vector3(...min), new THREE.Vector3(...max)).multiplyScalar(0.5);
    const half = new THREE.Vector3(...max).sub(mid);
    for (let heap = 0; heap < 6; heap++) {
      const turn = heap * 1.2566 + shaken(mid.x, mid.z, heap) * 0.8;
      const r = heap === 5 ? 1 : between(0.62, 0.78, shaken(mid.x, mid.z, heap, 1));
      const c = heap === 5 ? mid.clone().setY(mid.y + half.y * 0.3) : mid.clone().add(new THREE.Vector3(Math.cos(turn) * half.x * 0.52, between(-0.45, 0.25, shaken(mid.x, mid.z, heap, 2)) * half.y, Math.sin(turn) * half.z * 0.52));
      const COUNT = heap === 5 ? 420 : 300;
      for (let i = 0; i < COUNT; i++) {
        const y = 1 - (2 * (i + 0.5)) / COUNT;
        const round = i * 2.39996;
        const out = new THREE.Vector3(Math.cos(round) * Math.sqrt(1 - y * y), y, Math.sin(round) * Math.sqrt(1 - y * y));
        const seed = Math.round(mid.x * 7 + mid.z * 131) * 4000 + heap * 500 + i;
        const at = c.clone().addScaledVector(out, r * between(0.8, 1.04, shaken(seed, 7)));
        at.set(...(at.toArray().map((n, k) => Math.min(max[k]!, Math.max(min[k]!, n))) as [number, number, number]));
        leaf(at, out, seed, 0.17);
      }
    }
    for (let i = 0; i < 260; i++) {
      const seed = i + Math.round(mid.x * 11 + mid.z * 17) * 1000;
      const at = new THREE.Vector3(mid.x + (shaken(seed, 8) - 0.5) * 1.6, 0.6 + 0.16 * shaken(seed, 9), mid.z + (shaken(seed, 10) - 0.5) * 1.6);
      leaf(at, new THREE.Vector3(at.x - mid.x, 1.2, at.z - mid.z).normalize(), seed, 0.12);
    }
  }
  return to.geometry();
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
