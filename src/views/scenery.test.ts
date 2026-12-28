import * as THREE from 'three';
import { expect, it } from 'vitest';
import { doors, worlds } from '../sim/ajar';
import { home } from '../sim/home';
import { neon } from '../sim/neon';
import { plaza } from '../sim/plaza';
import { Sim } from '../sim/sim';
import { DT } from '../sim/someone';
import type { Vec } from '../sim/world';
import { box, entry } from '../sim/world';
import { LIGHTS } from './air';
import { city, SUNNY } from './city';
import { skyline } from './scenery';

it('nothing that is only in the picture stands where somebody may get to', () => {
  const [, z0, , z1] = neon.rewind!.within;
  for (const { min, max } of skyline()) expect(min[2] > z1 || max[2] < z0).toBe(true);
  const house = home.solids.filter((b) => b.of === 'block');
  const zones = [plaza, home].map(({ rewind }) => {
    const { below, within: [x0, back, x1, front] } = rewind!;
    return box('block', [x0, below - 2, back], [x1, 1e3, front]);
  });
  // The house you live in is solid, and nobody gets into it. Nor does anybody get up to its roof.
  const own = (min: Vec, max: Vec): boolean =>
    house.some((b) => min.every((c, i) => c > b.min[i]! - 0.3) && max.every((c, i) => c < b.max[i]! + 0.3)) || (min[1] > 17 && min[0] > 48 && max[0] < 74 && min[2] > 26 && max[2] < 54);
  for (const { look, shape } of city()) {
    const at = shape.getAttribute('position').array;
    const order = shape.getIndex()!.array;
    for (let k = 0; k < order.length; k += 3) {
      const corners = [0, 1, 2].map((i) => [...at.slice(3 * order[k + i]!, 3 * order[k + i]! + 3)]);
      const [min, max] = [Math.min, Math.max].map((most) => [0, 1, 2].map((i) => most(...corners.map((c) => c[i]!))) as unknown as Vec);
      if (look === 'traffic') {
        // All of its way, and a car's length to either side of it.
        const [c, way, i] = [shape.getAttribute('core'), shape.getAttribute('way'), order[k]!];
        const from: Vec = [c.getX(i), c.getY(i), c.getZ(i)];
        for (const zone of zones) if (entry(zone, from, [from[0] + way.getX(i), from[1] + way.getY(i), from[2] + way.getZ(i)], 3) !== null) throw new Error(`${from}`);
      } else if (!own(min!, max!) && zones.some((z) => min!.every((c, i) => c < z.max[i]!) && max!.every((c, i) => c > z.min[i]!))) throw new Error(`${look} ${corners.join(' | ')}`);
    }
  }
});

it('the sun is seen from the plaza and from your window, past the city', () => {
  const { towards } = LIGHTS.plaza;
  const around = SUNNY.map((eye) => new THREE.Ray(new THREE.Vector3(...eye), towards));
  const [a, b, c, hit] = Array.from({ length: 4 }, () => new THREE.Vector3());
  for (const { look, shape } of city()) {
    if (look === 'traffic') continue;
    const at = shape.getAttribute('position');
    const order = shape.getIndex()!.array;
    for (let k = 0; k < order.length; k += 3) {
      [a!, b!, c!].forEach((p, i) => p.fromBufferAttribute(at, order[k + i]!));
      for (const ray of around) if (ray.intersectTriangle(a!, b!, c!, false, hit!)) throw new Error(`${look} ${hit!.toArray()} hides it from ${ray.origin.toArray()}`);
    }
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
