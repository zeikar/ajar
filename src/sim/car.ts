import type { Passage } from './door';
import { carry, goesThrough, placedAt, seenFrom, turned } from './door';
import type { Intent, Someone, Surroundings } from './someone';
import { AIR, DT, JUMP, SKIN, WALK } from './someone';
import type { Box, Doorway, Place, Stuff, Vec, World } from './world';
import { add, entry, overlap, turn } from './world';

/**
 * Seen from above it is a few circles in a row, so that it slides along a wall, a rail or the frame of a door, and turns
 * along it by itself. `high` is as high as somebody can stand on, `tall` as high as whoever sits in it, and `eye` where
 * their eyes are.
 */
export const CAR = { circles: [0.7, 0.35, 0, -0.35, -0.7], radius: 0.65, axle: 0.85, high: 0.95, tall: 1.5, eye: 1.28 };
/** Metres per second ahead and back, and how much is gained in a second. Where feet get faster, wheels do by that much more. */
const SPEED = { top: 10, back: 4, gain: 5, more: 1.2 };
/** Metres per second squared: what it loses when nobody drives, and when they brake. */
const [ROLL, BRAKE] = [3, 14];
/** What the wheels hold with, as a share of the weight, and with how much of it they take a bend. */
const [GRIP, BEND] = [3, 2];
/** The narrowest bend, as metres from its middle, and the seconds that the wheels take to turn all the way. */
const [ROUND, TURN] = [2.4, 0.22];
/** Radians per second that it turns by in the air, and where it can go neither ahead nor back, so that it gets out of there. After so many seconds. */
const [SPIN, SCRUB, STUCK] = [1.1, 0.5, 0.15];
/** Wheels get up on that. No more, or they would climb the rails of the neon road. */
const STEP = 0.31;
/**
 * The same for what is more than `high` over the ground that it took off from: that it has to jump over by itself, all but
 * a hair, or what is too high to jump onto for anybody else would not be for a car.
 */
const HOP = { high: 0.5, up: 0.05 };
/** How far to the side of its middle line it still rests on something. Whatever is further out it slides off. */
const RESTS = 0.3;
/** How fast it gets out of what it came down beside, in metres a step. */
const EASE = 0.04;
/** Metres per second that they do it with. */
const RISE = 3;
/** How much higher one axle can be than the other. */
const STEEP = 1.2;
/**
 * From how far off and at what slant it finds the way into a door by itself, as long as nobody steers. `aside` is how far
 * from the middle of the opening it may be heading, and `more` how much further with every metre that it is away. Then
 * it goes on until it is up to `most` at a slant, because to come in straight it has to swing round first.
 */
const FINDS = { far: 7, slant: 0.7, most: 1.3, aside: 1.1, more: 0.25 };
/** What it is hard to turn, as the square of metres. */
const HEFT = 0.7;
/** No faster than that can anybody get out. */
const SLOW = 1.5;
/** Where whoever gets out may end up, to the right and ahead of the middle, the best first. */
const BESIDE: readonly (readonly [number, number])[] = [[-1.05, 0], [1.05, 0], [-1.05, -0.7], [1.05, -0.7], [-1.05, 0.7], [1.05, 0.7], [0, -1.8], [0, 1.8]];

/** The front or the back axle: how high it is over the ground of the world the middle is in, how fast it goes up, what it stands on, and how high it last stood. */
interface End {
  readonly ahead: number;
  y: number;
  stood: number;
  rise: number;
  on: Stuff | null;
}

/** A part of it, in whichever world that is. `way` is what it reaches through. */
interface Part {
  world: World;
  at: Vec;
  way: Passage | null;
}

const clamp = (x: number, low: number, high: number): number => Math.min(high, Math.max(low, x));
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[2] * b[2];

/** Whether it reaches in at a door. While it is being pushed about its middle can be a hair behind the sill already. */
function reaches(doorway: Doorway, from: Vec, to: Vec): boolean {
  const [x, y, z] = seenFrom(doorway, from);
  return goesThrough(doorway, z < 0 && z > -0.1 ? placedAt(doorway, [x, y, 0]) : from, to);
}

