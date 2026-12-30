import { Car, CAR } from './car';
import type { Passage, Pose } from './door';
import { carry, carryVelocity, goesThrough, placedAt, seenFrom, turned } from './door';
import type { Deed } from './things';
import type { Box, Doorway, Stuff, Vec, World } from './world';
import { add, minus, overlap, turn } from './world';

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
export const AIR = 3;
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
/**
 * All the way back to the door, on a road without an end. Marks are left every `apart` metres, and whoever is as `near` as
 * that to an older one, along the road, has only gone there and back since. `out` is how far before the door it ends. `gain`,
 * `most` and `least` are speeds: it takes a few seconds from wherever they are, and slows down by `share` of what is left.
 * `turns` is how fast it turns a car, in radians a second: it may have turned round since.
 */
const WIND = { apart: 1, near: 1.5, out: 2.2, gain: 500, most: 700, least: 4, share: 2, turns: 4 };
const STEEPEST = Math.PI / 2 - 0.02;
/** Closer than this counts as touching, not as being inside. */
export const SKIN = 1e-4;
/** The most that a car pushes anybody by in a step, in metres, or it could be through a parapet at their back. */
const PUSH = 0.05;
/** Seconds that the eyes take into a car and out of it. */
const GLIDE = 0.45;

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
  /** The words, for as long as it takes to say them. None yet (`''`) is to be about to say something. */
  say?: string;
  /** To hold the sail up, for as long as it goes on. */
  sail?: boolean;
  /** To pick up what is before the eyes or put down what is held, and to get into a car or out of it. Only its beginning counts. */
  use?: boolean;
  /** To go back the way they came to the door, and out of it, for as long as it goes on. Only a road without an end takes them. */
  rewind?: boolean;
  /** To decorate the place they are in, if it is theirs, for as long as it goes on: they reach further, and get hold of what hangs and lies there too. */
  decorate?: boolean;
  /** What they do to it, once. */
  deed?: Deed;
}

/** Where somebody was, and the car if they sat in it. */
interface Mark {
  at: Vec;
  /** Whether they stood on ground that holds. */
  on: boolean;
  car: { yaw: number; heights: readonly [number, number] } | null;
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
  /** Whose words it makes out, if they say something. */
  heard: readonly Readonly<Body>[];
}

/** `at` is between the feet. */
export interface Body extends Pose {
  velocity: Vec;
  /** What it stands on, or null in the air. */
  on: Stuff | null;
  waving: boolean;
  /** `''` is to be about to. */
  saying: string | null;
  /** Whether it has its sail up. */
  sailing: boolean;
}

const clamp = (x: number, low: number, high: number): number => Math.min(high, Math.max(low, x));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** What a wind that is so much faster than a body does to its sail. */
const gust = (faster: number): number => clamp(SAIL.gust.share * faster, 0, SAIL.gust.most);

/** The rest of what is there: what to bump into, where the doors lead and what drives about. */
export interface Surroundings {
  waysOut(of: World): readonly Passage[];
  solidsOf(world: World): readonly Box[];
  readonly car: Car | null;
}

