import * as THREE from 'three';
import { FRAME } from '../sim/door';
import type { Stuff, World } from '../sim/world';
import { air, NOISE } from './air';
import type { Urban } from './masonry';
import { extras, urban } from './masonry';
import { finished } from './finishes';
import { room } from './room';

/** Everything there is a look for: what the simulation's boxes are made of, and what only the picture has. */
export type Look = Stuff | Urban | 'water' | Homely | Worn;
/** What people consist of. The colours are those of the shape, which says for every corner what it is part of and how much shade there is. */
type Worn = 'cloth' | 'leather' | 'flesh' | 'sail';
/** What things at home consist of, with the colour of their shape as well. That of `timber` is the way the grain runs, as long as it is light, and that of `leaf` how light it is and where on the leaf, across and along. */
type Homely = 'fabric' | 'knit' | 'timber' | 'paper' | 'leaf' | 'clay';
const homely = (look: Look): look is Homely => ['fabric', 'knit', 'timber', 'paper', 'leaf', 'clay'].includes(look);
const worn = (look: Look): look is Worn => look === 'cloth' || look === 'leather' || look === 'flesh' || look === 'sail';

/** What the shaders of one world share. */
export interface Setting {
  time: THREE.IUniform<number>;
  /** What the polished floor and the water mirror, and the size of the whole picture in pixels. */
  mirror: THREE.IUniform<THREE.Texture | null>;
  size: THREE.IUniform<THREE.Vector2>;
  /** How high up it was mirrored, and how much of it shows, up to 1. What is polished at another height shows only the sky. */
  level: THREE.IUniform<number>;
  polish: THREE.IUniform<number>;
  /** For each door, the light that comes in from the world behind it, see `beam`. */
  toDoor: THREE.IUniform<THREE.Matrix4[]>;
  beamFrom: THREE.IUniform<THREE.Vector3[]>;
  beamWay: THREE.IUniform<THREE.Vector3[]>;
  beamColour: THREE.IUniform<THREE.Color[]>;
  /** The leaf from above, as the doorway sees it: its hinge, and from there to its edge. */
  leaf: THREE.IUniform<THREE.Vector4[]>;
  opening: THREE.IUniform<THREE.Vector2>;
  /** What stands about in the room, see `room`. */
  lie: THREE.IUniform<THREE.Vector4[]>;
  foot: THREE.IUniform<number[]>;
  many: THREE.IUniform<number>;
  shades: THREE.IUniform<THREE.Vector4[]>;
  lines: THREE.IUniform<THREE.Vector4[]>;
  /** What its floor and its walls are done in, see `finishes`. */
  done: THREE.IUniform<number[]>;
}

/**
 * Light from the world behind the door. A shadow map of the one world can't tell what stands in the other, so this goes
 * by the hole and the leaf alone: whatever sees the light of the other world through the opening, past the leaf, is lit.
 * People cast no shadow in it, which hardly shows.
 */
const BEAM = /* glsl */ `
uniform mat4 toDoor[DOORS];
uniform vec3 beamFrom[DOORS], beamWay[DOORS], beamColour[DOORS];
uniform vec4 leaf[DOORS];
uniform vec2 opening;
float beam(int i, vec3 point) {
  vec3 p = (toDoor[i] * vec4(point, 1.0)).xyz, way = beamWay[i];
  // From there on hardly any of it is left above the ground.
  if (p.z <= 0.0 || p.z > 11.0) return 0.0;
  float t = p.z / -way.z;
  vec2 q = p.xy + way.xy * t;
  float soft = 0.006 + 0.012 * t;
  float through = smoothstep(-soft, soft, opening.x * 0.5 - abs(q.x)) * smoothstep(-soft, soft, opening.y - q.y) * step(-0.05, q.y);
  // The frame stands out into the world, and has to be passed as well.
  vec2 r = p.xy + way.xy * max(0.0, p.z - ${FRAME.depth}) / -way.z;
  through *= smoothstep(-soft, soft, opening.x * 0.5 - abs(r.x)) * smoothstep(-soft, soft, opening.y - r.y);
  // Where the way to the light, seen from above, meets the leaf.
  vec2 d = way.xz, e = leaf[i].zw, h = leaf[i].xy - p.xz;
  float across = d.x * e.y - d.y * e.x;
  float along = (h.x * e.y - h.y * e.x) / across;
  float on = (h.x * d.y - h.y * d.x) / across;
  float soften = (0.004 + 0.012 * max(0.0, along)) / length(e);
  float high = p.y + way.y * along;
  // At the hinge it meets the frame, and nothing gets through between the two.
  float blocked = step(0.09, along) * smoothstep(-3.0 * soften, -soften, on) * smoothstep(-soften, soften, 1.0 - on) * step(high, opening.y);
  return through * (1.0 - blocked);
}`;

