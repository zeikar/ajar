import type { Pose } from '../sim/door';
import { OPENING, placedAt, seenFrom } from '../sim/door';
import { home, homeDoorway } from '../sim/home';
import { low, lowDoorway } from '../sim/low';
import { neon, neonDoorway } from '../sim/neon';
import { homewardDoorway, leftDoorway, plaza, rightDoorway } from '../sim/plaza';
import type { Body, Intent, Senses } from '../sim/someone';
import { BODY, DT, WALK } from '../sim/someone';
import type { Doorway, Vec } from '../sim/world';
import { add, minus, turn } from '../sim/world';
import type { Mind } from './mind';
import { readingTime } from './mind';
import type { Answers } from './talk';
import type { To } from './topics';

/** How the head turns: radians per second at most, and how much of it is gained in a second. With `ease` at four times `pull` it never swings past what it looks at. */
const TURN = { most: 2.5, gain: 10, pull: 3, ease: 12 };
/** Metres per second squared to change pace with, on a stroll and on the neon road. */
const EFFORT = { stroll: 2.5, run: 7 };
/** Metres within which somebody is worth a look, is company, and is in its face. */
const NEAR = { seen: 7, close: 2.5, face: 1 };
/** Seconds after which whoever turns up again gets another wave. */
const APART = 60;
/** Seconds for which somebody has to have been gone for it to be worth a word, and under which it was a short visit. */
const GONE = { least: 3, short: 15 };
/** Seconds after which it is too late for a word about it. */
const STALE = 40;
/**
 * Seconds that it goes on listening for once it has said something, and for whoever is typing. `late` is after how many it
 * lets go what it had no time for, and `least` how long it says something before it can be cut short.
 */
const TALK = { patience: 5, typing: 40, late: 6, least: 0.8 };
/** Seconds without getting any nearer after which it tries another way. */
const PATIENCE = 2.5;
/** Metres to the side of the middle of the neon road, clear of the plates, which would send it off out of sight. */
const LANE = 2.9;

/** Somewhere to stand. `sight` is what there is to look at, if it is worth stopping for, and to each of `next` it is a straight walk or a jump. */
export interface Spot {
  at: Vec;
  sight: Vec | undefined;
  next: Spot[];
}

const spot = (at: Vec, sight?: Vec): Spot => ({ at, sight, next: [] });
const before = (doorway: Doorway, far: number): Spot => spot(placedAt(doorway, [0, 0, far]));

function link(...chain: Spot[]): void {
  chain.slice(1).forEach((b, i) => {
    const a = chain[i]!;
    a.next.push(b);
    b.next.push(a);
  });
}

/** Everywhere that the links lead to from there. */
function around(start: Spot): readonly Spot[] {
  const found = [start];
  for (const s of found) found.push(...s.next.filter((n) => !found.includes(n)));
  return found;
}

/** `wait` is beside the way out, with an eye on who comes. It goes through the first two itself. The third is yours. */
const doors = [
  { to: 'low', doorway: leftDoorway, front: before(leftDoorway, 2.6), wait: spot([-1.5, 0, 2.8], [-3, 1.5, 0]) },
  { to: 'neon', doorway: rightDoorway, front: before(rightDoorway, 2.6), wait: spot([1.5, 0, 2.8], [3, 1.5, 0]) },
  { to: 'home', doorway: homewardDoorway, front: before(homewardDoorway, 2.6), wait: spot([6.4, 0, 2.7], [8.2, 1.5, 0]) },
] as const satisfies readonly { to: To; doorway: Doorway; front: Spot; wait: Spot }[];
type Way = (typeof doors)[number];

/** What it says to somebody who comes back out of a door. */
export type Lines = Readonly<Record<To, { soon: string; later: readonly string[] }>>;

function onPlaza(): readonly Spot[] {
  const [middle, path, terrace, behind] = [spot([0, 0, 3.4]), spot([0, 0, 8]), spot([0, 0, 15.5]), spot([0, 0, -4])];
  link(spot([0, 0, 20], [8, -4, 60]), terrace, path, middle, behind, spot([-1, 0, -12], [-8, 3, -60]));
  // The same on both sides.
  for (const [side, { front, wait }] of [[-1, doors[0]], [1, doors[1]]] as const) {
    const on = (x: number, z: number, sight?: Vec): Spot => spot([side * x, 0, z], sight && [side * sight[0], sight[1], sight[2]]);
    const pool = on(3.9, 7.2, [6.8, -0.3, 8.4]);
    const tree = on(10.6, 2.4, [12.2, 3.6, 1]);
    const bench = on(10.6, 6.6, [9.5, 0.4, 7.8]);
    // On the right between the slabs that the doors stand in, and round the last one.
    const [pass, corner, back, round] = [on(5.6, 1.4), on(10.1, 16.4), on(5.6, -4), on(10.65, -3.2)];
    link(middle, front, pass, tree, bench, corner, terrace, pool, front, wait, middle);
    link(path, pool);
    link(tree, on(15, 4.4, [60, -4, 12]));
    link(corner, on(14.7, 19.7, [50, 6, 60]));
    link(tree, round, back, pass);
    if (side > 0) link(pass, doors[2].wait, doors[2].front, tree);
    link(behind, back, on(8, -11.9, [14, 4, -60]));
  }
  return around(middle);
}