/** Somebody with a body, whoever or whatever moves it. */
export class Someone {
  readonly body: Body;
  /** Where the body was a step ago, told as the world it is in now would tell it. */
  private was: Pose;
  /** The way back, if the last step led through a door. */
  private back: Passage | null = null;
  /** Where the body has been since a run-up ago, in a world where falls run backwards. */
  private readonly trail: Mark[] = [];
  /** The way to the door they came in by and out of it, on a road without an end. */
  private way: Mark[] = [];
  /** The same as it was when they left the ground, for as long as they are off it. */
  private firm: Mark[] | null = null;
  /** How fast they go back along it, in metres per second. */
  private winds = 0;
  /** Whether they are out and still hold on to it. Until they let go they stand, or whoever runs on would be in again at once. */
  private wound = false;
  /** Whether it is on its way back from a fall. */
  rewinding = false;
  /** Whether a pad has hold of it. */
  thrown = false;
  /** What they sit in. */
  car: Car | null = null;
  /** On the way into a car or out of it: how far the eyes still are from where they belong, and for how many seconds. */
  private glide = { off: [0, 0, 0] as Vec, left: 0 };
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
  step({ walk, look, jump, wave, say, sail, rewind }: Intent, shove: Vec): void {
    const body = this.body;
    const was = { world: body.world, at: body.at, yaw: body.yaw, pitch: body.pitch };
    this.back = null;
    this.turn(look);
    this.was = was;
    this.thrown = false;
    body.saying = say ?? null;
    body.sailing = !!sail && !this.rewinding && this.hasRoom();
    this.glide.left = Math.max(0, this.glide.left - DT);
    if (this.winds || (rewind && !this.wound && !this.rewinding && this.away)) return this.windBack(!!rewind);
    if (this.rewinding) return this.goBack();
    this.wound &&= !!rewind;
    if (this.wound) [walk, jump] = [{ right: 0, ahead: 0 }, false];
    body.waving = wave;
    const { car } = this;
    if (car) {
      body.sailing = false;
      const { yaw } = car;
      car.drive(walk, jump);
      body.at = add(body.at, [body.velocity[0] * DT, 0, body.velocity[2] * DT]);
      // The look goes along with it, and it is through a door before it bumps into what stands there.
      body.yaw += car.yaw - yaw;
      this.cross();
      const slant = car.yaw - body.yaw;
      car.bump();
      body.yaw = car.yaw - slant;
      // It may have been pushed back out.
      const back = this.back as Passage | null;
      if (back && seenFrom(back.here, body.at)[2] < 0) this.go(back, null);
    } else {
      this.push(walk);
      this.sail();
      if (jump && body.on) body.velocity = [body.velocity[0], body.world.jump ?? JUMP, body.velocity[2]];
      this.moveAcross(shove);
    }
    if (!this.back) this.cross();
    if (car) car.moveUpOrDown();
    else this.moveUpOrDown();
    this.throw();
    this.remember();
    this.goRound();
  }

  /** About how many metres it is back to the door, on a road without an end. */
  get away(): number {
    return this.body.world.forever ? this.way.length * WIND.apart : 0;
  }

  /** Between two steps, the eye. `between` goes from 0, a step ago, to 1, now. */
  eye(between: number): Pose {
    const feet = this.feet(between);
    if (!this.car && this.glide.left === 0) return { ...feet, at: add(feet.at, [0, BODY.eye, 0]) };
    const at = add(feet.at, this.over(between));
    // Whoever gets into a car that stands in a doorway, or out of it, may come from the other side of it.
    const way = this.round.waysOut(feet.world).find(({ here }) => {
      const [x, , z] = seenFrom(here, at);
      return z < 0 && Math.abs(x) < 1 && seenFrom(here, feet.at)[2] >= 0;
    });
    return way ? carry(way, { ...feet, at }) : { ...feet, at };
  }

  /** How far over the ground the eyes are, and to what side: a car leans with it, and on the way into it or out of it they go from the one place to the other. */
  private over(between: number): Vec {
    const { car } = this;
    let over: Vec = [0, BODY.eye, 0];
    if (car) {
      const lean = mix(car.before.tilt, car.tilt, between);
      over = turn([0, CAR.eye * Math.cos(lean), CAR.eye * Math.sin(lean)], this.seat(between).yaw);
    }
    const t = Math.min(1, Math.max(0, this.glide.left + (1 - between) * DT) / GLIDE);
    return this.glide.left ? add(over, this.glide.off.map((d) => d * t * t * (3 - 2 * t)) as unknown as Vec) : over;
  }

  /** The same for the place between the feet, or for the middle of the car. */
  private feet(between: number): Pose {
    const { was, body, back } = this;
    const pose: Pose = {
      world: body.world,
      at: [mix(was.at[0], body.at[0], between), mix(was.at[1], body.at[1], between), mix(was.at[2], body.at[2], between)],
      yaw: mix(was.yaw, body.yaw, between),
      pitch: mix(was.pitch, body.pitch, between),
    };
    // The body is through the door already, but the eye may still be a hair before it.
    return back && seenFrom(back.here, pose.at)[2] < 0 ? carry(back, pose) : pose;
  }

  /** The same for the car they sit in: where it is, and how it is turned. */
  seat(between: number): Pose {
    const { yaw, before } = this.car!;
    const feet = this.feet(between);
    return { ...feet, yaw: feet.yaw - mix(this.was.yaw - before.yaw, this.body.yaw - yaw, between), pitch: 0 };
  }

  /** Into a car, from wherever they stand. */
  enter(car: Car): void {
    const { body } = this;
    const from = this.eyeIn(car.world);
    this.car = car;
    this.move(car, from);
    car.driver = this;
    body.on = 'thing';
  }

