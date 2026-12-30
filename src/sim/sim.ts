import { Car } from './car';
import type { Door, Passage, Pose } from './door';
import { carry, frame, goesThrough, LEAF, leafAngle, openLeaf, seenFrom } from './door';
import type { Body, Intent, Look, Senses, Surroundings } from './someone';
import { BODY, DT, Someone } from './someone';
import { lookOf, Things } from './things';
import type { Box, Doorway, Vec, World } from './world';
import { add, entry, minus, turn } from './world';

/** Metres per second that two bodies push each other apart with when they are in the same place, and less the less they are. */
const SHOVE = 6;
/** How far away somebody is still heard, in metres, and how far to the side the eyes see, as a cosine. */
const HEARD = 3;
const ASIDE = 0.25;
/** How far away anybody still makes out what somebody says. */
const WORDS = 10;
/** From where you may be seen, in metres behind your eyes. What is in front of them looks back at you. */
const AROUND = [0, 3.3, -2.7];
/** How far to the side any of these sees, as a cosine. */
const WIDE = 0.35;
/** From how many metres down an endless road to how many it has just begun, and how slow somebody is who may be done with it, and for how many seconds. */
const ROAD = { from: 60, to: 250, slow: 3, long: 1 };
/** How far along an endless road a car can be left behind, in metres. */
const LOST = 640;

/**
 * Where every body is, where the doors are and what each world allows. Knows nothing of screens or keyboards. What it is
 * asked itself, such as for `body` or `eye`, is about you.
 */
export class Sim implements Surroundings {
  readonly you: Someone;
  readonly others: readonly Someone[];
  /** You, and then the others. */
  readonly everybody: readonly Someone[];
  readonly things: Things;
  /** Yours. It belongs at your place, and anybody could drive it. */
  readonly car: Car | null;
  /** Whoever still has that key down. */
  private using = new Set<Someone>();
  private time = 0;
  /** When you last went faster than whoever may be done with a road. */
  private went = 0;
  private readonly passages = new Map<World, readonly Passage[]>();