/**
 * A car. Whoever sits in it is its middle: where they are it is, and it goes through a door when they do. Until then its
 * front is in the other world already, and stands on that ground.
 */
export class Car {
  yaw: number;
  driver: Someone | null = null;
  /** How far the wheels are turned, from -1 on the right to 1. */
  steer = 0;
  /** How far it has rolled, in metres. */
  rolled = 0;
  /** What these were a step ago, told as the world it is in now would tell it. */
  before = { yaw: 0, tilt: 0, steer: 0, rolled: 0 };
  private readonly ends: readonly [End, End] = [CAR.axle, -CAR.axle].map((ahead) => ({ ahead, y: 0, stood: 0, rise: 0, on: null })) as [End, End];
  /** The way in that it is finding by itself. */
  private finding: Doorway | null = null;
  /** For how many seconds it has wanted to go and couldn't. */
  private stuck = 0;
  private readonly near = new Map<World, readonly Box[]>();
  /** Where it was left. */
  private left: { world: World; at: Vec };

  constructor(private readonly round: Surroundings, private readonly home: World, private readonly place: Place) {
    this.left = { world: home, at: place.at };
    this.yaw = place.yaw;
    this.park();
  }

  get world(): World {
    return this.driver?.body.world ?? this.left.world;
  }

  /** Its middle, on the ground. */
  get at(): Vec {
    return this.driver?.body.at ?? this.left.at;
  }

  /** How much it leans back, in radians. */
  get tilt(): number {
    return Math.atan2(this.ends[0].y - this.ends[1].y, 2 * CAR.axle);
  }

  get heights(): readonly [number, number] {
    return [this.ends[0].y, this.ends[1].y];
  }

  /** Back to where it belongs. */
  park(): void {
    this.left = { world: this.home, at: this.place.at };
    this.yaw = this.place.yaw;
    this.set(this.yaw, [this.place.at[1], this.place.at[1]]);
    this.steer = 0;
    this.still();
  }

  /** Puts it somewhere on the way back from a fall. */
  set(yaw: number, heights: readonly [number, number]): void {
    this.yaw = yaw;
    for (const [i, end] of this.ends.entries()) Object.assign(end, { y: heights[i], stood: heights[i], rise: 0, on: null });
  }

  /** So that nothing moves between two steps. */
  still(): void {
    const { yaw, tilt, steer, rolled } = this;
    this.before = { yaw, tilt, steer, rolled };
  }

  /** The way round an endless road, for a car that nobody sits in. */
  shift(x: number): void {
    this.left.at = add(this.left.at, [x, 0, 0]);
  }

  /** Where that much ahead of its middle and to the right of it is. */
  part(ahead: number, aside = 0): Part {
    const { world, at } = this;
    const there = add(at, turn([aside, 0, -ahead], this.yaw));
    const way = this.round.waysOut(world).find(({ here }) => reaches(here, at, there));
    return way ? { world: way.world, at: carry(way, { world, at: there, yaw: 0, pitch: 0 }).at, way } : { world, at: there, way: null };
  }

  /** How much higher than its middle it is that much ahead. */
  private over(ahead: number): number {
    return ((this.ends[0].y - this.ends[1].y) * ahead) / (2 * CAR.axle);
  }

  /** How far under the top of something a part of it can be and still get up on it. All heights are told by the world its middle is in. */
  private climbs(ahead: number, top: number): number {
    const [front, back] = this.ends;
    const stood = (front.stood + back.stood) / 2 + ((front.stood - back.stood) * ahead) / (2 * CAR.axle);
    return top > stood + HOP.high ? HOP.up : STEP;
  }

