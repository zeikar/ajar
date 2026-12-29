import { expect, it } from 'vitest';
import { doors, worlds } from './ajar';
import type { Pose } from './door';
import { carry, seenFrom } from './door';
import { home } from './home';
import { low } from './low';
import { neon } from './neon';
import { plaza, rightDoorway } from './plaza';
import { Sim } from './sim';
import type { Intent } from './someone';
import { DT } from './someone';
import type { Vec, World } from './world';

const still: Intent = { walk: { right: 0, ahead: 0 }, look: { left: 0, up: 0 }, jump: false, wave: false };
const ahead: Intent = { ...still, walk: { right: 0, ahead: 1 } };
const winding: Intent = { ...still, rewind: true };
const far = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Before the door to the neon world and about to go in, on foot or in the car. */
function before(drives: boolean): Sim {
  const sim = new Sim(worlds, doors, { world: plaza, at: [3, 0, 3], yaw: 0, pitch: 0 });
  if (drives) {
    sim.car!.set(0, [0, 0]);
    sim.car!.driver = sim.you;
    sim.you.car = sim.car;
  }
  sim.step(still);
  return sim;
}
/** Steps until something is so, and says for how many seconds. */
function until(sim: Sim, done: () => boolean, intent: () => Intent): number {
  let t = 0;
  for (; !done(); t += DT) {
    if (t > 240) throw new Error(`still at ${sim.body.at} in ${sim.body.world.name}`);
    sim.step(intent());
  }
  return t;
}

for (const drives of [false, true]) {
  it(`from anywhere on the endless road you are back before its door in a few seconds, ${drives ? 'in the car' : 'on foot'}`, () => {
    const once = neon.forever!.length / 40;
    for (const seconds of [0.5, 3, 12, 30, 45, 2.5 * once]) {
      const sim = before(drives);
      until(sim, () => sim.body.world === neon, () => ahead);
      // Without looking, so there are pads, falls and jumps on the way.
      let t = 0;
      until(sim, () => (t += DT) > seconds && !sim.rewinding, () => ({ ...ahead, jump: Math.floor(t / 1.5) % 2 === 0 }));
      let eye = sim.eye(1);
      let worst = 0;
      let wound = 0;
      const took = until(sim, () => sim.body.world === plaza && !sim.rewinding, () => {
        const next = sim.eye(1);
        const same: Pose = next.world === eye.world ? eye : carry(sim.waysOut(eye.world).find((w) => w.world === next.world)!, eye);
        // It gets faster and slower by and by, all through the door as well.
        worst = Math.max(worst, far(same.at, next.at) / DT - Math.min(500 * wound, 700, Math.max(4, 2 * sim.you.away + 20)));
        eye = next;
        wound += DT;
        return winding;
      });
      expect(took, `${seconds}`).toBeLessThan(8);
      expect(worst, `${seconds}`).toBeLessThan(10);
      // In front of the door, and looking in at it.
      const [x, y, z] = seenFrom(rightDoorway, sim.body.at);
      expect([x, y]).toEqual([expect.closeTo(0, 1), expect.closeTo(0, 1)]);
      expect(z).toBeCloseTo(2.2, 1);
      expect(Math.cos(sim.body.yaw)).toBeGreaterThan(0.99);
      expect(!!sim.you.car).toBe(drives);
      if (drives) expect(Math.cos(sim.car!.yaw)).toBeGreaterThan(0.9);
      const { at } = sim.body;
      // Holding it still does nothing out here.
      until(sim, () => sim.body.on !== null, () => winding);
      for (let i = 0; i < 1 / DT; i++) sim.step(winding);
      expect(far(sim.body.at, at)).toBeLessThan(0.05);
    }
  });
}

