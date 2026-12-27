import { expect, it } from 'vitest';
import { Walker, walkTo } from '../minds/walker';
import { ajar, doors, worlds } from './ajar';
import type { Pose } from './door';
import { carry, carryVelocity, FRAME, frame, goesThrough, leafAngle, LEAF, OPENING, placedAt, SEAM, seenFrom } from './door';
import { low, lowDoorway } from './low';
import { neon, SIGHT } from './neon';
import { leftDoorway as plazaDoorway, plaza } from './plaza';
import { Sim } from './sim';
import type { Intent } from './someone';
import { BODY, DT, JUMP } from './someone';
import type { Doorway, Vec, World } from './world';
import { EARTH, turn } from './world';

const still: Intent = { walk: { right: 0, ahead: 0 }, look: { left: 0, up: 0 }, jump: false, wave: false };
const ahead: Intent = { ...still, walk: { right: 0, ahead: 1 } };
const at = (world: World, where: Vec, yaw = 0): Sim => new Sim(worlds, doors, { world, at: where, yaw, pitch: 0 });
const far = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const across = ([x, , z]: Vec): number => Math.hypot(x, z);
/** Steps until something is so, and gives up after a minute, because a loop without an end can't fail. */
function until(sim: Sim, done: () => boolean, intent: () => Intent = () => ahead): void {
  for (let i = 0; !done(); i++) {
    if (i > 60 / DT) throw new Error(`still at ${sim.body.at} in ${sim.body.world.name}`);
    sim.step(intent());
  }
}
const forward = ({ yaw }: Pose): Vec => [-Math.sin(yaw), 0, -Math.cos(yaw)];

/** How far the eye goes from one moment to the next, the shorter of the straight way and the one through a door. */
function moved(sim: Sim, a: Pose, b: Pose): number {
  const here = a.world === b.world ? a : carry(sim.waysOut(a.world).find((w) => w.world === b.world)!, a);
  return far(here.at, b.at) + far(forward(here), forward(b));
}

it('a walker goes through every door and back, again and again, and its eye never jumps', () => {
  const sim = ajar();
  const walker = new Walker();
  const been: World[] = [plaza];
  let eye = sim.eye(1);
  for (let i = 0; i < 60 / DT && been.length < 9; i++) {
    const { velocity, world } = sim.body;
    sim.step(walker.think(sim.senses()));
    if (sim.body.world !== world) {
      been.push(sim.body.world);
      // As fast as before and the same way, told as the other world tells it.
      const carried = carryVelocity(sim.waysOut(world).find((w) => w.world === sim.body.world)!, velocity);
      expect(across(velocity)).toBeGreaterThan(3);
      expect(Math.hypot(sim.body.velocity[0] - carried[0], sim.body.velocity[2] - carried[2])).toBeLessThan(0.3);
      expect(sim.body.at[1]).toBeCloseTo(0, 3);
    }
    for (const between of [0.25, 0.5, 0.75, 1]) {
      const next = sim.eye(between);
      expect(moved(sim, eye, next)).toBeLessThan(0.03);
      // Told apart by where the eye is and not by where the body is, or the picture would look out from inside the rock.
      for (const d of next.world.doorways) if (far(next.at, d.at) < 2.5) expect(seenFrom(d, next.at)[2]).toBeGreaterThanOrEqual(-1e-9);
      eye = next;
    }
  }
  expect(been).toEqual([plaza, low, plaza, neon, plaza, low, plaza, neon, plaza]);
});

it('through a door and back again is where you were', () => {
  const sim = ajar();
  const [way] = sim.waysOut(plaza);
  const [back] = sim.waysOut(low);
  const pose: Pose = { world: plaza, at: placedAt(plazaDoorway, [0.3, 1.6, 1]), yaw: 0.4, pitch: 0.1 };
  const there = carry(way!, pose);
  expect(there.world).toBe(low);
  // To the right of the door as you face it on the plaza is to its left from the far side.
  expect(seenFrom(lowDoorway, there.at)[0]).toBeCloseTo(-0.3);
  expect(seenFrom(lowDoorway, there.at)[2]).toBeCloseTo(-1);
  const again = carry(back!, there);
  expect(far(again.at, pose.at)).toBeCloseTo(0);
  expect(far(forward(again), forward(pose))).toBeCloseTo(0);
});

