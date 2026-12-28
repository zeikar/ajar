import type { Pose } from './door';
import type { Body, Someone } from './someone';
import { BODY } from './someone';
import type { Area, Box, Place, Thing, Vec, World } from './world';
import { add, box, boxAt, entry, turn } from './world';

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
  private readonly using = new Set<Someone>();

  /** `standing` is everything solid that stays where it is. */
  constructor(worlds: readonly World[], private readonly standing: ReadonlyMap<World, readonly Box[]>) {
    this.all = worlds.flatMap((world) => (world.things ?? []).map((t) => ({ ...t, world, by: null })));
    for (const world of worlds) this.settle(world);
  }

  /** Everything there is to bump into. */
  solidsOf(world: World): readonly Box[] {
    return this.solids.get(world)!;
  }

  private settle(world: World): void {
    this.solids.set(world, [...this.standing.get(world)!, ...this.all.filter((t) => t.world === world && !t.by).flatMap((t) => boxesAt(t, t))]);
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

  /** After each step of the bodies. `wanting` are those who want to pick something up or put it down. */
  step(everybody: readonly Someone[], wanting: ReadonlySet<Someone>): void {
    const bodies = everybody.map((o) => o.body);
    for (const who of everybody) {
      const held = this.held(who);
      const asks = wanting.has(who) && !this.using.has(who) && !who.rewinding;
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
    this.using.clear();
    for (const who of wanting) this.using.add(who);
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

  /** Whether something could stand there: with something under each of its corners, and in nobody's way. */
  private fits(thing: Kept, place: Place, bodies: readonly Pose[]): boolean {
    const boxes = boxesAt(thing, place);
    const solids = this.solidsOf(thing.world).filter((b) => thing.by || !boxesAt(thing, thing).some((o) => same(o, b)));
    const [x0, z0, x1, z1] = foot(boxes);
    const stands = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].every(([x, z]) =>
      solids.some(({ min, max }) => Math.abs(max[1] - place.at[1]) < HAIR && x! > min[0] - HAIR && x! < max[0] + HAIR && z! > min[2] - HAIR && z! < max[2] + HAIR),
    );
    const { radius, height } = BODY;
    const taken = [
      ...solids,
      ...thing.world.doorways.map((d) => boxAt(d, 'thing', [-WAY[0], 0, 0], WAY)),
      ...bodies.filter((b) => b.world === thing.world).map(({ at }) => box('thing', add(at, [-radius, 0, -radius]), add(at, [radius, height, radius]))),
    ];
    return stands && !boxes.some((b) => taken.some((o) => meet(b, o)));
  }

  arrangement(): Arrangement {
    return Object.fromEntries(this.all.map(({ name, at, yaw }) => [name, [...at, quarter(yaw)]]));
  }

  /**
   * Puts everything where it was. It comes from outside, so it may be anything. What makes no sense there, because the
   * room is another one by now, say, stays where it is at first, and if something else is in its way there, so does everything.
   */
  arrange(places: Arrangement): void {
    const first = this.all.map(({ at, yaw }) => ({ at, yaw }));
    for (const thing of this.all) {
      const place = places[thing.name];
      const [x, y, z, turns] = Array.isArray(place) ? (place as number[]) : [];
      if ([x, y, z, turns].every(Number.isFinite)) Object.assign(thing, { at: [x!, y!, z!], yaw: (Math.round(turns!) * Math.PI) / 2 });
    }
    for (const { world } of this.all) this.settle(world);
    // From the ground up, since one thing may stand on another.
    const order = this.all.map((thing, i) => ({ thing, at: first[i]! })).sort((a, b) => a.thing.at[1] - b.thing.at[1]);
    for (const { thing, at } of order) {
      if (this.fits(thing, thing, [])) continue;
      Object.assign(thing, at);
      this.settle(thing.world);
    }
    if (order.every(({ thing }) => this.fits(thing, thing, []))) return;
    for (const { thing, at } of order) Object.assign(thing, at);
    for (const { world } of this.all) this.settle(world);
  }
}

/** Whether that box bears something whose foot is at that height. */
const under = ({ min, max }: Box, y: number, [x0, z0, x1, z1]: Area): boolean =>
  Math.abs(max[1] - y) < HAIR && x0 < max[0] - HAIR && x1 > min[0] + HAIR && z0 < max[2] - HAIR && z1 > min[2] + HAIR;

const same = (a: Box, b: Box): boolean => [0, 1, 2].every((i) => a.min[i] === b.min[i] && a.max[i] === b.max[i]);

/** From the eyes to as far as an arm would reach, and the same way over the ground. */
function lookOf({ body: { at, yaw, pitch } }: { body: Body }): { eye: Vec; end: Vec; way: Vec } {
  const eye = add(at, [0, BODY.eye, 0]);
  const way = turn([0, 0, -1], yaw);
  const end = add(eye, [way[0] * Math.cos(pitch) * REACH, Math.sin(pitch) * REACH, way[2] * Math.cos(pitch) * REACH]);
  return { eye, end, way };
}
