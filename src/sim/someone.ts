import type { Passage, Pose } from './door';
import { carry, carryVelocity, goesThrough, seenFrom } from './door';
import type { Box, Doorway, Stuff, Vec, World } from './world';
import { add, turn } from './world';

/** Seconds per step. */
export const DT = 1 / 120;

export const BODY = { radius: 0.3, height: 1.75, eye: 1.62 };
/** Metres per second. */
export const WALK = 3.6;
/** Off the ground, about 0.45 m up on the plaza and 2.75 m in the low world. A world may have a harder one of its own. */
export const JUMP = 3;
/** Feet push off with what weight gives them, so with less gravity it takes longer to get going and to stop. */
const GRIP = 3;
/** The same for feet that are faster than they can run here: they only slide, but the faster, the more it slows them down. */
const SLIDE = 0.8;
/** Metres per second squared that a body can steer with in the air. */
const AIR = 3;
/**
 * A sail held up over the head, whatever world it is in. `hold` is how much of a fall it takes away, in shares a second:
 * so where there is less weight it sinks slower. `glide` is how fast a body can steer under it, in metres per second.
 * `gust` is how a wind gets hold of it: in shares of what the body is slower by, a second, and in metres per second squared at most.
 */
const SAIL = { hold: 2.45, glide: 7, gust: { share: 0.35, most: 10 } };
/**
 * Within how many metres of a door there is no room for it, and how many seconds before that a body begins to fold it.
 * It is so much further off before it is up again, or whoever stops there would fold and open it by turns.
 */
const NARROW = { near: 2.5, before: 0.4, again: 2 };
/** How high above a pad it still gets hold of a body, in metres: higher than any jump there, so that nobody misses it for joy. */
const REACH = 3;
/**
 * In steps. `runUp` is how long before a fall it leads back to, so that there is a run-up for the next try, also for
 * whoever falls again and again, each time a little slower. For the last `slow` of them it goes back no faster than it came,
 * before that twice as fast, and faster still where there are more than `long` left, after a long flight.
 */
const REWIND = { runUp: 2 / DT, slow: 0.5 / DT, long: 3 / DT };
const STEEPEST = Math.PI / 2 - 0.02;
/** Closer than this counts as touching, not as being inside. */
const SKIN = 1e-4;

/** Radians to turn by, to the left and up. */
export interface Look {
  left: number;
  up: number;
}

/** What a mind wants its body to do, whoever or whatever the mind is. */
export interface Intent {
  /** To the right and ahead, each from -1 to 1. */
  walk: { right: number; ahead: number };
  look: Look;
  jump: boolean;
  /** For as long as it goes on. */
  wave: boolean;
  /** The words, for as long as it takes to say them. */
  say?: string;
  /** To hold the sail up, for as long as it goes on. */
  sail?: boolean;
  /** To pick up what is before the eyes, or put down what is held. Only its beginning counts. */
  use?: boolean;
}

/** What a mind gets back. */
export interface Senses {
  at: Vec;
  yaw: number;
  pitch: number;
  /** Whether it has ground under its feet. */
  stands: boolean;
  /** The doors of the world it is in. */
  doorways: readonly Doorway[];
  /** Whoever it can see or hear. */
  others: readonly Readonly<Body>[];
}

/** `at` is between the feet. */
export interface Body extends Pose {
  velocity: Vec;
  /** What it stands on, or null in the air. */
  on: Stuff | null;
  waving: boolean;
  saying: string | null;
  /** Whether it has its sail up. */
  sailing: boolean;
}

const clamp = (x: number, low: number, high: number): number => Math.min(high, Math.max(low, x));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** What a wind that is so much faster than a body does to its sail. */
const gust = (faster: number): number => clamp(SAIL.gust.share * faster, 0, SAIL.gust.most);