const island = before(lowDoorway, 2.7);

/** The first island is all it goes to by itself. The rest is the way back, should somebody push it off. */
function onIslands(): readonly Spot[] {
  const [edge, ledge, step] = [spot([-8.5, 0, 0]), spot([-4.7, -0.9, -2]), spot([2.2, -7, -10.2])];
  const [north, inner, east, south, west] = [spot([2.2, -9, -15]), spot([2, -9, -5.5]), spot([13.5, -9, -6]), spot([0, -9, 7.5]), spot([-21, -9, 8])];
  link(island, edge, ledge, spot([-4.7, -3, -6.5]), spot([-1.2, -5, -10.2]), step, north, east, inner, step);
  link(inner, south, west, spot([-21, -9, -14]), north);
  link(east, spot([13.5, -9, 7]), south, spot([3, -9, 21]));
  link(ledge, spot([4, -0.4, 0]), spot([8, 1.2, 11.5]));
  link(edge, spot([-4.2, 2.6, 13]));
  link(island, spot([-11.5, 0, 3.6]), spot([-16.7, -0.5, 3.6]));
  return around(island);
}

export const PLAZA = onPlaza();
export const LOW = onIslands();
/** Between the first two doors, to see both. */
const DOORS: Vec = [0, 1.4, 0];
/** What there is to look at without losing sight of the doors. */
const NEARBY = PLAZA.filter(({ at: [x, , z], sight }) => sight && Math.abs(x) < 9 && z > 0 && z < 9);

/** Between the ways to the two doors, with an eye on the left one. */
export const HOME: Pose = { world: plaza, at: [-0.3, 0, 2.7], yaw: Math.PI / 4, pitch: -0.03 };

/** What it wants from one step to the next. */
interface Wish {
  /** Metres per second. */
  way: Vec;
  /** What to look at, and how far the eyes stray from it, in radians. */
  gaze: Vec;
  stray: number;
  jump?: boolean;
  wave?: boolean;
  say?: string;
}
type Doing = Generator<Wish, void>;

/** What it knows of somebody it has met. */
interface Known {
  /** When and where it last saw them, whether that was on the plaza, and whether it sees them now. */
  last: number;
  at: Vec;
  home: boolean;
  here: boolean;
  /** The door they were about to be through when it last saw them. */
  into: Way | null;
  /** Since when they are near, and for how long already close. */
  since: number;
  close: number;
  /** Whether a wave is due. */
  greet: boolean;
  /** The doors it saw them go in at and come back from, and the one they are behind now. */
  tried: Set<Way>;
  went: { way: Way; when: number; first: boolean } | null;
  /** What it has to say to them, and until when that makes sense. */
  word: { say: string; until: number } | null;
  /** What they are saying, since when they have been about to, and what waits for an answer since when. */
  saying: string | null;
  begins: number;
  asked: { words: string; when: number } | null;
}

const NOWHERE: Vec = [0, 0, 0];
const clamp = (x: number, most: number): number => Math.min(most, Math.max(-most, x));
const across = ([x, , z]: Vec): number => Math.hypot(x, z);
const away = (a: Vec, b: Vec): number => across(minus(a, b));
const times = ([x, y, z]: Vec, by: number): Vec => [x * by, y * by, z * by];
const eyes = ({ at }: Readonly<Body>): Vec => add(at, [0, BODY.eye, 0]);
/** The turn from one yaw to another, the shorter way round. */
const between = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const yawTo = ([x, , z]: Vec): number => Math.atan2(-x, -z);

/** The shortest way over the links. */
function route(from: Spot, to: Spot): Spot[] {
  const ways = new Map([[from, { far: 0, way: [from] }]]);
  for (const [here, { far, way }] of ways) {
    for (const next of here.next) {
      const long = far + away(here.at, next.at);
      if (long >= (ways.get(next)?.far ?? Infinity)) continue;
      // Taken out first, so that it comes up once more.
      ways.delete(next);
      ways.set(next, { far: long, way: [...way, next] });
    }
  }
  return ways.get(to)!.way;
}

