import { inside } from '../sim/home';
import { MOST } from '../sim/things';
import type { Vec, World } from '../sim/world';

const { from: [x0, y0, z0], to: [x1, y1, z1], pane: high } = inside;
/** Where the lamp that hangs over the table and the line of light on the wall across from the shelf are at first: the middle of each, with half of its length. */
export const PENDANT: Vec = [58, y0 + 2.4, 38.4];
export const NEON: { at: Vec; half: number } = { at: [57.9, y0 + 2.5, z1 - 0.06], half: 1.2 };
/** How many of each give light, and from where, told from where it hangs or stands. The others only glow. */
export const [LAMPS, LINES] = [6, 3];
export const lampOf: Record<string, { up: number; size: number }> = { pendant: { up: -1.6, size: 0.5 }, 'floor lamp': { up: 1.44, size: 0.35 } };
export const LINE_OUT = 0.06;
const vec = (...n: number[]): string => `vec${n.length}(${n.map((c) => c.toFixed(3)).join()})`;

/**
 * Light in the room that comes neither straight from the sun nor straight from the sky, which knows of no walls: from the
 * window, from where the sun lies on the floor, and a little from everywhere. It darkens in the corners and round the feet
 * of things. `lie` is what stands about, the first `many` of them, seen from above: its middle and half of its size, and
 * `foot` how high up it does. `shades` are the lamps, each with how large its light is, and `lines` the lines of light,
 * each with its yaw. What isn't there has no size and is far below.
 */
const ROOM = /* glsl */ `
#define THINGS ${MOST}
uniform vec4 lie[THINGS], shades[${LAMPS}], lines[${LINES}];
uniform float foot[THINGS];
uniform int many;
// How much of all that a place sees is the flat thing with these corners. After Lambert, with a guess for what is behind the place.
vec3 edge(vec3 a, vec3 b) {
  float c = clamp(dot(a, b), -0.9999, 0.9999);
  return cross(a, b) * acos(c) / sqrt(1.0 - c * c);
}
float sees(vec3 p, vec3 n, vec3 a, vec3 b, vec3 c, vec3 d) {
  a = normalize(a - p); b = normalize(b - p); c = normalize(c - p); d = normalize(d - p);
  vec3 f = (edge(a, b) + edge(b, c) + edge(c, d) + edge(d, a)) / 6.2832;
  float whole = length(f);
  return max(0.0, (whole * whole + dot(f, n)) / (whole + 1.0));
}
float corner(float far, float across) { return 1.0 - 0.34 * exp(-max(0.0, far) / 0.45) * (1.0 - abs(across)); }
// What comes from the lamps and from the lines of light on the wall, which are pink at one end and blue at the other.
float glow(vec3 off, vec3 n, float size) { float far = dot(off, off); return (0.3 + 0.7 * max(0.0, dot(off, n) / sqrt(far))) * size / (size + far); }
vec3 lamps(vec3 p, vec3 n) {
  vec3 all = vec3(0.0);
  for (int i = 0; i < ${LAMPS}; i++) if (shades[i].w > 0.0) all += vec3(1.0, 0.66, 0.36) * 0.9 * glow(shades[i].xyz - p, n, shades[i].w);
  for (int i = 0; i < ${LINES}; i++) {
    if (lines[i].y < 0.0) continue;
    vec3 along = vec3(-cos(lines[i].w), 0.0, sin(lines[i].w));
    float x = clamp(dot(p - lines[i].xyz, along), ${(-NEON.half).toFixed(2)}, ${NEON.half.toFixed(2)});
    vec3 pink = mix(vec3(0.10, 0.75, 1.0), vec3(1.0, 0.16, 0.75), 0.5 + 0.5 * x / ${NEON.half.toFixed(2)});
    all += pink * 1.3 * glow(lines[i].xyz + along * x - p, n, 0.06);
  }
  return all;
}
float within(vec3 p) { return step(${x0.toFixed(2)}, p.x) * step(p.x, ${(x1 + 1).toFixed(2)}) * step(${(y0 - 0.05).toFixed(2)}, p.y) * step(p.y, ${(y1 + 0.05).toFixed(2)}) * step(${(z0 - 0.05).toFixed(2)}, p.z) * step(p.z, ${(z1 + 0.05).toFixed(2)}); }
float shut(vec3 p, vec3 n) {
  float open = corner(p.y - ${y0.toFixed(2)}, n.y) * corner(${y1.toFixed(2)} - p.y, n.y) * corner(p.z - ${z0.toFixed(2)}, n.z) * corner(${z1.toFixed(2)} - p.z, n.z) * corner(${x1.toFixed(2)} - p.x, n.x);
  for (int i = 0; i < many; i++) {
    vec2 off = abs(p.xz - lie[i].xy) - lie[i].zw;
    float far = length(max(off, 0.0)) + min(max(off.x, off.y), 0.0) * 0.5;
    float up = p.y - foot[i];
    if (up < 0.03) open *= 1.0 - 0.55 * smoothstep(0.16, -0.10, far) * smoothstep(-0.30, 0.0, up) * max(0.0, n.y);
  }
  return open;
}`;

/** Once all the light is there. */
const LIT = /* glsl */ `
if (within(vPlace) > 0.5) {
  vec3 n = inverseTransformDirection(normal, viewMatrix), view = inverseTransformDirection(geometryViewDir, viewMatrix);
  vec3 p = vPlace + n * 0.02;
  float window = sees(p, n, ${vec(x0, y0, z0)}, ${vec(x0, high, z0)}, ${vec(x0, high, z1)}, ${vec(x0, y0, z1)});
  float ground = n.y > 0.9 && p.y < ${(y0 + 0.1).toFixed(2)} ? 0.0 : sees(p, n, ${vec(x0, y0, z0 + 1.5)}, ${vec(x0, y0, z1 - 1)}, ${vec(x0 + 5, y0, z1 - 4)}, ${vec(x0 + 5, y0, z0 + 1)});
  float open = shut(vPlace, n);
  vec3 light = vec3(1.02, 1.05, 1.08) * window * 1.6 + vec3(1.2, 0.8, 0.5) * ground + vec3(0.62, 0.565, 0.50) + lamps(p, n);
  // Eyes get used to it: right by the window it is hardly brighter than further in.
  light = 0.85 * (1.0 - exp(-light / 0.85)) * open;
  reflectedLight.indirectDiffuse = light * diffuseColor.rgb * (1.0 - metalnessFactor);
  // What shines shows the sky only where it would see it through the window.
  vec3 away = reflect(-view, n);
  float t = (${x0.toFixed(2)} - p.x) / min(away.x, -0.001);
  vec3 past = p + away * t;
  float soft = 0.15 + roughnessFactor * t * 0.6;
  float through = step(away.x, 0.0) * smoothstep(-soft, soft, past.y - ${y0.toFixed(2)}) * smoothstep(-soft, soft, ${high.toFixed(2)} - past.y) * smoothstep(-soft, soft, past.z - ${z0.toFixed(2)}) * smoothstep(-soft, soft, ${z1.toFixed(2)} - past.z);
  reflectedLight.indirectSpecular = mix(light * mix(vec3(0.05), diffuseColor.rgb, metalnessFactor), reflectedLight.indirectSpecular, through) * open;
}`;

/** For the shaders of one world: what they have to know, and what they do with it. */
export const room = ({ name }: World): [string, string] => (name === 'home' ? [ROOM, LIT] : ['', '']);
