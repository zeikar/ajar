import { home } from '../sim/home';
import type { Side } from '../sim/things';

const { floor, wall } = home.yours!.finishes;
const { from: [x0, y0, z0], to: [x1, y1, z1] } = home.yours!;

/** For the shaders: which of its finishes each side is done in, the floor first. */
export const doneIn = ({ floor: ground, north, south, east }: Readonly<Record<Side, string>>): number[] => [floor.indexOf(ground), ...[north, south, east].map((of) => wall.indexOf(of))];

/** From where the ceiling comes down along the walls, and how far the floor goes on through the doorway. */
const [RIM, SILL] = [y1 - 0.26, x1 + 1];
const f = (n: number): string => n.toFixed(3);
/** One case for each finish but the first, so that the order is only told in the home. */
const cases = (all: readonly string[], of: Record<string, string>): string => all.slice(1).map((name, i) => `if (which == ${i + 1}) { ${of[name]!} }`).join(' else ');

/** `q` is the place on the floor, from its corner by the window, and `px` how much of it a pixel takes, both ways. */
const floors: Record<string, string> = {
  // Wider and longer boards than those of oak, or it would be the same floor in the dark.
  walnut: /* glsl */ `
    float row = floor(q.y / 0.19), shift = hash(vec3(row, 4.0, 7.0)) * 2.8;
    float seed = hash(vec3(row, floor((q.x + shift) / 2.8), 11.0));
    float joint = max(stripes(q.y, 0.19, 0.004, px.y), stripes(q.x + shift, 2.8, 0.004, px.x));
    float grain = grain_(q, seed, px);
    s.colour = mix(vec3(0.055, 0.026, 0.013), vec3(0.215, 0.108, 0.052), 0.72 * grain + 0.28 * seed) * (1.0 - 0.7 * joint);
    s.rough = 0.36 + 0.16 * grain + 0.25 * joint;`,
  // Blocks six times as long as wide. Turned by an eighth, so that the points of the zigzag look along the room.
  herringbone: /* glsl */ `
    const float WIDE = 0.09;
    vec2 u = vec2(q.x + q.y, q.y - q.x) * 0.70711 / WIDE, cell = floor(u);
    vec2 pu = vec2(slant(vec3(0.70711, 0.0, 0.70711), dx, dy), slant(vec3(-0.70711, 0.0, 0.70711), dx, dy)) / WIDE;
    float at = mod(cell.x - cell.y, 12.0);
    bool lies = at < 6.0;
    // Along the block from its end, across it, and which of them all it is.
    vec2 b = lies ? vec2(at + u.x - cell.x, u.y - cell.y) : vec2(mod(cell.y - cell.x - 1.0, 12.0) + u.y - cell.y, u.x - cell.x);
    vec2 pb = lies ? pu : pu.yx;
    vec2 id = lies ? vec2(cell.y, floor((cell.x - cell.y) / 12.0)) : vec2(cell.x, floor((cell.y - cell.x - 1.0) / 12.0) + 0.5);
    float seed = hash(vec3(id * 2.0, lies ? 3.0 : 8.0));
    vec2 off = min(b, vec2(6.0, 1.0) - b);
    float joint = max(edge_(off.x, 0.03, pb.x), edge_(off.y, 0.03, pb.y)) * smoothstep(0.7, 0.2, pb.y);
    float grain = grain_(b * WIDE, seed, pb * WIDE);
    // Wood is lighter or darker depending on which way it runs, and that is what shows the pattern from further off.
    float tone = mix(0.5, 0.62 * seed + (lies ? 0.38 : 0.0), smoothstep(1.2, 0.4, max(pu.x, pu.y)));
    s.colour = mix(vec3(0.27, 0.135, 0.058), vec3(0.56, 0.325, 0.155), 0.52 * grain + 0.48 * tone) * (1.0 - 0.62 * joint);
    s.rough = 0.36 + 0.20 * grain + 0.25 * joint;`,
  stone: /* glsl */ `
    float row = floor(q.y / 0.8), x = q.x + 0.6 * mod(row, 2.0);
    float seed = hash(vec3(row, floor(x / 1.2), 21.0));
    float joint = max(stripes(q.y, 0.8, 0.005, px.y), stripes(x, 1.2, 0.005, px.x));
    // Every slab is cut from somewhere else.
    vec3 c = vec3(q.x, seed * 37.0, q.y);
    float cloud = fbm(c * vec3(2.2, 1.0, 3.4));
    // Veins cross all slabs the same way, as if from one quarry, and are never thinner than a pixel.
    float bent = 0.6 * (c.x * 0.9 + c.z * 1.7 + 0.9 * noise(c * vec3(1.2, 1.0, 1.2)) + 0.16 * noise(c * vec3(4.5, 1.0, 4.5))) + seed * 9.0, wide = max(px.x, px.y);
    float vein = 1.0 - smoothstep(0.0, 0.016 + 1.5 * wide, abs(fract(bent) - 0.5));
    float thin = 1.0 - smoothstep(0.0, 0.010 + 2.5 * wide, abs(fract(bent * 1.7 + 0.4 * noise(c * vec3(2.6, 1.0, 2.6) + 13.0)) - 0.5));
    s.colour = vec3(0.60, 0.545, 0.465) * (0.90 + 0.09 * seed + 0.12 * cloud);
    s.colour = mix(s.colour, vec3(0.40, 0.31, 0.215), (0.42 * vein + 0.20 * thin) * smoothstep(0.25, 0.75, cloud) * smoothstep(0.05, 0.01, wide));
    s.colour = mix(s.colour, vec3(0.33, 0.285, 0.23), joint);
    s.rough = 0.40 + 0.12 * cloud + 0.2 * joint;`,
  // Chips of three sizes, each lying in a grid of its own, and turned so that no grid shows.
  terrazzo: /* glsl */ `
    float wide = max(px.x, px.y);
    s.colour = vec3(0.67, 0.60, 0.505) * (0.95 + 0.08 * fbm(vec3(q * 1.6, 4.0)));
    s.rough = 0.42;
    chips(s, mat2(0.921, 0.390, -0.390, 0.921) * q, 0.019, wide, 0.40);
    chips(s, mat2(0.643, 0.766, -0.766, 0.643) * q, 0.034, wide, 0.50);
    chips(s, mat2(0.276, -0.961, 0.961, 0.276) * q, 0.062, wide, 0.55);`,
};