  /** Out of it, to where there is room. Without any they stay in. */
  leave(): void {
    const { car, body } = this;
    const there = body.on && car!.slow ? car!.beside((world, at) => this.fits(world, at)) : null;
    if (!there) return;
    const from = this.eyeIn(there.world);
    car!.leave();
    this.car = null;
    this.move(there, from);
    body.on = null;
  }

  /** The eye, told as another world would tell it if it isn't in that. */
  private eyeIn(world: World): Pose {
    const eye = this.eye(1);
    const way = eye.world === world ? null : this.round.waysOut(eye.world).find((w) => w.world === world);
    return way ? carry(way, eye) : eye;
  }

  private move({ world, at }: { world: World; at: Vec }, from: Pose): void {
    const { body } = this;
    Object.assign(body, { world, at, yaw: from.yaw, velocity: [0, 0, 0], sailing: false });
    this.was = { world, at, yaw: from.yaw, pitch: from.pitch };
    this.back = null;
    this.trail.length = 0;
    // If they were still on the way somewhere, that is over.
    this.glide.left = 0;
    this.glide = { off: minus(from.at, add(at, this.over(1))), left: GLIDE };
  }

  /** Where somebody can stand there, if they can: with room for them, and on ground that is no trap. */
  private fits(world: World, [x, y, z]: Vec): Vec | null {
    const near = this.round.solidsOf(world).filter((b) => b.max[1] > y - 1 && b.min[1] < y + BODY.height && overlap(b, x, z, BODY.radius));
    const floors = near.filter((b) => b.max[1] <= y + 0.35);
    const floor = Math.max(...floors.map((b) => b.max[1]));
    // With their middle over it, or they would stand on an edge.
    if (!floors.some((b) => overlap(b, x, z, SKIN)) || near.some((b) => !floors.includes(b) && b.min[1] < floor + BODY.height)) return null;
    return floors.some((b) => b.max[1] === floor && b.of === world.rewind?.on) ? null : [x, floor, z];
  }

