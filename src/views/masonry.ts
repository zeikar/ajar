import { LIGHTS } from './air';

/** What only the city consists of. */
export type Urban = 'city' | 'foliage' | 'canal' | 'balustrade' | 'traffic';

/** What the corners of a shape bring along besides the usual, and what the skin does with it. */
interface Extra {
  corner: string;
  /** Changes `transformed`, the place of a corner. */
  move: string;
  skin: string;
}

const CELL = { corner: 'attribute vec4 cell, kind; varying vec4 vCell, vKind;', move: 'vCell = cell * 0.01; vKind = kind;' };

const BARS = /* glsl */ `
varying vec4 vCell, vKind;
/** As \`line\`, for a place that jumps, so that the size of a pixel has to be told. */
float bars(float x, float every, float wide, float px) {
  float off = abs(fract(x / every + 0.5) - 0.5) * every;
  return clamp((wide * 0.5 - off) / px + 0.5, 0.0, 1.0) * min(1.0, wide / px) * smoothstep(every * 0.7, every * 0.2, px);
}`;

const HOUSES = /* glsl */ `${BARS}
#define SUN vec3(${LIGHTS.plaza.towards.toArray().map((c) => c.toFixed(5)).join(', ')})
const vec3 WARM = vec3(1.0, 0.56, 0.22);
/** How much of a pixel lies in a rectangle. */
float covers(vec2 q, vec2 from, vec2 to, vec2 px) {
  vec2 d = clamp(min(q - from, to - q) / px + 0.5, 0.0, 1.0);
  return d.x * d.y;
}
/** How much of the sun gets to a place so far in behind an opening. Shadows don't reach out here. */
float sunny(vec2 q, float deep, vec2 size, float sill, vec3 n) {
  float to = dot(SUN, n);
  if (to < 0.03) return 1.0;
  vec2 o = q + deep / to * vec2(dot(SUN, vec3(n.z, 0.0, -n.x)), SUN.y);
  vec2 e = min(o - vec2(0.0, sill), size - o);
  return smoothstep(-0.05, 0.10, min(e.x, e.y));
}
/** Glass doors from wall to wall, and a room behind them. */
void indoors(inout Skin s, vec2 q, vec2 size, float seed, vec2 px) {
  float a = hash(vec3(seed, 1.3, 2.1)), b = hash(vec3(seed, 4.7, 3.3)), c = hash(vec3(seed, 7.9, 5.1));
  float edge = mix(0.12, 0.75, b * b), wide = size.x - 2.0 * edge, high = min(size.y - 0.25, 2.6);
  vec2 o = vec2(q.x - edge, q.y);
  float glass = covers(o, vec2(0.0, 0.04), vec2(wide, high), px);
  float frame = max(bars(o.x, wide / max(1.0, floor(wide / 1.25 + 0.5)), 0.08, px.x), 1.0 - covers(o, vec2(0.07, 0.10), vec2(wide - 0.07, high - 0.07), px));
  // Curtains on one side or on both.
  float left = c * 0.34 * wide, right = fract(c * 7.0) * 0.34 * wide;
  float drawn = clamp((left - o.x) / px.x + 0.5, 0.0, 1.0) + clamp((o.x - wide + right) / px.x + 0.5, 0.0, 1.0);
  float lit = step(0.52, a);
  vec2 lamp = o - vec2(wide * mix(0.25, 0.75, fract(a * 13.0)), mix(1.1, 1.9, fract(a * 29.0)));
  float shine = exp(-dot(lamp, lamp) * 2.2);
  // Something dark that stands in there.
  float at = wide * fract(b * 5.0) * 0.6;
  float stands = covers(o, vec2(at, 0.0), vec2(at + wide * 0.35, 0.6 + fract(b * 11.0)), px + 0.05);
  vec3 inside = mix(vec3(0.050, 0.062, 0.075), vec3(0.22, 0.135, 0.070), lit) * (1.0 - 0.5 * stands);
  inside = mix(inside, vec3(0.62, 0.55, 0.46) * (0.82 + 0.18 * sin(o.x * 26.0) * smoothstep(0.12, 0.03, px.x)), drawn * 0.85);
  s.colour = mix(s.colour, mix(inside, vec3(0.055, 0.048, 0.042), frame), glass);
  float pane = glass * (1.0 - frame);
  s.rough = mix(s.rough, 0.14, pane * (1.0 - drawn));
  s.glow += WARM * pane * lit * (0.13 + 0.95 * shine) * (1.0 - 0.6 * drawn) * (1.0 - 0.4 * stands);
}
/** Wall with one window, or two. */
void windows(inout Skin s, vec2 q, vec2 size, float seed, vec3 n, vec2 px) {
  float every = size.x > 3.8 ? size.x * 0.5 : size.x;
  vec2 o = vec2(mod(q.x, every) - every * 0.5 + 0.65, q.y - 0.85), wide = vec2(1.3, 1.75);
  float hole = covers(o, vec2(0.0), wide, px);
  float a = hash(vec3(seed, floor(q.x / every), 6.1));
  float frame = max(1.0 - covers(o, vec2(0.07), wide - 0.07, px), bars(o.x, 0.65, 0.06, px.x));
  vec3 pane = mix(vec3(0.055, 0.070, 0.085), vec3(0.58, 0.52, 0.44), step(0.6, a) * step(0.9 + 0.8 * fract(a * 9.0), o.y));
  s.colour *= 1.0 - 0.18 * covers(o, vec2(-0.1, -0.16), vec2(wide.x + 0.1, -0.06), px);
  s.colour = mix(s.colour, mix(pane, vec3(0.06, 0.052, 0.045), frame) * mix(0.45, 1.0, sunny(o, 0.22, wide, 0.0, n)), hole);
  s.rough = mix(s.rough, 0.14, hole * (1.0 - frame));
  s.glow += WARM * hole * (1.0 - frame) * step(a, 0.22) * 0.35;
}
/**
 * Balconies that aren't there: where the look goes in at the front it is followed to the back wall, or to whatever side
 * it meets before that. So they are as deep as real ones, from wherever they are seen.
 */
void flats(inout Skin s, vec3 n, vec2 size, float house_) {
  vec2 px = fwidth(vCell.xy) + 1e-4, id = floor(vCell.xy / size), q = vCell.xy - id * size;
  float seed = house_ + id.x * 7.0 + id.y * 31.0;
  if (hash(vec3(house_, id.x, 5.5)) < 0.45 * mod(id.x, 2.0)) { windows(s, q, size, seed, n, px); return; }
  const float DEEP = 1.8;
  vec2 from = vec2(0.32, 0.0), wide = vec2(size.x - 0.32, size.y - 0.4) - from, o = q - from;
  float open = covers(o, vec2(0.0, -1.0), wide, px);
  if (open <= 0.0) return;
  float a = hash(vec3(seed, 2.2, 8.8)), b = hash(vec3(seed, 9.4, 1.7)), c = hash(vec3(seed, 3.6, 6.4));
  vec3 across = vec3(n.z, 0.0, -n.x), way = normalize(vPlace - cameraPosition);
  vec3 v = vec3(dot(way, across), way.y, max(-dot(way, n), 0.002));
  o = clamp(o, vec2(0.001), wide - 0.001);
  vec2 on = step(0.0, v.xy), aside = (on * wide - o) / (v.xy + (on * 2.0 - 1.0) * 1e-4);
  float back = DEEP / v.z, hit = min(back, min(aside.x, aside.y));
  vec3 h = vec3(o, 0.0) + v * hit;
  Skin b_ = s;
  float solid = step(0.55, a);
  vec3 m = n;
  if (hit == back) indoors(b_, h.xy, wide, seed, px);
  else if (aside.x < aside.y) m = -sign(v.x) * across;
  else m = vec3(0.0, -sign(v.y), 0.0);
  b_.bump = n - m;
  b_.colour *= mix(0.42, 1.0, sunny(h.xy, h.z, wide, solid * 1.05, n)) * mix(0.9, 0.62, h.z / DEEP * h.y / wide.y);
  // An awning at the front, and what one leans on.
  float low = wide.y - 0.75 - 0.2 * c;
  float awning = step(0.74, b) * covers(o, vec2(-1.0, low), vec2(wide.x + 1.0, wide.y + 1.0), px);
  vec3 dye = c < 0.3 ? vec3(0.12, 0.30, 0.15) : c < 0.55 ? vec3(0.62, 0.17, 0.09) : c < 0.75 ? vec3(0.80, 0.50, 0.14) : vec3(0.76, 0.68, 0.54);
  b_.colour = mix(b_.colour, dye * (0.8 + 0.3 * (o.y - low)), awning);
  float sill = covers(o, vec2(-1.0), vec2(wide.x + 1.0, 1.05), px);
  float rail = covers(o, vec2(-1.0, 0.98), vec2(wide.x + 1.0, 1.05), px);
  vec3 clear_ = mix(mix(b_.colour, vec3(0.42, 0.62, 0.62), 0.30), vec3(0.10, 0.09, 0.08), rail);
  b_.colour = mix(b_.colour, mix(clear_, s.colour, solid), sill);
  b_.glow *= (1.0 - awning) * (1.0 - sill * mix(0.35, 1.0, solid));
  b_.bump *= 1.0 - max(awning, sill * mix(rail, 1.0, solid));
  b_.rough = mix(b_.rough, mix(0.2, s.rough, solid), sill);
  // What grows on it, and down over its edge.
  float up = o.y - 1.0, tuft = noise(vec3(o * 4.5, seed));
  float grows = smoothstep(0.42, 0.58, noise(vec3(o.x * 1.1, seed, 0.5))) * step(0.35, c);
  float leaf = grows * smoothstep(-0.12, 0.12, min(up + 0.25 + 1.3 * noise(vec3(o.x * 1.7, seed, 3.0)) * tuft, 0.25 + 0.5 * tuft - up));
  b_.colour = mix(b_.colour, mix(vec3(0.045, 0.12, 0.025), vec3(0.27, 0.43, 0.08), noise(vec3(o * 7.0, seed))), leaf);
  b_.glow *= 1.0 - leaf;
  b_.bump *= 1.0 - leaf;
  b_.rough = mix(b_.rough, 0.8, leaf);
  // Too far off for any of it, its mean is left.
  float far = smoothstep(0.7, 2.2, max(px.x, px.y));
  s.colour = mix(s.colour, mix(b_.colour, s.colour * 0.5, far), open);
  s.rough = mix(s.rough, mix(b_.rough, 0.6, far), open);
  s.glow = b_.glow * open * (1.0 - far);
  s.bump = b_.bump * open * (1.0 - far);
}
/** Slender towers: stone all the way up, and between it glass that lies half a metre back. */
void ribs(inout Skin s, vec3 n, vec2 size, float house_) {
  vec2 px = fwidth(vCell.xy) + 1e-4, id = floor(vCell.xy / size), q = vCell.xy - id * size;
  // Every so many storeys one without windows.
  float band = step(mod(id.y + floor(house_ / 25.0), 9.0), 0.5);
  float slot = covers(q, vec2(0.55, -1.0), vec2(size.x - 0.55, size.y + 1.0), px) * (1.0 - band);
  float sill = covers(q, vec2(-1.0), vec2(9.0, 0.8), px);
  vec3 pane = mix(vec3(0.09, 0.125, 0.16), s.colour * 0.62, sill);
  float shade = mix(0.45, 1.0, sunny(vec2(q.x - 0.55, 1.0), 0.5, vec2(size.x - 1.1, 99.0), 0.0, n));
  float far = smoothstep(0.5, 1.6, max(px.x, px.y));
  s.colour = mix(s.colour, mix(pane * shade, s.colour * 0.45, far), mix(slot, 0.5, far));
  s.rough = mix(s.rough, 0.18, slot * (1.0 - sill) * (1.0 - far));
  s.glow = WARM * slot * (1.0 - sill) * step(0.86, hash(vec3(id, house_))) * (1.0 - far) * 0.4;
}
void house(inout Skin s, vec3 p, vec3 n) {
  // Not quite the same all over a side, unless they are rounded. The first is as in MADE.
  vec4 kind_ = floor(vKind + 0.5);
  vec2 cell_ = floor(vCell.zw * 100.0 + 0.5) * 0.01;
  int made = int(kind_.x);
  if (made == 4) { s.colour = vec3(1.0); s.rough = 0.8; return; }
  s.colour = vec3(0.66, 0.57, 0.48) * (0.92 + 0.16 * noise(vec3(p.xz * 0.5, p.y * 0.09)));
  s.colour *= 1.0 + 0.10 * (noise(p * 6.0) - 0.5) * smoothstep(0.2, 0.05, length(fwidth(p)));
  // Slabs, as high as half a storey.
  if (n.y < 0.5) s.colour *= 1.0 - 0.16 * max(line(p.y, 1.75, 0.02), line(p.x + p.z + 0.5 * floor(p.y / 1.75), 2.6, 0.02));
  s.rough = 0.72;
  if (made == 5) {
    // Lawns, and paths and squares between them.
    vec3 lawn = mix(vec3(0.07, 0.16, 0.035), vec3(0.20, 0.33, 0.07), fbm(p * 0.3));
    s.colour = mix(s.colour * 0.8, lawn, smoothstep(0.40, 0.46, noise(p * vec3(0.055, 0.0, 0.055) + 3.0)));
    return;
  }
  if (made == 1) {
    float sun = sunny(vCell.xy, kind_.z / 50.0, cell_, 0.0, n);
    indoors(s, vCell.xy, cell_, kind_.y, fwidth(vCell.xy) + 1e-4);
    s.colour *= mix(0.42, 1.0, sun) * mix(0.95, 0.65, vCell.y / cell_.y);
  } else if (made == 2) flats(s, n, cell_, kind_.y);
  else if (made == 3) ribs(s, n, cell_, kind_.y);
  else if (made == 6) {
    vec2 id = floor(vCell.xy / cell_);
    windows(s, vCell.xy - id * cell_, cell_, kind_.y + id.y * 31.0, n, fwidth(vCell.xy) + 1e-4);
  }
  // Less of the sky gets down between the houses.
  s.colour *= mix(0.55, 1.0, smoothstep(-36.0, 2.0, p.y));
}`;

