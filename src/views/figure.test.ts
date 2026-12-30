import * as THREE from 'three';
import { expect, it } from 'vitest';
import { HOME, Resident } from '../minds/resident';
import { Walker } from '../minds/walker';
import { ajar, worlds } from '../sim/ajar';
import { low } from '../sim/low';
import { neon } from '../sim/neon';
import { plaza } from '../sim/plaza';
import type { Intent, Someone } from '../sim/someone';
import type { Vec, World } from '../sim/world';
import { add, turn } from '../sim/world';
import { BONE, LIMB, limb } from './bones';
import { COATS } from './coats';
import { Figure, Posture } from './figure';

const still: Intent = { walk: { right: 0, ahead: 0 }, look: { left: 0, up: 0 }, jump: false, wave: false };

/** Where a point of the body at rest is now, as the look sees it. */
function at({ bones }: Posture, bone: number, [x, y, z]: Vec): Vec {
  const m = (k: number): number => bones[bone * 12 + k]!;
  return [0, 4, 8].map((r) => m(r) * x + m(r + 1) * y + m(r + 2) * z + m(r + 3)) as unknown as Vec;
}
/** The most that two lists of numbers differ by. */
const apart = (a: Float32Array, b: Float32Array): number => a.reduce((most, x, k) => Math.max(most, Math.abs(x - b[k]!)), 0);
const far = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Head, chest, hands, knees and ankles. */
const marks = (p: Posture): Vec[] => [
  at(p, BONE.head, [0, 1.6, 0]),
  at(p, BONE.chest, [0, 1.3, 0]),
  ...[0, 1].flatMap((side) => {
    const x = side * 2 - 1;
    return [at(p, limb(LIMB.hand, side), [x * 0.158, 0.8, 0]), at(p, limb(LIMB.shin, side), [x * 0.085, 0.485, 0]), at(p, limb(LIMB.foot, side), [x * 0.085, 0.085, 0])];
  }),
];

/** Somebody who goes at any speed, in any direction as the look sees it, on ground without an end. */
class Rider {
  readonly posture = new Posture();
  at: Vec = [0, 0, 0];
  yaw = 0.7;
  private now = 0;

  constructor(private world: World = plaza) {}

  /** Through a door that turns it by a quarter and leads somewhere else. */
  enter(world: World): void {
    [this.world, this.yaw, this.at] = [world, this.yaw + Math.PI / 2, [-40, 0, 7]];
  }

  go(v: Vec, turns = 0, dt = 1 / 60, on: 'glass' | null = 'glass'): void {
    this.yaw += turns * dt;
    const velocity = turn(v, this.yaw);
    this.at = add(this.at, [velocity[0] * dt, velocity[1] * dt, velocity[2] * dt]);
    this.now += dt;
    const pose = { world: this.world, at: this.at, yaw: this.yaw, pitch: 0 };
    const one = { body: { ...pose, velocity, on, waving: false }, rewinding: false, eye: () => ({ ...pose, at: add(this.at, [0, 1.62, 0]) }) };
    this.posture.follow(one as unknown as Someone, 1, this.now);
  }

  /** In the world, the point of each foot that it stands on, or null if the foot is up. */
  stands(): (Vec | null)[] {
    return this.posture.feet.map((foot, side) => {
      const p = at(this.posture, limb(LIMB.foot, side), [(side * 2 - 1) * 0.085, 0, foot.pitch > 0 ? 0.05 : -0.125]);
      return foot.down ? add(turn(p, this.yaw), this.at) : null;
    });
  }
}

it.each([
  ['a stroll', [0, 0, -1.4], 0],
  ['a brisk walk', [0, 0, -3.6], 0],
  ['a walk in a circle', [0, 0, -2], 1.2],
  ['going sideways', [2, 0, 0], 0],
  ['going backwards', [0.4, 0, -1], 0],
  ['a run', [0, 0, -12], 0],
  ['the neon run', [0, 0, -40], 0],
  ['standing and looking round', [0, 0, 0], 1.5],
] as [string, Vec, number][])('no foot slides on the ground: %s', (_, v, turns) => {
  const one = new Rider();
  let before = one.stands();
  let [stood, fell, pitches] = [0, 0, [0, 0]];
  for (let i = 0; i < 600; i++) {
    one.go(v, turns, 1 / 144);
    const now = one.stands();
    const turned = one.posture.feet.map((f) => Math.sign(f.pitch));
    fell += one.posture.footfall ? 1 : 0;
    now.forEach((p, side) => {
      const q = before[side];
      if (i < 60 || !p || !q) return;
      stood++;
      expect(Math.abs(p[1])).toBeLessThan(0.004);
      // From the heel to the ball it is another point.
      if (turned[side] === pitches[side]) expect(far(p, q)).toBeLessThan(0.003);
    });
    [before, pitches] = [now, turned];
  }
  expect(stood).toBeGreaterThan(10);
  expect(fell).toBeGreaterThan(4);
  // Long leaps and no whirr.
  expect(fell).toBeLessThan(20);
});

