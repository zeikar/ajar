import type { Pose } from './door';
import type { Body, Someone } from './someone';
import { BODY } from './someone';
import type { Area, Box, Place, Thing, Vec, World } from './world';
import { add, box, boxAt, entry, minus, turn } from './world';

/** How far from the eyes something can be picked up and put down, in metres. */
const REACH = 3;
/** Metres past the edge of something at which a look still counts as one at it, since nothing marks the middle of the picture. */
const NEAR = 0.05;
/** Metres that places are apart, and that it tries the next one nearer to you if there is no room. */
const [GRID, NEARER] = [0.05, 0.1];
/** How far round you turn before it turns too, in radians. A little more than half a quarter, or it would go to and fro. */
const ROUND = 0.9;
/** Before a door, where nothing may stand, or somebody would be shut in: so far to either side, up and out. */
const WAY: Vec = [1, 3, 1.9];
/** The same for where the car belongs, to every side. */
const BAY: Vec = [0.7, 1.5, 1.4];
const HAIR = 1e-4;

/** Something that can be picked up, where it is now. */
export interface Kept extends Thing {
  readonly world: World;
  at: Vec;
  yaw: number;
  /** Who has hold of it. It moves before them, always to where it could stay, and is nothing to bump into meanwhile. */
  by: Someone | null;
}

/** Where everything is, by its name: x, y, z and quarter turns. */
export type Arrangement = Record<string, readonly number[]>;

const meet = (a: Box, b: Box): boolean => [0, 1, 2].every((i) => a.min[i]! < b.max[i]! - HAIR && a.max[i]! > b.min[i]! + HAIR);
export const boxesAt = (thing: Thing, place: Place): Box[] => thing.parts.map((p) => boxAt(place, p.of, p.min, p.max));
const quarter = (yaw: number): number => Math.round(yaw / (Math.PI / 2));

/** Seen from above. */
export function foot(boxes: readonly Box[]): Area {
  const over = (i: 0 | 2, of: 'min' | 'max'): number => Math[of](...boxes.map((b) => b[of][i]));
  return [over(0, 'min'), over(2, 'min'), over(0, 'max'), over(2, 'max')];
}

/** What can be picked up, and where it is. Whatever somebody puts down stays there. */
export class Things {
  readonly all: readonly Kept[];
  /** Goes up whenever something has been put down. */
  moves = 0;
  private readonly solids = new Map<World, readonly Box[]>();
  /** What is nowhere yet. */
  private readonly out = new Set<Kept>();

  /** `standing` is everything solid that stays where it is, and `carIn` what there is of the car. */
  constructor(
    worlds: readonly World[],
    private readonly standing: ReadonlyMap<World, readonly Box[]>,
    private readonly carIn: (world: World) => readonly Box[],
  ) {
    this.all = worlds.flatMap((world) => (world.things ?? []).map((t) => ({ ...t, world, by: null })));
    for (const world of worlds) this.settle(world);
  }

  /** Everything there is to bump into. */
  solidsOf(world: World): readonly Box[] {
    return this.solids.get(world)!;
  }

  private settle(world: World): void {
    this.solids.set(world, [...this.standing.get(world)!, ...this.all.filter((t) => t.world === world && !t.by && !this.out.has(t)).flatMap((t) => boxesAt(t, t))]);
  }

  held(by: Someone): Kept | null {
    return this.all.find((t) => t.by === by) ?? null;
  }

  /** What somebody could pick up: what they look at, if it is near and nothing stands on it. */
  before(who: Someone): Kept | null {
    const { eye, end } = lookOf(who);
    let [nearest, seen]: [number, Kept | null] = [1, null];
    for (const b of this.standing.get(who.body.world)!) nearest = Math.min(nearest, entry(b, eye, end) ?? 1);
    const here = this.all.filter((t) => t.world === who.body.world && !t.by);
    for (const thing of here) {
      const boxes = boxesAt(thing, thing);
      const carries = here.some((o) => boxes.some((b) => under(b, o.at[1], foot(boxesAt(o, o)))));
      for (const b of boxes) {
        // What carries something stays, and is no wider than it is, so that it doesn't get in before what it carries.
        const at = entry(b, eye, end, carries ? 0 : NEAR) ?? 1;
        if (at < nearest) [nearest, seen] = [at, carries ? null : thing];
      }
    }
    return seen;
  }

