import { expect, it } from 'vitest';
import { ajar, doors, worlds } from '../sim/ajar';
import type { Pose } from '../sim/door';
import { placedAt } from '../sim/door';
import { low } from '../sim/low';
import { neon } from '../sim/neon';
import { plaza } from '../sim/plaza';
import { Sim } from '../sim/sim';
import type { Body, Intent } from '../sim/someone';
import { DT } from '../sim/someone';
import type { Vec, World } from '../sim/world';
import { HOME, LOW, PLAZA, Resident } from './resident';
import { walkTo } from './walker';

const still: Intent = { walk: { right: 0, ahead: 0 }, look: { left: 0, up: 0 }, jump: false, wave: false };
const flat = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[2] - b[2]);
const pose = (world: World, at: Vec, yaw = 0): Pose => ({ world, at, yaw, pitch: 0 });
/** Out of everybody's way. */
const corner = pose(plaza, [-15.5, 0, -12.5]);

function seeded(seed: number): () => number {
  return () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
}

/** The resident and you, for so many seconds. `seen` is asked after every step, and may end it by saying true. */
function live(sim: Sim, seed: number, seconds: number, seen: (one: Body, intent: Intent, time: number) => boolean | void, you: (one: Body) => Intent = () => still): boolean {
  const resident = new Resident(seeded(seed));
  const one = sim.others[0]!;
  for (let i = 0; i < seconds / DT; i++) {
    const intent = resident.think(sim.senses(one));
    sim.step(you(one.body), intent);
    if (seen(one.body, intent, i * DT)) return true;
  }
  return false;
}

/** Goes after somebody, also through doors, and stops that near to them. */
const after = (sim: Sim, near: number) => (one: Body): Intent => {
  const { world, at, yaw } = sim.body;
  if (world !== one.world) return walkTo(placedAt(sim.waysOut(world).find((w) => w.world === one.world || w.world === plaza)!.here, [0, 0, -1]), at, yaw);
  const intent = walkTo(one.at, at, yaw);
  return flat(one.at, at) > near ? intent : { ...intent, walk: still.walk };
};

it('from every spot on the plaza it is a straight walk to those it is linked to', () => {
  for (const from of PLAZA) {
    for (const to of from.next) {
      const [dx, dz] = [to.at[0] - from.at[0], to.at[2] - from.at[2]];
      const sim = new Sim(worlds, doors, pose(plaza, from.at, Math.atan2(-dx, -dz)));
      for (let t = 0; t < Math.hypot(dx, dz) / 3.6; t += DT) sim.step({ ...still, walk: { right: 0, ahead: 1 } });
      expect(flat(sim.body.at, to.at), `${from.at} to ${to.at}`).toBeLessThan(0.3);
      expect(sim.body.at[1]).toBeCloseTo(0);
    }
  }
});

it('lives on the plaza, visits both worlds, and never gets stuck or falls', () => {
  for (const seed of [1, 2, 3, 4]) {
    const sim = ajar(HOME);
    // Half of them have the plaza for themselves.
    if (seed % 2) Object.assign(sim.body, corner);
    const been: string[] = ['plaza'];
    let [first, stands, pushes, before, at] = [0, 0, 0, still.look, HOME.at];
    live(sim, seed, 300, (one, { walk, look }, time) => {
      // After every step, which is too often for `expect`.
      const must = (so: boolean, otherwise: string): void => {
        if (!so) throw new Error(`${seed}, after ${time} s, ${one.world.name} ${one.at}: ${otherwise}`);
      };
      const moved = flat(one.at, at) / DT;
      if (been.at(-1) !== one.world.name) {
        been.push(one.world.name);
        first ||= time;
      } else {
        // On its own two feet, and at ease.
        must(moved < (one.world === plaza ? 1.8 : one.world === low ? 2.6 : 25), `goes at ${moved}`);
        stands = moved < 0.1 ? stands + DT : 0;
        pushes = one.on && moved < 0.1 && Math.hypot(walk.right, walk.ahead) > 0.2 ? pushes + DT : 0;
        must(stands < (seed % 2 ? 16 : 40), 'stands about');
        must(pushes < 1, 'walks against something');
      }
      at = one.at;
      must(one.at[1] > -0.05 && !sim.others[0]!.thrown, 'falls or flies');
      for (const way of ['left', 'up'] as const) {
        must(Math.abs(look[way]) / DT < 2.51 && Math.abs(look[way] - before[way]) / DT / DT < 10.1, 'jerks its head');
      }
      before = look;
    });
    expect(first, `${seed}`).toBeGreaterThan(20);
    expect(first, `${seed}`).toBeLessThan(50);
    expect(been.length, `${seed}`).toBeGreaterThan(3);
    been.forEach((name, i) => expect(name).toBe(i % 2 ? (i % 4 === 1 ? 'low' : 'neon') : 'plaza'));
  }
});