export const extras: Partial<Record<string, Extra>> = {
  city: { ...CELL, skin: HOUSES },
  balustrade: { ...CELL, skin: `${BARS}\n/** How much of what is behind it a pixel hides. */\nfloat cover = 1.0;` },
  // Never seen to come or to go: it is small at either end of its way.
  traffic: {
    corner: 'attribute vec3 core, way; attribute vec2 when;',
    move: 'float on = fract(when.x + time * when.y); transformed = core + way * on + (position - core) * smoothstep(0.0, 0.05, min(on, 1.0 - on));',
    skin: '',
  },
};

/** As `skins` in `surfaces.ts`. */
export const urban: Record<Urban, string> = {
  // By what `Shell` says that each side is.
  city: 'house(s, p, n);',
  // Balls that look like bushes: leaves in light and in shade, and nothing smooth about their edges.
  foliage: /* glsl */ `
  float pixel = length(fwidth(p));
  float small = noise(p * 9.0), big = noise(p * 3.1);
  float near = smoothstep(0.30, 0.06, pixel);
  float facing = dot(n, normalize(cameraPosition - vPlace));
  if (facing < (0.75 * small + 0.35 * big) * smoothstep(0.5, 0.1, pixel) * 0.72) discard;
  float leafy = mix(0.5, 0.55 * small + 0.45 * noise(p * 21.0), near);
  // The tint is that of a leaf in full light.
  s.colour = vec3(mix(0.16, 1.0, smoothstep(0.12, 0.82, 0.62 * leafy + 0.5 * big)));
  s.bump = (vec3(small, noise(p.zxy * 9.0), noise(p.yzx * 9.0)) - 0.5) * 1.1 * near;
  s.rough = 0.75;`,
  // The canal, and the pools on the roofs, which are bright to the bottom.
  canal: /* glsl */ `
  float pool = step(-20.0, p.y), calm = smoothstep(1.2, 0.1, length(fwidth(p.xz))) * step(0.5, n.y);
  vec3 q = vec3(p.xz * 0.9, time * 0.5);
  s.bump = (vec3(noise(q) + 0.5 * noise(q * 2.7), 0.75, noise(q + 7.0) + 0.5 * noise(q * 2.7 + 5.0)) - 0.75) * 0.13 * calm;
  float net = pow(1.0 - abs(noise(vec3(p.xz + p.y, time * 0.4) * 1.7) - noise(vec3(p.xz - p.y, time * 0.4 + 9.0) * 1.7)), 9.0);
  s.colour = mix(vec3(0.03, 0.26, 0.31), vec3(0.06, 0.46, 0.52), pool);
  s.glow = vec3(0.10, 0.42, 0.44) * net * pool * 0.5;
  s.rough = 0.09;`,
  // Glass that one leans on: a dark rail on top, posts, and hardly anything between them.
  balustrade: /* glsl */ `
  vec2 px = fwidth(vCell.xy) + 1e-4;
  float bar = bars(vCell.x, vCell.z / max(1.0, floor(vCell.z / 1.3 + 0.5)), 0.05, px.x);
  bar = max(bar, clamp((max(vCell.y - vCell.w + 0.07, 0.05 - vCell.y)) / px.y + 0.5, 0.0, 1.0));
  s.colour = mix(vec3(0.42, 0.62, 0.62), vec3(0.10, 0.09, 0.08), bar);
  s.rough = mix(0.06, 0.4, bar);
  cover = mix(0.30, 1.0, bar);`,
  // The dark parts are glass, and the rest is paint.
  traffic: 's.colour = vec3(1.0); s.rough = mix(0.10, 0.30, smoothstep(0.05, 0.3, vColor.g));',
};