/**
 * Somebody who lives on the plaza. It goes from one thing to look at to the next, now and then through a door and back,
 * and has an eye for whoever is around: until they have been through each door once it stays about, sees where they go,
 * and has a word for them when they are back. Whoever talks to it gets an answer. What it does is written as one thing
 * after another (`Doing`). It starts anew in every world, and wherever it got stuck or was pushed to.
 */
export class Resident implements Mind {
  private now!: Senses;
  /** Seconds. */
  private time = 0;
  private doing: Doing = this.live();
  /** What it does about somebody near. The rest waits meanwhile. */
  private company: Doing | null = null;
  /** Whether that is talking with them. */
  private talks = false;
  private glance: { who: Readonly<Body>; until: number } | null = null;
  private readonly known = new Map<Readonly<Body>, Known>();
  /** What it has said already. It never says anything twice. */
  private readonly said = new Set<string>();
  /** When it looks at somebody again in passing, looks round for them, sees them to a door, has time for them, and waves back. */
  private again = { glance: 0, round: 0, seeOff: 0, company: 0, wave: 0 };
  /** When it is time for a door again, and for which. */
  private due: number;
  private next = 0;
  /** How often the doors didn't let it in. */
  private refused = 0;
  private arrived = -Infinity;
  private pushedOut = false;
  /** When it last stepped back from somebody. */
  private stepped = -Infinity;
  /** The last few things it went to look at. */
  private seen: readonly Spot[] = [];
  /** Whether it has done here what it came for. */
  private done = false;
  /** On a sill nobody stops to chat. */
  private busy = false;
  /** How often in a row it got nowhere. */
  private lost = 0;
  /** Metres per second it means to go, and really does. */
  private going: Vec = NOWHERE;
  private speed = 0;
  private yaw = 0;
  private turning = { left: 0, up: 0 };
  private stray = { left: 0, up: 0, until: 0 };

  constructor(
    private readonly lines: Lines,
    private readonly answers: Answers,
    private readonly random: () => number = Math.random,
  ) {
    this.due = this.some(15, 22);
  }

  think(senses: Senses): Intent {
    const { at, yaw, pitch, doorways } = senses;
    const was = this.now ?? senses;
    const crossed = doorways !== was.doorways;
    this.speed = crossed ? 0 : away(at, was.at) / DT;
    // Through a door the whole world is turned, and its way with it.
    if (crossed) this.going = turn(this.going, yaw - this.yaw);
    this.now = senses;
    this.time += DT;
    if (crossed) this.arrive();
    this.watch(crossed);
    this.listen();
    this.company ??= this.notice();
    let then = this.company?.next();
    if (!then || then.done) {
      this.company = null;
      this.talks = false;
      then = this.doing.next();
    }
    const wish = then.value as Wish;
    const way = this.makeRoom(wish.way);
    let { gaze, stray } = wish;
    if (this.glance && !this.company && this.looksAside(way)) [gaze, stray] = [eyes(this.glance.who), 0.05];
    const look = this.follow(gaze, stray, yaw, pitch);
    this.yaw = yaw + look.left;

    const change = minus(way, this.going);
    const effort = Math.max(this.speed, across(way)) > 4 ? EFFORT.run : EFFORT.stroll;
    this.going = add(this.going, times(change, Math.min(1, (effort * DT) / (across(change) || 1))));
    // Where running builds up, all there is to give is what the feet are at already and a little more.
    const run = doorways === neon.doorways ? neon.run : undefined;
    const full = run ? Math.min(run.top, Math.max(run.from, this.speed + run.gain * DT)) : WALK;
    const [right, , back] = times(turn(this.going, -this.yaw), 1 / full);
    return { walk: { right, ahead: -back }, look, jump: wish.jump ?? false, wave: wish.wave ?? false, ...(wish.say !== undefined && { say: wish.say }) };
  }

  private some(from: number, to: number): number {
    return from + (to - from) * this.random();
  }

  private oneOf<T>(all: readonly T[]): T {
    return all[Math.floor(this.random() * all.length)]!;
  }

  /** Into another world, on its own feet or pushed. */
  private arrive(): void {
    // Whoever stands right behind the door may push it straight out again. Then it tries once more, and not in the middle.
    this.pushedOut = this.time - this.arrived < 3;
    this.arrived = this.time;
    this.lost = this.refused = 0;
    this.company = null;
    this.busy = this.talks = false;
    this.done = this.pushedOut;
    if (this.pushedOut) this.going = NOWHERE;
    else if (this.now.doorways === plaza.doorways) this.due = this.time + this.some(50, 110);
    else this.next = this.now.doorways === low.doorways ? 1 : 0;
    // From behind a door it can't see who comes back meanwhile, and a word about it would be out of place there.
    if (this.now.doorways !== plaza.doorways) for (const known of this.known.values()) known.went = known.word = null;
    for (const known of this.known.values()) known.asked = null;
    this.doing = this.live();
  }