  /** After each step of the bodies. `wanting` are those who want to pick something up or put it down, from now on. */
  step(everybody: readonly Someone[], wanting: ReadonlySet<Someone>): void {
    const bodies = everybody.map((o) => o.body);
    for (const who of everybody) {
      const held = this.held(who);
      const asks = wanting.has(who);
      if (held) {
        const gone = who.body.world !== held.world;
        if (!gone && !who.rewinding) this.carry(held, who.body, bodies);
        // What is held doesn't mind who walks into it, but what stands does. Whoever leaves lets go of it.
        if (gone) this.let(held, null);
        else if (asks && who.body.on && this.fits(held, held, bodies)) {
          this.let(held, null);
          // It may stand where a fall would have led back to.
          who.settle();
        }
      } else if (asks) {
        const thing = this.before(who);
        if (thing) this.let(thing, who);
      }
    }
  }

  private let(thing: Kept, by: Someone | null): void {
    thing.by = by;
    if (!by) this.moves++;
    this.settle(thing.world);
  }

  /** To where the look falls, or as near to that as there is room, with its back away from whoever has it. */
  private carry(thing: Kept, body: Body, bodies: readonly Body[]): void {
    const { eye, end, way } = lookOf({ body });
    const solids = this.solidsOf(thing.world);
    const share = Math.min(1, ...solids.map((b) => entry(b, eye, end) ?? 1));
    const met = add(eye, [0, 1, 2].map((i) => (end[i]! - eye[i]!) * share) as unknown as Vec);
    const far = Math.hypot(met[0] - eye[0], met[2] - eye[2]);
    const off = body.yaw - thing.yaw;
    const yaw = Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > ROUND ? (quarter(body.yaw) * Math.PI) / 2 : thing.yaw;
    for (let back = 0; back < far; back += NEARER) {
      const [x, z] = [met[0] - way[0] * back, met[2] - way[2] * back].map((c) => Math.round(c / GRID) * GRID) as [number, number];
      const under = solids.filter(({ min, max }) => x >= min[0] && x <= max[0] && z >= min[2] && z <= max[2] && max[1] <= met[1] + 0.02);
      const place: Place = { at: [x, Math.max(...under.map((b) => b.max[1])), z], yaw };
      if (!under.length || !this.fits(thing, place, bodies)) continue;
      Object.assign(thing, place);
      return;
    }
  }