/** `q` is the place on the wall, from its corner and from the floor, and `along` the way that the first of the two goes. */
const walls: Record<string, string> = {
  sage: 'painted(s, p, vec3(0.335, 0.385, 0.262));',
  clay: 'painted(s, p, vec3(0.545, 0.268, 0.165));',
  navy: 'painted(s, p, vec3(0.036, 0.062, 0.112));',
  slats: /* glsl */ `
    const float EVERY = 0.05, GAP = 0.013;
    float gap = stripes(q.x, EVERY, GAP, px.x), id = floor((q.x + 0.5 * GAP) / EVERY), near = smoothstep(EVERY * 0.45, EVERY * 0.15, px.x);
    // Half of a gap goes with the slat on either side, so that a pixel over an edge is lit like that edge.
    float side = clamp((q.x - id * EVERY) / (EVERY - GAP) * 2.0 - 1.0, -1.0, 1.0);
    float seed = hash(vec3(id, 6.0, z)), grain = grain_(vec2(q.y, q.x - id * EVERY), seed, px.yx);
    s.colour = mix(vec3(0.29, 0.155, 0.070), vec3(0.54, 0.325, 0.165), 0.55 * grain + 0.45 * mix(0.5, seed, near));
    // Light gets less far in at the sides.
    s.colour *= mix(0.92, 1.05 - 0.46 * pow(abs(side), 2.5), near);
    s.colour = mix(s.colour, vec3(0.022, 0.016, 0.012), gap);
    s.bump = along * -(0.25 + 0.75 * side * side) * side * near;
    s.rough = mix(0.58, 0.95, gap);`,
  // Washed with white, which is worn off here and there.
  brick: /* glsl */ `
    const vec2 SIZE = vec2(0.22, 0.0748);
    float row = floor(q.y / SIZE.y), x = q.x + mod(row, 2.0) * 0.5 * SIZE.x;
    vec2 c = vec2(x, q.y) / SIZE, id = floor(c), at = (c - id) * SIZE;
    // The joints wander a little, since they are done by hand.
    float bent = (noise(vec3(q * 21.0, z)) - 0.5) * 0.005 * smoothstep(0.02, 0.006, px.y);
    float bed = stripes(q.y + 0.0055 + bent, SIZE.y, 0.011, px.y), head = stripes(x + 0.0055 + bent, SIZE.x, 0.011, px.x);
    float joint = max(bed, head), near = smoothstep(0.024, 0.006, max(px.x, px.y));
    float seed = hash(vec3(id, 31.0 + z)), far = smoothstep(0.10, 0.03, px.x);
    vec3 n3 = vec3(q * vec2(13.0, 17.0), seed * 23.0 + z);
    float worn = fbm(n3) + 0.62 * (seed - 0.5);
    vec3 fired = mix(vec3(0.40, 0.215, 0.14), vec3(0.56, 0.37, 0.265), fract(seed * 7.0));
    s.colour = mix(fired, vec3(0.78, 0.695, 0.585) * mix(0.96, 0.90 + 0.13 * fract(seed * 5.0), far), mix(0.76, 1.0 - 0.68 * smoothstep(0.50, 0.86, worn), far));
    s.colour = mix(s.colour, vec3(0.56, 0.475, 0.375), joint);
    // Every brick stands out a little: its upper edge catches the light and under its lower one it is dark.
    vec2 off = min(at, SIZE - at);
    s.colour *= 1.0 - 0.26 * smoothstep(0.016, 0.004, SIZE.y - at.y) * near;
    vec2 slope = sign(SIZE * 0.5 - at) * smoothstep(0.014, 0.004, off) * 0.55;
    // Rough, and in the bigger dents as well as in the smaller ones.
    vec3 h = vec3(q * 46.0, seed * 9.0 + z);
    slope += (vec2(noise(h + vec3(0.4, 0.0, 0.0)), noise(h + vec3(0.0, 0.4, 0.0))) - noise(h)) * 0.75;
    s.bump = (along * slope.x + vec3(0.0, slope.y, 0.0)) * near;
    s.rough = 0.92;`,
};