  // What it does by itself.

  private *live(): Doing {
    const { doorways } = this.now;
    // It isn't at home there, so whoever pushed it in sees it leave.
    if (doorways === home.doorways) yield* this.goThrough(homeDoorway);
    else yield* doorways === low.doorways ? this.leapAbout() : doorways === neon.doorways ? this.runAlong() : this.stroll();
  }

  private *stroll(): Doing {
    if (this.time < 1) {
      yield* this.stand([-3, 1.4, 0], this.some(1, 2));
      // Then it turns round to whoever has just come.
      yield* this.stand([0.5, 1.4, 8], this.some(1.5, 2.5));
    }
    while (this.time < this.due) yield* this.visit(this.choose());
    const { doorway, front } = doors[this.next]!;
    yield* this.goTo(PLAZA, front);
    yield* this.goThrough(doorway);
  }

  /** What to go and look at next. */
  private choose(): Spot {
    const met = [...this.known.values()];
    const nearest = (spots: readonly Spot[], to: Vec): Spot => spots.reduce((a, b) => (away(b.at, to) < away(a.at, to) ? b : a));
    const back = met.find((k) => k.word);
    // Over to whoever it has something to say to.
    if (back) return nearest(NEARBY, back.at);
    const gone = met.find((k) => k.went?.first)?.went;
    if (gone && this.seen[0] !== gone.way.wait) return gone.way.wait;
    const [spots, last] = met.some((k) => this.minds(k)) ? [NEARBY, 1] : [PLAZA.filter((s) => s.sight), 5];
    const worth = spots.filter((s) => !this.seen.slice(0, last).includes(s));
    // The nearer of two, so that it crosses the whole plaza only now and then.
    return nearest([this.oneOf(worth), this.oneOf(worth)], this.now.at);
  }

  private *visit(to: Spot): Doing {
    this.seen = [to, ...this.seen].slice(0, 5);
    yield* this.goTo(PLAZA, to);
    if (![...this.known.values()].some((k) => this.minds(k))) return yield* this.stand(to.sight!, this.some(5, 12));
    // Then it has an eye on the doors as well.
    yield* this.stand(to.sight!, this.some(0.8, 1.6));
    yield* this.stand(DOORS, this.some(5, 10));
  }

  private *leapAbout(): Doing {
    if (!this.done && away(this.now.at, lowDoorway.at) < 3) {
      this.done = true;
      const side = this.oneOf([-1, 1]);
      yield* this.walk([-11, 0, 0], 1.3);
      yield* this.stand([-6, 9, 4 * side], this.some(1.5, 3));
      for (const [x, z] of [[-10.6, 3.6 * side], [-10, -3.4 * side], [-8, 2.6 * side]] as const) {
        yield* this.walk([x, 0, z], 2.2, { leap: true });
        yield* this.stand([x + 4, 2, 0], this.some(0.4, 1.6));
      }
      yield* this.walk([-7.3, 0, -1], 1.2);
      // The moon.
      yield* this.stand([500, 160, -135], this.some(6, 11));
      yield* this.walk([-10.8, 0, 0], 2.2, { leap: true });
    }
    yield* this.goTo(LOW, island);
    yield* this.goThrough(lowDoorway);
  }

  private *runAlong(): Doing {
    const fast = this.some(15, 21);
    // Begun anew on the way, it stays on its side, or it would run over the plates.
    const lane = this.done ? Math.sign(this.now.at[2] || 1) * LANE : this.oneOf([-LANE, LANE]);
    if (!this.done && away(this.now.at, neonDoorway.at) < 3) {
      this.done = true;
      yield* this.walk([4, 0, 0], 1.6, { on: true });
      yield* this.walk([60, 0, lane], fast, { on: true });
      yield* this.walk([this.some(130, 190), 0, lane], fast);
      // The tower of light at the end of the road.
      yield* this.stand([1000, 270, 0], this.some(5, 9));
    }
    if (this.now.at[0] > 50) yield* this.walk([45, 0, lane], fast, { on: true });
    yield* this.walk([4.5, 0, 0], fast);
    yield* this.goThrough(neonDoorway);
  }

  private *stand(gaze: Vec, seconds: number): Doing {
    for (let i = 0; i < seconds / DT; i++) yield { way: NOWHERE, gaze, stray: 0.3 };
  }

  private *goTo(spots: readonly Spot[], to: Spot): Doing {
    // By how far it is, and much more by how high, because what is up there can't be walked to. The nearest may be behind something.
    const cost = ({ at }: Spot): number => away(at, this.now.at) + 4 * Math.abs(at[1] - this.now.at[1]);
    const from = [...spots].sort((a, b) => cost(a) - cost(b))[this.lost % 4]!;
    const way = route(from, to);
    const pace = this.some(1.2, 1.55);
    for (const s of way) {
      const leap = Math.abs(s.at[1] - this.now.at[1]) > 0.4;
      yield* this.walk(s.at, leap ? 3.2 : pace, { leap, on: s !== to || !to.sight, sight: s === to ? to.sight : undefined });
    }
  }