  /** Whether something that stands nowhere now could stand there: with something under each of its corners, and in nobody's way. */
  private fits(thing: Kept, place: Place, bodies: readonly Pose[]): boolean {
    const boxes = boxesAt(thing, place);
    const solids = this.solidsOf(thing.world);
    const [x0, z0, x1, z1] = foot(boxes);
    const stands = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].every(([x, z]) =>
      solids.some(({ min, max }) => Math.abs(max[1] - place.at[1]) < HAIR && x! > min[0] - HAIR && x! < max[0] + HAIR && z! > min[2] - HAIR && z! < max[2] + HAIR),
    );
    const { radius, height } = BODY;
    const { doorways, parking } = thing.world;
    const taken = [
      ...solids,
      ...doorways.map((d) => boxAt(d, 'thing', [-WAY[0], 0, 0], WAY)),
      // The car has to have a place to come back to.
      ...(parking ? [boxAt(parking, 'thing', [-BAY[0], 0, -BAY[2]], BAY)] : []),
      ...this.carIn(thing.world),
      ...bodies.filter((b) => b.world === thing.world).map(({ at }) => box('thing', add(at, [-radius, 0, -radius]), add(at, [radius, height, radius]))),
    ];
    return stands && !boxes.some((b) => taken.some((o) => meet(b, o)));
  }

  arrangement(): Arrangement {
    return Object.fromEntries(this.all.map(({ name, at, yaw }) => [name, [...at, quarter(yaw)]]));
  }

  /**
   * Puts everything where it was. It comes from outside, so it may be anything. What makes no sense there goes to its
   * first place, and so does what is new since the last visit. Whatever was put somewhere by hand comes before that, so
   * if the first place is taken, or what bore it there is gone, it goes to the nearest one with room (`near`).
   */
  arrange(places: Arrangement): void {
    const first = new Map<Kept, Place>(this.all.map((thing) => [thing, { at: thing.at, yaw: thing.yaw }]));
    const last = new Map<Kept, Place>();
    for (const thing of this.all) {
      const place = places[thing.name];
      const [x, y, z, turns] = Array.isArray(place) ? (place as number[]) : [];
      if ([x, y, z, turns].every(Number.isFinite)) last.set(thing, { at: [x!, y!, z!], yaw: (Math.round(turns!) * Math.PI) / 2 });
      this.out.add(thing);
    }
    for (const { world } of this.all) this.settle(world);
    const put = (thing: Kept, place: Place | undefined): void => {
      if (!place || !this.fits(thing, place, [])) return;
      Object.assign(thing, place);
      this.out.delete(thing);
      this.settle(thing.world);
    };
    // From the ground up, since one thing may stand on another.
    for (const of of [last, first]) {
      const left = [...of].filter(([thing]) => this.out.has(thing)).sort(([, a], [, b]) => a.at[1] - b.at[1]);
      for (const [thing, place] of left) put(thing, place);
    }
    for (const thing of [...this.out].sort((a, b) => first.get(a)!.at[1] - first.get(b)!.at[1])) put(thing, this.near(thing, first));
  }

  /** The nearest place with room for something: on what bore it at first, wherever that is now, or else on the floor, but not under a table, where nobody would find it. */
  private near(thing: Kept, first: ReadonlyMap<Kept, Place>): Place | undefined {
    const { at, yaw } = first.get(thing)!;
    const area = foot(boxesAt(thing, { at, yaw }));
    const bearer = this.all.find((o) => o.world === thing.world && !this.out.has(o) && boxesAt(o, first.get(o)!).some((b) => under(b, at[1], area)));
    if (bearer) {
      const was = first.get(bearer)!;
      const round = bearer.yaw - was.yaw;
      const there = add(bearer.at, turn(minus(at, was.at), round));
      const [x0, z0, x1, z1] = foot(boxesAt(bearer, bearer));
      for (const by of spread(GRID, 2.5)) {
        const place = { at: add(there, by), yaw: yaw + round };
        const [x, , z] = place.at;
        if (x > x0 && x < x1 && z > z0 && z < z1 && this.fits(thing, place, [])) return place;
      }
    }
    const solids = this.solidsOf(thing.world);
    const floor: Vec = [at[0], thing.world.doorways[0]!.at[1], at[2]];
    for (const by of spread(0.1, 6)) {
      const place = { at: add(floor, by), yaw };
      const [x0, z0, x1, z1] = foot(boxesAt(thing, place));
      const hidden = solids.some(({ min, max }) => min[1] > floor[1] && min[1] < floor[1] + BODY.height && min[0] < x1 && max[0] > x0 && min[2] < z1 && max[2] > z0);
      if (!hidden && this.fits(thing, place, [])) return place;
    }
    return undefined;
  }
}

/** Ways to go to look for room, over the ground: so many metres apart, up to so many, the nearest first. */
function spread(every: number, far: number): Vec[] {
  const many = Math.round(far / every);
  const steps = Array.from({ length: 2 * many + 1 }, (_, i) => (i - many) * every);
  return steps.flatMap((x) => steps.map((z): Vec => [x, 0, z])).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
}

/** Whether that box bears something whose foot is at that height. */
const under = ({ min, max }: Box, y: number, [x0, z0, x1, z1]: Area): boolean =>
  Math.abs(max[1] - y) < HAIR && x0 < max[0] - HAIR && x1 > min[0] + HAIR && z0 < max[2] - HAIR && z1 > min[2] + HAIR;

/** From the eyes to as far as an arm would reach, and the same way over the ground. */
export function lookOf({ body: { at, yaw, pitch } }: { body: Body }): { eye: Vec; end: Vec; way: Vec } {
  const eye = add(at, [0, BODY.eye, 0]);
  const way = turn([0, 0, -1], yaw);
  const end = add(eye, [way[0] * Math.cos(pitch) * REACH, Math.sin(pitch) * REACH, way[2] * Math.cos(pitch) * REACH]);
  return { eye, end, way };
}