it('only the opening leads through', () => {
  const through = (x: number, y: number): boolean => goesThrough(plazaDoorway, placedAt(plazaDoorway, [x, y, 0.01]), placedAt(plazaDoorway, [x, y, -0.01]));
  expect(through(0, 0)).toBe(true);
  expect(through(OPENING.width / 2 + 0.1, 0)).toBe(false);
  expect(through(0, OPENING.height + 0.1)).toBe(false);
});

function jump(world: World, where: Vec): { high: number; long: number } {
  const sim = at(world, where);
  sim.step(still);
  sim.step({ ...still, jump: true });
  let [high, long] = [0, 1];
  until(sim, () => {
    high = Math.max(high, sim.body.at[1] - where[1]);
    return sim.body.on !== null;
  }, () => (long++, still));
  return { high, long: long * DT };
}

it('the same jump goes six times as high on a sixth of the gravity', () => {
  const [here, there] = [jump(plaza, [0, 0, 6]), jump(low, [-10, 0, 0])];
  expect(here.high).toBeCloseTo(0.46, 1);
  expect(there.high / here.high).toBeCloseTo(6, 1);
  expect(there.long / here.long).toBeCloseTo(6, 0);
});

it('a jump through the door changes weight in the air', () => {
  const sim = at(plaza, placedAt(plazaDoorway, [0, 0, 1.2]));
  // Up to speed, then off the ground just before the sill.
  until(sim, () => sim.body.at[2] <= 0.4);
  sim.step({ ...ahead, jump: true });
  until(sim, () => sim.body.world === low);
  expect(sim.body.on).toBeNull();
  const before = sim.body.velocity[1];
  sim.step(ahead);
  expect((before - sim.body.velocity[1]) / DT).toBeCloseTo(EARTH / 6, 5);
});

/** Runs off the edge of the second ledge towards the island across the gap, and says where that ends. */
function leap(gravity: number): number {
  const world = { ...low, gravity };
  const sim = new Sim([plaza, world], doors, { world, at: [-5.9, -0.9, 0], yaw: -Math.PI / 2, pitch: 0 });
  until(sim, () => sim.body.at[0] >= -3.1);
  sim.step({ ...ahead, jump: true });
  until(sim, () => sim.body.on !== null);
  return sim.body.at[1];
}

/** Runs at a door and jumps so many metres before it, that far to its side. Tells the slowest it got before it was through. */
function jumpAt(world: World, doorway: Doorway, before: number, aside: number): { slowest: number; through: boolean } {
  const sim = at(world, placedAt(doorway, [aside, 0, 7.4]), doorway.yaw);
  until(sim, () => seenFrom(doorway, sim.body.at)[2] <= before);
  sim.step({ ...ahead, jump: true });
  let slowest = Infinity;
  for (let i = 0; i < 8 / DT && sim.body.world === world; i++) {
    slowest = Math.min(slowest, across(sim.body.velocity));
    sim.step(ahead);
  }
  return { slowest, through: sim.body.world !== world };
}

it('a running jump on the plaza never catches on the frame', () => {
  for (let before = 0.4; before < 3; before += 0.05) {
    const { slowest, through } = jumpAt(plaza, plazaDoorway, before, 0);
    expect(through).toBe(true);
    expect(slowest, `${before}`).toBeGreaterThan(3.5);
  }
});

it('a jump home in the low world ends behind the door and not on top of it', () => {
  expect(OPENING.height).toBeGreaterThan(JUMP ** 2 / (2 * low.gravity));
  for (let before = 0.5; before < 6.5; before += 0.25) {
    for (const aside of [-0.25, 0, 0.25]) expect(jumpAt(low, lowDoorway, before, aside).through, `${before} ${aside}`).toBe(true);
  }
});

it('walls, posts and the open leaf stop a body', () => {
  /** Walks one way for three seconds and says where that ends, as the doorway sees it. */
  const walk = (world: World, doorway: Doorway, from: Vec, yaw: number): Vec => {
    const sim = at(world, placedAt(doorway, from), doorway.yaw + yaw);
    for (let i = 0; i < 3 / DT; i++) sim.step(ahead);
    expect(sim.body.world).toBe(world);
    return seenFrom(doorway, sim.body.at);
  };
  expect(walk(plaza, plazaDoorway, [1.3, 0, 2], 0)[2]).toBeCloseTo(BODY.radius, 3);
  expect(walk(plaza, plazaDoorway, [OPENING.width / 2 + FRAME.width / 2, 0, 2], 0)[2]).toBeCloseTo(FRAME.depth + BODY.radius, 3);
  // A yaw of a quarter turn looks to the left, which is where the leaf stands.
  expect(walk(low, lowDoorway, [0.5, 0, 0.7], Math.PI / 2)[0]).toBeCloseTo(-OPENING.width / 2 + BODY.radius, 3);
});