  /** What there is of it in some world, to bump into and to stand on. */
  boxesIn(world: World): Box[] {
    const { radius, circles, high } = CAR;
    return circles.flatMap((o): Box[] => {
      const part = this.part(o);
      if (part.world !== world) return [];
      const at = add(part.at, [0, this.over(o), 0]);
      return [{ of: 'thing', min: add(at, [-radius, 0, -radius]), max: add(at, [radius, high, radius]), round: true }];
    });
  }

  /** Whether it goes no faster than somebody can get out at. */
  get slow(): boolean {
    const { velocity } = this.driver!.body;
    return Math.hypot(velocity[0], velocity[2]) < SLOW;
  }

  /** Where there is room beside it for whoever gets out, on ground that holds and with nothing between, such as a rail. */
  beside(fits: (world: World, at: Vec) => Vec | null): { world: World; at: Vec; way: Passage | null } | null {
    for (const [aside, ahead] of BESIDE) {
      const part = this.part(ahead, aside);
      const at = fits(part.world, part.at);
      const middle = part.way ? carry(part.way, { world: this.world, at: this.at, yaw: 0, pitch: 0 }).at : this.at;
      const [from, to] = [middle, part.at].map((o) => add(o, [0, STEP, 0])) as [Vec, Vec];
      if (at && !this.round.solidsOf(part.world).some((b) => entry(b, from, to) !== null)) return { ...part, at };
    }
    return null;
  }

  leave(): void {
    const { world, at } = this;
    this.driver = null;
    this.left = { world, at };
    this.still();
  }

  /** What wheels do, with what weight gives them: they roll, they turn, and they don't slide sideways if they can help it. */
  drive({ right, ahead }: Intent['walk'], jump: boolean): void {
    const { body } = this.driver!;
    const { world, on, velocity: v } = body;
    this.still();
    const [front, side] = [turn([0, 0, -1], this.yaw), turn([1, 0, 0], this.yaw)];
    let [along, aside] = [dot(v, front), dot(v, side)];
    const going = Math.abs(along) > 0.2 ? Math.sign(along) : Math.sign(ahead);
    if (right || !going) this.finding = null;
    const wants = right ? -right : on && going ? this.finds(going) : 0;
    this.steer += clamp(wants - this.steer, -DT / TURN, DT / TURN);
    const toward = (from: number, to: number, by: number): number => from + clamp(to - from, -by * DT, by * DT);
    if (on) {
      const hold = GRIP * world.gravity;
      // With less weight on them the wheels only spin.
      const top = Math.max(SPEED.top * Math.min(1, Math.sqrt(world.gravity / 9.81)), (world.run?.top ?? 0) * SPEED.more);
      const to = ahead > 0 ? top : ahead < 0 ? -SPEED.back : 0;
      const rate = !ahead ? ROLL : along * to < 0 ? BRAKE : Math.max(SPEED.gain, (world.run?.gain ?? 0) * SPEED.more);
      along = toward(along, to, Math.min(hold, rate));
      aside = toward(aside, 0, hold);
      const bend = along * Math.min(1 / ROUND, (BEND * world.gravity) / Math.max(1e-6, along * along));
      this.stuck = ahead && Math.abs(along) < 0.3 ? this.stuck + DT : 0;
      this.yaw += DT * this.steer * (this.stuck > STUCK ? SCRUB * ahead : bend);
      if (jump) for (const end of this.ends) end.rise = world.jump ?? JUMP;
    } else {
      // In the air it is steered like a body, and goes on where its nose points.
      if (ahead) along = toward(along, ahead * Math.max(WALK, Math.abs(along)), AIR);
      if (this.steer) aside = toward(aside, 0, AIR);
      this.yaw += SPIN * this.steer * DT;
    }
    this.rolled += along * DT;
    const [x, z] = [0, 2].map((i) => front[i]! * along + side[i]! * aside) as [number, number];
    body.velocity = [x, on && jump ? (world.jump ?? JUMP) : v[1], z];
  }