/** The way out of a box for an upright cylinder, seen from above: how deep it is in, and which way is out. */
function overlap(b: Box, x: number, z: number): { depth: number; out: [number, number] } | null {
  const dx = x - clamp(x, b.min[0], b.max[0]);
  const dz = z - clamp(z, b.min[2], b.max[2]);
  const far = Math.hypot(dx, dz);
  if (far >= BODY.radius) return null;
  if (far > 0) return { depth: BODY.radius - far, out: [dx / far, dz / far] };
  // The middle itself is inside, so the nearest side is the way out.
  const sides: [number, [number, number]][] = [
    [x - b.min[0], [-1, 0]],
    [b.max[0] - x, [1, 0]],
    [z - b.min[2], [0, -1]],
    [b.max[2] - z, [0, 1]],
  ];
  const [near, out] = sides.reduce((a, c) => (c[0] < a[0] ? c : a));
  return { depth: BODY.radius + near, out };
}

/** The rest of what is there: what to bump into and where the doors lead. */
export interface Surroundings {
  waysOut(of: World): readonly Passage[];
  solidsOf(world: World): readonly Box[];
}

/** Somebody with a body, whoever or whatever moves it. */
export class Someone {
  readonly body: Body;
  /** Where the body was a step ago, told as the world it is in now would tell it. */
  private was: Pose;
  /** The way back, if the last step led through a door. */
  private back: Passage | null = null;
  /** Where the body has been since a run-up ago, in a world where falls run backwards. */
  private readonly trail: { at: Vec; on: boolean }[] = [];
  /** Whether it is on its way back from a fall. */
  rewinding = false;
  /** Whether a pad has hold of it. */
  thrown = false;
  /** The way out of the wall that it ran into in the last step, if any. */
  private wall: readonly [number, number] | null = null;

  constructor(
    private readonly round: Surroundings,
    start: Pose,
  ) {
    this.body = { ...start, velocity: [0, 0, 0], on: null, waving: false, saying: null, sailing: false };
    this.was = start;
  }

  /** Turns the head at once, between steps. A mouse needs it: through steps that don't fall in with the screen's frames, a steady turn judders. */
  turn({ left, up }: Look): void {
    const { body, was } = this;
    const pitch = clamp(body.pitch + up, -STEEPEST, STEEPEST);
    this.was = { ...was, yaw: was.yaw + left, pitch: was.pitch + pitch - body.pitch };
    body.yaw += left;
    body.pitch = pitch;
  }

  /** `shove` is how others push it aside, in metres per second. */
  step({ walk, look, jump, wave, say, sail }: Intent, shove: Vec): void {
    const body = this.body;
    const was = { world: body.world, at: body.at, yaw: body.yaw, pitch: body.pitch };
    this.back = null;
    this.turn(look);
    this.was = was;
    this.thrown = false;
    body.saying = say ?? null;
    body.sailing = !!sail && !this.rewinding && this.hasRoom();
    if (this.rewinding) return this.goBack();
    this.push(walk);
    this.sail();
    if (jump && body.on) body.velocity = [body.velocity[0], body.world.jump ?? JUMP, body.velocity[2]];
    body.waving = wave;
    this.moveAcross(shove);
    this.cross();
    this.moveUpOrDown();
    this.throw();
    this.remember();
    this.goRound();
  }

  /** Between two steps, the eye. `between` goes from 0, a step ago, to 1, now. */
  eye(between: number): Pose {
    const { was, body, back } = this;
    const pose: Pose = {
      world: body.world,
      at: [mix(was.at[0], body.at[0], between), mix(was.at[1], body.at[1], between) + BODY.eye, mix(was.at[2], body.at[2], between)],
      yaw: mix(was.yaw, body.yaw, between),
      pitch: mix(was.pitch, body.pitch, between),
    };
    // The body is through the door already, but the eye may still be a hair before it.
    return back && seenFrom(back.here, pose.at)[2] < 0 ? carry(back, pose) : pose;
  }