const SKIN = /* glsl */ `
struct Skin { vec3 colour; float rough; float metal; vec3 bump; vec3 glow; };
/** How much of a pixel lies on lines that far apart and that wide, also where they are thinner than one. */
float line(float x, float every, float wide) {
  float off = abs(fract(x / every + 0.5) - 0.5) * every;
  float pixel = fwidth(x) + 1e-5;
  return clamp((wide * 0.5 - off) / pixel + 0.5, 0.0, 1.0) * min(1.0, wide / pixel) * smoothstep(every * 0.7, every * 0.2, pixel);
}
float veins(vec3 p) {
  float bent = fbm(p * 0.7) * 2.2;
  return pow(1.0 - abs(2.0 * noise(p * vec3(0.55, 0.8, 0.55) + bent) - 1.0), 14.0);
}`;

/** `p` is the place, `n` the way the side faces. */
const skins: Record<Look, string> = {
  paving: /* glsl */ `
  float joint = max(line(p.x - 1.0, 2.0, 0.018), line(p.z - 1.0, 2.0, 0.018));
  float tile = hash(vec3(floor((p.xz - 1.0) / 2.0), 3.0));
  vec3 q = p + tile * 40.0;
  s.colour = vec3(0.62, 0.52, 0.43) * (0.90 + 0.14 * tile) * (0.94 + 0.10 * fbm(q * 1.5)) - veins(q) * vec3(0.10, 0.11, 0.12);
  s.colour = mix(s.colour, vec3(0.30, 0.22, 0.15), joint * 0.75);
  s.rough = 0.30 + 0.25 * fbm(q * 2.0) + joint * 0.4;`,
  marble: /* glsl */ `
  float along = abs(n.x) > 0.5 ? p.z : p.x;
  float joint = n.y > 0.5 ? 0.0 : max(line(p.y, 1.0, 0.012), 0.0);
  s.colour = vec3(0.74, 0.65, 0.56) * (0.93 + 0.12 * fbm(p * 1.3)) - veins(p * 1.3 + 9.0) * 0.12;
  s.colour *= (1.0 - 0.45 * joint) * mix(0.72, 1.0, smoothstep(0.0, 0.35, abs(p.y)));
  s.rough = 0.42 + 0.2 * fbm(p * 3.0);`,
  gold: /* glsl */ `
  s.colour = vec3(1.0, 0.56, 0.20);
  s.metal = 1.0;
  s.rough = 0.30 + 0.06 * noise(p * vec3(40.0, 3.0, 40.0));`,
  light: /* glsl */ `
  s.colour = vec3(0.9);
  s.rough = 0.3;
  // As the light is that falls out of the door it leads to.
  s.glow = (p.x < 0.0 ? vec3(0.16, 0.42, 1.0) : p.x < 3.9 ? vec3(1.0, 0.07, 0.46) : vec3(1.0, 0.50, 0.14)) * (2.0 + 0.7 * sin(p.z * 0.9 + time * 1.6));`,
  pool: /* glsl */ `
  float joint = max(line(p.x, 0.25, 0.012), line(p.z, 0.25, 0.012));
  s.colour = mix(vec3(0.10, 0.42, 0.46), vec3(0.16, 0.56, 0.58), hash(floor(p / 0.25))) * (1.0 - 0.4 * joint);
  vec3 q = vec3(p.xz * 2.2, time * 0.35);
  float net = pow(1.0 - abs(noise(q) - noise(q + 9.0)), 12.0);
  s.glow = vec3(0.55, 0.62, 0.45) * net * 0.55;
  s.rough = 0.6;`,
  bark: /* glsl */ `
  s.colour = mix(vec3(0.12, 0.07, 0.04), vec3(0.36, 0.23, 0.14), fbm(p * vec3(14.0, 2.5, 14.0)));
  s.rough = 0.9;`,
  leaves: /* glsl */ `
  s.colour = vec3(0.15, 0.32, 0.035) * (0.7 + 0.6 * fbm(p * 1.4));
  s.rough = 0.65;`,
  // The leaf is told from its hinge: x along it, y up. A gold line runs round it.
  door: /* glsl */ `
  vec2 in_ = min(p.xy, opening - p.xy) - 0.13;
  float edge = min(in_.x, in_.y);
  float pixel = fwidth(edge) + 1e-5;
  float trim = clamp((0.011 - abs(edge)) / pixel + 0.5, 0.0, 1.0) * step(0.5, abs(n.z));
  trim = max(trim, 1.0 - step(0.5, abs(n.z)));
  s.colour = mix(PAINT * (0.93 + 0.12 * fbm(p * vec3(3.0, 9.0, 3.0))), vec3(1.0, 0.56, 0.20), trim);
  s.metal = trim;
  s.rough = mix(0.42, 0.26, trim);`,
  rock: 'rock(s, p, n, vec3(0.30, 0.34, 0.44));',
  ledge: 'rock(s, p, n, vec3(0.36, 0.32, 0.46));',
  cliff: 'rock(s, p, n, vec3(0.22, 0.26, 0.36));',
  ...urban,
  // Black and wet, in plates.
  glass: /* glsl */ `
  float joint = max(line(p.x, 2.0, 0.02), line(p.z, 2.0, 0.02));
  float wet = fbm(vec3(p.xz * 0.8, 1.0));
  s.colour = vec3(0.016, 0.013, 0.030) * (1.0 - 0.6 * joint);
  s.rough = 0.10 + 0.30 * smoothstep(0.35, 0.75, wet) + 0.3 * joint;`,
  neon: /* glsl */ `
  s.colour = vec3(0.02);
  s.rough = 0.4;
  s.glow = NEON * 3.2;`,
  // Bars of light that run across it.
  pad: /* glsl */ `
  s.colour = vec3(0.1);
  s.rough = 0.3;
  s.glow = vec3(1.0, 0.50, 0.86) * (1.5 + 1.0 * smoothstep(0.2, 1.0, sin((p.x + p.z) * 3.0 - time * 9.0)));`,
  // Towers at night: dark, with groups of lit windows. Far away those are thinner than a pixel, and their mean is left.
  tower: /* glsl */ `
  float along = abs(n.x) > 0.5 ? p.z : p.x;
  float side = step(abs(n.y), 0.5);
  float pixel = max(fwidth(along), fwidth(p.y));
  vec2 cell = vec2(along / 1.5, p.y / 2.2), group = floor(cell / 3.0);
  // Not on a whole metre, where the sides of towers like to be, or it would be two numbers at once.
  float face = floor(dot(p, abs(n)) + 0.237);
  float on = step(0.62, hash(vec3(group, face + 0.5)));
  vec2 in_ = abs(fract(cell) - 0.5) * vec2(1.5, 2.2);
  vec2 edge = clamp((vec2(0.52, 0.80) - in_) / pixel + 0.5, 0.0, 1.0);
  vec2 which = mod(floor(cell), 3.0);
  float window = mix(edge.x * edge.y * step(which.x, 1.5) * step(which.y, 1.5), 0.24, smoothstep(0.5, 1.8, pixel));
  float hue = hash(vec3(group, face + 9.5));
  vec3 lamp = hue < 0.55 ? vec3(1.0, 0.10, 0.55) : hue < 0.82 ? vec3(0.42, 0.14, 1.0) : vec3(1.0, 0.50, 0.14);
  float seam = line(along, 4.5, 0.05) * side;
  s.colour = vec3(0.050, 0.042, 0.085) * (0.8 + 0.4 * noise(p * 0.4)) * (1.0 - 0.5 * seam);
  s.rough = 0.5;
  s.glow = lamp * window * on * side * (0.7 + 0.9 * hash(vec3(group, face + 3.5)));
  // The streets shine up at them.
  s.glow += vec3(0.30, 0.012, 0.16) * exp(-max(0.0, p.y + 24.0) / 13.0) * side;`,
  wood: /* glsl */ `
  // Planks along x, each cut somewhere else.
  float row = floor(p.z / 0.16), shift = hash(vec3(row, 1.0, 2.0)) * 2.4;
  float plank = hash(vec3(row, floor((p.x + shift) / 2.4), 5.0));
  float joint = max(line(p.z, 0.16, 0.004), line(p.x + shift, 2.4, 0.004));
  float grain = fbm(vec3(p.x * 1.6 + plank * 30.0, p.y * 9.0, p.z * 26.0));
  s.colour = mix(vec3(0.30, 0.15, 0.065), vec3(0.50, 0.28, 0.13), 0.65 * grain + 0.35 * plank) * (1.0 - 0.6 * joint);
  s.rough = 0.34 + 0.25 * grain + 0.3 * joint;`,
  plaster: /* glsl */ `
  s.colour = vec3(0.80, 0.73, 0.65) * (0.97 + 0.05 * fbm(p * 2.0));
  s.rough = 0.9;`,
  pane: /* glsl */ `
  s.colour = vec3(0.35, 0.45, 0.45);
  s.rough = 0.04;`,
  // Never drawn as they are.
  block: '',
  thing: '',
  // Linen, close up.
  fabric: /* glsl */ `
  float pixel = length(fwidth(p));
  s.colour = vec3(0.95 + 0.10 * fbm(p * 4.0));
  s.colour *= 1.0 + 0.10 * (noise(p * vec3(170.0, 14.0, 170.0)) + noise(p * vec3(14.0, 170.0, 14.0)) - 1.0) * smoothstep(0.008, 0.002, pixel);
  s.colour *= 1.0 + 0.26 * (noise(p * vec3(620.0, 80.0, 620.0)) + noise(p * vec3(80.0, 620.0, 80.0)) - 1.0) * smoothstep(0.003, 0.0006, pixel);
  s.rough = 0.92;`,
  // Thick wool, in loops.
  knit: /* glsl */ `
  float e = 0.001, near = smoothstep(0.007, 0.0015, length(fwidth(p)));
  vec3 q = askew * p * 125.0;
  float h = noise(q);
  s.colour = vec3(0.92 + 0.14 * fbm(p * 3.0)) * (1.0 + 0.55 * (h - 0.5) * near) * (1.0 + 0.30 * (noise(askew * p * 48.0) - 0.5) * smoothstep(0.02, 0.005, length(fwidth(p))));
  s.bump = (vec3(noise(q + askew[0] * e * 125.0), noise(q + askew[1] * e * 125.0), noise(q + askew[2] * e * 125.0)) - h) / e * 0.004 * near;
  s.rough = 0.97;`,
  timber: /* glsl */ `
  float shade = length(vColor.rgb), pixel = length(fwidth(p));
  vec3 way = vColor.rgb / shade;
  float along = dot(p, way);
  vec3 q = (p - way * along) * 58.0 + way * along * 2.6 + shade * 50.0;
  // Where it is cut across there is less to see.
  float grain = mix(fbm(q), 0.4, 0.65 * abs(dot(n, way)));
  // Pores, much finer than the grain.
  float pores = noise(q * vec3(7.0) - way * along * 9.0);
  s.colour = mix(vec3(0.22, 0.103, 0.041), vec3(0.41, 0.215, 0.092), smoothstep(0.15, 0.85, grain)) * shade;
  s.colour *= 1.0 - 0.22 * smoothstep(0.55, 0.85, pores) * smoothstep(0.004, 0.001, pixel);
  s.rough = 0.42 + 0.2 * grain;`,
  // The sides of a lantern and of a pile of pages. Whatever its colour has above 1 shines.
  paper: /* glsl */ `
  s.colour = min(vec3(1.0), 1.0 / vColor.rgb) * (0.96 + 0.08 * noise(p * vec3(90.0, 900.0, 90.0))) * (1.0 - 0.25 * line(p.y, 0.003, 0.0008) * step(abs(n.y), 0.5));
  s.glow = max(vec3(0.0), vColor.rgb - 1.0) * (0.92 + 0.16 * fbm(p * vec3(50.0, 160.0, 50.0)));
  s.rough = 0.9;`,
  // Pots, painted wood and lacquer.
  clay: /* glsl */ `
  s.colour = vec3(0.94 + 0.12 * fbm(p * 7.0)) * (1.0 + 0.06 * (noise(p * 260.0) - 0.5) * smoothstep(0.004, 0.001, length(fwidth(p))));
  s.rough = 0.55 + 0.15 * noise(p * 21.0);`,
  leaf: /* glsl */ `
  float side = abs(vColor.g * 2.0 - 1.0), pixel = fwidth(side) + 1e-5;
  float rib = clamp((0.07 * (1.0 - 0.7 * vColor.b) - side) / pixel + 0.5, 0.0, 1.0);
  float veins_ = line(vColor.b - 0.16 * side, 0.1, 0.012) * (1.0 - 0.6 * side);
  s.colour = mix(vec3(0.020, 0.070, 0.016), vec3(0.17, 0.33, 0.045), vColor.r) * (0.85 + 0.3 * fbm(p * 9.0));
  s.colour = mix(s.colour, vec3(0.30, 0.42, 0.12), max(rib * 0.6, veins_ * 0.3));
  s.rough = 0.40 + 0.15 * rib;`,
  water: /* glsl */ `
  s.colour = vec3(0.02, 0.10, 0.12);
  s.rough = 0.08;`,
  // Woven, close up.
  cloth: /* glsl */ `
  float pixel = length(fwidth(p));
  s.colour = vec3(0.93 + 0.14 * fbm(p * 5.0));
  s.colour *= 1.0 + 0.16 * (noise(p * vec3(420.0, 60.0, 420.0)) + noise(p * vec3(60.0, 420.0, 60.0)) - 1.0) * smoothstep(0.004, 0.0008, pixel);
  s.rough = 0.88;`,
  leather: /* glsl */ `
  s.colour = vec3(0.85 + 0.3 * fbm(p * 14.0));
  s.rough = 0.50 + 0.2 * noise(p * 40.0);`,
  // Pale, with a band across it in the colour of the shape, as its spar and its straps have one. Those lie above the sheet.
  sail: /* glsl */ `
  float off = abs(p.z - 0.66 + 0.24 * sin(p.x * 1.7)) - 0.15 * sqrt(max(0.0, 1.0 - p.x * p.x / 2.3));
  float band = max(1.0 - smoothstep(0.0, fwidth(off) + 0.002, off), step(0.5, p.y));
  float seam = line(p.x + 0.25, 0.5, 0.012) * step(p.y, 0.5);
  s.colour = mix(vec3(0.66, 0.60, 0.50) / vColor.rgb, vec3(1.0), band) * (0.93 + 0.14 * fbm(p * 5.0)) * (1.0 - 0.35 * seam);
  s.rough = 0.8;`,
  // The hood keeps light of every kind from the eyes. The shine there goes in `mirrors`, since that doesn't ask for the colour.
  flesh: /* glsl */ `
  float hid = smoothstep(1.580, 1.606, p.y + 5.0 * p.x * p.x);
  s.colour = vec3(mix(1.0, 0.13, hid));
  s.rough = 0.62;`,
};