it('the head turns as evenly as the mouse, however the frames fall between the steps', () => {
  for (const hertz of [60, 75, 144, 240]) {
    const sim = ajar();
    let owed = 0;
    let { yaw, pitch } = sim.eye(0);
    for (let i = 0; i < 100; i++) {
      owed += 1 / hertz;
      sim.turn({ left: 0.01, up: 0.01 });
      for (; owed >= DT; owed -= DT) sim.step(ahead);
      const now = sim.eye(owed / DT);
      expect(now.yaw - yaw).toBeCloseTo(0.01, 9);
      expect(now.pitch - pitch).toBeCloseTo(0.01, 9);
      ({ yaw, pitch } = now);
    }
    // Straight up is as far as it goes.
    sim.turn({ left: 0, up: 5 });
    expect(sim.eye(1).pitch).toBeLessThan(Math.PI / 2);
    expect(sim.eye(0).pitch).toBeCloseTo(sim.eye(1).pitch, 9);
  }
});

it('the gap is a jump in the low world and out of reach with the weight you have on the plaza', () => {
  expect(leap(EARTH / 6)).toBeCloseTo(-0.4);
  expect(leap(EARTH)).toBeCloseTo(-9);
});

it('whoever falls to the bottom can climb out again, to the door', () => {
  const sim = at(low, [2, -9, -16]);
  // The steps, the ledge, the first island, and in at the door.
  for (const goal of [[2.2, -7, -10], [-1.2, -5, -10], [-4.7, -3, -6.5], [-4.7, -0.9, -2.5], [-8, 0, 0], [-11, 0, 0]] as Vec[]) {
    let steps = 0;
    while (far(sim.body.at, goal) > 0.5) {
      const { look, walk } = walkTo(goal, sim.body.at, sim.body.yaw);
      // Slower the nearer it is, because nothing stops a body in the air.
      const ahead = walk.ahead * Math.min(1, Math.hypot(sim.body.at[0] - goal[0], sim.body.at[2] - goal[2]) / 3);
      sim.step({ ...still, look, walk: { right: 0, ahead }, jump: sim.body.at[1] < goal[1] - 0.1 });
      expect(steps++, `${goal}`).toBeLessThan(30 / DT);
    }
  }
  for (let i = 0; i < 10 / DT && sim.body.world === low; i++) sim.step(walkTo([-15, 0, 0], sim.body.at, sim.body.yaw));
  expect(sim.body.world).toBe(plaza);
});

/** Whether a place is under or over a box, or that near to it. */
const overlapping = ({ min, max }: World['solids'][number], [x, , z]: Vec, near: number): boolean => x > min[0] - near && x < max[0] + near && z > min[2] - near && z < max[2] + near;

/** Whether there is ground to run on under a place, or right before it. */
const ground = ([x, y, z]: Vec): boolean => neon.solids.some((b) => b.of !== 'tower' && b.min[0] <= x && b.max[0] >= x && b.min[2] <= z && b.max[2] >= z && Math.abs(b.max[1] - y) < 0.01);

/** What somebody does who runs on along the road, the way of +x or -x, keeps to its middle and jumps where it ends. */
function rush({ body: { at: here, velocity: v, yaw, on } }: Sim, way: 1 | -1): Intent {
  const { look, walk } = walkTo([here[0] + way * 30, 0, 0], here, yaw);
  return { ...still, look, walk, jump: on !== null && v[0] * way > 1 && !ground([here[0] + way * 0.6, here[1], here[2]]) };
}