it('waves to you when it first sees you, and then not all the time', () => {
  for (const seed of [1, 2, 3, 4]) {
    const waves: { from: number; long: number }[] = [];
    let waved = false;
    const sim = ajar(HOME);
    live(sim, seed, 90, (one, { wave }, time) => {
      if (wave && !waved) waves.push({ from: time, long: 0 });
      if (wave) {
        waves.at(-1)!.long += DT;
        const [x, z] = [sim.body.at[0] - one.at[0], sim.body.at[2] - one.at[2]];
        if (waves.at(-1)!.long > 0.5) expect(-(Math.sin(one.yaw) * x + Math.cos(one.yaw) * z) / Math.hypot(x, z)).toBeGreaterThan(0.95);
      }
      waved = wave;
    });
    expect(waves[0]!.from, `${seed}`).toBeLessThan(12);
    expect(waves.length, `${seed}`).toBeLessThan(5);
    for (const { long } of waves) expect(long).toBeGreaterThan(1.4);
    for (const { long } of waves) expect(long).toBeLessThan(2.1);
  }
});

it('finds its way back to its life from anywhere on the plaza', () => {
  const places: Vec[] = [[6.6, -0.3, 8], [8.2, -0.3, 12.6], [3, 0, -1.4], [-1.6, 0, -1.4], [15.6, 0, 20.6], [-15.6, 0, -12.6], [13.4, 0, -7], [8.9, 0, 7.5], [9.5, 0.42, 7], [15.6, 0, 11], [12.2, 0, 2.3]];
  for (const place of places) {
    const sim = new Sim(worlds, doors, corner, [pose(plaza, place)]);
    const visited = new Set<Vec>();
    const back = live(sim, 5, 90, ({ at }) => {
      for (const s of PLAZA) if (s.sight && flat(s.at, at) < 0.35) visited.add(s.at);
      return visited.size > 1;
    });
    expect(back, `${place}`).toBe(true);
  }
});

it('comes home from wherever it ends up behind the doors', () => {
  const places: [World, Vec][] = [
    ...LOW.filter((_, i) => i % 3 === 0).map(({ at }): [World, Vec] => [low, at]),
    ...([[0, -9, 0], [-33, -9, 34], [-19, -9, 0], [9, -9, 7], [-4.7, -9, 8], [-17, -0.5, 0], [-14.7, 3.6, 0]] as Vec[]).map((at): [World, Vec] => [low, at]),
    ...([[330, 0, 3.4], [92, 0, -1]] as Vec[]).map((at): [World, Vec] => [neon, at]),
  ];
  for (const [world, place] of places) {
    const sim = new Sim(worlds, doors, corner, [pose(world, place)]);
    expect(live(sim, 7, 150, (one) => one.world === plaza), `${world.name} ${place}`).toBe(true);
  }
});

it('comes home from the neon road also when it is pushed onto the plates', () => {
  for (const z of [-1, 1]) {
    for (let seed = 1; seed < 9; seed++) {
      const sim = new Sim(worlds, doors, pose(neon, [100, 0, 0]), [pose(neon, [110, 0, z])]);
      expect(live(sim, seed, 90, (one) => one.world === plaza), `${z}, ${seed}`).toBe(true);
    }
  }
});

it('comes home when it is pushed round the door', () => {
  const sim = new Sim(worlds, doors, corner, [HOME]);
  let [through, pushed] = [false, false];
  expect(
    live(sim, 3, 200, (one) => {
      // Somebody pushes it off the sill and round the slab, just as it goes in.
      if (!pushed && one.world === plaza && Math.abs(one.at[0]) > 2.7 && one.at[2] < 0.8) [pushed, one.at] = [true, [-4.9, 0, -0.9]];
      through ||= pushed && one.world !== plaza;
      return through && one.world === plaza;
    }),
  ).toBe(true);
});

it('gets past you when you stand in a doorway', () => {
  const places: [World, Vec][] = [[plaza, [-3, 0, 0.1]], [plaza, [-2.7, 0, 0.5]], [plaza, [-3, 0, 2.6]], [low, [-13.8, 0, 0]], [low, [-11.3, 0, 0]]];
  for (const [world, place] of places) {
    const sim = new Sim(worlds, doors, pose(world, place), [HOME]);
    let away = false;
    // Whoever is pushed aside takes their place again.
    const stay = (): Intent => {
      const intent = walkTo(place, sim.body.at, sim.body.yaw);
      return sim.body.world === world && flat(place, sim.body.at) > 0.1 ? intent : still;
    };
    expect(live(sim, 3, 200, (one) => ((away ||= one.world === low), away && one.world === plaza), stay), `${world.name} ${place}`).toBe(true);
  }
});

it('goes on with its life while you follow it, or keep running into it', () => {
  for (const near of [0.7, 0]) {
    const sim = ajar(HOME);
    const been = new Set<World>();
    expect(live(sim, 11, 600, (one) => (been.add(one.world), been.size === 3 && one.world === plaza), after(sim, near)), `${near}`).toBe(true);
  }
});

it('takes a step back from whoever is in its face', () => {
  const sim = new Sim(worlds, doors, pose(plaza, [-0.8, 0, 2.2]), [HOME]);
  live(sim, 1, 3, () => {});
  expect(flat(sim.body.at, sim.others[0]!.body.at)).toBeGreaterThan(0.95);
});