const ROCK = /* glsl */ `
// Turned, or the grid under the noise would show as a weave.
const mat3 askew = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
/** Each size of roughness goes before it is finer than the picture, or it would swim. */
float rough_(vec3 p, float pixel) {
  float h = 1.3 * fbm(askew * p * 0.8);
  p = askew * askew * p;
  h += 0.40 * noise(p * 2.7) * smoothstep(0.25, 0.08, pixel);
  h += 0.16 * noise(p.zxy * 6.7) * smoothstep(0.10, 0.03, pixel);
  return h + 0.05 * noise((askew * p) * 17.0) * smoothstep(0.04, 0.012, pixel);
}
void rock(inout Skin s, vec3 p, vec3 n, vec3 base) {
  float layer = fbm(vec3(p.x * 0.18, p.y * 1.5, p.z * 0.18));
  s.colour = base * (0.55 + 0.95 * layer) * (0.9 + 0.2 * noise(p * 5.0));
  float top = smoothstep(0.55, 0.85, n.y);
  s.colour = mix(s.colour, base * 1.55 * (0.75 + 0.5 * fbm(p * 1.7)), top * 0.8);
  s.rough = 0.92;
  float e = 0.01, pixel = length(fwidth(p)), h = rough_(p, pixel);
  vec3 slope = vec3(rough_(p + vec3(e, 0, 0), pixel), rough_(p + vec3(0, e, 0), pixel), rough_(p + vec3(0, 0, e), pixel)) - h;
  s.bump = slope / e * 0.10 * smoothstep(0.5, 0.05, pixel);
}`;

