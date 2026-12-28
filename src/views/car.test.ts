import { expect, it } from 'vitest';
import { ajar } from '../sim/ajar';
import { CAR } from '../sim/car';
import type { Sim } from '../sim/sim';
import type { Intent } from '../sim/someone';
import { BODY } from '../sim/someone';
import { HELM } from './bodywork';
import { JOINT, LIMB, limb, put } from './bones';
import { Bearings } from './car';
import { Outside } from './outside';
import { Posture } from './figure';

const still: Intent = { walk: { right: 0, ahead: 0 }, look: { left: 0, up: 0 }, jump: false, wave: false };
const HOME = { at: [52.5, 12, 39.6] as const, yaw: Math.PI, pitch: -0.42 };

/** Somebody who has just got into the car. */
function seated(each: (sim: Sim) => void = () => {}): Sim {
  const sim = ajar();
  Object.assign(sim.body, HOME, { world: sim.worlds.find((w) => w.name === 'home')! });
  for (let i = 0; i < 120; i++) {
    sim.step({ ...still, use: i > 10 && i < 20 });
    each(sim);
  }
  expect(sim.you.car).not.toBeNull();
  return sim;
}

it('whoever drives has both hands on what they steer with, wherever they look', () => {
  const posture = new Posture();
  const sim = seated((s) => posture.follow(s.you, 1, s.timeOf(1)));
  const wrist = new Float32Array(3);
  for (const left of [0, 0.02, -0.03]) {
    for (let i = 0; i < 60; i++) {
      sim.step({ ...still, look: { left, up: 0 } });
      posture.follow(sim.you, 1, sim.timeOf(1));
    }
    const off = sim.you.seat(1).yaw - sim.eye(1).yaw;
    for (const side of [0, 1] as const) {
      const [x, y, z] = JOINT.wrist;
      put(posture.bones, limb(LIMB.hand, side), [side ? x : -x, y, z], wrist, 0);
      const [wx, wy, wz] = [wrist[0]!, wrist[1]! - BODY.eye + CAR.eye, wrist[2]!];
      const [cx, cz] = [wx * Math.cos(off) - wz * Math.sin(off), wx * Math.sin(off) + wz * Math.cos(off)];
      expect(Math.hypot(cx - HELM.at[0], wy - HELM.at[1], cz - HELM.at[2])).toBeLessThan(HELM.round + 0.1);
    }
  }
});

it('from behind the car, nothing gets between', () => {
  const outside = new Outside(false);
  outside.on = true;
  let most = 0;
  const see = (sim: Sim): void => {
    const seen = outside.from(sim, 1, 0);
    expect(sim.solidsOf(seen.world).some(({ min, max }) => seen.at.every((x, i) => x > min[i]! + 1e-6 && x < max[i]! - 1e-6))).toBe(false);
    most = Math.max(most, Math.abs(outside.from(sim, 1, 0).at[1] - sim.eye(1).at[1]));
  };
  const sim = seated();
  for (let i = 0; i < 6 * 120; i++) {
    sim.step({ ...still, walk: { right: 0, ahead: 0.6 } });
    if (i % 2) see(sim);
  }
  expect(sim.body.world.name).toBe('plaza');
  expect(most).toBeGreaterThan(0.6);
});

it('its springs give when it comes down, and are still again', () => {
  const [car, calm] = [new Bearings(false), new Bearings(true)];
  let [low, hard] = [0, 0];
  const follow = (sim: Sim): void => {
    for (const b of [car, calm]) b.follow(sim.car, 1, sim.timeOf(1));
    low = Math.min(low, car.lift.at);
    hard = Math.max(hard, car.thud);
    expect(calm.lift.at).toBe(0);
  };
  const sim = seated(follow);
  [low, hard] = [0, 0];
  for (let i = 0; i < 360; i++) {
    sim.step({ ...still, jump: i < 5 });
    follow(sim);
  }
  expect(hard).toBeGreaterThan(0.3);
  expect(low).toBeLessThan(-0.01);
  expect(Math.abs(car.lift.at)).toBeLessThan(0.002);
});