  private *goThrough(doorway: Doorway): Doing {
    this.busy = true;
    // Through the middle, unless somebody stands there.
    const there = this.now.others.map((o) => seenFrom(doorway, o.at)).find(([x, , z]) => Math.abs(x) < 1 && z < 1.5);
    const aside = there ? (there[0] > 0 ? -0.7 : 0.7) : this.pushedOut ? this.oneOf([-0.7, 0.7]) : 0;
    // It is through before it gets there.
    yield* this.walk(placedAt(doorway, [aside, 0, -1]), 1.4, { on: true });
  }

  /** In a straight line, up to a stop unless it goes `on` from there. */
  private *walk(to: Vec, pace: number, { on = false, leap = false, sight }: { on?: boolean; leap?: boolean; sight?: Vec | undefined } = {}): Doing {
    let [nearest, idle, hindered] = [Infinity, 0, 0];
    let gaze = to;
    for (;;) {
      const { at, stands, yaw } = this.now;
      const ahead: Vec = [to[0] - at[0], 0, to[2] - at[2]];
      // It may be there to the hair.
      const far = across(ahead) || 1e-6;
      // Through a door it is there only when it is in the other world, or it would be done with everything on this side of it.
      if (!this.busy && far < (on ? Math.max(0.9, this.speed / 8) : 0.3) && stands && Math.abs(to[1] - at[1]) < 0.4) break;
      if (far < nearest - 0.2) [nearest, idle] = [far, 0];
      else if (stands) idle += DT;
      if (idle > PATIENCE) {
        // Drops all this, also what called it.
        this.lost++;
        this.busy = false;
        // Twice not in at the same door: whatever is in its way stays there, so it is the other one's turn, in a while.
        if (this.now.doorways === plaza.doorways && this.time >= this.due && ++this.refused % 2 === 0) [this.next, this.due] = [1 - this.next, this.time + this.some(8, 16)];
        this.doing = this.live();
      }
      const brake = 0.6 * (pace > 4 ? EFFORT.run : EFFORT.stroll);
      // From standing it turns first, and sets off when it has nearly come round.
      const round = Math.cos(between(yaw, yawTo(ahead)));
      const share = across(this.going) > 0.7 ? 1 : Math.min(1, Math.max(0, 1.4 * round - 0.2));
      const fast = share * (on ? pace : Math.min(pace, Math.sqrt(2 * brake * far)));
      hindered = stands && this.speed < 0.3 * across(this.going) ? hindered + DT : 0;
      // Nobody jumps because of a person, but out of a pool.
      const over = hindered > 0.4 && (to[1] - at[1] > 0.1 || this.now.others.every((o) => away(o.at, at) > 1));
      const jump = over || (leap && round > 0.8 && across(this.going) > 1);
      // The last step is too short to tell a way by.
      if (far > 0.9) gaze = add(at, add(times(ahead, 8 / far), [0, 1.2, 0]));
      else if (sight) gaze = sight;
      if (jump && stands) [leap, hindered] = [false, 0];
      yield { way: times(ahead, fast / far), gaze, stray: 0.15, jump };
    }
    this.lost = 0;
  }

  // What it does about others.

  /** Whether that is somebody on the plaza who hasn't been through all the doors yet. */
  private hosts({ went, tried, last, home }: Known): boolean {
    return home && !went && tried.size < doors.length && this.time - last < APART;
  }

  /** Whether it has an eye on where somebody is, or on whether they are coming back. */
  private minds(known: Known): boolean {
    return this.hosts(known) || !!known.went?.first;
  }

  /** Keeps up what it knows of others, whatever it is doing. It goes only by what it sees. */
  private watch(crossed: boolean): void {
    const { at, others, heard, doorways } = this.now;
    const home = doorways === plaza.doorways;
    for (const [who, known] of this.known) {
      if (others.includes(who)) continue;
      const way = known.here && home && !crossed && known.into;
      known.here = false;
      if (!way) continue;
      known.went = { way, when: this.time, first: !known.tried.has(way) };
      known.word = null;
      if (known.went.first) this.stay(this.some(140, 170));
    }
    for (const who of others) {
      const far = away(who.at, at);
      let known = this.known.get(who);
      if (!known) {
        known = { last: -Infinity, at: who.at, home, here: true, into: null, since: 0, close: 0, greet: true, tried: new Set(), went: null, word: null, saying: null, begins: -Infinity, asked: null };
        this.known.set(who, known);
        if (home) this.due = Math.max(this.due, this.time + this.some(70, 95));
      }
      if (this.time - known.last > APART) known.greet = true;
      if (this.time - known.last > 0.5 || far > NEAR.seen) known.since = this.time;
      const into = (home && doors.find((d) => this.isGoingIn(who, d))) || null;
      Object.assign(known, { last: this.time, at: who.at, home, here: true, into, close: far < NEAR.close ? known.close + DT : 0 });
      if (known.word && this.time > known.word.until) known.word = null;
      const saying = heard.includes(who) ? who.saying : null;
      if (saying && saying !== known.saying) known.asked = { words: saying, when: this.time };
      else if (known.asked && this.time - known.asked.when > TALK.late) known.asked = null;
      if (saying === '' && known.saying !== '') known.begins = this.time;
      known.saying = saying;
      if (known.went) this.welcome(known, known.went);
    }
  }

