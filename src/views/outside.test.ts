import { expect, it } from 'vitest';
import { Walker } from '../minds/walker';
import { ajar, doors, worlds } from '../sim/ajar';
import type { Pose } from '../sim/door';
import { carry, placedAt } from '../sim/door';
import { Sim } from '../sim/sim';
import { low } from '../sim/low';
import { plaza } from '../sim/plaza';
import type { Intent } from '../sim/someone';
import type { Vec, World } from '../sim/world';
import { Outside } from './outside';

const still: Intent = { walk: { right: 0, ahead: 0 }, look: { left: 0, up: 0 }, jump: false, wave: false };
const far = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** How far it is from one to the other, also through a door. */
const apart = (sim: Sim, a: Pose, b: Pose): number => (a.world === b.world ? far(a.at, b.at) : far(carry(sim.waysOut(a.world).find((w) => w.world === b.world)!, a).at, b.at));
const inside = (sim: Sim, { world, at }: Pose): boolean => sim.solidsOf(world).some(({ min, max }) => at.every((x, i) => x > min[i]! + 1e-6 && x < max[i]! - 1e-6));

it('it follows you through every door, and is never in a wall', () => {
  const sim = ajar();
  const walker = new Walker();
  const outside = new Outside(false);
  outside.on = true;
  const been: World[] = [plaza];
  let behind = 0;
  for (let i = 0; i < 40 * 60; i++) {
    for (let k = 0; k < 2; k++) sim.step(walker.think(sim.senses()));
    if (i % 400 === 100) outside.show();
    const seen = outside.from(sim, 1, 0);
    expect(inside(sim, seen), `${seen.world.name} ${seen.at}`).toBe(false);
    expect(apart(sim, sim.eye(1), seen)).toBeLessThan(3.5);
    if (sim.body.world !== been.at(-1)) been.push(sim.body.world);
    if (seen.world !== sim.body.world) behind++;
  }
  expect(been.length).toBeGreaterThan(4);
  // Now and then it is still on the other side of a door.
  expect(behind).toBeGreaterThan(20);
});

it('it goes out and comes back without a jump, and looks out of your own eyes again', () => {
  const sim = new Sim(worlds, doors, { world: plaza, at: [6, 0, 14], yaw: 0, pitch: 0 });
  const outside = new Outside(false);
  let before = outside.from(sim, 1, 0);
  let most = 0;
  const look = (seconds: number): void => {
    for (let i = 0; i < seconds * 60; i++) {
      for (let k = 0; k < 2; k++) sim.step(still);
      const now = outside.from(sim, 1, 0);
      expect(far(before.at, now.at)).toBeLessThan(0.3);
      expect(Math.abs(before.yaw - now.yaw)).toBeLessThan(0.1);
      most = Math.max(most, far(now.at, sim.eye(1).at));
      before = now;
    }
  };
  look(1);
  expect(outside.own).toBe(true);
  outside.on = true;
  look(1);
  expect(outside.own).toBe(false);
  outside.show();
  look(4.5);
  outside.on = false;
  look(1);
  expect(most).toBeGreaterThan(2);
  expect(outside.own).toBe(true);
  expect(before).toEqual(sim.eye(1));
  // Also while a new coat is still being shown.
  outside.on = true;
  outside.show();
  look(1);
  expect(outside.own).toBe(false);
  outside.end();
  look(1);
  expect(outside.own).toBe(true);
});

it('against a wall there is no way out, and it stays in your head', () => {
  // With the back to the block of rock round the door.
  const sim = new Sim(worlds, doors, { world: low, at: [-13.7, 0, 1.7], yaw: -Math.PI / 2, pitch: 0 });
  const outside = new Outside(false);
  outside.on = true;
  for (let i = 0; i < 120; i++) {
    sim.step(still);
    outside.from(sim, 1, 0);
  }
  expect(outside.own).toBe(true);
});

it('it does not jump into your head on your way through a door, however you go or jump', () => {
  for (const world of worlds) {
    for (const doorway of world.doorways) {
      for (const aside of [-0.4, 0, 0.4]) {
        for (const askew of [-0.35, 0, 0.35]) {
          for (const jumps of [false, true]) {
            const sim = new Sim(worlds, doors, { world, at: placedAt(doorway, [aside + Math.tan(askew) * 5, 0, 5]), yaw: doorway.yaw + askew, pitch: 0 });
            const outside = new Outside(false);
            outside.on = true;
            let before = 0;
            for (let i = 0; i < 180; i++) {
              const jump = jumps && sim.body.world === world && far(sim.body.at, doorway.at) < 2;
              for (let k = 0; k < 2; k++) sim.step({ ...still, walk: { right: 0, ahead: 1 }, jump });
              const now = apart(sim, sim.eye(1), outside.from(sim, 1, 0));
              // Until then it is on its way out, or the rock behind you is near.
              if (i > 45) expect(before - now, `${world.name} ${aside} ${askew} ${jumps} ${i}`).toBeLessThan(0.8);
              before = now;
            }
          }
        }
      }
    }
  }
});

it('it is as high up behind you just before a sill as just after it, whatever height the other world is at', () => {
  for (const [i, { at: [x, y, z] }] of plaza.doorways.entries()) {
    const heights = [0.001, -0.001].map((off) => {
      // You are in there already, and it comes over the sill after you.
      const way = new Sim(worlds, doors, { world: plaza, at: [0, 0, 5], yaw: 0, pitch: 0 }).waysOut(plaza)[i]!;
      const sim = new Sim(worlds, doors, carry(way, { world: plaza, at: [x, y, z - 3.3 + off], yaw: 0, pitch: 0 }));
      const outside = new Outside(true);
      outside.on = true;
      let seen = outside.from(sim, 1, 0);
      for (let k = 0; k < 240; k++) {
        sim.step(still);
        seen = outside.from(sim, 1, 0);
      }
      expect(seen.world).toBe(off > 0 ? plaza : way.world);
      return seen.at[1] - seen.world.doorways[0]!.at[1];
    });
    expect(heights[0], `${i}`).toBeCloseTo(heights[1]!, 2);
  }
});
