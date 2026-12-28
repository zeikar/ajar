import * as THREE from 'three';
import { SIGHT } from '../sim/neon';
import type { World } from '../sim/world';

type Name = World['name'];

interface Light {
  towards: THREE.Vector3;
  colour: THREE.Color;
  strength: number;
}

// Low, from behind your left shoulder as you face the door, so that it also falls in through the opening.
const sun: Light = { towards: new THREE.Vector3(-0.78, 0.56, 0.6).normalize(), colour: new THREE.Color(1, 0.76, 0.5), strength: 3.6 };

/**
 * The sun of the plaza, the moon of the low world and the bright tower of the neon one, and which way they are. `through`
 * is what is left of it in the other world, whose eyes are used to more or less light. `out` is what falls out of the
 * door where that light doesn't get as far.
 */
export const LIGHTS: Record<Name, Light & { through: number; out?: Light }> = {
  plaza: { ...sun, through: 1 },
  // The sun ends in the middle of the room. The rest of the way it is only bright in there.
  home: { ...sun, through: 1, out: { towards: new THREE.Vector3(-1, 0.42, -0.25).normalize(), colour: new THREE.Color(1, 0.66, 0.32), strength: 0.9 } },
  // Ahead and a little to the left of whoever steps out of the door.
  low: { towards: new THREE.Vector3(1, 0.32, -0.27).normalize(), colour: new THREE.Color(0.5, 0.68, 1), strength: 3, through: 0.4 },
  // Straight ahead, where the road leads.
  neon: { towards: new THREE.Vector3(1, 0.27, 0).normalize(), colour: new THREE.Color(1, 0.1, 0.5), strength: 1.6, through: 4 },
};

const glsl = (v: THREE.Vector3): string => `vec3(${v.toArray().map((n) => n.toFixed(5)).join(', ')})`;

export const NOISE = /* glsl */ `
float hash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float fbm(vec3 p) {
  float sum = 0.0, much = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += much * noise(p);
    p = p * 2.03 + 17.1;
    much *= 0.5;
  }
  return sum / 0.9375;
}`;

/**
 * What far away things fade into. `air` is its colour in a direction, and the sky has the same one at the horizon, so
 * that nothing shows where the one ends and the other begins. It is thicker further down. `gone` is from where on only
 * its colour is left.
 */
interface Fade {
  colour: string;
  everywhere: number;
  below: number;
  level: number;
  rise: number;
  gone?: number;
}
const morning: Fade = {
  colour: `mix(vec3(0.42, 0.58, 0.80), vec3(1.05, 0.70, 0.44), pow(max(0.0, dot(flat_, normalize(${glsl(LIGHTS.plaza.towards)} * vec3(1, 0, 1)))), 3.0))`,
  everywhere: 0.0016,
  below: 0.012,
  level: -22,
  rise: 16,
};
const fades: Record<Name, Fade> = {
  plaza: morning,
  home: morning,
  low: {
    colour: `mix(vec3(0.030, 0.055, 0.130), vec3(0.110, 0.165, 0.310), pow(max(0.0, 0.5 + 0.5 * dot(flat_, normalize(${glsl(LIGHTS.low.towards)} * vec3(1, 0, 1)))), 3.0))`,
    everywhere: 0.0035,
    below: 0.05,
    level: -6.5,
    rise: 1.6,
  },
  // The glow of the streets, brighter the further down you look.
  neon: {
    colour: 'mix(vec3(0.075, 0.018, 0.155), vec3(0.62, 0.045, 0.40), smoothstep(0.10, -0.45, dir.y))',
    everywhere: 0.0021,
    below: 0.05,
    level: -27,
    rise: 7,
    gone: SIGHT,
  },
};

const number = (n: number): string => n.toFixed(5);