  /** Somebody it saw go in at a door is there again. */
  private welcome(known: Known, { way, when }: NonNullable<Known['went']>): void {
    known.went = null;
    const gone = this.time - when;
    // Only a foot over the sill.
    if (gone < GONE.least) return;
    // The last one last.
    known.tried.delete(way);
    known.tried.add(way);
    const { soon, later } = this.lines[way.to];
    const say = (gone < GONE.short ? [soon] : later).find((line) => !this.said.has(line));
    if (say) known.word = { say, until: this.time + STALE };
    this.stay(this.hosts(known) ? this.some(60, 90) : this.some(15, 35));
  }

  /** Puts its own way through a door off, and thinks again about where to go now. */
  private stay(seconds: number): void {
    this.due = this.time + seconds;
    if (!this.busy) this.doing = this.live();
  }

  /** Whether somebody is reason enough to stop. */
  private notice(): Doing | null {
    const { at, stands, doorways } = this.now;
    const free = stands && !this.busy && this.speed < 2;
    const home = doorways === plaza.doorways;
    for (const [who, known] of this.known) {
      const keen = home && this.minds(known);
      // Whoever it has lost sight of it soon looks round for.
      if (!known.here && keen && free && this.time - known.last > 1.2 && this.time > this.again.round) return this.lookRound(who);
      const look = known.here && this.time - known.since > 0.4;
      if (known.here && free) {
        const far = away(who.at, at);
        const { word } = known;
        if (word && far < NEAR.seen && (far < NEAR.close || this.isSeenBy(who))) {
          known.word = null;
          known.greet = false;
          return this.tell(who, word.say);
        }
        if (this.isWavedAt(who)) {
          known.greet = false;
          return this.waveBack(who);
        }
        if (home && this.time > this.again.seeOff && doors.some((d) => this.headsFor(who, d))) return this.seeOff(who);
        // Nobody takes somebody in at once.
        if (look && known.greet) {
          known.greet = false;
          return this.greet(who);
        }
        if (look && known.close > 1.2 && this.time > this.again.company) return this.untilWavedAt(who, this.keepCompany(who));
      }
      if (look && this.time > this.again.glance) {
        this.glance = { who, until: this.time + this.some(0.9, 1.8) };
        this.again.glance = this.time + (keen ? this.some(2.5, 5) : this.some(9, 20));
      }
    }
    return null;
  }

  /** Drops whatever else it does about somebody when somebody talks to it, or is about to. */
  private listen(): void {
    const { stands } = this.now;
    if (this.talks || !stands || this.busy || this.speed >= 2) return;
    for (const [who, { here, asked, saying, begins }] of this.known) {
      const begun = saying === '' && this.time - begins < TALK.late && away(who.at, this.now.at) < NEAR.seen;
      if (!here || !(asked || begun)) continue;
      this.talks = true;
      this.company = this.talk(who);
      return;
    }
  }

  /** Whether somebody waves, and it hasn't just waved back. */
  private isWavedAt({ waving }: Readonly<Body>): boolean {
    return waving && this.time > this.again.wave;
  }

  /** Whether somebody has it before their eyes, so that they know who is talking. */
  private isSeenBy({ at, yaw }: Readonly<Body>): boolean {
    return Math.abs(between(yaw, yawTo(minus(this.now.at, at)))) < 0.6;
  }

  /** Whether somebody is as good as through that door, so that it may look away. Whoever only stands there and looks in is not. */
  private isGoingIn({ at, velocity }: Readonly<Body>, { doorway }: Way): boolean {
    const [x, , z] = seenFrom(doorway, at);
    return Math.abs(x) < OPENING.width / 2 && z >= 0 && z < 0.8 && turn(velocity, -doorway.yaw)[2] < -1;
  }