it('whoever lets go on the way stands on the road again and can go on', () => {
  for (const seconds of [0.15, 0.4, 0.8, 1.1, 1.6]) {
    const sim = before(false);
    until(sim, () => sim.body.world === neon, () => ahead);
    let t = 0;
    until(sim, () => sim.body.at[0] > 1100, () => ({ ...ahead, jump: Math.floor((t += DT) / 1.5) % 2 === 0 }));
    t = 0;
    until(sim, () => (t += DT) > seconds, () => winding);
    until(sim, () => !sim.rewinding, () => still);
    expect(sim.body.world).toBe(neon);
    const { at } = sim.body;
    for (let i = 0; i < 0.5 / DT; i++) sim.step(still);
    expect(sim.body.on, `${seconds} at ${at}`).not.toBe(null);
    expect(sim.rewinding).toBe(false);
    expect(far(sim.body.at, at)).toBeLessThan(0.1);
    const gone = sim.you.away;
    for (let i = 0; i < 1 / DT; i++) sim.step(ahead);
    expect(sim.you.away).toBeGreaterThan(gone + 5);
  }
});

it('running about on the spot makes the way back no longer', () => {
  const sim = before(false);
  until(sim, () => sim.body.world === neon, () => ahead);
  until(sim, () => sim.body.at[0] > 40, () => ahead);
  for (let i = 0; i < 60 / DT; i++) sim.step({ ...ahead, look: { left: 0.02, up: 0 } });
  expect(sim.you.away).toBeLessThan(90);
});

it('you are told of the way back when the road has just begun, when you stand and when you look back, and nowhere else', () => {
  const sim = before(false);
  until(sim, () => sim.body.world === neon, () => ahead);
  expect(sim.strays).toBe(false);
  until(sim, () => sim.body.at[0] > 100, () => ahead);
  expect(sim.strays).toBe(true);
  until(sim, () => sim.body.at[0] > 300, () => ahead);
  expect(sim.strays).toBe(false);
  sim.turn({ left: Math.PI, up: 0 });
  expect(sim.strays).toBe(true);
  sim.turn({ left: Math.PI, up: 0 });
  until(sim, () => Math.hypot(...sim.body.velocity) < 1, () => still);
  for (let i = 0; i < 1 / DT; i++) sim.step(still);
  expect(sim.strays).toBe(true);
  sim.step(winding);
  expect(sim.strays).toBe(false);
  for (const [world, at] of [[plaza, [0, 0, 10]], [low, [-9, 0, 0]], [home, [50, 12, 43]]] as [World, Vec][]) {
    const other = new Sim(worlds, doors, { world, at, yaw: 0, pitch: 0 });
    for (let i = 0; i < 1 / DT; i++) other.step(still);
    const stands = other.body.at;
    for (let i = 0; i < 1 / DT; i++) other.step(winding);
    expect(other.strays).toBe(false);
    expect(far(other.body.at, stands)).toBeLessThan(0.01);
  }
});

const hops: Intent = { ...ahead, jump: true };
/** Somebody that far down the road. */
function down(x: number, drives = false, intent: Intent = hops): Sim {
  const sim = before(drives);
  until(sim, () => sim.body.world === neon, () => ahead);
  until(sim, () => sim.body.at[0] > x && !sim.rewinding, () => intent);
  return sim;
}

it('a tap leads no further back than to where you last stood, also for whoever hops all the way', () => {
  for (const drives of [false, true]) {
    for (const x of [200, 950, 1650]) {
      const sim = down(x, drives);
      let last = sim.body.at;
      until(sim, () => sim.body.on !== null && sim.body.on !== 'pad' && !sim.thrown, () => ((last = sim.body.at), hops));
      last = sim.body.at;
      for (let i = 0; i < 0.3 / DT; i++) sim.step(hops);
      sim.step({ ...hops, rewind: true });
      until(sim, () => !sim.rewinding, () => still);
      expect(sim.body.at[0], `${x}`).toBeLessThan(last[0] + 1);
      expect(sim.body.at[0], `${x}`).toBeGreaterThan(last[0] - 5);
    }
  }
});

