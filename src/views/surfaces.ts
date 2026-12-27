import * as THREE from 'three';
import type { Stuff, World } from '../sim/world';
import { air, NOISE } from './air';

/** Everything there is a look for: what the simulation's boxes are made of, and what only the picture has. */
export type Look = Stuff | 'city' | 'hedge' | 'water';

/** What the shaders of one world share. */
export interface Setting {
  time: THREE.IUniform<number>;
  /** What the polished floor and the water mirror, and the size of the whole picture in pixels. */
  mirror: THREE.IUniform<THREE.Texture | null>;
  size: THREE.IUniform<THREE.Vector2>;
  /** Sun or moon that comes in through the door from the other world, see `beam`. */
  toDoor: THREE.IUniform<THREE.Matrix4>;
  beamFrom: THREE.IUniform<THREE.Vector3>;
  beamWay: THREE.IUniform<THREE.Vector3>;
  beamColour: THREE.IUniform<THREE.Color>;
  opening: THREE.IUniform<THREE.Vector2>;
  /** The leaf from above, as the doorway sees it: its hinge, and from there to its edge. */
  leaf: THREE.IUniform<THREE.Vector4>;
}

/**
 * Light from the world behind the door. A shadow map of the one world can't tell what stands in the other, but there is
 * only a hole and a leaf to go by: whatever sees the light of the other world through the opening, past the leaf, is lit.
 */
const BEAM = /* glsl */ `
uniform mat4 toDoor;
uniform vec3 beamFrom, beamWay, beamColour;
uniform vec2 opening;
uniform vec4 leaf;
float beam(vec3 point) {
  vec3 p = (toDoor * vec4(point, 1.0)).xyz;
  // From there on hardly any of it is left above the ground.
  if (p.z <= 0.0 || p.z > 8.0) return 0.0;
  float t = p.z / -beamWay.z;
  vec2 q = p.xy + beamWay.xy * t;
  float soft = 0.006 + 0.012 * t;
  float through = smoothstep(-soft, soft, opening.x * 0.5 - abs(q.x)) * smoothstep(-soft, soft, opening.y - q.y) * step(-0.05, q.y);
  // Where the way to the light, seen from above, meets the leaf.
  vec2 d = beamWay.xz, e = leaf.zw, h = leaf.xy - p.xz;
  float across = d.x * e.y - d.y * e.x;
  float along = (h.x * e.y - h.y * e.x) / across;
  float on = (h.x * d.y - h.y * d.x) / across;
  float soften = (0.004 + 0.012 * max(0.0, along)) / length(e);
  float high = p.y + beamWay.y * along;
  float blocked = step(0.09, along) * smoothstep(-soften, soften, on) * smoothstep(-soften, soften, 1.0 - on) * step(high, opening.y);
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
  s.glow = vec3(1.0, 0.66, 0.30) * (2.6 + 0.9 * sin(p.z * 0.9 + time * 1.6));`,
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
  s.colour = mix(vec3(0.78, 0.15, 0.09) * (0.93 + 0.12 * fbm(p * vec3(3.0, 9.0, 3.0))), vec3(1.0, 0.56, 0.20), trim);
  s.metal = trim;
  s.rough = mix(0.42, 0.26, trim);`,
  rock: 'rock(s, p, n, vec3(0.30, 0.34, 0.44));',
  ledge: 'rock(s, p, n, vec3(0.36, 0.32, 0.46));',
  cliff: 'rock(s, p, n, vec3(0.22, 0.26, 0.36));',
  // Towers: ribs of stone with a strip of glass between them, floor by floor. Far away both are thinner than a pixel, and their mean is left.
  city: /* glsl */ `
  float along = abs(n.x) > 0.5 ? p.z : p.x;
  float pixel = max(fwidth(along), fwidth(p.y));
  float far = smoothstep(0.8, 2.4, pixel);
  float glass = (1.0 - line(along, 3.0, 1.3)) * (1.0 - line(p.y, 4.4, 0.7));
  glass = mix(glass, 0.46, far) * step(abs(n.y), 0.5);
  float band = line(p.y - 11.0, 24.0, 0.7) * step(abs(n.y), 0.5);
  float room = hash(vec3(floor(along / 3.0), floor(p.y / 4.4), floor(dot(p, abs(n)))));
  s.colour = mix(vec3(0.66, 0.55, 0.47), vec3(0.24, 0.29, 0.37), glass);
  s.colour = mix(s.colour, vec3(1.0, 0.66, 0.30), band);
  s.metal = band * 0.8;
  s.rough = mix(0.75, 0.16, glass * (1.0 - far));
  s.glow = vec3(1.0, 0.62, 0.28) * glass * step(0.93, room) * (1.0 - far) * 0.45;`,
  hedge: /* glsl */ `
  s.colour = mix(vec3(0.08, 0.20, 0.04), vec3(0.28, 0.42, 0.09), fbm(p * 1.1));
  s.rough = 0.9;`,
  water: /* glsl */ `
  s.colour = vec3(0.02, 0.10, 0.12);
  s.rough = 0.08;`,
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
  vec3 seen = vec3(0.0);
  for (int i = -2; i <= 2; i++) seen += textureLod(mirror, at + vec2(0.0, float(i) * ${(0.009 * blur).toFixed(5)} * (0.4 + s.rough)), ${(3 * blur).toFixed(1)}).rgb;
  reflectedLight.indirectSpecular = seen / 5.0 * back;
  reflectedLight.directSpecular *= 0.25;
  reflectedLight.directDiffuse *= 1.0 - back;
  reflectedLight.indirectDiffuse *= 1.0 - back;`;