  private push(walk: Intent['walk']): void {
    const { velocity: v, on, yaw, world, sailing } = this.body;
    const far = Math.hypot(walk.right, walk.ahead);
    // In the air nothing slows a body down but its own steering.
    if (!on && far === 0) return;
    let { from, top, gain } = world.run ?? { from: WALK, top: WALK, gain: 0 };
    let way = turn([walk.right / Math.max(1, far), 0, -walk.ahead / Math.max(1, far)], yaw);
    if (world.run && on && this.wall) {
      // Whoever runs into a wall or a rail at a slant runs on along it, or it would take the speed it took so long to get.
      const [ox, oz] = this.wall;
      const along = way[2] * ox - way[0] * oz;
      const much = Math.min(1, far);
      if (way[0] * ox + way[2] * oz < 0 && Math.abs(along) > 0.7 * much) way = [-oz * Math.sign(along) * much, 0, ox * Math.sign(along) * much];
    }
    /** How fast it is going the way it wants to go. */
    const going = far && (v[0] * way[0] + v[2] * way[2]) / Math.min(1, far);
    if (sailing && !on) from = Math.max(from, SAIL.glide);
    if (sailing && on && far && world.wind) {
      // Feet that go with the wind get as fast as it is. Against it they don't notice the sail.
      const swept = (world.wind[0] * way[0] + world.wind[2] * way[2]) / Math.min(1, far);
      top = Math.max(top, swept);
      gain += gust(swept - going);
    }
    const pace = on ? Math.min(top, Math.max(from, going + gain * DT)) : Math.max(from, going);
    const [dx, dz] = [way[0] * pace - v[0], way[2] * pace - v[2]];
    const off = Math.hypot(dx, dz);
    // A little over the top is only rounding.
    const over = Math.hypot(v[0], v[2]) / top;
    const hold = over > 1.001 ? SLIDE * over : GRIP;
    const most = (on ? hold * world.gravity : AIR) * DT;
    const share = off > most ? most / off : 1;
    this.body.velocity = [v[0] + dx * share, v[1], v[2] + dz * share];
  }

  private hasRoom(): boolean {
    const { world, at, velocity, sailing } = this.body;
    const far = NARROW.near + NARROW.before * Math.hypot(velocity[0], velocity[2]) + (sailing ? 0 : NARROW.again);
    return world.doorways.every((d) => Math.hypot(...seenFrom(d, at)) > far);
  }

  /** Off the ground: a fall gets slow, and the wind takes the body along. */
  private sail(): void {
    const { velocity: v, on, world, sailing } = this.body;
    if (!sailing || on) return;
    const [wx, , wz] = world.wind ?? [0, 0, 0];
    const wind = Math.hypot(wx, wz);
    const [x, z] = wind ? [wx / wind, wz / wind] : [0, 0];
    const more = gust(wind - (v[0] * x + v[2] * z)) * DT;
    this.body.velocity = [v[0] + x * more, v[1] - Math.min(0, v[1]) * SAIL.hold * DT, v[2] + z * more];
  }

  private moveAcross(shove: Vec): void {
    const body = this.body;
    let [x, y, z] = add(body.at, [(body.velocity[0] + shove[0]) * DT, 0, (body.velocity[2] + shove[2]) * DT]);
    let [vx, vy, vz] = body.velocity;
    const solids = this.round.solidsOf(body.world).filter((b) => b.max[1] > y + SKIN && b.min[1] < y + BODY.height - SKIN);
    this.wall = null;
    // Twice, because getting out of one box can lead into the next one in a corner.
    for (let i = 0; i < 2; i++) {
      for (const b of solids) {
        const hit = overlap(b, x, z);
        if (!hit) continue;
        const [ox, oz] = hit.out;
        x += ox * hit.depth;
        z += oz * hit.depth;
        // In the air, what only the head meets holds it up until it has come down below, and then it goes on as fast: under
        // the wall over a door, say.
        if (!body.on && b.min[1] > y) continue;
        this.wall = hit.out;
        const into = Math.min(0, vx * ox + vz * oz);
        vx -= into * ox;
        vz -= into * oz;
      }
    }
    body.at = [x, y, z];
    body.velocity = [vx, vy, vz];
  }