/** Polish: the picture upside down from below, sharper the better the stone is polished, and stronger the flatter you look at it. */
const mirrored = (ripples: string, least: number, blur: number): string => /* glsl */ `
  float facing = saturate(dot(normal, geometryViewDir));
  float back = mix(${least.toFixed(2)}, 1.0, pow(1.0 - facing, 2.4)) * (1.0 - s.rough * ${blur.toFixed(2)});
  vec2 at = gl_FragCoord.xy / size;
  at.y = 1.0 - at.y;
  at += ${ripples};
  float shows = polish * step(abs(vPlace.y - level), 0.12);
  vec3 seen = vec3(0.0);
  for (int i = -2; i <= 2; i++) seen += textureLod(mirror, at + vec2(0.0, float(i) * ${(0.009 * blur).toFixed(5)} * (0.4 + s.rough)), ${(3 * blur).toFixed(1)}).rgb;
  reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, seen / 5.0 * back, shows);
  reflectedLight.directSpecular *= 0.25;
  reflectedLight.directDiffuse *= 1.0 - back;
  reflectedLight.indirectDiffuse *= 1.0 - back;`;

/** What is done to the light once all of it is there. */
const mirrors: Partial<Record<Look, string>> = {
  paving: mirrored('vec2(0.0)', 0.26, 0.7),
  wood: mirrored('vec2(0.0)', 0.10, 1.0),
  glass: mirrored('vec2(0.0)', 0.40, 0.45),
  water: mirrored('(vec2(noise(vec3(vHere.xz * 3.0, time * 0.7)), noise(vec3(vHere.zx * 3.0, time * 0.7 + 7.0))) - 0.5) * vec2(0.012, 0.035)', 0.22, 0.2),
  // Thin enough for some of the light to come through from the other side.
  sail: `
  #if NUM_DIR_LIGHTS > 0
  vec3 to = directionalLights[0].direction;
  float glows = 0.4 * saturate(-dot(geometryNormal, to)) + 0.7 * pow(saturate(-dot(geometryViewDir, to)), 3.0);
  reflectedLight.directDiffuse += directionalLights[0].color * glows * BRDF_Lambert(diffuseColor.rgb);
  #endif`,
  // So are leaves. What they face is as sunny as what they shade.
  leaf: `
  #if NUM_DIR_LIGHTS > 0
  reflectedLight.directDiffuse += directLight.color * vec3(0.8, 1.0, 0.35) * 0.7 * saturate(-dot(geometryNormal, directLight.direction)) * BRDF_Lambert(diffuseColor.rgb);
  #endif`,
  // The sun on a rail would drown half of the picture.
  gold: 'reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(2.5));',
  flesh: 'reflectedLight.directSpecular *= s.colour.r; reflectedLight.indirectSpecular *= s.colour.r;',
};

