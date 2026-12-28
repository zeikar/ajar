import type { Door, Passage, Pose } from './door';
import { carry, frame, LEAF, leafAngle, openLeaf, seenFrom } from './door';
import type { Body, Intent, Look, Senses, Surroundings } from './someone';
import { BODY, DT, Someone } from './someone';
import type { Box, Doorway, Vec, World } from './world';
import { minus, turn } from './world';

/** Metres per second that two bodies push each other apart with when they are in the same place, and less the less they are. */
const SHOVE = 6;
/** How far away somebody is still heard, in metres, and how far to the side the eyes see, as a cosine. */
const HEARD = 3;
const ASIDE = 0.25;
/** How far away you still make out what somebody says. */
const WORDS = 10;

/** Whether nothing solid is on the straight way from one place to the other. */
function inSight(solids: readonly Box[], a: Vec, b: Vec): boolean {
  return !solids.some(({ min, max }) => {
    let [from, to] = [0, 1];
    for (const i of [0, 1, 2] as const) {
      const d = b[i] - a[i];
      if (Math.abs(d) < 1e-9) {
        if (a[i] < min[i] || a[i] > max[i]) return false;
        continue;
      }
      const [s, t] = [(min[i] - a[i]) / d, (max[i] - a[i]) / d];
      from = Math.max(from, Math.min(s, t));
      to = Math.min(to, Math.max(s, t));
    }
    return from < to;
  });
}

/**
 * Where every body is, where the doors are and what each world allows. Knows nothing of screens or keyboards. What it is
 * asked itself, such as for `body` or `eye`, is about you.
 */
export class Sim implements Surroundings {
  readonly you: Someone;
  readonly others: readonly Someone[];
  /** You, and then the others. */
  readonly everybody: readonly Someone[];
  private time = 0;
  private readonly solids = new Map<World, readonly Box[]>();
  private readonly passages = new Map<World, readonly Passage[]>();

  constructor(
    readonly worlds: readonly World[],
    doors: readonly Door[],
    start: Pose,
    others: readonly Pose[] = [],
  ) {
    const home = (d: Doorway): World => worlds.find((w) => w.doorways.includes(d))!;
    for (const world of worlds) {
      const leaves = doors.filter((d) => world.doorways.includes(d.inner)).map((d) => openLeaf(d.inner));
      this.solids.set(world, [...world.solids.filter((b) => !b.bare), ...world.doorways.flatMap(frame), ...leaves]);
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
    this.you = new Someone(this, start);
    this.others = others.map((pose) => new Someone(this, pose));
    this.everybody = [this.you, ...this.others];
  }

  waysOut(of: World): readonly Passage[] {
    return this.passages.get(of)!;
  }

  /** Everything there is to bump into, with the frames and the open leaves. */
  solidsOf(world: World): readonly Box[] {
    return this.solids.get(world)!;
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

  /** What somebody has to go by: whoever is in front of their eyes, with nothing between, or so near that they hear them. */
  senses(who = this.you): Senses {
    const { at, yaw, pitch, on, world } = who.body;
    const eye = who.eye(1).at;
    const seen = ({ body }: Someone): boolean => {
      if (body.world !== world) return false;
      const [x, y, z] = turn(minus(body.at, at), -yaw);
      const far = Math.hypot(x, z);
      return Math.hypot(far, y) < HEARD || (-z > ASIDE * far && inSight(this.solidsOf(world), eye, [body.at[0], body.at[1] + BODY.eye, body.at[2]]));
    };
    return { at, yaw, pitch, stands: on !== null, doorways: world.doorways, others: this.everybody.filter((o) => o !== who && seen(o)).map((o) => o.body) };
  }

  step(intent: Intent, ...others: readonly Intent[]): void {
    this.time += DT;
    const all = this.everybody;
    // All of them first, so that it makes no difference who steps before whom.
    const shoves = all.map((one) => this.shove(one, all));
    all.forEach((one, i) => one.step([intent, ...others][i]!, shoves[i]!));
  }

  /** Nobody is a wall to anybody else, or somebody in a doorway would shut you out. They push each other aside. */
  private shove({ body }: Someone, all: readonly Someone[]): Vec {
    const sum: [number, number, number] = [0, 0, 0];
    for (const { body: other } of all) {
      if (other === body) continue;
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

  /** What you hear somebody say. */
  get heard(): string | null {
    const { world, at } = this.body;
    return this.others.find(({ body }) => body.saying && body.world === world && Math.hypot(...minus(body.at, at)) < WORDS)?.body.saying ?? null;
  }

  /** How far the leaf of a door is open, in radians: as far as whoever is nearest to it has it. */
  leafOf(door: Door, between: number): number {
    return Math.max(
      ...this.everybody.flatMap((one) => {
        const { world, at } = one.eye(between);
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