export function air(of: Name): string {
  const { colour, everywhere, below, level, rise, gone } = fades[of];
  return /* glsl */ `
vec3 air(vec3 dir) {
  vec3 flat_ = normalize(vec3(dir.x, 0.0, dir.z) + 1e-5);
  return ${colour};
}
vec3 faded(vec3 colour, vec3 point) {
  vec3 way = point - cameraPosition;
  float far = length(way);
  float a = (cameraPosition.y - ${number(level)}) / ${number(rise)};
  float b = (point.y - ${number(level)}) / ${number(rise)};
  float thick = abs(b - a) < 0.001 ? exp(-a) : (exp(-a) - exp(-b)) / (b - a);
  float left = exp(-far * (${number(everywhere)} + ${number(below)} * thick))${gone ? ` * (1.0 - smoothstep(${number(gone * 0.5)}, ${number(gone)}, far))` : ''};
  return mix(air(way / far), colour, left);
}`;
}

const clouds = /* glsl */ `
float heap(vec2 p) {
  vec3 q = vec3(p, time * 0.006);
  float big = noise(q * 0.55 + 4.0);
  return fbm(q * 1.25) * 0.75 + big * 0.45 - 0.62;
}
vec3 sky(vec3 dir) {
  float up = max(dir.y, 0.0);
  vec3 colour = mix(air(dir), vec3(0.055, 0.20, 0.58), 1.0 - exp(-up * 3.4));
  float toSun = max(0.0, dot(dir, SUN));
  colour += vec3(1.0, 0.62, 0.30) * (0.45 * pow(toSun, 12.0) + 0.9 * pow(toSun, 160.0));
  if (dir.y > 0.0) {
    // Clouds are heaps on a ceiling. How much thinner they get towards the sun says how bright they are.
    vec2 p = dir.xz / (dir.y + 0.16) * 1.35;
    vec2 on = normalize(SUN.xz) * 0.20;
    float here = heap(p);
    float cover = smoothstep(0.0, 0.16, here);
    float shade = smoothstep(-0.20, 0.30, here - heap(p + on) + 0.06);
    vec3 cloud = mix(vec3(0.42, 0.47, 0.64), vec3(1.15, 0.92, 0.72), shade);
    cloud += vec3(1.2, 0.75, 0.4) * pow(toSun, 8.0) * (1.0 - cover * 0.6);
    colour = mix(colour, cloud, cover * 0.94 * smoothstep(0.0, 0.12, dir.y));
  }
  colour += disc * vec3(40.0, 30.0, 20.0) * smoothstep(0.99955, 0.9998, toSun);
  return colour;
}`;