  /** How the wheels turn for the door that it is about to go in at, ahead (1) or back (-1), since that is hardly wider than it is itself. */
  private finds(going: number): number {
    const { world, at } = this;
    const yaw = going > 0 ? this.yaw : this.yaw + Math.PI;
    let [steer, nearest, finding]: [number, number, Doorway | null] = [0, Infinity, null];
    for (const { here } of this.round.waysOut(world)) {
      const [x, , z] = seenFrom(here, at);
      const off = yaw - here.yaw;
      const slant = Math.atan2(Math.sin(off), Math.cos(off));
      const same = here === this.finding;
      if (z < 0.3 || z > FINDS.far || Math.abs(slant) > (same ? FINDS.most : FINDS.slant)) continue;
      // Where it would get to like this. With doors side by side, that says which one is meant.
      const misses = same ? 0 : Math.abs(x - z * Math.tan(slant));
      if (misses > FINDS.aside + z * FINDS.more || misses >= nearest) continue;
      [nearest, finding] = [misses, here];
      // Towards a place on the way in that comes nearer as it does.
      const to = Math.max(1.1, z * 0.45);
      const left = Math.atan2(x, to) - slant;
      steer = going * clamp((2 * Math.sin(left) * ROUND) / Math.hypot(x, to), -1, 1);
    }
    this.finding = finding;
    return steer;
  }

  /** Out of whatever it has run into. */
  bump(): void {
    const { body } = this.driver!;
    const { at, velocity } = body;
    const { yaw } = this;
    this.near.clear();
    // Several times, because getting out of one box can lead into the next one.
    for (let i = 0; i < 4; i++) if (!CAR.circles.map((o) => this.getOut(o)).some(Boolean)) break;
    // No faster than it can have got in. What it came down beside it may be deep in.
    const far = Math.hypot(body.at[0] - at[0], body.at[2] - at[2]);
    const share = Math.min(1, (EASE + Math.hypot(velocity[0], velocity[2]) * DT) / Math.max(1e-9, far));
    body.at = [at[0] + (body.at[0] - at[0]) * share, at[1], at[2] + (body.at[2] - at[2]) * share];
    this.yaw = yaw + (this.yaw - yaw) * share;
  }

  /** Gets one of its circles out of whatever that is in, and says whether it had to. */
  private getOut(ahead: number): boolean {
    const { body } = this.driver!;
    let any = false;
    for (const b of this.close(this.part(ahead))) {
      const { at, way } = this.part(ahead);
      const y = at[1] + this.over(ahead);
      if (b.max[1] <= y + this.climbs(ahead, b.max[1] - at[1] + body.at[1]) + SKIN || b.min[1] >= y + CAR.tall - SKIN) continue;
      const hit = overlap(b, at[0], at[2], CAR.radius);
      if (!hit || hit.depth < SKIN) continue;
      any = true;
      const out = turn([hit.out[0], 0, hit.out[1]], way ? -turned(way) : 0);
      // What is pushed at its end turns it as well.
      const lever = -ahead * dot(out, turn([1, 0, 0], this.yaw));
      const much = hit.depth / (1 + (lever * lever) / HEFT);
      body.at = add(body.at, [out[0] * much, 0, out[2] * much]);
      this.yaw += (much * lever) / HEFT;
      // As with a body: under the wall over a door it goes on as fast.
      if (!body.on && b.min[1] > y) continue;
      const into = Math.min(0, dot(body.velocity, out)) / (1 + (lever * lever) / HEFT);
      body.velocity = add(body.velocity, [-into * out[0], 0, -into * out[2]]);
    }
    return any;
  }

  /** What there is within a few metres. Of all that a world has it is little, and it is asked for again and again. */
  private close({ world, at }: Pick<Part, 'world' | 'at'>): readonly Box[] {
    let near = this.near.get(world);
    if (!near) this.near.set(world, (near = this.round.solidsOf(world).filter((b) => overlap(b, at[0], at[2], 4))));
    return near;
  }

