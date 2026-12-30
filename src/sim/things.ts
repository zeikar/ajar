import type { Pose } from './door';
import type { Body, Someone } from './someone';
import { BODY } from './someone';
import type { Area, Box, Place, Thing, Vec, World } from './world';
import { add, box, boxAt, entry, minus, turn } from './world';

/** How far from the eyes something can be picked up and put down, in metres, and how far by whoever decorates. */
const [REACH, FAR] = [3, 6];
/** The most there may be at once, since every one of them has to be drawn, and the shaders are told of each: many more, and some graphics cards have no room for that. */
export const MOST = 80;
/** Metres past the edge of something at which a look still counts as one at it, since nothing marks the middle of the picture. */
const NEAR = 0.05;
/** Metres that places are apart, and that it tries the next one nearer to you if there is no room. */
const [GRID, NEARER] = [0.05, 0.1];
/** How far round you turn before it turns too, in radians. A little more than half a quarter, or it would go to and fro. */
const ROUND = 0.9;
/** Before a door, where nothing may stand, or somebody would be shut in: so far to either side, up and out. And so far behind and below the sill, where it would be gone, since there the other world is seen. */
const [WAY, GONE]: [Vec, number] = [[1, 3, 1.9], 1];
/** The same for where the car belongs, to every side. */
const BAY: Vec = [0.7, 1.5, 1.4];
const HAIR = 1e-4;

/** Something that can be picked up, where it is now. No two have the same name. */
export interface Kept extends Thing {
  readonly name: string;
  readonly world: World;
  at: Vec;
  yaw: number;
  /** Who has hold of it. It moves before them, always to where it could stay, and is nothing to bump into meanwhile. */
  by: Someone | null;
  /** Just taken out of the catalogue and never put down. */
  fresh?: boolean;
}

/** What somebody does who decorates: takes something of that kind out of the catalogue, turns what they hold by so many quarters, clears away what they hold or look at, or does up the wall or the floor they look at. */
export type Deed = { take: string } | { turn: number } | { clear: true } | { finish: string };

/** What can be done up. The walls go by where they are. */
export type Side = 'floor' | 'north' | 'south' | 'east';