  private cross(): void {
    const body = this.body;
    const through = this.round.waysOut(body.world).find((p) => goesThrough(p.here, this.was.at, body.at));
    if (!through) return;
    Object.assign(body, carry(through, body));
    body.velocity = carryVelocity(through, body.velocity);
    this.was = carry(through, this.was);
    this.back = this.round.waysOut(body.world).find((p) => p.here === through.there)!;
    this.trail.length = 0;
  }

  private moveUpOrDown(): void {
    const body = this.body;
    const { gravity } = body.world;
    const [x, from, z] = body.at;
    let y = from + body.velocity[1] * DT - (gravity * DT * DT) / 2;
    let rise = body.velocity[1] - gravity * DT;
    body.on = null;
    for (const b of this.round.solidsOf(body.world)) {
      const hit = overlap(b, x, z);
      // Walls are touched all the time, and they are nothing to stand on.
      if (!hit || hit.depth < SKIN) continue;
      if (from >= b.max[1] - SKIN && y <= b.max[1]) {
        y = b.max[1];
        rise = 0;
        body.on = b.of;
      } else if (from + BODY.height <= b.min[1] + SKIN && y + BODY.height > b.min[1]) {
        y = b.min[1] - BODY.height;
        rise = Math.min(0, rise);
      }
    }
    body.at = [x, y, z];
    body.velocity = [body.velocity[0], rise, body.velocity[2]];
  }

  /** Pads send off whoever comes over them. */
  private throw(): void {
    const body = this.body;
    const [x, y, z] = body.at;
    for (const { min, max, throws } of body.world.solids) {
      if (!throws || x < min[0] || x > max[0] || z < min[2] || z > max[2] || y < max[1] - SKIN || y > max[1] + REACH) continue;
      const { axis, ahead, up } = throws;
      const v = body.velocity;
      // From standing it is where you look.
      const way = Math.abs(v[axis]) > 0.5 ? v[axis] : turn([0, 0, -1], body.yaw)[axis];
      if (up && way * ahead <= 0) continue;
      const along = up ? ahead : Math.sign(way) * ahead;
      body.velocity = [axis === 0 ? along : 0, up ?? v[1], axis === 2 ? along : 0];
      if (up) body.on = null;
      this.thrown = true;
    }
  }

  private remember(): void {
    const { at, on, world } = this.body;
    const { trail } = this;
    if (!world.rewind) return;
    const { on: onto, below, within: [x0, z0, x1, z1] } = world.rewind;
    const fell = on === onto || at[1] < below || at[0] < x0 || at[0] > x1 || at[2] < z0 || at[2] > z1;
    const held = on !== null && !fell && !this.thrown;
    trail.push({ at, on: held });
    // It starts on ground that holds, so that a fall leads back neither into the one before nor to where a pad throws.
    if (held) while (trail.length > REWIND.runUp || !trail[0]!.on) trail.shift();
    this.rewinding = fell;
  }

  /** From now on a fall leads back to here, and no further. */
  settle(): void {
    this.trail.splice(0, this.trail.length - 1);
  }

  /** Back to the beginning of a stretch without an end, with all that is known of where it was, so that nothing shows. */
  private goRound(): void {
    const { body, was, trail } = this;
    const { forever } = body.world;
    if (!forever || body.at[0] < forever.from + forever.length) return;
    const back = (at: Vec): Vec => [at[0] - forever.length, at[1], at[2]];
    body.at = back(body.at);
    this.was = { ...was, at: back(was.at) };
    for (const t of trail) t.at = back(t.at);
  }

  /** The way it came, faster, and without anything that could be in the way. */
  private goBack(): void {
    const { body, trail } = this;
    trail.length = Math.max(1, trail.length - (trail.length > REWIND.slow ? Math.max(2, Math.ceil((2 * trail.length) / REWIND.long)) : 1));
    const { at } = trail.at(-1)!;
    this.rewinding = trail.length > 1;
    body.velocity = this.rewinding ? [(at[0] - body.at[0]) / DT, (at[1] - body.at[1]) / DT, (at[2] - body.at[2]) / DT] : [0, 0, 0];
    body.at = at;
    body.on = null;
  }
}