  /** Whether somebody's way leads to that door, if they go on like that. From further off it is harder to tell. */
  private headsFor({ at, velocity }: Readonly<Body>, { doorway }: Way): boolean {
    const [x, , z] = seenFrom(doorway, at);
    const [vx, , vz] = turn(velocity, -doorway.yaw);
    return z > 0 && z < 10 && vz < -1 && Math.abs(x - (vx / vz) * z) < 1.3 + 0.25 * z;
  }

  /** Looks where it last saw somebody, and then where most would have gone. */
  private *lookRound(who: Readonly<Body>): Doing {
    for (const [gaze, seconds] of [[this.whereabouts(who), 1], [DOORS, 1.5]] as const) {
      for (let i = 0; i < seconds / DT && !this.now.others.includes(who); i++) yield { way: NOWHERE, gaze, stray: 0.1 };
    }
    yield* this.seeOff(who);
    this.again.round = this.time + this.some(9, 15);
  }

  /** Looks after somebody while they are on their way, and if that was through a door, a little longer at where they went. */
  private *seeOff(who: Readonly<Body>): Doing {
    const from = this.time;
    // Few go straight there, and some stop for a moment.
    for (let still = 0; still < 0.8 && this.time - from < 6 && this.now.others.includes(who); still = across(who.velocity) > 1 ? 0 : still + DT) {
      yield { way: NOWHERE, gaze: eyes(who), stray: 0.05 };
    }
    const { here, went } = this.known.get(who)!;
    // Whoever only runs about is not worth all its time.
    if (here) this.again.seeOff = this.time + this.some(5, 9);
    if (!here && went) yield* this.stand(add(went.way.doorway.at, [0, 1.5, 0]), this.some(0.8, 1.6));
  }

  private *tell(who: Readonly<Body>, say: string): Doing {
    // It turns to them first, and has said nothing if they are gone by then.
    for (let i = 0; i < 2 / DT && (i < 0.4 / DT || !this.isTurnedTo(who)); i++) {
      if (!this.now.others.includes(who)) return;
      yield this.facing(who);
    }
    this.said.add(say);
    // Somebody further off gets a wave with it, to know where it comes from.
    const wave = away(who.at, this.now.at) > 3.5 ? 1.6 : 0;
    const long = readingTime(say);
    yield* this.face(who, wave, { wave: true, say });
    yield* this.face(who, long - wave, { say });
    yield* this.face(who, this.some(1.5, 2.5));
    Object.assign(this.again, { company: this.time + this.some(6, 10), glance: this.time + this.some(3, 6) });
  }

  /** Listens, thinks for a moment and answers, for as long as they have something to say. */
  private *talk(who: Readonly<Body>): Doing {
    const known = this.known.get(who)!;
    known.greet = false;
    for (;;) {
      const from = this.time;
      while (!known.asked && this.time - from < (known.saying === '' ? TALK.typing : TALK.patience)) {
        if (!known.here) return this.partFrom();
        if (!this.isWavedAt(who)) yield this.facing(who);
        else {
          for (const wish of this.waveBack(who)) {
            if (known.asked) break;
            yield wish;
          }
        }
      }
      if (!known.asked) return this.partFrom();
      const { words } = known.asked;
      known.asked = null;
      // It turns to them first, as in `tell`.
      const [asked, long] = [this.time, this.some(0.6, 1.2)];
      // Whoever says nothing more may be out of sight behind something, and still hears it. Not behind a door.
      const facing = { way: NOWHERE, stray: 0.05 };
      while (this.time - asked < long || (this.time - asked < 2 && !this.isTurnedTo(who))) {
        if (known.went) return this.partFrom();
        yield { ...facing, gaze: this.whereabouts(who), say: '' };
      }
      const { doorways } = this.now;
      const where = doorways === low.doorways ? 'low' : doorways === neon.doorways ? 'neon' : null;
      const { say, about, does } = this.answers.to(words, { been: [...known.tried].map((way) => way.to), where });
      const door = !where && doors.find((d) => d.to === about);
      const began = this.time;
      for (let left = readingTime(say); left > 0 && !known.went && !(known.asked && this.time - began > TALK.least); left -= DT) {
        const t = this.time - began;
        yield {
          ...facing,
          gaze: this.whereabouts(who),
          say,
          // A look over at what it is talking of.
          ...(door && t > 0.5 && t < 1.8 && { gaze: add(door.doorway.at, [0, 1.5, 0]) }),
          wave: does === 'wave' && t < 1.6,
          jump: does === 'jump' && t < DT,
        };
      }
    }
  }

  /** Has had company, and goes on with its day, but not straight out of a door. */
  private partFrom(): void {
    if (this.now.doorways === plaza.doorways && this.due < this.time + 20) this.stay(this.some(20, 40));
    Object.assign(this.again, { company: this.time + this.some(25, 45), glance: this.time + this.some(3, 6) });
  }