it('the neon road goes on for ever, and home again from anywhere on it', () => {
  const { from, length } = neon.forever!;
  let sim = at(neon, [8, 0, 0], -Math.PI / 2);
  let [rounds, fastest, before] = [0, 0, sim.body.at[0]];
  const go = (way: 1 | -1) => (): Intent => {
    if (sim.body.at[0] < before - length / 2) rounds++;
    before = sim.body.at[0];
    fastest = Math.max(fastest, across(sim.body.velocity));
    expect(sim.rewinding, `at ${sim.body.at}`).toBe(false);
    return rush(sim, way);
  };
  until(sim, () => rounds === 1, go(1));
  expect(fastest).toBeGreaterThan(55);
  // The longest way home there is.
  sim = at(neon, [from + length - 20, 0, 0], Math.PI / 2);
  until(sim, () => sim.body.at[0] < 6, go(-1));
  until(sim, () => sim.body.world === plaza, () => walkTo([-1, 0, 0], sim.body.at, sim.body.yaw));
});

it('nothing within sight tells the end of the round from its beginning', () => {
  const { from, length } = neon.forever!;
  /** All that stands over or under a place, from the top down, with floors in several parts as one. */
  const there = (x: number, z: number): string =>
    neon.solids
      .filter((b) => overlapping(b, [x, 0, z], 0))
      .map(({ of, min, max }) => `${of} ${min[1].toFixed(3)} ${max[1].toFixed(3)}`)
      .sort()
      .join();
  const seen = new Set<string>();
  // The towers of the door reach a little into sight, where the haze has swallowed everything.
  for (let off = 20 - SIGHT; off < SIGHT; off += 0.73) {
    for (const z of [-20, -12, -4.8, -4.1, -3, 0, 3, 4.1, 4.8, 12, 20]) {
      const here = there(from + off, z);
      expect(there(from + length + off, z), `${off}, ${z}`).toBe(here);
      seen.add(here);
    }
  }
  expect(seen.size).toBeGreaterThan(50);
  // It begins in a gap.
  expect(there(from, 0)).toBe('');
});

it('whoever goes round is not moved by it', () => {
  const { from, length } = neon.forever!;
  const sim = at(neon, [from + length - 14, 3, 1], -Math.PI / 2);
  sim.body.velocity = [40, 7, 0];
  let x = sim.eye(1).at[0];
  until(sim, () => sim.body.at[0] < from + 100, () => {
    for (const between of [0.25, 0.5, 0.75, 1]) {
      const next = sim.eye(between).at[0];
      const step = next - x;
      expect(step < -length / 2 ? step + length : step).toBeLessThan(0.2);
      x = next;
    }
    return ahead;
  });
});

it('whoever misses a gap, however often, has the run-up to make it the next time', () => {
  const { from, length } = neon.forever!;
  let gaps = 0;
  for (const way of [1, -1] as const) {
    // Half a metre before each end of a road, where no pad throws them over.
    const ends = neon.solids.filter((b) => b.of === 'neon' && b.max[2] - b.min[2] > 3 && b.max[0] - b.min[0] < 0.3 && b.min[1] < 6 && !ground([(way > 0 ? b.max : b.min)[0] + way * 0.5, b.max[1], 0]));
    for (const { min, max } of ends) {
      const edge = (way > 0 ? max : min)[0];
      const sim = at(neon, [edge - way * 80, max[1], 0], (-way * Math.PI) / 2);
      // The last gap of the round is the one before it as well.
      if (edge > from + length - 100 || !ground(sim.body.at)) continue;
      const over = (): boolean => (sim.body.at[0] - edge) * way > 40 && sim.body.on !== null;
      const missed = (): boolean => {
        until(sim, () => sim.rewinding || over(), () => ({ ...rush(sim, way), jump: false }));
        until(sim, () => !sim.rewinding, () => still);
        return !over();
      };
      if (![1, 2, 3, 4, 5, 6].every(missed)) continue;
      gaps++;
      until(sim, over, () => {
        expect(sim.rewinding, `${way} at ${sim.body.at}`).toBe(false);
        return rush(sim, way);
      });
    }
  }
  expect(gaps).toBeGreaterThan(5);
});

it('whoever runs along a rail, looking a little past it, gets as fast as in the middle', () => {
  for (const [off, right] of [[2, 0], [10, 0], [25, 0], [-10, 0], [0, 1], [-20, 1]] as const) {
    const sim = at(neon, [100, 0, 0], -Math.PI / 2 - (off * Math.PI) / 180);
    until(sim, () => sim.body.at[0] > 330, () => ({ ...ahead, walk: { right, ahead: 1 } }));
    expect(Math.abs(sim.body.at[2])).toBeGreaterThan(3.6);
    expect(across(sim.body.velocity), `${off} ${right}`).toBeGreaterThan(neon.run!.top - 1);
  }
});

