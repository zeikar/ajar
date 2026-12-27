import { expect, it } from 'vitest';
import { Walker, walkTo } from '../minds/walker';
import { ajar, doors, worlds } from './ajar';
import type { Pose } from './door';
import { carry, carryVelocity, FRAME, frame, goesThrough, leafAngle, LEAF, OPENING, placedAt, SEAM, seenFrom } from './door';
import { low, lowDoorway } from './low';
import { plaza, plazaDoorway } from './plaza';
import type { Intent } from './sim';
import { BODY, DT, JUMP, Sim } from './sim';
import type { Doorway, Vec, World } from './world';
import { EARTH } from './world';

const still: Intent = { walk: { right: 0, ahead: 0 }, look: { left: 0, up: 0 }, jump: false };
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
  for (let i = 0; i < 60 / DT && been.length < 7; i++) {
    const { velocity, world } = sim.body;
    sim.step(walker.think(sim.senses()));
    if (sim.body.world !== world) {
      been.push(sim.body.world);
      // As fast as before and the same way, told as the other world tells it.
      const carried = carryVelocity(sim.waysOut(world)[0]!, velocity);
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
  expect(been).toEqual([plaza, low, plaza, low, plaza, low, plaza]);
});

it('through a door and back again is where you were', () => {
  const sim = ajar();
  const [way] = sim.waysOut(plaza);
  const [back] = sim.waysOut(low);
  const pose: Pose = { world: plaza, at: [0.3, 1.6, 1], yaw: 0.4, pitch: 0.1 };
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
  const sim = at(plaza, [0, 0, 1.2]);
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
      sim.step({ look, walk: { right: 0, ahead }, jump: sim.body.at[1] < goal[1] - 0.1 });
      expect(steps++, `${goal}`).toBeLessThan(30 / DT);
    }
  }
  for (let i = 0; i < 10 / DT && sim.body.world === low; i++) sim.step(walkTo([-15, 0, 0], sim.body.at, sim.body.yaw));
  expect(sim.body.world).toBe(plaza);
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