it('whoever goes on running while they hold it stays out there until they let go', () => {
  for (const drives of [false, true]) {
    const sim = down(200, drives, ahead);
    until(sim, () => sim.body.world === plaza, () => ({ ...hops, rewind: true }));
    for (let i = 0; i < 5 / DT; i++) {
      sim.step({ ...hops, rewind: true });
      expect(sim.body.world).toBe(plaza);
    }
    until(sim, () => sim.body.world === neon, () => ahead);
  }
});

it('it never leads away from the door first, neither after a fall nor for whoever has turned back by themselves', () => {
  /** How far away from the door it goes, in metres. */
  const astray = (sim: Sim): number => {
    const from = sim.body.at[0];
    let most = 0;
    until(sim, () => sim.body.world === plaza, () => ((most = Math.max(most, sim.body.at[0] - from)), winding));
    return most;
  };
  const fallen = down(300, false, ahead);
  until(fallen, () => fallen.rewinding, () => ahead);
  until(fallen, () => !fallen.rewinding, () => winding);
  expect(astray(fallen)).toBeLessThan(2);
  for (const [slant, side] of [[0.05, 0], [0, 3], [0, -3]] as const) {
    const sim = down(200, false, ahead);
    sim.turn({ left: Math.PI + slant, up: 0 });
    until(sim, () => sim.body.velocity[0] < -5, () => ahead);
    until(sim, () => Math.abs(sim.body.at[2]) >= Math.abs(side), () => ({ ...ahead, walk: { right: Math.sign(side), ahead: 1 } }));
    until(sim, () => sim.body.at[0] < 100, () => ahead);
    expect(sim.you.away).toBeLessThan(110);
    expect(astray(sim), `${slant} ${side}`).toBeLessThan(2);
  }
});

it('a car that has turned round is turned back by and by', () => {
  const sim = down(60, true, ahead);
  until(sim, () => Math.cos(sim.car!.yaw - Math.PI / 2) > 0.99, () => ({ ...still, walk: { right: -1, ahead: Math.hypot(...sim.body.velocity) < 4 ? 1 : 0 } }));
  until(sim, () => sim.body.at[0] < 40, () => ahead);
  let { yaw } = sim.eye(1);
  let most = 0;
  until(sim, () => sim.body.world === plaza && !sim.rewinding, () => {
    const now = sim.eye(1);
    if (now.world === neon) [most, yaw] = [Math.max(most, Math.abs(now.yaw - yaw) / DT), now.yaw];
    return winding;
  });
  expect(most).toBeLessThan(5);
  // It looks in at the door again.
  expect(Math.cos(sim.car!.yaw)).toBeGreaterThan(0.99);
});

it('a fall is no reason to tell you of the way back', () => {
  const sim = down(1000);
  until(sim, () => sim.rewinding, () => ahead);
  until(sim, () => !sim.rewinding, () => ahead);
  expect(sim.you.away).toBeGreaterThan(400);
  for (let i = 0; i < 0.5 / DT; i++) {
    sim.step(ahead);
    expect(sim.strays).toBe(false);
  }
});

it('whoever falls on their own way back is led along the road all the same', () => {
  for (const drives of [false, true]) {
    for (const x of [500, 700, 900]) {
      const sim = down(x, drives);
      until(sim, () => sim.body.on !== null && Math.abs(sim.body.velocity[0]) < 0.1, () => still);
      const stood = sim.body.at[0];
      sim.turn({ left: Math.PI, up: 0 });
      if (drives) sim.car!.set(sim.car!.yaw + Math.PI, sim.car!.heights);
      until(sim, () => sim.rewinding, () => ahead);
      until(sim, () => !sim.rewinding, () => ahead);
      const from = sim.body.at[0];
      expect(from).toBeLessThan(stood);
      let lowest = 0;
      until(sim, () => sim.body.world === plaza, () => ((lowest = Math.min(lowest, sim.body.at[1])), winding));
      expect(lowest, `${x} from ${from}`).toBeGreaterThan(-1);
    }
  }
});