it('nothing jumps when somebody starts, turns, jumps, lands, waves, holds up a sail or goes through a door', () => {
  const sim = ajar({ world: plaza, at: [3, 0, 9], yaw: 0, pitch: 0 });
  const one = sim.others[0]!;
  const posture = new Posture();
  const walker = new Walker();
  let [before, crossings, world, landings, sailed] = [null as Vec[] | null, 0, one.body.world, 0, 0];
  let hem = new Float32Array();
  let slower = 0;
  for (let i = 0; i < 56 * 60; i++) {
    const own = walker.think(sim.senses(one));
    // Now and then it stops, jumps, waves or sails, but not where a wind would have it land at a run.
    const intent = i % 600 > 550 ? still : { ...own, jump: i % 250 === 0, wave: i % 300 < 80, sail: i % 700 > 300 && one.body.world !== neon };
    for (let k = 0; k < 2; k++) sim.step(still, intent);
    posture.follow(one, 1, sim.timeOf(1));
    const now = marks(posture);
    // The knees give at once when it lands.
    const most = posture.landing ? 0.06 : 0.05;
    // Feet that go faster than a walk, as after a glide, swing faster.
    const speed = Math.hypot(one.body.velocity[0], one.body.velocity[2]);
    const swings = 0.18 + (2.2 / 60) * Math.max(0, Math.max(speed, slower) - 3.6);
    slower = speed;
    before?.forEach((p, k) => expect(far(p, now[k]!), `${k} after ${i}`).toBeLessThan(k < 2 ? most : swings));
    expect(apart(hem, posture.coat.points)).toBeLessThan(0.12);
    [before, hem] = [now, posture.coat.points.slice()];
    if (one.body.world !== world) crossings++;
    if (posture.landing) landings++;
    if (posture.sail.open === 1) sailed++;
    if (posture.sail.open) expect(posture.sail.geometry.getAttribute('position').array.every((x) => Math.abs(x) < 3.5)).toBe(true);
    world = one.body.world;
  }
  // All three worlds behind the doors.
  expect(crossings).toBeGreaterThan(4);
  expect(landings).toBeGreaterThan(3);
  expect(sailed).toBeGreaterThan(100);
});

it('whoever comes through a door goes on as they would have without one', () => {
  for (const [from, to] of [[plaza, low], [low, plaza]] as const) {
    // The door may come at any moment of a step.
    for (let start = 200; start < 260; start += 12) {
      const [one, other] = [new Rider(from), new Rider(from)];
      for (let i = 0; i < start; i++) for (const r of [one, other]) r.go([0, 0, -3.6]);
      one.enter(to);
      for (const r of [one, other]) r.go([0, 0, -3.6]);
      const without = marks(other.posture);
      // A foot that is about to leave the ground may do so a picture sooner.
      marks(one.posture).forEach((p, k) => expect(far(p, without[k]!), `${k} into ${to.name} after ${start}`).toBeLessThan(k < 2 ? 0.03 : 0.07));
      expect(apart(one.posture.coat.points, other.posture.coat.points)).toBeLessThan(0.03);
    }
  }
});