/** Changes the skin of the floor and the walls of your home to what they are done in. The first of each is the skin as it is. */
export const finished = /* glsl */ `
uniform float done[4];
/** How much of the way \`to\` a pixel takes. */
float slant(vec3 to, vec3 dx, vec3 dy) { return abs(dot(to, dx)) + abs(dot(to, dy)) + 1e-4; }
/**
 * How much of a pixel lies on stripes that wide, the last bit of every so many metres. It is worked out over the whole
 * pixel and not at its middle, so nothing flickers however fine they get, and in the end their mean is left.
 */
float before_(float x, float every, float wide) { float k = floor(x / every); return k * wide + max(0.0, x - k * every - every + wide); }
float stripes(float x, float every, float wide, float px) {
  float on = clamp((before_(x + 0.5 * px, every, wide) - before_(x - 0.5 * px, every, wide)) / px, 0.0, 1.0);
  return mix(on, wide / every, smoothstep(0.4, 0.8, px / every));
}
/** The same at the edge of a single thing, \`off\` away from it. */
float edge_(float off, float wide, float px) { return clamp((wide * 0.5 - off) / px + 0.5, 0.0, 1.0) * min(1.0, wide / px); }
/** Of a board: \`q\` is along it and across it. Rings that were cut through, streaks and pores, each gone before it is finer than the picture. */
float grain_(vec2 q, float seed, vec2 px) {
  float slow = noise(vec3(q.x * 1.1 + seed * 40.0, q.y * 7.0, seed * 19.0));
  float rings = 0.5 + 0.5 * sin(6.2832 * (q.y * 13.0 + 5.0 * slow + seed * 9.0));
  float streaks = noise(vec3(q.x * 2.3 + seed * 70.0, q.y * 95.0, seed * 7.0));
  float pores = noise(vec3(q.x * 14.0, q.y * 420.0, seed * 31.0));
  return 0.5 + 0.46 * (slow - 0.5) + 0.24 * (rings - 0.5) * smoothstep(0.03, 0.01, px.y) + 0.50 * (streaks - 0.5) * smoothstep(0.009, 0.003, px.y)
    - 0.34 * smoothstep(0.58, 0.85, pores) * smoothstep(0.0024, 0.0008, px.y);
}
/** At most one chip in each square of a grid, and never over its edge, so that only one square has to be asked. */
void chips(inout Skin s, vec2 q, float size, float px, float share) {
  vec2 c = q / size, id = floor(c);
  float a = hash(vec3(id, size * 900.0)), b = hash(vec3(id, size * 900.0 + 5.0)), e = hash(vec3(id, size * 900.0 + 11.0));
  float r = 0.15 + 0.27 * b;
  vec2 o = c - id - 0.5 - (vec2(a, fract(b * 17.0)) - 0.5) * (0.96 - 2.0 * r);
  // Broken along straight lines: five of them, none quite where it should be.
  float turn = e * 6.2832, off = -1.0;
  for (int i = 0; i < 5; i++) {
    float to = turn + 1.2566 * float(i) + 0.8 * fract(a * (13.0 + 7.0 * float(i)));
    off = max(off, dot(o, vec2(cos(to), sin(to))) - r * (0.52 + 0.30 * fract(b * (11.0 + 5.0 * float(i)))));
  }
  float is = step(a, share) * clamp(-off * size / px + 0.5, 0.0, 1.0), near = smoothstep(0.55, 0.22, px / size);
  vec3 colour = e < 0.30 ? vec3(0.50, 0.205, 0.115) : e < 0.52 ? vec3(0.215, 0.225, 0.095) : e < 0.76 ? vec3(0.30, 0.285, 0.265) : e < 0.9 ? vec3(0.80, 0.745, 0.66) : vec3(0.42, 0.29, 0.17);
  s.colour = mix(s.colour, mix(vec3(0.41, 0.31, 0.22), colour * (0.85 + 0.3 * b), near), mix(share * 0.22, is, near));
}
/** Matt. What a roller leaves behind shows only close up. */
void painted(inout Skin s, vec3 p, vec3 colour) {
  s.colour = colour * (0.95 + 0.10 * fbm(p * 1.7));
  s.rough = 0.92;
}
void finish(inout Skin s, vec3 p, vec3 n) {
  // Before anything is decided, because within a branch not every pixel knows what its neighbour does.
  vec3 dx = dFdx(p), dy = dFdy(p);
  if (p.x < ${f(x0)} || p.x > ${f(SILL)} || p.y < ${f(y0 - 0.05)} || p.y > ${f(RIM)} || p.z < ${f(z0 - 0.05)} || p.z > ${f(z1 + 0.05)}) return;
  if (n.y > 0.5 && p.y < ${f(y0 + 0.02)}) {
    int which = int(done[0] + 0.5);
    vec2 q = p.xz - vec2(${f(x0)}, ${f(z0)}), px = vec2(slant(vec3(1.0, 0.0, 0.0), dx, dy), slant(vec3(0.0, 0.0, 1.0), dx, dy));
    ${cases(floor, floors)}
    return;
  }
  int side = n.z > 0.5 && p.z < ${f(z0 + 0.02)} ? 1 : n.z < -0.5 && p.z > ${f(z1 - 0.02)} ? 2 : n.x < -0.5 && abs(p.x - ${f(x1)}) < 0.02 ? 3 : 0;
  if (side == 0) return;
  int which = int((side == 1 ? done[1] : side == 2 ? done[2] : done[3]) + 0.5);
  // Told from the corners, where half a brick more on the one wall makes them go round into the other. \`z\` keeps the walls from being alike.
  vec3 along = side == 3 ? vec3(0.0, 0.0, 1.0) : vec3(-1.0, 0.0, 0.0);
  vec2 q = vec2(side == 3 ? p.z - ${f(z0 - 0.11)} : ${f(x1)} - p.x, p.y - ${f(y0)}), px = vec2(slant(along, dx, dy), slant(vec3(0.0, 1.0, 0.0), dx, dy));
  float z = float(side) * 3.0;
  ${cases(wall, walls)}
}`;
