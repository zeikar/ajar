import { expect, it } from 'vitest';
import { doors, worlds } from './ajar';
import { placedAt } from './door';
import { low } from './low';
import { neon, neonDoorway } from './neon';
import { leftDoorway, plaza } from './plaza';
import { Sim } from './sim';
import type { Intent } from './someone';
import { BODY, DT, JUMP } from './someone';
import type { Vec, World } from './world';

const EAST = -Math.PI / 2;
const ahead: Intent = { walk: { right: 0, ahead: 1 }, look: { left: 0, up: 0 }, jump: false, wave: false };
const at = (world: World, where: Vec, yaw = 0): Sim => new Sim(worlds, doors, { world, at: where, yaw, pitch: 0 });
const across = ([x, , z]: Vec): number => Math.hypot(x, z);
function until(sim: Sim, done: () => boolean, intent: () => Intent): void {
  for (let i = 0; !done(); i++) {
    if (i > 60 / DT) throw new Error(`still at ${sim.body.at} in ${sim.body.world.name}`);
    sim.step(intent());
  }
}

/** The jump from a standing start, with the sail up or not: how high, and for how long. */
function jump(world: World, where: Vec, sail: boolean): { high: number; long: number } {
  const sim = at(world, where);
  const intent = { ...ahead, walk: { right: 0, ahead: 0 }, sail };
  sim.step(intent);
  sim.step({ ...intent, jump: true });
  let [high, long] = [0, 0];
  until(sim, () => sim.body.on !== null, () => ((high = Math.max(high, sim.body.at[1] - where[1])), (long += DT), intent));
  return { high, long };
}

it('a sail takes nobody higher, and keeps them up for longer, the more the less weight there is', () => {
  const gains = ([[plaza, [0, 0, 6]], [low, [-10, 0, 0]], [neon, [20, 0, 0]]] as [World, Vec][]).map(([world, where]) => {
    const [without, held] = [jump(world, where, false), jump(world, where, true)];
    expect(held.high).toBeLessThan(without.high + 1e-6);
    return held.long / without.long;
  });
  // Hardly any use on the plaza.
  expect(gains[0]).toBeGreaterThan(1);
  expect(gains[0]).toBeLessThan(1.15);
  expect(gains[1]).toBeGreaterThan(1.3);
});

it('one island is too far for any jump, and a sail gets there', () => {
  const isle = low.solids.find((b) => b.of === 'rock' && b.min[0] > 20 && b.max[1] > 0)!;
  const middle = [(isle.min[0] + isle.max[0]) / 2, (isle.min[2] + isle.max[2]) / 2] as const;
  /** From the edge of whatever stands nearest to it, to where it ends. */
  const from = (sail: boolean): Sim => {
    const start: Vec = [5, -0.4, -1];
    const sim = at(low, start, Math.atan2(-(middle[0] - start[0]), -(middle[1] - start[2])));
    until(sim, () => sim.body.at[0] > 9.8, () => ahead);
    sim.step({ ...ahead, jump: true, sail });
    // Folded a little before it, or it would carry them on over it.
    until(sim, () => sim.body.on !== null, () => ({ ...ahead, sail: sail && sim.body.at[0] < 23 }));
    return sim;
  };
  expect(from(true).body.at[1]).toBe(isle.max[1]);
  expect(from(false).body.at[1]).toBeLessThan(-8);
  // Nor from any other, though they fly for as long as a jump up to there takes.
  const { gravity } = low;
  for (const { min, max } of low.solids.filter((b) => b !== isle && b.of !== 'cliff' && b.max[1] < 3)) {
    const rise = isle.max[1] - max[1];
    const left = JUMP ** 2 - 2 * gravity * rise;
    if (left < 0) continue;
    const gap = Math.hypot(Math.max(isle.min[0] - max[0], 0), Math.max(isle.min[2] - max[2], min[2] - isle.max[2], 0)) - 2 * BODY.radius;
    expect(gap).toBeGreaterThan((3.6 * (JUMP + Math.sqrt(left))) / gravity);
  }
});

