import type { Passage, Pose } from '../sim/door';
import { carry, goesThrough, OPENING, seenFrom } from '../sim/door';
import type { Sim } from '../sim/sim';
import type { Box, Vec } from '../sim/world';
import { add, entry, turn } from '../sim/world';
import { ease, mix } from './bones';

/** Metres behind the eyes and above them, and how it is in front of you, where it looks at your middle. */
const ARM = { long: 3.3, up: 0.3 };
/** Behind a car it is further off, and high enough to see over it. */
const CAR = { long: 5, up: 1.05 };
const FRONT = { long: 2.7, up: -0.4 };
/** Seconds that it takes to get there, and that a new coat is shown for. */
const [SWING, SHOWN] = [0.45, 3.2];
/** How far round you it goes meanwhile, in radians, nearly to your face. */
const ROUND = 2.5;
/**
 * Metres that it keeps from anything solid, so that the near plane doesn't cut into a wall. It may get behind rock,
 * which is drawn up to 0.24 m further out, but that doesn't show from there. An eye never gets as near as that to
 * anything: 0.13 m under a lintel is the nearest.
 */
const CLEAR = 0.1;
/** The most that it goes down behind you, in radians, when you look up. Straight down it would look up under your coat. */
const UNDER = 0.9;
/** Nearer than that you would only see the inside of your own hood. */
const CLOSE = 0.7;

/** The share of the way from `a` to `b` that is free. */
const free = (solids: readonly Box[], a: Vec, b: Vec): number => solids.reduce((nearest, o) => Math.min(nearest, entry(o, a, b, CLEAR) ?? 1), 1);

/** Where you are seen from: out of your own eyes, unless you want to see yourself. Then it is from behind, also through a door that you have just come in by. */
export class Outside {
  /** Whether it stays out there. */
  on = false;
  /** Whether it looks out of your own head. */
  own = true;
  private until = 0;
  private time = 0;
  /** How far it is out, and round you, from 0 to 1. */
  private out = 0;
  private round = 0;
  private arm = 0;
  private drives = 0;

  /** `still` is for people whom a swinging view makes ill. */
  constructor(private readonly still: boolean) {}

  /** Has a look at you, all round. */
  show(): void {
    this.until = this.time + SHOWN;
  }

  /** Goes back into your own head, whatever it was out for. */
  end(): void {
    this.on = false;
    this.until = this.time;
  }

  /** Once for every picture. `lift` is how much the head goes up and down, which only shows from inside. */
  from(sim: Sim, between: number, lift: number): Pose {
    const now = sim.timeOf(between);
    const dt = Math.min(0.1, now - this.time);
    this.time = now;
    const shows = now < this.until;
    const step = dt / SWING;
    this.out = Math.min(1, Math.max(0, this.out + (this.on || shows ? step : -step)));
    this.round = Math.min(1, Math.max(0, this.round + (shows && !this.still ? step / 3 : -step / 1.5)));
    this.drives = Math.min(1, Math.max(0, this.drives + (sim.you.car ? step : -step) / 1.5));
    const eye = sim.eye(between);
    const drives = ease(0, 1, this.drives);
    const arm = { long: mix(ARM.long, CAR.long, drives), up: mix(ARM.up, CAR.up, drives) };
    const out = ease(0, 1, this.out);
    const round = ease(0, 1, this.round);
    const at = add(eye.at, [0, lift * (1 - out), 0]);
    const pose: Pose = { world: eye.world, at, yaw: eye.yaw + ROUND * round, pitch: mix(eye.pitch, -0.1, round) };
    const down = Math.min(pose.pitch, UNDER);
    const back = turn([0, -Math.sin(down), Math.cos(down)], pose.yaw);
    const long = mix(arm.long, FRONT.long, round);
    const behind = (up: number) => (far: number): Vec => add(at, [back[0] * far, (back[1] + up) * far, back[2] * far]);
    const through = (end: Vec): Passage | undefined => sim.waysOut(eye.world).find(({ here }) => goesThrough(here, at, end));
    /** How much it gets up on its way out, a metre. */
    let up = mix(arm.up, FRONT.up, round) / long;
    const level = through(behind(0)(long));
    if (level) {
      // Whoever has jumped through a door has it under the lintel all the same.
      const sill = seenFrom(level.here, at)[2] / -turn(back, -level.here.yaw)[2];
      up = Math.min(up, Math.max(0, (OPENING.height - 1.5 * CLEAR - seenFrom(level.here, behind(0)(sill))[1]) / sill));
    }
    const along = behind(up);
    const end = along(long);
    const way = through(end);
    let share: number;
    if (way) {
      const [before, past] = [seenFrom(way.here, at)[2], seenFrom(way.here, end)[2]];
      const sill = before / (before - past);
      const there = (p: Vec): Vec => carry(way, { ...pose, at: p }).at;
      const middle = along(long * sill);
      share = free(sim.solidsOf(eye.world), at, middle) * sill;
      if (share === sill) share += free(sim.solidsOf(way.world), there(middle), there(end)) * (1 - sill);
    } else share = free(sim.solidsOf(eye.world), at, end);
    // In front of a wall it is there at once, and away from it it takes its time.
    this.arm = Math.min(long * out, long * share, this.arm + (ARM.long / SWING) * 1.6 * dt);
    this.own = this.arm < CLOSE;
    const seen: Pose = { ...pose, at: along(this.arm) };
    return way && goesThrough(way.here, at, seen.at) ? carry(way, seen) : seen;
  }
}