  /** Each axle on its own ground, and nothing between them through what is over it or under it. */
  moveUpOrDown(): void {
    const { body } = this.driver!;
    const [front, back] = this.ends;
    // Whatever else sends it up or down, such as a pad.
    const more = body.velocity[1] - (front.rise + back.rise) / 2;
    const was = CAR.circles.map((o) => (front.y + back.y) / 2 + this.over(o));
    for (const end of this.ends) this.settle(end, end.rise + more);
    const [low, high] = front.y < back.y ? [front, back] : [back, front];
    if (high.y - low.y > STEEP) Object.assign(low, { y: high.y - STEEP, rise: high.rise });
    for (const [i, o] of CAR.circles.entries()) this.hold(o, was[i]!);
    for (const end of this.ends) if (end.on) end.stood = end.y;
    body.at = [body.at[0], (front.y + back.y) / 2, body.at[2]];
    body.velocity = [body.velocity[0], (front.rise + back.rise) / 2, body.velocity[2]];
    const { rewind } = body.world;
    body.on = rewind?.on && (front.on === rewind.on || back.on === rewind.on) ? rewind.on : (front.on ?? back.on);
  }

  private settle(end: End, rise: number): void {
    const { world, at } = this.part(end.ahead);
    const { gravity } = this.world;
    /** How much more the other world says that any height is. */
    const level = at[1] - this.at[1];
    const from = end.y;
    let y = from + rise * DT - (gravity * DT * DT) / 2;
    let ground = -Infinity;
    Object.assign(end, { on: null, rise: rise - gravity * DT });
    for (const b of this.close({ world, at })) {
      const max = b.max[1] - level;
      if (max > from + this.climbs(end.ahead, max) || max < y || max <= ground) continue;
      const hit = overlap(b, at[0], at[2], RESTS);
      if (!hit || hit.depth < SKIN) continue;
      ground = max;
      end.on = b.of;
    }
    if (end.on) {
      y = from >= ground - SKIN ? ground : Math.min(ground, from + RISE * DT);
      end.rise = 0;
    }
    end.y = y;
  }

  /**
   * Keeps one of its circles under what was over it, and no deeper in what was under it than a wheel gets up. Anything
   * further in is something that it ran into, and `bump` would get it out sideways.
   */
  private hold(ahead: number, from: number): void {
    const { world, at } = this.part(ahead);
    const level = at[1] - this.at[1];
    let [low, high]: [number, number] = [-Infinity, Infinity];
    let on: Stuff | null = null;
    for (const b of this.close({ world, at })) {
      const [min, max] = [b.min[1] - level, b.max[1] - level];
      const deep = this.climbs(ahead, max);
      const [under, over] = [max <= from + deep + SKIN && max - deep > low, min >= from + CAR.tall - SKIN && min - CAR.tall < high];
      if (!under && !over) continue;
      const hit = overlap(b, at[0], at[2], under ? RESTS : CAR.radius);
      if (!hit || hit.depth < SKIN) continue;
      if (under) [low, on] = [max - deep, b.of];
      else high = min - CAR.tall;
    }
    const y = (this.ends[0].y + this.ends[1].y) / 2 + this.over(ahead);
    const off = clamp(y, low, Math.max(low, high)) - y;
    if (!off) return;
    // The nearer axle gives more.
    const share = [0.5 + ahead / (2 * CAR.axle), 0.5 - ahead / (2 * CAR.axle)] as const;
    for (const [i, end] of this.ends.entries()) {
      end.y += (off * share[i]!) / (share[0] ** 2 + share[1] ** 2);
      end.rise = off > 0 ? Math.max(0, end.rise) : Math.min(0, end.rise);
      if (off > 0) end.on ??= on;
    }
  }

  /** Through a door, together with whoever sits in it. */
  cross(through: Passage): void {
    this.yaw += turned(through);
    this.before.yaw += turned(through);
    const level = through.there.at[1] - through.here.at[1];
    for (const end of this.ends) [end.y, end.stood] = [end.y + level, end.stood + level];
  }
}
