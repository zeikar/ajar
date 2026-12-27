import { expect, it } from 'vitest';
import { Walker } from '../minds/walker';
import { ajar, doors, worlds } from '../sim/ajar';
import { low } from '../sim/low';
import { neon } from '../sim/neon';
import { plaza } from '../sim/plaza';
import { Sim } from '../sim/sim';
import type { Intent } from '../sim/someone';
import type { Vec, World } from '../sim/world';
import { Gait } from './gait';

const ahead: Intent = { walk: { right: 0, ahead: 1 }, look: { left: 0, up: 0 }, jump: false, wave: false };
const still: Intent = { ...ahead, walk: { right: 0, ahead: 0 } };

/** One picture later, at sixty a second. */
function picture(sim: Sim, gait: Gait, intent: () => Intent): void {
  sim.step(intent());
  sim.step(intent());
  gait.follow(sim, 1);
}

/** Footfalls in five seconds, and how high the head swings. */
function walk(world: World, at: Vec, yaw: number): { feet: number; swing: number } {
  const sim = new Sim(worlds, doors, { world, at, yaw, pitch: 0 });
  const gait = new Gait(false);
  let [feet, top, bottom] = [0, -1, 1];
  for (let i = 0; i < 8 * 60; i++) {
    // To and fro, because no place is long enough.
    picture(sim, gait, () => ({ ...ahead, walk: { right: 0, ahead: Math.floor(i / 120) % 2 ? -1 : 1 } }));
    if (i < 3 * 60) continue;
    if (gait.footfall) feet++;
    [top, bottom] = [Math.max(top, gait.lift), Math.min(bottom, gait.lift)];
  }
  return { feet, swing: top - bottom };
}

it('with less weight the steps are fewer and higher', () => {
  const [here, there] = [walk(plaza, [0, 0, 16], 0), walk(low, [-13, 0, 2], -Math.PI / 2)];
  expect(here.feet).toBeGreaterThan(8);
  expect(there.feet).toBeLessThan(here.feet * 0.6);
  expect(there.swing).toBeGreaterThan(here.swing * 2);
});

it('the head never jerks, on either side of a door or in between', () => {
  const sim = ajar();
  const gait = new Gait(false);
  const walker = new Walker();
  let [lift, crossings, world] = [0, 0, sim.body.world];
  for (let i = 0; i < 30 * 60; i++) {
    picture(sim, gait, () => walker.think(sim.senses()));
    expect(Math.abs(gait.lift - lift)).toBeLessThan(0.02);
    lift = gait.lift;
    if (sim.body.world !== world) crossings++;
    world = sim.body.world;
  }
  expect(crossings).toBeGreaterThan(2);
});

it('a landing is heard once, bends the knees, and is soon over', () => {
  const sim = new Sim(worlds, doors, { world: plaza, at: [0, 0, 8], yaw: 0, pitch: 0 });
  const gait = new Gait(false);
  for (let i = 0; i < 30; i++) picture(sim, gait, () => still);
  let [landings, lowest] = [0, 0];
  picture(sim, gait, () => ({ ...still, jump: true }));
  for (let i = 0; i < 120; i++) {
    picture(sim, gait, () => still);
    if (gait.landing) landings++;
    lowest = Math.min(lowest, gait.lift);
  }
  expect(landings).toBe(1);
  expect(lowest).toBeLessThan(-0.02);
  expect(lowest).toBeGreaterThan(-0.3);
  expect(Math.abs(gait.lift)).toBeLessThan(0.002);
});

/** Three seconds of running down the first road of the neon world. */
function run(calm: boolean): { gait: Gait; feet: number; rush: number } {
  const sim = new Sim(worlds, doors, { world: neon, at: [10, 0, 0], yaw: -Math.PI / 2, pitch: 0 });
  const gait = new Gait(calm);
  let [feet, rush] = [0, 0];
  for (let i = 0; i < 3 * 60; i++) {
    picture(sim, gait, () => ahead);
    if (gait.footfall) feet++;
    rush = Math.max(rush, gait.rush);
  }
  return { gait, feet, rush };
}

it('speed is felt, but the feet never drum, and a calm view stays as it is', () => {
  const [full, calm] = [run(false), run(true)];
  expect(full.rush).toBeGreaterThan(0.3);
  expect(full.feet).toBeLessThanOrEqual(13);
  expect(calm.rush).toBe(0);
  expect(calm.gait.wind).toBeGreaterThan(0.3);
});