/** What the leaf that hangs in each world is painted with. */
const paints: Record<World['name'], string> = { plaza: 'vec3(1.0)', home: 'vec3(0.78, 0.44, 0.08)', low: 'vec3(0.78, 0.15, 0.09)', neon: 'vec3(0.24, 0.045, 0.62)' };

/** The look of one stuff in one world. The place that a pattern goes by is the one in the shape itself, so it moves with whatever moves. What people wear bends as well, so there it is the place at rest. */
export function surface(look: Look, where: World, setting: Setting): THREE.Material {
  const { name: world, forever } = where;
  const [lamp, lit] = room(where);
  // What stands still in a world that goes round has the same pattern again after each round.
  const again = forever && ['glass', 'tower', 'pad'].includes(look);
  const extra = extras[look];
  // Your place is seen from the plaza too.
  const doneUp = (look === 'plaster' || look === 'wood') && (where.yours || where.name === 'plaza');
  const material = new THREE.MeshStandardMaterial({
    side: look === 'leaves' || look === 'leaf' ? THREE.DoubleSide : THREE.FrontSide,
    // Every leaf brings its own shade.
    vertexColors: ['leaves', 'city', 'foliage', 'traffic'].includes(look) || homely(look) || worn(look),
    transparent: look === 'water' || look === 'pane' || look === 'balustrade',
    opacity: look === 'pane' ? 0.12 : 0.86,
    shadowSide: THREE.DoubleSide,
  });
  material.customProgramCacheKey = () => `${look} ${world}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, setting);
    const swap = (stage: 'vertexShader' | 'fragmentShader', chunk: string, text: string): void => {
      shader[stage] = shader[stage].replace(`#include <${chunk}>`, text);
    };
    swap('vertexShader', 'common', `#include <common>\nuniform float time;\nvarying vec3 vHere, vPlace, vOut;${worn(look) ? '\nattribute vec3 rest;' : ''}\n${extra?.corner ?? ''}`);
    swap(
      'vertexShader',
      'begin_vertex',
      `#include <begin_vertex>
      ${look === 'leaves' ? 'transformed += 0.02 * sin(time * vec3(1.7, 2.3, 1.3) + position.zxy * 3.0);' : ''}
      ${extra?.move ?? ''}
      vHere = ${worn(look) ? 'rest' : 'position'}; vOut = normal; vPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
    );
    // Further up, so that a skin can ask for the colour.
    swap('fragmentShader', 'color_pars_fragment', '');
    swap(
      'fragmentShader',
      'common',
      `#include <common>
      #include <color_pars_fragment>
      #define DOORS ${setting.toDoor.value.length}
      #define PAINT ${paints[world]}
      #define NEON vec3(1.0, 0.07, 0.46)
      uniform float time, level, polish; uniform sampler2D mirror; uniform vec2 size;
      varying vec3 vHere, vPlace, vOut;
      ${NOISE}${air(world)}${BEAM}${SKIN}${ROCK}${lamp}${doneUp ? finished : ''}${extra?.skin ?? ''}
      Skin skin(vec3 p, vec3 n) {
        Skin s = Skin(vec3(0.5), 0.5, 0.0, vec3(0.0), vec3(0.0));
        ${skins[look]}
        return s;
      }`,
    );
    swap('fragmentShader', 'map_fragment', `vec3 p = vHere;
      ${again ? `p.x = mod(p.x - ${forever.from.toFixed(1)}, ${forever.length.toFixed(1)});` : ''}
      Skin s = skin(p, normalize(vOut));${doneUp ? ' finish(s, vPlace, normalize(vOut));' : ''} diffuseColor.rgb = s.colour;${look === 'balustrade' ? ' diffuseColor.a = cover;' : ''}`);
    if (look === 'timber' || look === 'leaf') swap('fragmentShader', 'color_fragment', '');
    swap('fragmentShader', 'roughnessmap_fragment', 'float roughnessFactor = s.rough;');
    swap('fragmentShader', 'metalnessmap_fragment', 'float metalnessFactor = s.metal;');
    // Leaves are lit by the way their tree bulges and not by the way each of them hangs, whichever side is seen.
    if (look === 'leaves') swap('fragmentShader', 'normal_fragment_begin', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    swap('fragmentShader', 'normal_fragment_maps', 'normal = normalize(normal - (viewMatrix * vec4(s.bump, 0.0)).xyz);');
    swap('fragmentShader', 'emissivemap_fragment', 'totalEmissiveRadiance += s.glow;');
    swap(
      'fragmentShader',
      'lights_fragment_end',
      `#include <lights_fragment_end>
      for (int i = 0; i < DOORS; i++) {
        float lit = beam(i, vPlace);
        if (lit <= 0.0) continue;
        IncidentLight from;
        from.color = beamColour[i] * lit; from.direction = (viewMatrix * vec4(beamFrom[i], 0.0)).xyz; from.visible = true;
        RE_Direct(from, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      }
      ${lit}${mirrors[look] ?? ''}`,
    );
    swap('fragmentShader', 'tonemapping_fragment', 'gl_FragColor.rgb = faded(gl_FragColor.rgb, vPlace);');
  };
  return material;
}