/** Where everything is, by its name: x, y, z and quarter turns. What was there at first and has been cleared away is `false`. */
export type Arrangement = Record<string, readonly number[] | false>;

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
  all: readonly Kept[];
  /** What the floor and the walls of the place that somebody may decorate are done in. */
  finishes: Readonly<Record<Side, string>>;
  /** Goes up whenever something has been put down, cleared away or done up. */
  moves = 0;
  /** Why the last thing that somebody asked for while they decorated wasn't done: another object each time. */
  refusal: { why: 'full' | 'room' | 'bears' | 'side' } | null = null;
  private readonly solids = new Map<World, readonly Box[]>();
  /** What bears something: what hangs or lies flat doesn't. */
  private readonly grounds = new Map<World, readonly Box[]>();
  /** What is nowhere yet. */
  private readonly out = new Set<Kept>();
  private decorating: ReadonlySet<Someone> = new Set();

  /** `standing` is everything solid that stays where it is, and `carIn` what there is of the car. */
  constructor(
    private readonly worlds: readonly World[],
    private readonly standing: ReadonlyMap<World, readonly Box[]>,
    private readonly carIn: (world: World) => readonly Box[],
  ) {
    this.all = worlds.flatMap((world) => (world.things ?? []).map((t) => ({ ...t, world, by: null })));
    const { floor, wall } = this.yours?.yours!.finishes ?? { floor: [''], wall: [''] };
    this.finishes = { floor: floor[0]!, north: wall[0]!, south: wall[0]!, east: wall[0]! };
    for (const world of worlds) this.settle(world);
  }

  /** The world that can be decorated. */
  private get yours(): World | undefined {
    return this.worlds.find((w) => w.yours);
  }

  /** Everything there is to bump into. */
  solidsOf(world: World): readonly Box[] {
    return this.solids.get(world)!;
  }

  private settle(world: World): void {
    const here = this.all.filter((t) => t.world === world && !t.by && !this.out.has(t));
    const of = (some: readonly Kept[]): Box[] => [...this.standing.get(world)!, ...some.flatMap((t) => boxesAt(t, t))];
    this.solids.set(world, of(here.filter((t) => t.on !== 'floor')));
    this.grounds.set(world, of(here.filter((t) => !t.on)));
  }

  held(by: Someone): Kept | null {
    return this.all.find((t) => t.by === by) ?? null;
  }

  /** Whether somebody is in a place that they may decorate, and has their hands free for it. */
  mayDecorate({ body, car }: Someone): boolean {
    return body.world.yours !== undefined && !car;
  }

  /** Whether somebody is decorating now. */
  decorates(who: Someone): boolean {
    return this.decorating.has(who);
  }

  private reach(who: Someone): number {
    return this.decorating.has(who) ? FAR : REACH;
  }

  /** What somebody could pick up: what they look at, if it is near and nothing stands on it. What hangs or lies flat is only for whoever decorates. */
  before(who: Someone): Kept | null {
    const seen = this.seen(who);
    return seen && !seen.stays ? seen.thing : null;
  }

  /** What somebody looks at, and whether it stays where it is, since something stands on it or it isn't for them. */
  private seen(who: Someone): { thing: Kept; stays: boolean } | null {
    const { eye, end } = lookOf(who, this.reach(who));
    let [nearest, seen]: [number, { thing: Kept; stays: boolean } | null] = [1, null];
    for (const b of this.standing.get(who.body.world)!) nearest = Math.min(nearest, entry(b, eye, end) ?? 1);
    const here = this.all.filter((t) => t.world === who.body.world && !t.by).map((thing) => ({ thing, boxes: boxesAt(thing, thing) }));
    const feet = here.filter(({ thing }) => !thing.on).map(({ thing, boxes }) => ({ y: thing.at[1], area: foot(boxes) }));
    for (const { thing, boxes } of here) {
      const mine = !thing.on || this.decorating.has(who);
      if (!mine && thing.on === 'floor') continue;
      const carries = !thing.on && feet.some(({ y, area }) => boxes.some((b) => under(b, y, area)));
      for (const b of boxes) {
        // What carries something stays, and is no wider than it is, so that it doesn't get in before what it carries.
        const at = entry(b, eye, end, carries || thing.on ? 0 : NEAR) ?? 1;
        if (at < nearest) [nearest, seen] = [at, { thing, stays: carries || !mine }];
      }
    }
    return seen;
  }

  /** After each step of the bodies. `wanting` are those who want to pick something up or put it down, from now on, and `deeds` has everybody who decorates, with what they do to the place in this step. */
  step(everybody: readonly Someone[], wanting: ReadonlySet<Someone>, deeds: ReadonlyMap<Someone, Deed | undefined> = new Map()): void {
    const bodies = everybody.map((o) => o.body);
    this.decorating = new Set(deeds.keys());
    for (const who of everybody) {
      const deed = deeds.get(who);
      if (deed && !who.rewinding) this.do(deed, who, bodies);
      const held = this.held(who);
      const asks = wanting.has(who);
      if (held) {
        const gone = who.body.world !== held.world;
        // What has never stood anywhere goes back where it came from.
        if (held.fresh && !deeds.has(who)) {
          this.remove(held);
          continue;
        }
        if (!gone && !who.rewinding) this.carry(held, who, bodies);
        // What is held doesn't mind who walks into it, but what stands does. Whoever leaves lets go of it.
        if (gone) this.let(held, null);
        else if (asks) this.putDown(held, who, bodies);
      } else if (asks) {
        const thing = this.before(who);
        if (thing) this.let(thing, who);
        else if (deeds.has(who) && this.seen(who)) this.refusal = { why: 'bears' };
      }
    }
  }

  private let(thing: Kept, by: Someone | null): void {
    thing.by = by;
    if (!by) {
      delete thing.fresh;
      this.moves++;
    }
    this.settle(thing.world);
  }

  /** Says whether it could stay there. */
  private putDown(held: Kept, who: Someone, bodies: readonly Pose[]): boolean {
    if (!who.body.on || !this.fits(held, held, bodies)) return false;
    this.let(held, null);
    // It may stand where a fall would have led back to.
    who.settle();
    return true;
  }

  private remove(thing: Kept): void {
    this.all = this.all.filter((t) => t !== thing);
    this.settle(thing.world);
  }

  private do(deed: Deed, who: Someone, bodies: readonly Body[]): void {
    const held = this.held(who);
    if ('take' in deed) this.take(deed.take, who, held, bodies);
    else if ('turn' in deed) {
      if (!held || held.on === 'wall') return;
      const was = held.yaw;
      held.yaw = ((quarter(was) + deed.turn) * Math.PI) / 2;
      if (!this.carry(held, who, bodies)) held.yaw = was;
    } else if ('clear' in deed) {
      const thing = held ?? this.before(who);
      if (!thing) {
        if (this.seen(who)) this.refusal = { why: 'bears' };
        return;
      }
      this.remove(thing);
      if (!thing.fresh) this.moves++;
    } else this.doUp(deed.finish, who);
  }

  /** Out of the catalogue into somebody's hands, in place of what they had only just taken out of it. Whatever else they hold they put down first. */
  private take(kind: string, who: Someone, held: Kept | null, bodies: readonly Body[]): void {
    const { world } = who.body;
    const thing = world.yours?.catalogue.find((t) => t.kind === kind);
    if (!thing) return;
    if (held && !held.fresh && !this.putDown(held, who, bodies)) {
      this.refusal = { why: 'room' };
      return;
    }
    const others = this.all.filter((t) => t !== held || !held.fresh);
    if (others.length >= MOST) {
      this.refusal = { why: 'full' };
      return;
    }
    // The first free one of those names, the plain one first: that of the one that was there at first and has been cleared away.
    const names = new Set(others.map((t) => t.name));
    let name = kind;
    for (let n = 2; names.has(name); n++) name = `${kind}#${n}`;
    const fresh: Kept = { ...thing, name, world, at: who.body.at, yaw: (quarter(who.body.yaw) * Math.PI) / 2, by: who, fresh: true };
    // Somewhere about them if there is no room where they look.
    const place = this.goal(fresh, who, bodies) ?? (thing.on === 'wall' || thing.on === 'ceiling' ? undefined : spread(0.1, 3).map((by) => ({ at: add(who.body.at, by), yaw: fresh.yaw })).find((p) => this.fits(fresh, p, bodies)));
    if (!place) {
      this.refusal = { why: 'room' };
      return;
    }
    this.all = [...others, Object.assign(fresh, place)];
  }

  /** The wall somebody looks at, or the floor, whatever stands before it. */
  sideOf(who: Someone): Side | null {
    const side = this.facing(who)?.side;
    return side === 'ceiling' || side === 'window' || !side ? null : side;
  }

  private doUp(finish: string, who: Someone): void {
    const side = this.sideOf(who);
    const { floor, wall } = who.body.world.yours!.finishes;
    if (!side) this.refusal = { why: 'side' };
    if (!side || !(side === 'floor' ? floor : wall).includes(finish) || this.finishes[side] === finish) return;
    this.finishes = { ...this.finishes, [side]: finish };
    this.moves++;
  }

  /** Puts the floor and the walls back to what they were done in. It comes from outside, so it may be anything. */
  refinish(last: unknown): void {
    const all = this.yours!.yours!.finishes;
    const known = Object.entries((last ?? {}) as object).filter(([side, finish]) => Object.hasOwn(this.finishes, side) && (side === 'floor' ? all.floor : all.wall).includes(finish as string));
    this.finishes = { ...this.finishes, ...Object.fromEntries(known) };
  }

  /** Where a look, or a level one, meets the inside of the room, if the eyes are in it. */
  private facing(who: Someone, level = false): { side: Side | 'ceiling' | 'window'; at: Vec } | null {
    const { yours } = who.body.world;
    if (!yours) return null;
    const { eye, end } = lookOf(level ? { body: { ...who.body, pitch: 0 } } : who, FAR);
    if ([0, 1, 2].some((i) => eye[i]! <= yours.from[i]! || eye[i]! >= yours.to[i]!)) return null;
    const way = minus(end, eye);
    const ends = ([['window', 'east'], ['floor', 'ceiling'], ['north', 'south']] as const).map((sides, i) => {
      const on = way[i]! > 0;
      return { side: sides[on ? 1 : 0], share: way[i] ? ((on ? yours.to : yours.from)[i]! - eye[i]!) / way[i]! : Infinity };
    });
    const { side, share } = ends.reduce((a, b) => (b.share < a.share ? b : a));
    return { side, at: add(eye, [way[0] * share, way[1] * share, way[2] * share]) };
  }

  /** To where the look falls. Says whether there is room for it. */
  private carry(thing: Kept, who: Someone, bodies: readonly Body[]): boolean {
    const place = this.goal(thing, who, bodies);
    if (place) Object.assign(thing, place);
    return place !== undefined;
  }

  /** Where the look falls, or as near to that as there is room. */
  private goal(thing: Kept, who: Someone, bodies: readonly Body[]): Place | undefined {
    if (thing.on === 'wall') return this.onWall(thing, who, bodies);
    const { body } = who;
    const { eye, end, way } = lookOf(who, this.reach(who));
    const solids = this.solidsOf(thing.world);
    // What lies flat goes under everything else.
    const grounds = thing.on === 'floor' ? this.standing.get(thing.world)! : this.grounds.get(thing.world)!;
    const up = thing.on === 'ceiling' ? this.facing(who) : null;
    const share = Math.min(1, ...(thing.on === 'floor' ? grounds : solids).map((b) => entry(b, eye, end) ?? 1));
    const met = up?.side === 'ceiling' ? up.at : add(eye, [0, 1, 2].map((i) => (end[i]! - eye[i]!) * share) as unknown as Vec);
    const far = Math.hypot(met[0] - eye[0], met[2] - eye[2]);
    // Its back is away from whoever has it, but whoever decorates turns it as they like.
    const off = body.yaw - thing.yaw;
    const turns = !this.decorating.has(who) && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > ROUND;
    const yaw = turns ? (quarter(body.yaw) * Math.PI) / 2 : thing.yaw;
    for (let back = 0; back < far; back += NEARER) {
      const [x, z] = [met[0] - way[0] * back, met[2] - way[2] * back].map((c) => Math.round(c / GRID) * GRID) as [number, number];
      const over = (b: Box): boolean => x >= b.min[0] && x <= b.max[0] && z >= b.min[2] && z <= b.max[2];
      const y = thing.on === 'ceiling' ? this.ceilingAt(thing.world, x, z) : Math.max(...grounds.filter((b) => over(b) && b.max[1] <= met[1] + 0.02).map((b) => b.max[1]));
      const place: Place = { at: [x, y, z], yaw };
      if (Number.isFinite(y) && this.fits(thing, place, bodies)) return place;
    }
    return undefined;
  }

  /** The lowest that is over the heads there. */
  private ceilingAt(world: World, x: number, z: number): number {
    const over = this.standing.get(world)!.filter(({ min, max }) => min[1] > world.doorways[0]!.at[1] + BODY.height && x >= min[0] && x <= max[0] && z >= min[2] && z <= max[2]);
    return Math.min(...over.map((b) => b.min[1]));
  }

  /** On the wall somebody looks at, or on the one behind what they look at, as near to that as there is room. */
  private onWall(thing: Kept, who: Someone, bodies: readonly Body[]): Place | undefined {
    const { yours } = thing.world;
    const look = this.facing(who);
    const met = look && look.side in WALLS ? look : this.facing(who, true);
    if (!yours || !met) return undefined;
    const { from, to } = yours;
    // There is none on the side of the window, so it is the nearer one of those beside it.
    const side = met.side in WALLS ? (met.side as keyof typeof WALLS) : met.at[2] * 2 < from[2] + to[2] ? 'north' : 'south';
    const { along, yaw } = WALLS[side];
    const plane = { north: from[2], south: to[2], east: to[0] }[side];
    const place = (a: number, y: number): Place => ({ at: along === 0 ? [a, y, plane] : [plane, y, a], yaw });
    // As far from the ends of the wall as it needs, and between the floor and what is over it.
    const out = turn([0, 0, 0.05], yaw);
    const [x, , z] = add(place(clamp(met.at[along], from[along] + 0.5, to[along] - 0.05), 0).at, out);
    const boxes = boxesAt(thing, { at: [0, 0, 0], yaw });
    const [low, high] = [Math.min(...boxes.map((b) => b.min[1])), Math.max(...boxes.map((b) => b.max[1]))];
    const [first, last] = [Math.min(...boxes.map((b) => b.min[along])), Math.max(...boxes.map((b) => b.max[along]))];
    const round = (n: number): number => Math.round(n / GRID) * GRID;
    const a = clamp(round(met.at[along]), from[along] - first, to[along] - last);
    const y = clamp(round(met.at[1]), from[1] - low, this.ceilingAt(thing.world, x, z) - high);
    return ON_WALL.map(([by, up]) => place(a + by, y + up)).find((p) => this.fits(thing, p, bodies));
  }

  /** Whether something that is nowhere now could be there: with something under each of its corners, or behind them, or over them, and in nobody's way. */
  private fits(thing: Kept, place: Place, bodies: readonly Pose[]): boolean {
    const { world, on } = thing;
    const boxes = boxesAt(thing, place);
    const standing = this.standing.get(world)!;
    const [x0, z0, x1, z1] = foot(boxes);
    if (on === 'floor') {
      // Under everything that can be moved, but not under another rug.
      const flat = this.all.filter((t) => t !== thing && t.world === world && t.on === 'floor' && !t.by && !this.out.has(t)).flatMap((t) => boxesAt(t, t));
      // A leaf passes over it.
      const taken = [...standing.filter((b) => b.of !== 'door'), ...flat, ...world.doorways.map((d) => boxAt(d, 'thing', [-WAY[0], -GONE, -GONE], [WAY[0], WAY[1], 0]))];
      return bears(standing, place.at[1], [x0, z0, x1, z1]) && !boxes.some((b) => taken.some((o) => meet(b, o)));
    }
    const holds = (at: Vec): boolean => standing.some((b) => b.of === 'plaster' && at.every((c, i) => c > b.min[i]! && c < b.max[i]!));
    if (on === 'wall') {
      const { parts } = thing;
      const [a0, a1] = [Math.min(...parts.map((b) => b.min[0])), Math.max(...parts.map((b) => b.max[0]))];
      const [b0, b1] = [Math.min(...parts.map((b) => b.min[1])), Math.max(...parts.map((b) => b.max[1]))];
      const behind = [[a0 + HAIR, b0 + HAIR], [a1 - HAIR, b0 + HAIR], [a0 + HAIR, b1 - HAIR], [a1 - HAIR, b1 - HAIR], [(a0 + a1) / 2, (b0 + b1) / 2]];
      if (!behind.every(([a, b]) => holds(add(place.at, turn([a!, b!, -0.01], place.yaw))))) return false;
    } else if (on === 'ceiling') {
      const { from, to } = world.yours!;
      // Not in the doorway.
      if (x0 < from[0] || x1 > to[0] || z0 < from[2] || z1 > to[2]) return false;
      if (![[x0, z0], [x1, z0], [x0, z1], [x1, z1], [place.at[0], place.at[2]]].every(([x, z]) => holds([clampIn(x!, x0, x1), place.at[1] + 0.01, clampIn(z!, z0, z1)]))) return false;
    } else if (!bears(this.grounds.get(world)!, place.at[1], [x0, z0, x1, z1])) return false;
    const { radius, height } = BODY;
    const { doorways, parking } = world;
    const taken = [
      ...this.solidsOf(world),
      ...doorways.map((d) => boxAt(d, 'thing', [-WAY[0], -GONE, -GONE], WAY)),
      // The car has to have a place to come back to.
      ...(parking ? [boxAt(parking, 'thing', [-BAY[0], 0, -BAY[2]], BAY)] : []),
      ...this.carIn(world),
      ...bodies.filter((b) => b.world === world).map(({ at }) => box('thing', add(at, [-radius, 0, -radius]), add(at, [radius, height, radius]))),
    ];
    return !boxes.some((b) => taken.some((o) => meet(b, o)));
  }

  arrangement(): Arrangement {
    const at = new Map(this.all.filter((t) => !t.fresh).map((t) => [t.name, [...t.at, quarter(t.yaw)]]));
    const gone = this.worlds.flatMap((w) => w.things ?? []).filter((t) => !at.has(t.name));
    return Object.fromEntries<readonly number[] | false>([...at, ...gone.map((t) => [t.name, false] as const)]);
  }

  /**
   * Puts everything where it was. It comes from outside, so it may be anything. What makes no sense there goes to its
   * first place, and so does what is new since the last visit. Whatever was put somewhere by hand comes before that, so
   * if the first place is taken, or what bore it there is gone, it goes to the nearest one with room (`near`). What
   * finds none is in the catalogue.
   */
  arrange(places: Arrangement): void {
    const first = new Map<Kept, Place>();
    const last = new Map<Kept, Place>();
    const placeOf = (name: string): Place | undefined => {
      const [x, y, z, turns] = Array.isArray(places[name]) ? (places[name] as number[]) : [];
      return [x, y, z, turns].every(Number.isFinite) ? { at: [x!, y!, z!], yaw: ((Math.round(turns!) % 4) * Math.PI) / 2 } : undefined;
    };
    for (const world of this.worlds) {
      for (const t of world.things ?? []) {
        if (places[t.name] === false) continue;
        const thing = this.all.find((o) => o.name === t.name) ?? { ...t, world, by: null };
        first.set(thing, t);
        const place = placeOf(t.name);
        if (place) last.set(thing, place);
      }
    }
    const { yours } = this;
    for (const name of Object.keys(places)) {
      const thing = yours?.yours!.catalogue.find((t) => t.kind === name.split('#')[0]);
      const place = placeOf(name);
      if (!thing || !place || first.size >= MOST || yours!.things!.some((t) => t.name === name)) continue;
      const kept: Kept = { ...thing, name, world: yours!, ...place, by: null };
      first.set(kept, place);
      last.set(kept, place);
    }
    this.all = [...first.keys()];
    for (const thing of this.all) this.out.add(thing);
    for (const world of this.worlds) this.settle(world);
    const put = (thing: Kept, place: Place | undefined): void => {
      if (!place || !this.fits(thing, place, [])) return;
      Object.assign(thing, { at: place.at, yaw: place.yaw });
      this.out.delete(thing);
      this.settle(thing.world);
    };
    // From the ground up, since one thing may stand on another.
    for (const of of [last, first]) {
      const left = [...of].filter(([thing]) => this.out.has(thing)).sort(([, a], [, b]) => a.at[1] - b.at[1]);
      for (const [thing, place] of left) put(thing, place);
    }
    for (const thing of [...this.out].sort((a, b) => first.get(a)!.at[1] - first.get(b)!.at[1])) put(thing, this.near(thing, first));
    this.all = this.all.filter((t) => !this.out.has(t));
    this.out.clear();
  }

  /** The nearest place with room for something: on what bore it at first, wherever that is now, or else on the floor, but not under a table, where nobody would find it. What hangs or lies flat stays on its wall, ceiling or floor. */
  private near(thing: Kept, first: ReadonlyMap<Kept, Place>): Place | undefined {
    const { at, yaw } = first.get(thing)!;
    if (thing.on) {
      const ways = thing.on === 'wall' ? ON_WALL.map(([by, up]) => add(turn([by, 0, 0], yaw), [0, up, 0])) : spread(0.1, 2);
      return ways.map((by) => ({ at: add(at, by), yaw })).find((place) => this.fits(thing, place, []));
    }
    const area = foot(boxesAt(thing, { at, yaw }));
    const bearer = this.all.find((o) => o.world === thing.world && !o.on && !this.out.has(o) && boxesAt(o, first.get(o)!).some((b) => under(b, at[1], area)));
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

/** Each wall that something can hang on: which way it runs, and the yaw of what has its back to it. */
const WALLS = { north: { along: 0, yaw: 0 }, south: { along: 0, yaw: Math.PI }, east: { along: 2, yaw: -Math.PI / 2 } } as const;

const clamp = (n: number, low: number, high: number): number => Math.max(low, Math.min(high, n));
/** A hair away from both ends, or it would be on the joint of two boxes side by side. */
const clampIn = (n: number, low: number, high: number): number => clamp(n, low + HAIR, high - HAIR);

/** Whether there is ground at that height under each corner. */
const bears = (grounds: readonly Box[], y: number, [x0, z0, x1, z1]: Area): boolean =>
  [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].every(([x, z]) => grounds.some(({ min, max }) => Math.abs(max[1] - y) < HAIR && x! > min[0] - HAIR && x! < max[0] + HAIR && z! > min[2] - HAIR && z! < max[2] + HAIR));

/** Ways to go to look for room, over the ground: so many metres apart, up to so many, the nearest first. */
function spread(every: number, far: number): Vec[] {
  const many = Math.round(far / every);
  const steps = Array.from({ length: 2 * many + 1 }, (_, i) => (i - many) * every);
  return steps.flatMap((x) => steps.map((z): Vec => [x, 0, z])).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
}

/** The same on a wall: along it and up. */
const ON_WALL: readonly (readonly [number, number])[] = spread(0.1, 1.5).map(([a, , b]) => [a, b]);

/** Whether that box bears something whose foot is at that height. */
const under = ({ min, max }: Box, y: number, [x0, z0, x1, z1]: Area): boolean =>
  Math.abs(max[1] - y) < HAIR && x0 < max[0] - HAIR && x1 > min[0] + HAIR && z0 < max[2] - HAIR && z1 > min[2] + HAIR;

/** From the eyes to as far as an arm would reach, or that many metres, and the same way over the ground. */
export function lookOf({ body: { at, yaw, pitch } }: { body: Pick<Body, 'at' | 'yaw' | 'pitch'> }, far = REACH): { eye: Vec; end: Vec; way: Vec } {
  const eye = add(at, [0, BODY.eye, 0]);
  const way = turn([0, 0, -1], yaw);
  const end = add(eye, [way[0] * Math.cos(pitch) * far, Math.sin(pitch) * far, way[2] * Math.cos(pitch) * far]);
  return { eye, end, way };
}