  constructor(
    readonly worlds: readonly World[],
    doors: readonly Door[],
    start: Pose,
    others: readonly Pose[] = [],
  ) {
    const home = (d: Doorway): World => worlds.find((w) => w.doorways.includes(d))!;
    const standing = new Map<World, readonly Box[]>();
    for (const world of worlds) {
      const leaves = doors.filter((d) => world.doorways.includes(d.inner)).map((d) => openLeaf(d.inner));
      standing.set(world, [...world.solids.filter((b) => !b.bare), ...world.doorways.flatMap(frame), ...leaves]);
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
    this.things = new Things(worlds, standing, (world) => this.car?.boxesIn(world) ?? []);
    const parking = worlds.find((w) => w.parking);
    this.car = parking ? new Car(this, parking, parking.parking!) : null;
    this.you = new Someone(this, start);
    this.others = others.map((pose) => new Someone(this, pose));
    this.everybody = [this.you, ...this.others];
  }

  waysOut(of: World): readonly Passage[] {
    return this.passages.get(of)!;
  }

  /** Everything there is to bump into, with the frames, the open leaves and whatever stands about. */
  solidsOf(world: World): readonly Box[] {
    return this.things.solidsOf(world);
  }

  get body(): Body {
    return this.you.body;
  }

  get rewinding(): boolean {
    return this.you.rewinding;
  }

  get thrown(): boolean {
    return this.you.thrown;
  }

  eye(between: number): Pose {
    return this.you.eye(between);
  }

  turn(look: Look): void {
    this.you.turn(look);
  }

  /** What somebody has to go by: whoever is in front of their eyes, with nothing between, or near enough to hear, which is further for whoever speaks. */
  senses(who = this.you): Senses {
    const { at, yaw, pitch, on, world } = who.body;
    const eye = who.eye(1).at;
    const seen = ({ body }: Someone): boolean => {
      if (body.world !== world) return false;
      const [x, y, z] = turn(minus(body.at, at), -yaw);
      const far = Math.hypot(x, z);
      return Math.hypot(far, y) < (body.saying === null ? HEARD : WORDS) || (-z > ASIDE * far && !this.solidsOf(world).some((b) => entry(b, eye, [body.at[0], body.at[1] + BODY.eye, body.at[2]]) !== null));
    };
    const others = this.everybody.filter((o) => o !== who && seen(o)).map((o) => o.body);
    return { at, yaw, pitch, stands: on !== null, doorways: world.doorways, others, heard: others.filter((o) => Math.hypot(...minus(o.at, at)) < WORDS) };
  }

  step(intent: Intent, ...others: readonly Intent[]): void {
    this.time += DT;
    const all = this.everybody;
    // All of them first, so that it makes no difference who steps before whom.
    const shoves = all.map((one) => this.shove(one, all));
    const intents = [intent, ...others];
    const { world, at } = this.body;
    const left = this.car && !this.car.driver ? this.car : null;
    all.forEach((one, i) => one.step(intents[i]!, shoves[i]!));
    if (Math.hypot(this.body.velocity[0], this.body.velocity[2]) > ROAD.slow) this.went = this.time;
    const using = new Set(all.filter((_, i) => intents[i]!.use));
    const wanting = new Set([...using].filter((one) => !this.using.has(one) && !one.rewinding));
    this.using = using;
    const deeds = new Map(all.map((one, i) => [one, intents[i]!] as const).filter(([one, { decorate }]) => decorate && this.things.mayDecorate(one)).map(([one, { deed }]) => [one, deed]));
    for (const one of wanting) {
      if (one.car) one.leave();
      // Whoever decorates has their hands on the furniture.
      else if (!deeds.has(one) && this.boards(one)) one.enter(this.car!);
      else continue;
      wanting.delete(one);
    }
    this.things.step(all, wanting, deeds);
    // Where you go round, it does with you, or it would be gone from behind you.
    if (left?.world === world && world.forever && at[0] - this.body.at[0] > world.forever.length / 2) left.shift(-world.forever.length);
    this.fetch();
  }

  /** Whether somebody looks at the car from close by and could get in. */
  boards(who: Someone): boolean {
    const { car } = this;
    if (!car || car.driver || this.things.held(who)) return false;
    const { eye, end } = lookOf(who);
    const near = (boxes: readonly Box[]): number => Math.min(...boxes.map((b) => entry(b, eye, end) ?? Infinity));
    const far = near(car.boxesIn(who.body.world));
    return far < Infinity && far < near(this.solidsOf(who.body.world));
  }

  /** Whether you may want to know how to get off a road without an end: when it has just begun, and whenever you stand or look back. */
  get strays(): boolean {
    const { away, body } = this.you;
    if (away < ROAD.from || this.rewinding) return false;
    const [door] = body.world.doorways;
    const [x, , z] = turn(minus(door!.at, body.at), -body.yaw);
    return away < ROAD.to || this.time - this.went > ROAD.long || -z > 0.7 * Math.hypot(x, z);
  }

  /** A car that was left behind in another world, or on an endless road, is back at your place as soon as nobody sees it go. */
  private fetch(): void {
    const { car, body } = this;
    const home = this.worlds.find((w) => w.parking);
    if (!car || !home || car.driver || car.world === home || car.world === home.outlook) return;
    if (body.world === car.world && (!car.world.forever || Math.abs(body.at[0] - car.at[0]) < LOST)) return;
    if (body.world !== car.world && this.sees(car)) return;
    // Nor does it come before your eyes.
    const way = minus(home.parking!.at, body.at);
    const ahead = turn([0, 0, -1], body.yaw);
    if (body.world === home && (Math.hypot(...way) < 6 || way[0] * ahead[0] + way[2] * ahead[2] > 0)) return;
    const { at } = home.parking!;
    if (!this.everybody.some((o) => o.body.world === home && Math.hypot(o.body.at[0] - at[0], o.body.at[2] - at[2]) < 2)) car.park();
  }

  /** Whether any of a car in another world can be seen through a door, out of your eyes or in a picture of you. */
  private sees(car: Car): boolean {
    const { body } = this;
    if (car.boxesIn(body.world).length) return true;
    const eye = this.eye(1).at;
    const [bx, , bz] = turn([0, 0, 1], body.yaw);
    return this.waysOut(car.world).some((back) => {
      if (back.world !== body.world) return false;
      const parts = [-1.4, -0.7, 0, 0.7, 1.4].flatMap((ahead) => [-0.7, 0.7].flatMap((aside) => [0, 1.2].map((up) => add(car.at, add(turn([aside, 0, -ahead], car.yaw), [0, up, 0])))));
      return parts.some((at) => {
        const to = carry(back, { world: car.world, at, yaw: 0, pitch: 0 }).at;
        return AROUND.some((far) => {
          const from = add(eye, [bx * far, 0, bz * far]);
          const [x, , z] = minus(to, from);
          return goesThrough(back.there, from, to) && (x * bx + z * bz) * (far < 0 ? 1 : -1) > WIDE * Math.hypot(x, z);
        });
      });
    });
  }

  /** Nobody is a wall to anybody else, or somebody in a doorway would shut you out. They push each other aside. */
  private shove({ body }: Someone, all: readonly Someone[]): Vec {
    const sum: [number, number, number] = [0, 0, 0];
    if (body === this.car?.driver?.body) return sum;
    for (const { body: other } of all) {
      // Whoever drives is as solid as the car.
      if (other === body || other === this.car?.driver?.body) continue;
      // Also over a sill, or whoever comes through would be pushed straight back by somebody behind it. But not through the back of a door.
      const way = this.waysOut(other.world).find((w) => w.world === body.world && seenFrom(w.there, body.at)[2] >= 0 && seenFrom(w.here, other.at)[2] >= 0);
      if (other.world !== body.world && !way) continue;
      const { at } = other.world === body.world ? other : carry(way!, other);
      const [x, y, z] = minus(body.at, at);
      const far = Math.hypot(x, z);
      if (far >= 2 * BODY.radius || far === 0 || Math.abs(y) > BODY.height) continue;
      const much = SHOVE * (1 - far / (2 * BODY.radius));
      sum[0] += (x / far) * much;
      sum[2] += (z / far) * much;
    }
    return sum;
  }

  /** What you hear somebody say, or `''` if they are about to. */
  get heard(): string | null {
    return this.inEarshot.find((one) => one.saying !== null)?.saying ?? null;
  }

  /** Whoever hears you when you say something, and you them. */
  get inEarshot(): readonly Readonly<Body>[] {
    const { world, at } = this.body;
    return this.others.map((one) => one.body).filter((body) => body.world === world && Math.hypot(...minus(body.at, at)) < WORDS);
  }

  /** How far the leaf of a door is open, in radians: as far as whoever is nearest to it has it, or a car that was left there. */
  leafOf(door: Door, between: number): number {
    return Math.max(
      ...[...this.everybody.map((one) => one.eye(between)), ...(this.car && !this.car.driver ? [this.car] : [])].flatMap(({ world, at }) => {
        return [door.outer, door.inner].filter((d) => world.doorways.includes(d)).map((d) => leafAngle(d, at));
      }),
      LEAF.ajar,
    );
  }

  /** Between two steps, as for `eye`, the seconds since the start. */
  timeOf(between: number): number {
    return Math.max(0, this.time + (between - 1) * DT);
  }
}