it('whoever keeps running in the neon world gets faster and jumps further, and comes out on the plaza as fast', () => {
  const sim = at(neon, [40, 0, 0], Math.PI / 2);
  // Past the plates, which are only in the middle of the road.
  sim.body.at = [40, 0, 2];
  const { from, top } = neon.run!;
  const speeds = [0.3, 1, 2].map((seconds, i, all) => {
    for (let t = all[i - 1] ?? 0; t < seconds; t += DT) sim.step(ahead);
    return across(sim.body.velocity);
  });
  expect(speeds[0]).toBeGreaterThan(from);
  expect(speeds[1]).toBeGreaterThan(speeds[0]!);
  expect(speeds[2]).toBeGreaterThan(speeds[1]!);
  expect(speeds[2]).toBeLessThanOrEqual(top + 1e-6);
  const fast = at(neon, [15, 0, 0], Math.PI / 2);
  fast.body.velocity = [-top, 0, 0];
  until(fast, () => fast.body.world === plaza);
  expect(across(fast.body.velocity)).toBeGreaterThan(top - 0.1);
  // There nobody can run like that, so it slides to a walk, before the parapet.
  until(fast, () => across(fast.body.velocity) < 3.7);
  expect(fast.body.at[2]).toBeGreaterThan(10);
  expect(fast.body.at[2]).toBeLessThan(20);
});

it('a fall in the neon world runs backwards, without a jump, to where the run-up began', () => {
  for (const [from, yaw] of [[[320, 0, 0], -Math.PI / 2], [[665, 0, 0], Math.PI / 2], [[390, 0, 0], Math.PI / 2]] as [Vec, number][]) {
    const sim = at(neon, from, yaw);
    let [deepest, before] = [0, sim.eye(1)];
    until(sim, () => {
      deepest = Math.min(deepest, sim.body.at[1]);
      const now = sim.eye(1);
      expect(moved(sim, before, now)).toBeLessThan(1.1);
      before = now;
      return deepest < -20 && sim.body.on !== null;
    }, () => (deepest < -20 ? still : ahead));
    expect(sim.body.at[1]).toBe(0);
    expect(sim.body.on).toBe('glass');
    // Nothing is left of the speed, or it would go straight over the edge again.
    expect(across(sim.body.velocity)).toBeLessThan(0.1);
    expect(ground([sim.body.at[0] - Math.sin(yaw) * 2, 0, sim.body.at[2] - Math.cos(yaw) * 2])).toBe(true);
  }
});

it('a jump on the way home from the neon world costs no speed, wherever it begins', () => {
  const { top } = neon.run!;
  for (let from = 0.5; from < 65; from += 0.5) {
    const sim = at(neon, [68, 0, 0.2], Math.PI / 2);
    sim.body.velocity = [-top, 0, 0];
    let jumped = false;
    until(sim, () => sim.body.world === plaza, () => {
      const jump = !jumped && sim.body.at[0] < from;
      jumped ||= jump;
      return { ...ahead, jump };
    });
    expect(across(sim.body.velocity), `${from}`).toBeGreaterThan(top - 1);
  }
});

it('no pad throws anybody against an arch, however they come to it', () => {
  const lintels = neon.solids.filter((b) => b.of === 'neon' && b.min[1] > 4.1);
  let thrown = 0;
  for (const { min, max, throws } of neon.solids) {
    // Once round is enough, and those right across a road are in several parts.
    if (!throws || min[0] > neon.forever!.from + neon.forever!.length || Math.min(max[0] - min[0], max[2] - min[2]) < 2) continue;
    const { axis } = throws;
    const middle = (min[2 - axis]! + max[2 - axis]!) / 2;
    const on = (along: number): Vec => (axis === 0 ? [along, max[1], middle] : [middle, max[1], along]);
    for (const way of [1, -1]) {
      const edge = (way > 0 ? min : max)[axis]!;
      const run = [60, 25, 3].find((r) => ground(on(edge - way * r)))!;
      const start = edge - way * run;
      for (let before = 0; before < run; before += run / 6) {
        const sim = at(neon, on(start), axis === 0 ? (-way * Math.PI) / 2 : way > 0 ? Math.PI : 0);
        sim.body.velocity = turn([0, 0, -neon.run!.top], sim.body.yaw);
        let held = 0;
        for (let i = 0; i < 3 / DT && !sim.rewinding; i++) {
          const was = sim.body.at;
          sim.step({ ...ahead, jump: Math.abs(was[axis]! - start) >= before && Math.abs(was[axis]! - start) < before + 0.3 });
          if (sim.thrown) thrown++;
          const { at: now } = sim.body;
          if (!sim.rewinding && lintels.some((b) => overlapping(b, now, 0.5)) && Math.hypot(now[0] - was[0], now[2] - was[2]) < 5 * DT) held += DT;
        }
        expect(held, `${way} from ${on(start)}, ${before}`).toBeLessThan(0.1);
      }
    }
  }
  expect(thrown).toBeGreaterThan(100);
  // Many runs, so it may take a slow machine a while.
}, 20_000);

