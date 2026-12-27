import type { Door, Passage, Pose } from './door';
import { carry, carryVelocity, frame, goesThrough, openLeaf, seenFrom } from './door';
import type { Box, Doorway, Stuff, Vec, World } from './world';
import { add, turn } from './world';

/** Seconds per step. */
export const DT = 1 / 120;

export const BODY = { radius: 0.3, height: 1.75, eye: 1.62 };
/** Metres per second. */
const WALK = 3.6;
/** Off the ground, about 0.45 m up on the plaza and 2.75 m in the low world. */
export const JUMP = 3;
/** Feet push off with what weight gives them, so with less gravity it takes longer to get going and to stop. */
const GRIP = 3;
/** Metres per second squared that a body can steer with in the air. */
const AIR = 3;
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
}

/** What a mind gets back. */
export interface Senses {
  at: Vec;
  yaw: number;
  /** The doors of the world it is in. */
  doorways: readonly Doorway[];
}

/** `at` is between the feet. */
export interface Body extends Pose {
  velocity: Vec;
  /** What it stands on, or null in the air. */
  on: Stuff | null;
}

const clamp = (x: number, low: number, high: number): number => Math.min(high, Math.max(low, x));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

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

/** Where every body is, where the doors are and what each world allows. Knows nothing of screens or keyboards. */
export class Sim {
  readonly body: Body;
  private time = 0;
  private readonly solids = new Map<World, readonly Box[]>();
  private readonly passages = new Map<World, readonly Passage[]>();
  /** Where the body was a step ago, told as the world it is in now would tell it. */
  private was: Pose;
  /** The way back, if the last step led through a door. */
  private back: Passage | null = null;

  constructor(
    readonly worlds: readonly World[],
    doors: readonly Door[],
    start: Pose,
  ) {
    const home = (d: Doorway): World => worlds.find((w) => w.doorways.includes(d))!;
    for (const world of worlds) {
      const leaves = doors.filter((d) => world.doorways.includes(d.inner)).map((d) => openLeaf(d.inner));
      this.solids.set(world, [...world.solids, ...world.doorways.flatMap(frame), ...leaves]);
      this.passages.set(
        world,
        doors.flatMap((door) =>
          [
            { door, here: door.outer, there: door.inner, world: home(door.inner) },
            { door, here: door.inner, there: door.outer, world: home(door.outer) },
          ].filter((p) => world.doorways.includes(p.here)),
        ),
      );
    }
    this.body = { ...start, velocity: [0, 0, 0], on: null };
    this.was = start;
  }

  waysOut(of: World): readonly Passage[] {
    return this.passages.get(of)!;
  }

  /** Everything there is to bump into, with the frames and the open leaves. */
  solidsOf(world: World): readonly Box[] {
    return this.solids.get(world)!;
  }

  senses(): Senses {
    const { at, yaw, world } = this.body;
    return { at, yaw, doorways: world.doorways };
  }

  /** Turns the head at once, between steps. A mouse needs it: through steps that don't fall in with the screen's frames, a steady turn judders. */
  turn({ left, up }: Look): void {
    const { body, was } = this;
    const pitch = clamp(body.pitch + up, -STEEPEST, STEEPEST);
    this.was = { ...was, yaw: was.yaw + left, pitch: was.pitch + pitch - body.pitch };
    body.yaw += left;
    body.pitch = pitch;
  }

  step({ walk, look, jump }: Intent): void {
    const body = this.body;
    const was = { world: body.world, at: body.at, yaw: body.yaw, pitch: body.pitch };
    this.back = null;
    this.turn(look);
    this.was = was;
    this.time += DT;
    this.push(walk);
    if (jump && body.on) body.velocity = [body.velocity[0], JUMP, body.velocity[2]];
    this.moveAcross();
    this.cross();
    this.moveUpOrDown();
  }

  /** Between two steps, as for `eye`, the seconds since the start. */
  timeOf(between: number): number {
    return Math.max(0, this.time + (between - 1) * DT);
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
    const { velocity: v, on, yaw, world } = this.body;
    const much = Math.max(1, Math.hypot(walk.right, walk.ahead));
    const wish = turn([(walk.right / much) * WALK, 0, (-walk.ahead / much) * WALK], yaw);
    // In the air nothing slows a body down but its own steering.
    if (!on && wish[0] === 0 && wish[2] === 0) return;
    const [dx, dz] = [wish[0] - v[0], wish[2] - v[2]];
    const far = Math.hypot(dx, dz);
    const most = (on ? GRIP * world.gravity : AIR) * DT;
    const share = far > most ? most / far : 1;
    this.body.velocity = [v[0] + dx * share, v[1], v[2] + dz * share];
  }

  private moveAcross(): void {
    const body = this.body;
    let [x, y, z] = add(body.at, [body.velocity[0] * DT, 0, body.velocity[2] * DT]);
    let [vx, vy, vz] = body.velocity;
    const solids = this.solidsOf(body.world).filter((b) => b.max[1] > y + SKIN && b.min[1] < y + BODY.height - SKIN);
    // Twice, because getting out of one box can lead into the next one in a corner.
    for (let i = 0; i < 2; i++) {
      for (const b of solids) {
        const hit = overlap(b, x, z);
        if (!hit) continue;
        const [ox, oz] = hit.out;
        x += ox * hit.depth;
        z += oz * hit.depth;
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
    const through = this.waysOut(body.world).find((p) => goesThrough(p.here, this.was.at, body.at));
    if (!through) return;
    Object.assign(body, carry(through, body));
    body.velocity = carryVelocity(through, body.velocity);
    this.was = carry(through, this.was);
    this.back = this.waysOut(body.world).find((p) => p.here === through.there)!;
  }

  private moveUpOrDown(): void {
    const body = this.body;
    const { gravity } = body.world;
    const [x, from, z] = body.at;
    let y = from + body.velocity[1] * DT - (gravity * DT * DT) / 2;
    let rise = body.velocity[1] - gravity * DT;
    body.on = null;
    for (const b of this.solidsOf(body.world)) {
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
}