const mirrors: Partial<Record<Look, string>> = {
  paving: mirrored('vec2(0.0)', 0.26, 0.7),
  water: mirrored('(vec2(noise(vec3(vHere.xz * 3.0, time * 0.7)), noise(vec3(vHere.zx * 3.0, time * 0.7 + 7.0))) - 0.5) * vec2(0.012, 0.035)', 0.22, 0.2),
};

/** The look of one stuff in one world. The place that a pattern goes by is the one in the shape itself, so it moves with whatever moves. */
export function surface(look: Look, world: World['name'], setting: Setting): THREE.Material {
  const material = new THREE.MeshStandardMaterial({
    side: look === 'leaves' ? THREE.DoubleSide : THREE.FrontSide,
    // Every leaf brings its own shade.
    vertexColors: look === 'leaves',
    transparent: look === 'water',
    opacity: 0.86,
    shadowSide: THREE.DoubleSide,
  });
  material.customProgramCacheKey = () => `${look} ${world}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, setting);
    const swap = (stage: 'vertexShader' | 'fragmentShader', chunk: string, text: string): void => {
      shader[stage] = shader[stage].replace(`#include <${chunk}>`, text);
    };
    swap('vertexShader', 'common', '#include <common>\nuniform float time;\nvarying vec3 vHere, vPlace, vOut;');
    swap(
      'vertexShader',
      'begin_vertex',
      `#include <begin_vertex>
      ${look === 'leaves' ? 'transformed += 0.02 * sin(time * vec3(1.7, 2.3, 1.3) + position.zxy * 3.0);' : ''}
      vHere = position; vOut = normal; vPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
    );
    swap(
      'fragmentShader',
      'common',
      `#include <common>
      uniform float time; uniform sampler2D mirror; uniform vec2 size;
      varying vec3 vHere, vPlace, vOut;
      ${NOISE}${air(world)}${BEAM}${SKIN}${ROCK}
      Skin skin(vec3 p, vec3 n) {
        Skin s = Skin(vec3(0.5), 0.5, 0.0, vec3(0.0), vec3(0.0));
        ${skins[look]}
        return s;
      }`,
    );
    swap('fragmentShader', 'map_fragment', 'Skin s = skin(vHere, normalize(vOut)); diffuseColor.rgb = s.colour;');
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
      float lit = beam(vPlace);
      if (lit > 0.0) {
        IncidentLight from;
        from.color = beamColour * lit; from.direction = (viewMatrix * vec4(beamFrom, 0.0)).xyz; from.visible = true;
        RE_Direct(from, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      }
      ${mirrors[look] ?? ''}`,
    );
    swap('fragmentShader', 'tonemapping_fragment', 'gl_FragColor.rgb = faded(gl_FragColor.rgb, vPlace);');
  };
  return material;
}