it('a jump in the neon world goes higher than a head, and through the arches', () => {
  const sim = at(neon, [8, 0, 0], -Math.PI / 2);
  sim.step(still);
  sim.step({ ...still, jump: true });
  let highest = 0;
  until(sim, () => sim.body.on !== null, () => ((highest = Math.max(highest, sim.body.at[1])), still));
  expect(highest).toBeGreaterThan(2.2);
  const lintel = Math.min(...neon.solids.filter((b) => b.of === 'neon' && b.min[1] > 5).map((b) => b.min[1]));
  expect(lintel).toBeGreaterThan(highest + BODY.height);
});

it('whoever comes out onto the plaza too fast and too high for the parapet is back on the plaza after the fall', () => {
  const sim = at(neon, [6, 0, 0], Math.PI / 2);
  sim.body.velocity = [-27, 0, 0];
  let deepest = 0;
  until(sim, () => sim.body.world === plaza, () => ({ ...ahead, jump: sim.body.at[0] < 1.5 }));
  until(sim, () => sim.rewinding, () => ((deepest = Math.min(deepest, sim.body.at[1])), ahead));
  until(sim, () => sim.body.on !== null, () => still);
  expect(deepest).toBeLessThan(-10);
  expect(sim.body.world).toBe(plaza);
  expect(sim.body.at[2]).toBeLessThan(3);
});

it('a pad throws whoever stands on it the way they look, and catches whoever jumps over it', () => {
  for (const [yaw, way] of [[-Math.PI / 2, 1], [Math.PI / 2, -1]] as const) {
    const sim = at(neon, [92.5, 0, 0], yaw);
    sim.step(still);
    expect(sim.body.velocity[0] * way).toBeGreaterThan(59);
  }
  for (let from = 78; from < 90; from += 0.5) {
    const sim = at(neon, [from, 0, 0], -Math.PI / 2);
    sim.step(still);
    sim.body.velocity = [12, 0, 0];
    sim.step({ ...ahead, jump: true });
    until(sim, () => sim.body.at[0] > 94.5);
    expect(across(sim.body.velocity), `${from}`).toBeGreaterThan(58);
  }
});

it('nobody is let go on a pad after a fall, which would throw them off again', () => {
  let falls = 0;
  for (const { min, max, throws } of neon.solids) {
    if (!throws || throws.up || min[0] > neon.forever!.from + neon.forever!.length) continue;
    for (const turned of [0, Math.PI]) {
      for (const left of [0.1, 0.25, 0.5, 0.8]) {
        const sim = at(neon, [(min[0] + max[0]) / 2, max[1], (min[2] + max[2]) / 2], turned - (throws.axis === 0 ? Math.PI / 2 : 0));
        // Thrown, and then off to the side.
        for (let i = 0; i < 0.15 / DT; i++) sim.step(ahead);
        sim.turn({ left, up: 0 });
        for (let i = 0; i < 4 / DT && !sim.rewinding; i++) sim.step(ahead);
        if (!sim.rewinding) continue;
        falls++;
        until(sim, () => !sim.rewinding);
        const here = sim.body.at;
        for (let i = 0; i < 1 / DT; i++) sim.step(still);
        expect(far(sim.body.at, here), `let go at ${here}`).toBeLessThan(0.1);
      }
    }
  }
  expect(falls).toBeGreaterThan(20);
});

