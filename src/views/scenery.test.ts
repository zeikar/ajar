import { expect, it } from 'vitest';
import { doors, worlds } from '../sim/ajar';
import { neon } from '../sim/neon';
import { plaza } from '../sim/plaza';
import { Sim } from '../sim/sim';
import { DT } from '../sim/someone';
import { city, skyline } from './scenery';

it('nothing that is only in the picture stands where somebody may get to', () => {
  const [, z0, , z1] = neon.rewind!.within;
  for (const { min, max } of skyline()) expect(min[2] > z1 || max[2] < z0).toBe(true);
  const [x0, back, x1, front] = plaza.rewind!.within;
  for (const part of Object.values(city())) {
    const points = part.getAttribute('position').array;
    for (let k = 0; k < points.length; k += 3) expect(points[k]! > x0 && points[k]! < x1 && points[k + 2]! > back && points[k + 2]! < front).toBe(false);
  }
});

it('whoever flies off beside the neon road under a sail is taken back before the towers there', () => {
  const beside = skyline();
  let flights = 0;
  for (let x = 100; x < 330; x += 23) {
    for (const yaw of [0, 0.6, -0.6]) {
      const sim = new Sim(worlds, doors, { world: neon, at: [x, 0, 0], yaw: -Math.PI / 2 + yaw, pitch: 0 });
      let taken = false;
      for (let i = 0; i < 12 / DT && !taken; i++) {
        // Up to speed first, and then off to the side.
        sim.step({ walk: { right: i * DT < 2 ? 0 : -1, ahead: 1 }, look: { left: 0, up: 0 }, jump: i * DT > 2, wave: false, sail: i * DT > 2 });
        const { at } = sim.eye(1);
        expect(beside.some(({ min, max }) => at.every((p, k) => p > min[k]! && p < max[k]!))).toBe(false);
        taken = sim.rewinding;
      }
      if (taken) flights++;
    }
  }
  expect(flights).toBeGreaterThan(15);
});