  private *greet(who: Readonly<Body>): Doing {
    yield* this.face(who, 0.7);
    yield* this.face(who, this.some(1.5, 2), { wave: true });
    yield* this.face(who, this.some(1.2, 2.5));
    Object.assign(this.again, { company: this.time + this.some(6, 10), glance: this.time + this.some(6, 12) });
  }

  private *waveBack(who: Readonly<Body>): Doing {
    yield* this.face(who, 0.4);
    yield* this.face(who, this.some(1.2, 1.8), { wave: true });
    yield* this.face(who, this.some(0.8, 1.6));
    // Nobody goes on waving for as long as somebody else does.
    this.again.wave = this.time + this.some(4, 7);
  }

  private *untilWavedAt(who: Readonly<Body>, doing: Doing): Doing {
    for (const wish of doing) {
      if (this.isWavedAt(who)) return;
      yield wish;
    }
  }

  private *keepCompany(who: Readonly<Body>): Doing {
    for (let n = this.oneOf([2, 3, 4]); n > 0 && this.now.others.includes(who) && away(who.at, this.now.at) < NEAR.close + 1; n--) {
      yield* this.face(who, this.some(2, 4));
      // A glance at something else in between.
      const aside = turn(minus(who.at, this.now.at), this.oneOf([-1, 1]) * this.some(0.5, 0.9));
      if (n > 1) yield* this.stand(add(this.now.at, add(aside, [0, this.some(0.6, 1.8), 0])), this.some(0.7, 1.4));
    }
    Object.assign(this.again, { company: this.time + this.some(25, 45), glance: this.time + this.some(5, 12) });
  }

  private *face(who: Readonly<Body>, seconds: number, also: Pick<Wish, 'wave' | 'say'> = {}): Doing {
    for (let i = 0; i < seconds / DT && this.now.others.includes(who); i++) yield { ...this.facing(who), ...also };
  }

  private facing(who: Readonly<Body>): Wish {
    return { way: NOWHERE, gaze: eyes(who), stray: 0.05 };
  }

  private isTurnedTo(who: Readonly<Body>): boolean {
    return Math.abs(between(this.yaw, yawTo(minus(who.at, this.now.at)))) < 0.3;
  }

  /** A glance goes on while it lasts, and on foot only as far round as a neck goes. */
  private looksAside(way: Vec): boolean {
    const { who, until } = this.glance!;
    const { at, others } = this.now;
    return this.time < until && others.includes(who) && (across(way) < 0.1 || Math.abs(between(yawTo(way), yawTo(minus(who.at, at)))) < 1.2);
  }

  /** Where somebody's eyes are, or were when it last saw them. */
  private whereabouts(who: Readonly<Body>): Vec {
    return add(this.known.get(who)!.at, [0, BODY.eye, 0]);
  }

  /** Round whoever is in the way, and a step back from whoever is in its face. */
  private makeRoom(way: Vec): Vec {
    const pace = across(way);
    // On a sill there is no room to give.
    if (this.busy) return way;
    for (const who of this.now.others) {
      const to = minus(who.at, this.now.at);
      const far = across(to) || 1;
      if (pace < 0.1) {
        // One step, not a retreat, however long they keep at it.
        if (far < NEAR.face && this.time - this.stepped > 6) this.stepped = this.time;
        if (this.time - this.stepped < 0.7) return times([to[0], 0, to[2]], -0.9 / far);
        continue;
      }
      const side: Vec = [way[2] / pace, 0, -way[0] / pace];
      const ahead = (to[0] * way[0] + to[2] * way[2]) / pace;
      const aside = to[0] * side[0] + to[2] * side[2];
      if (ahead < 0 || ahead > 2.2 || Math.abs(aside) > 0.8) continue;
      const round = add(way, times(side, (aside > 0 ? -1 : 1) * pace * 1.5 * (1 - Math.abs(aside) / 0.8)));
      return times(round, pace / across(round));
    }
    return way;
  }

  // How it turns its head.

  private follow(gaze: Vec, stray: number, yaw: number, pitch: number): Intent['look'] {
    if (this.time > this.stray.until) this.stray = { left: this.some(-1, 1), up: this.some(-0.4, 0.4), until: this.time + this.some(1.2, 4) };
    const to = minus(gaze, add(this.now.at, [0, BODY.eye, 0]));
    const { turning } = this;
    const towards = (off: number, rate: number): number => {
      const want = clamp(TURN.pull * off, TURN.most);
      return rate + clamp(TURN.ease * (want - rate), TURN.gain) * DT;
    };
    turning.left = towards(between(yaw, yawTo(to) + stray * this.stray.left), turning.left);
    turning.up = towards(Math.atan2(to[1], across(to)) + stray * this.stray.up - pitch, turning.up);
    return { left: turning.left * DT, up: turning.up * DT };
  }
}