it('a tower in the neon world holds nobody, and sends them back as a fall does', () => {
  let landed = 0;
  for (const { of, min, max } of neon.solids) {
    const x = (min[0] + max[0]) / 2;
    if (of !== 'tower' || max[1] > -1 || x < 20 || x > neon.forever!.from || !ground([x, 0, 0])) continue;
    // Off the road to that side, over the rail.
    const side = Math.sign(min[2] + max[2]);
    const sim = at(neon, [x, 0, 0], side > 0 ? Math.PI : 0);
    sim.step(still);
    sim.body.velocity = [0, 0, side * 12];
    sim.step({ ...ahead, jump: true });
    until(sim, () => sim.rewinding);
    if (sim.body.on === 'tower') landed++;
    until(sim, () => !sim.rewinding, () => still);
    sim.step(still);
    expect(sim.body.at[1]).toBe(0);
    expect(sim.body.on).not.toBe('tower');
  }
  expect(landed).toBeGreaterThan(5);
});

it('nobody jumps off the plaza, whatever they climb first', () => {
  const height = JUMP ** 2 / (2 * EARTH);
  const tops = plaza.solids.map((b) => b.max[1]);
  let highest = 0;
  for (const top of tops.sort((a, b) => a - b)) if (top <= highest + height) highest = Math.max(highest, top);
  // The parapet is what stands on the edges.
  const edge = Math.min(...plaza.solids.map((b) => b.min[0]));
  const parapet = Math.min(...plaza.solids.filter((b) => b.min[0] === edge).map((b) => b.max[1]));
  expect(highest).toBeGreaterThan(0.4);
  expect(parapet).toBeGreaterThan(highest + height);
});

it('whoever walks into a pool can jump out again', () => {
  const sim = at(plaza, [2, 0, 11], -Math.PI / 2);
  until(sim, () => sim.body.at[0] > 6);
  expect(sim.body.on).toBe('pool');
  until(sim, () => sim.body.at[0] > 9, () => ({ ...ahead, jump: true }));
});

it('nobody jumps out over the cliffs', () => {
  const height = JUMP ** 2 / (2 * low.gravity);
  const top = (of: (b: World['solids'][number]) => boolean): number[] => low.solids.filter(of).map((b) => b.max[1]);
  expect(Math.min(...top((b) => b.of === 'cliff'))).toBeGreaterThan(Math.max(...top((b) => b.of !== 'cliff')) + height);
});

it('nothing solid stands behind an opening, where it would show through the other world', () => {
  for (const world of worlds) {
    for (const doorway of world.doorways) {
      const posts = frame(doorway);
      for (const b of [...world.solids, ...posts]) {
        const [p, q] = [seenFrom(doorway, b.min), seenFrom(doorway, b.max)];
        const apart = [0, 1, 2].some((i) => {
          const [from, to] = [[-OPENING.width / 2, OPENING.width / 2], [0, OPENING.height], [-0.3, 0]][i]!;
          return Math.max(p[i]!, q[i]!) <= from! + 1e-9 || Math.min(p[i]!, q[i]!) >= to! - 1e-9;
        });
        expect(apart, `${world.name} ${b.of} ${b.min}`).toBe(true);
        // What you walk on, and between, ends just past the sill.
        const reaches = Math.min(p[2]!, q[2]!);
        const isFloor = b.max[1] === doorway.at[1] && Math.max(p[2]!, q[2]!) > 0.01 && reaches < 0.1;
        const inTheWay = Math.min(p[0]!, q[0]!) < 0.7 && Math.max(p[0]!, q[0]!) > -0.7;
        if ((isFloor && inTheWay) || posts.includes(b)) expect(reaches).toBeCloseTo(-SEAM, 9);
      }
    }
  }
});

it('the leaf is wide open for whoever is near enough to touch it, and ajar for the rest', () => {
  const end = Math.hypot(OPENING.width / 2 + LEAF.thickness, FRAME.depth + OPENING.width) + BODY.radius;
  for (let a = 0; a < Math.PI; a += 0.1) {
    expect(leafAngle(lowDoorway, placedAt(lowDoorway, [Math.cos(a) * end, 0, Math.sin(a) * end]))).toBe(LEAF.open);
  }
  const sim = ajar();
  expect(leafAngle(plazaDoorway, sim.body.at)).toBe(LEAF.ajar);
});