  /** What there is to bump into: a car that they don't sit in, and everything solid after it, because that has the last word. */
  private solids(): readonly Box[] {
    const { world } = this.body;
    const { car } = this.round;
    const boxes = car && car !== this.car ? car.boxesIn(world) : [];
    return boxes.length ? [...boxes, ...this.round.solidsOf(world)] : this.round.solidsOf(world);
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
    const solids = this.solids().filter((b) => b.max[1] > y + SKIN && b.min[1] < y + BODY.height - SKIN);
    this.wall = null;
    // Twice, because getting out of one box can lead into the next one in a corner.
    for (let i = 0; i < 2; i++) {
      for (const b of solids) {
        const hit = overlap(b, x, z, BODY.radius);
        if (!hit) continue;
        const [ox, oz] = hit.out;
        const much = b.round ? Math.min(PUSH, hit.depth) : hit.depth;
        x += ox * much;
        z += oz * much;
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
    if (through) this.go(through, this.round.waysOut(through.world).find((p) => p.here === through.there)!);
  }

  private go(through: Passage, back: Passage | null): void {
    const { body } = this;
    Object.assign(body, carry(through, body));
    body.velocity = carryVelocity(through, body.velocity);
    this.was = carry(through, this.was);
    this.back = back;
    this.trail.length = 0;
    this.firm = null;
    this.glide.off = carryVelocity(through, this.glide.off);
    this.car?.cross(through);
    const level = through.there.at[1] - through.here.at[1];
    if (this.winds) {
      this.way = this.way.map(({ at, on, car }) => ({
        at: carry(through, { ...body, at }).at,
        on,
        car: car && { yaw: car.yaw + turned(through), heights: [car.heights[0] + level, car.heights[1] + level] },
      }));
    } else {
      const out = placedAt(through.there, [0, 0, -WIND.out]);
      this.way = body.world.forever ? [{ ...this.mark(true), at: out }, this.mark(true)] : [];
    }
  }

  private moveUpOrDown(): void {
    const body = this.body;
    const { gravity } = body.world;
    const [x, from, z] = body.at;
    let y = from + body.velocity[1] * DT - (gravity * DT * DT) / 2;
    let rise = body.velocity[1] - gravity * DT;
    body.on = null;
    for (const b of this.solids()) {
      const hit = overlap(b, x, z, BODY.radius);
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
    trail.push(this.mark(held));
    if (world.forever) this.leaveMark(held);
    // It starts on ground that holds, so that a fall leads back neither into the one before nor to where a pad throws.
    if (held) while (trail.length > REWIND.runUp || !trail[0]!.on) trail.shift();
    this.rewinding = fell;
  }

  private mark(on: boolean): Mark {
    return { at: this.body.at, on, car: this.car ? { yaw: this.car.yaw, heights: this.car.heights } : null };
  }

  private leaveMark(on: boolean): void {
    const { way, body } = this;
    if (on) this.firm = null;
    else this.firm ??= [...way];
    const last = way.at(-1);
    if (last && Math.hypot(...minus(last.at, body.at)) < WIND.apart) {
      if (last.on || !on) return;
      // Where they come down there is one instead of that, or whoever hops all the way would have stood nowhere.
      way.pop();
    }
    const been = way.findIndex(({ at }) => Math.abs(at[0] - body.at[0]) < WIND.near);
    if (been >= 0 && been < way.length - 1) way.length = been + 1;
    else way.push(this.mark(on));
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
    // Whoever has gone round needn't go all the way back round.
    for (const way of [this.way, this.firm ?? []]) {
      const first = way.findIndex(({ at }) => at[0] >= forever.from);
      if (first >= 0) way.length = first;
    }
  }

  /** The way it came, faster, and without anything that could be in the way. */
  private goBack(): void {
    const { body, trail } = this;
    trail.length = Math.max(1, trail.length - (trail.length > REWIND.slow ? Math.max(2, Math.ceil((2 * trail.length) / REWIND.long)) : 1));
    const { at, car } = trail.at(-1)!;
    this.rewinding = trail.length > 1;
    if (car) this.putCar(car);
    // The way to the door doesn't lead through the fall.
    if (!this.rewinding && this.firm) [this.way, this.firm] = [this.firm, null];
    if (!this.rewinding) while (this.way.length > 1 && this.way.at(-1)!.at[0] > at[0]) this.way.pop();
    body.velocity = this.rewinding ? [(at[0] - body.at[0]) / DT, (at[1] - body.at[1]) / DT, (at[2] - body.at[2]) / DT] : [0, 0, 0];
    body.at = at;
    body.on = null;
  }

  private putCar({ yaw, heights }: NonNullable<Mark['car']>): void {
    if (!this.car) return;
    this.car.still();
    this.body.yaw += yaw - this.car.yaw;
    this.car.set(yaw, heights);
  }

  /** The same all the way to the door and out of it. If they have had enough on the way, it ends where they next stood. */
  private windBack(on: boolean): void {
    const { body, way, car } = this;
    const from = body.at;
    this.winds = Math.min(this.winds + WIND.gain * DT, clamp(way.length * WIND.share, WIND.least, WIND.most));
    let left = this.winds * DT;
    let now: Mark = this.mark(false);
    let there = false;
    while (left > 0 && !there) {
      const next = way.at(-1)!;
      const far = Math.hypot(...minus(next.at, now.at));
      const t = far > left ? left / far : 1;
      const at = add(now.at, minus(next.at, now.at).map((d) => d * t) as unknown as Vec);
      if (car) {
        const to = next.car ?? { yaw: now.car!.yaw, heights: [next.at[1], next.at[1]] };
        const by = to.yaw - now.car!.yaw;
        const [front, back] = [0, 1].map((i) => mix(now.car!.heights[i]!, to.heights[i]!, t)) as [number, number];
        const turns = WIND.turns * DT - Math.abs(now.car!.yaw - car.yaw);
        now = { at, on: false, car: { yaw: now.car!.yaw + clamp(Math.atan2(Math.sin(by), Math.cos(by)) * t, -turns, turns), heights: [front, back] } };
      } else now = { at, on: false, car: null };
      left -= far;
      if (t < 1) break;
      there = way.length === 1 || (!on && next.on);
      if (!there) way.pop();
    }
    if (now.car) this.putCar(now.car);
    body.at = now.at;
    body.velocity = there ? [0, 0, 0] : (minus(now.at, from).map((d) => d / DT) as unknown as Vec);
    body.on = null;
    this.trail.length = 0;
    this.firm = null;
    this.cross();
    this.rewinding = !there;
    if (there) this.winds = 0;
    this.wound = there && on;
  }
}