const skies: Record<Name, string> = {
  plaza: clouds,
  home: clouds,
  low: /* glsl */ `
vec3 sky(vec3 dir) {
  float up = max(dir.y, 0.0);
  vec3 colour = mix(air(dir), vec3(0.006, 0.012, 0.045), 1.0 - exp(-up * 3.2));
  // A band of far stars.
  float band = exp(-pow(dot(dir, normalize(vec3(0.35, 0.55, 0.75))) * 3.2, 2.0));
  float dust = fbm(dir * 5.0 + 3.0);
  colour += band * dust * dust * vec3(0.10, 0.12, 0.24) * smoothstep(0.0, 0.3, dir.y);
  float to = dot(dir, SUN);
  colour += vec3(0.16, 0.25, 0.48) * (0.55 * pow(max(0.0, to), 24.0) + 0.7 * pow(max(0.0, to), 300.0));
  // The moon, as a ball lit from the side.
  vec3 right = normalize(cross(vec3(0, 1, 0), SUN)), over = cross(SUN, right);
  vec2 q = vec2(dot(dir, right), dot(dir, over)) / 0.12;
  float far = length(q);
  if (to > 0.0 && far < 1.02) {
    vec3 n = vec3(q, sqrt(max(0.0, 1.0 - far * far)));
    float seas = smoothstep(0.42, 0.62, fbm(n * 2.1 + 7.0));
    float bright = 1.0 - 0.42 * seas - 0.22 * fbm(n * 9.0);
    for (int i = 0; i < 2; i++) {
      // Craters: in each cell of a grid a pit with a lighter rim.
      vec3 g = n * (3.5 + 4.5 * float(i)), cell = floor(g);
      float d = length(fract(g) - 0.5 - 0.25 * (vec3(hash(cell), hash(cell + 3.1), hash(cell + 7.7)) - 0.5));
      float size = 0.16 + 0.2 * hash(cell + 1.7);
      bright += 0.16 * (smoothstep(size + 0.07, size, d) - 1.7 * smoothstep(size, size - 0.09, d)) * step(0.45, hash(cell + 5.3));
    }
    float lit = 0.12 + 0.95 * smoothstep(-0.25, 0.75, dot(n, normalize(vec3(-0.45, 0.35, 0.8))));
    vec3 moon = vec3(1.25, 1.42, 1.75) * bright * lit;
    colour = mix(colour, moon, smoothstep(1.0, 0.985, far));
  }
  return colour;
}`,
  neon: /* glsl */ `
vec3 sky(vec3 dir) {
  float up = max(dir.y, 0.0);
  vec3 colour = mix(air(dir), vec3(0.008, 0.007, 0.040), 1.0 - exp(-up * 3.6));
  // Thin clouds, lit from below.
  vec2 p = dir.xz / (up + 0.22);
  float cloud = smoothstep(0.42, 0.85, fbm(vec3(p.x * 0.7, p.y * 1.9, time * 0.01)));
  colour += cloud * vec3(0.16, 0.020, 0.13) * smoothstep(0.02, 0.2, dir.y) * exp(-up * 2.0);
  // What the tower of light does to the air round it.
  float to = max(0.0, dot(dir, SUN));
  colour += vec3(0.60, 0.10, 0.42) * (0.35 * pow(to, 14.0) + 0.7 * pow(to, 160.0));
  return colour;
}`,
};

/** The sky, as a ball that goes where the eye goes. Drawn behind everything else, and after it, so that only what is seen of it costs anything. */
export function skyBall(of: Name, time: THREE.IUniform<number>): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const material = new THREE.ShaderMaterial({
    uniforms: { time, disc: { value: 1 } },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
varying vec3 way;
void main() {
  way = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform float time, disc;
varying vec3 way;
#define SUN ${glsl(LIGHTS[of].towards)}
${NOISE}
${air(of)}
${skies[of]}
void main() {
  gl_FragColor = vec4(sky(normalize(way)), 1.0);
}`,
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 16), material);
  ball.renderOrder = 1;
  return ball;
}

/** `much` is how many of them the lights of a city leave. */
export function stars(much = 1): THREE.Points {
  const COUNT = Math.round(1400 * much);
  const points = new Float32Array(COUNT * 3);
  const colours = new Float32Array(COUNT * 3);
  const shaken = (i: number, k: number): number => ((Math.sin((i + 1) * k) * 43758.5453) % 1 + 1) % 1;
  for (let i = 0; i < COUNT; i++) {
    // Even round the sky, then shaken, the same every time.
    const y = Math.min(1, 1 - (i + 0.5) / COUNT + (shaken(i, 12.9898) - 0.5) * 0.12);
    const round = i * 2.39996 + shaken(i, 78.233) * 0.8;
    const flat = Math.sqrt(Math.max(0, 1 - y * y));
    new THREE.Vector3(Math.cos(round) * flat, y, Math.sin(round) * flat).setLength(780).toArray(points, i * 3);
    // None in front of the moon, few bright, none at the horizon.
    const hidden = new THREE.Vector3(...points.slice(i * 3, i * 3 + 3)).normalize().dot(LIGHTS.low.towards) > 0.985;
    const bright = hidden ? 0 : (0.07 + 2.4 * shaken(i, 37.719) ** 10) * Math.min(1, Math.max(0, y * 6));
    new THREE.Color(0.8, 0.9, 1).lerp(new THREE.Color(1, 0.85, 0.7), shaken(i, 4.7)).multiplyScalar(bright).toArray(colours, i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const material = new THREE.PointsMaterial({ vertexColors: true, size: 2, sizeAttenuation: false, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
  return new THREE.Points(geometry, material);
}