it('the wind in the neon world carries whoever holds a sail, and stops nobody on foot', () => {
  const run = (yaw: number, sail: boolean): number => {
    const sim = at(neon, [180, 0, 2.6], yaw);
    for (let i = 0; i < 5 / DT; i++) sim.step({ ...ahead, sail });
    return across(sim.body.velocity);
  };
  const top = neon.run!.top;
  const wind = across(neon.wind!);
  expect(run(EAST, false)).toBeLessThan(top + 1e-6);
  expect(run(EAST, true)).toBeGreaterThan(top + 5);
  expect(run(EAST, true)).toBeLessThan(wind + 1e-6);
  expect(run(-EAST, true)).toBeCloseTo(run(-EAST, false), 5);
});

it('whoever flies round the end of the neon road is not moved by it', () => {
  const { from, length } = neon.forever!;
  const sim = at(neon, [from + length - 14, 6, 1], EAST);
  sim.body.velocity = [50, 7, 0];
  let x = sim.eye(1).at[0];
  until(sim, () => sim.body.at[0] < from + 100, () => {
    const next = sim.eye(1).at[0];
    const step = next - x;
    expect(step < -length / 2 ? step + length : step).toBeLessThan(0.6);
    x = next;
    return { ...ahead, sail: true };
  });
  expect(sim.body.sailing).toBe(true);
});

it('a fall under a sail runs backwards like any other, and not for much longer', () => {
  // Off a pad, high and far, and then beside the road.
  const sim = at(neon, [735, 0, 0], EAST);
  sim.body.velocity = [40, 0, 0];
  until(sim, () => sim.body.at[1] > 5, () => ahead);
  let flown = 0;
  until(sim, () => sim.rewinding, () => ((flown += DT), { ...ahead, walk: { right: 0, ahead: 0 }, sail: true }));
  expect(flown).toBeGreaterThan(7);
  expect(sim.body.at[1]).toBeLessThan(-10);
  let long = 0;
  until(sim, () => !sim.rewinding, () => {
    long += DT;
    expect(sim.body.sailing && long > DT).toBe(false);
    return { ...ahead, sail: true };
  });
  expect(long).toBeLessThan(3.5);
  expect(sim.body.at[1]).toBe(0);
});

it('it is folded before a door, however fast, and costs nobody the way through', () => {
  for (const [world, doorway, speed, from] of [[plaza, leftDoorway, 3.6, 9], [neon, neonDoorway, 40, 30]] as const) {
    const sim = at(world, placedAt(doorway, [0, 0, from]), doorway.yaw);
    if (world === neon) sim.body.velocity = [-speed, 0, 0];
    let folded = 0;
    let open = false;
    until(sim, () => sim.body.world !== world, () => {
      open ||= sim.body.sailing;
      folded = sim.body.sailing ? 0 : folded + DT;
      return { ...ahead, sail: true };
    });
    expect(open).toBe(true);
    // As long as it takes to put it away.
    expect(folded).toBeGreaterThan(0.39);
    expect(across(sim.body.velocity)).toBeGreaterThan(speed - 1);
  }
});

it('whoever stops near a door with the key held has it folded once, and not by turns', () => {
  for (let stop = 2; stop < 5.5; stop += 0.1) {
    const sim = at(plaza, placedAt(leftDoorway, [0, 0, 9]), leftDoorway.yaw);
    let [changes, was] = [0, false];
    for (let i = 0; i < 5 / DT; i++) {
      const walk = { right: 0, ahead: sim.body.at[2] > stop ? 1 : 0 };
      sim.step({ ...ahead, walk, sail: true });
      if (sim.body.sailing !== was) changes++;
      was = sim.body.sailing;
    }
    expect(changes, `${stop}`).toBeLessThan(3);
  }
});

it('nobody bumps into an arch, however high they fly', () => {
  const arch = neon.solids.filter((b) => b.bare);
  const lintels = arch.filter((b) => b.min[1] > 4 && b.min[0] < 340);
  expect(lintels.length).toBeGreaterThan(3);
  for (const { min, max } of lintels) {
    const sim = at(neon, [min[0] - 5, (min[1] + max[1]) / 2 - 1, 0], EAST);
    sim.body.velocity = [30, 1.5, 0];
    until(sim, () => sim.body.at[0] > max[0] + 3, () => ahead);
    expect(across(sim.body.velocity)).toBeGreaterThan(29.9);
  }
});