it('the end of the scarf never cracks like a whip', () => {
  const sim = ajar(HOME);
  const posture = new Posture();
  let [seed, before] = [12345, new Float32Array()];
  const mind = new Resident({ low: { soon: '', later: [] }, neon: { soon: '', later: [] }, home: { soon: '', later: [] } }, { to: () => ({ say: '' }) }, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
  // Long enough for the low world, where it floats up to the head.
  for (let i = 0; i < 70 * 60; i++) {
    for (let k = 0; k < 2; k++) sim.step(still, mind.think(sim.senses(sim.others[0]!)));
    posture.follow(sim.others[0]!, 1, sim.timeOf(1));
    expect(apart(before, posture.tail.points), `after ${i}`).toBeLessThan(0.12);
    before = posture.tail.points.slice();
  }
});

it('knees bend the way knees do, and nobody is in the ground, on it or in the air', () => {
  for (const world of worlds) {
    const one = new Rider(world);
    for (let i = 0; i < 900; i++) {
      const speed = 6 * (1 - Math.cos(i / 90));
      const up = i % 200 > 150;
      one.go([Math.sin(i / 70) * speed, up ? 3 - (i % 50) / 8 : 0, -Math.cos(i / 50) * speed], Math.sin(i / 40) * 2, 1 / 60, up ? null : 'glass');
      one.posture.legs.forEach(([hx, hy, hz, kx, ky, kz, ax, ay, az], side) => {
        const [thigh, shin] = [[kx! - hx!, ky! - hy!, kz! - hz!], [ax! - kx!, ay! - ky!, az! - kz!]] as [Vec, Vec];
        const { yaw } = one.posture.feet[side]!;
        const right: Vec = [Math.cos(yaw), 0, -Math.sin(yaw)];
        const [cx, cy, cz] = [thigh[1] * shin[2] - thigh[2] * shin[1], thigh[2] * shin[0] - thigh[0] * shin[2], thigh[0] * shin[1] - thigh[1] * shin[0]];
        expect(cx * right[0] + cy * right[1] + cz * right[2]).toBeLessThan(1e-5);
      });
      const points = one.posture.flesh.geometry.getAttribute('position').array;
      let lowest = Infinity;
      for (let k = 1; k < points.length; k += 3) lowest = Math.min(lowest, points[k]!);
      expect(lowest).toBeGreaterThan(-0.015);
    }
  }
});

it('it holds at any speed, after a pause, and round the end of the neon road', () => {
  const one = new Rider(neon);
  const whole = (): boolean => one.posture.flesh.geometry.getAttribute('position').array.every((x) => Math.abs(x) < 3);
  for (const [speed, dt] of [[60, 1 / 20], [40, 1 / 144], [0, 0], [55, 0], [60, 5], [0, 1 / 20], [3, 60]] as const) {
    for (let i = 0; i < 100; i++) one.go([0, i % 30 > 25 ? 20 : 0, -speed], 0, dt, i % 30 > 25 ? null : 'glass');
    expect(whole()).toBe(true);
  }
  for (let i = 0; i < 60; i++) one.go([0, 0, -40]);
  const before = marks(one.posture);
  one.at = add(one.at, [-neon.forever!.length, 0, 0]);
  one.go([0, 0, -40]);
  marks(one.posture).forEach((p, k) => expect(far(p, before[k]!)).toBeLessThan(k < 2 ? 0.03 : 0.3));
});

it('steps are heard when a foot comes down, and with less weight there are fewer', () => {
  const [here, there] = [plaza, low].map((world) => {
    const one = new Rider(world);
    let falls = 0;
    for (let i = 0; i < 300; i++) {
      const up = one.posture.feet.map((f) => !f.down);
      one.go([0, 0, -2.5]);
      if (one.posture.footfall) falls++;
      expect(one.posture.footfall > 0).toBe(one.posture.feet.some((f, k) => f.down && up[k]));
    }
    return falls;
  });
  expect(there).toBeLessThan(here! * 0.7);
});

it('two pictures of one person show the same pose', () => {
  const one = new Rider();
  one.go([0, 0, -2]);
  const look = (): THREE.Material => new THREE.MeshBasicMaterial();
  const [a, b] = [new Figure(look), new Figure(look)];
  for (const f of [a, b]) f.hold(one.posture, true);
  const shape = (f: Figure): THREE.BufferGeometry => f.object.geometry;
  expect(shape(a)).toBe(shape(b));
  expect(shape(a).index!.count / 3).toBeLessThan(16000);
});

it('every coat has colours of its own, and nobody else changes theirs', () => {
  const [yours, theirs] = [new Posture(COATS[0]), new Posture()];
  const colours = (p: Posture): Float32Array => p.flesh.geometry.getAttribute('color').array.slice() as Float32Array;
  const [first, other] = [colours(yours), colours(theirs)];
  for (const coat of COATS.slice(1)) {
    yours.wear(coat);
    expect(apart(colours(yours), first)).toBeGreaterThan(0.1);
  }
  yours.wear(COATS[0]!);
  expect(apart(colours(yours), first)).toBe(0);
  expect(apart(colours(theirs), other)).toBe(0);
  expect(apart(first, other)).toBeGreaterThan(0.1);
});

it('out of your own eyes you see your hand when you wave, and no sail comes down through them', () => {
  const one = new Rider();
  const body = { velocity: [0, 0, 0], on: 'glass', saying: null, waving: false, sailing: false };
  let now = 0;
  const go = (seconds: number, also: object, seen: () => void): void => {
    for (let i = 0; i < seconds * 60; i++) {
      const pose = { world: plaza, at: one.at, yaw: 0, pitch: 0 };
      one.posture.follow({ body: { ...pose, ...body, ...also }, rewinding: false, eye: () => ({ ...pose, at: add(one.at, [0, 1.62, 0]) }) } as unknown as Someone, 1, (now += 1 / 60));
      seen();
    }
  };
  go(1, { waving: true }, () => {});
  go(2, { waving: true }, () => {
    const [x, y, z] = at(one.posture, limb(LIMB.hand, 1), [0.158, 0.77, 0]);
    // Well within what a screen that is 16 to 9 shows.
    expect(z).toBeLessThan(-0.2);
    expect(Math.abs(x / z)).toBeLessThan(1.2);
    expect(Math.abs((y - 1.62) / z)).toBeLessThan(0.6);
  });
  go(1, {}, () => {});
  let [open, near] = [0, Infinity];
  const sheet = (): void => {
    const { sail } = one.posture;
    if (!sail.open) return;
    open = Math.max(open, sail.open);
    const points = sail.geometry.getAttribute('position').array;
    for (let k = 0; k < points.length; k += 3) near = Math.min(near, points[k + 1]!);
  };
  go(1, { sailing: true }, sheet);
  go(1, {}, sheet);
  expect(open).toBe(1);
  expect(near).toBeGreaterThan(1.62 + 0.1);
});
