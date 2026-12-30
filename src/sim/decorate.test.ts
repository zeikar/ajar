import { expect, it } from 'vitest';
import { doors, worlds } from './ajar';
import { home, homeDoorway } from './home';
import { plaza } from './plaza';
import { Sim } from './sim';
import type { Intent } from './someone';
import { BODY, DT } from './someone';
import type { Deed } from './things';
import { boxesAt, MOST } from './things';
import type { Box, Vec } from './world';

const FLOOR = homeDoorway.at[1];
const still: Intent = { walk: { right: 0, ahead: 0 }, look: { left: 0, up: 0 }, jump: false, wave: false };
const room = (x = 58, z = 42): Sim => new Sim(worlds, doors, { world: home, at: [x, FLOOR, z], yaw: Math.PI / 2, pitch: 0 });
const named = (sim: Sim, name: string) => sim.things.all.find((t) => t.name === name);
const held = (sim: Sim) => sim.things.held(sim.you);
function face(sim: Sim, [x, y, z]: Vec): void {
  const { at, yaw, pitch } = sim.body;
  const [dx, dy, dz] = [x - at[0], y - at[1] - BODY.eye, z - at[2]];
  sim.turn({ left: Math.atan2(-dx, -dz) - yaw, up: Math.atan2(dy, Math.hypot(dx, dz)) - pitch });
}
/** One step of decorating, and what they do in it. */
const does = (sim: Sim, deed?: Deed): void => sim.step({ ...still, decorate: true, ...(deed && { deed }) });
function click(sim: Sim): void {
  sim.step({ ...still, decorate: true, use: true });
  does(sim);
}
/** Clears it all away. */
function empty(sim: Sim): void {
  sim.things.arrange(Object.fromEntries(home.things!.map(({ name }) => [name, false])));
}
const meet = (a: Box, b: Box): boolean => [0, 1, 2].every((i) => a.min[i]! < b.max[i]! - 0.001 && a.max[i]! > b.min[i]! + 0.001);

it('everything in the catalogue comes out of it into an empty room, one after the other, and stays where it is put', () => {
  const { catalogue, from, to } = home.yours!;
  for (const { kind, on } of catalogue) {
    const sim = room();
    empty(sim);
    expect(sim.things.all).toEqual([]);
    face(sim, on === 'wall' ? [58, FLOOR + 1.8, 34.5] : on === 'ceiling' ? [58, FLOOR + 4, 39] : [58, FLOOR, 38.5]);
    does(sim, { take: kind });
    expect(held(sim), kind).toMatchObject({ kind, fresh: true });
    does(sim);
    const { at } = held(sim)!;
    expect(Math.hypot(at[0] - 58, at[2] - (on === 'wall' ? 34.5 : on === 'ceiling' ? 39 : 38.5)), kind).toBeLessThan(0.2);
    click(sim);
    expect(held(sim)).toBeNull();
    const thing = named(sim, kind)!;
    expect(thing.at).toEqual(at);
    for (const b of boxesAt(thing, thing)) for (const i of [0, 1, 2]) expect(b.min[i]! > from[i]! - 0.001 && b.max[i]! < to[i]! + 0.001, `${kind} ${b.min} ${b.max}`).toBe(true);
    const kept = JSON.parse(JSON.stringify(sim.things.arrangement()));
    const next = room();
    next.things.arrange(kept);
    expect(next.things.arrangement(), kind).toEqual(kept);
  }
});

it('there can be several of a kind, each with a place of its own, also for the next visit', () => {
  const sim = room();
  empty(sim);
  for (const x of [56, 57.5, 59]) {
    face(sim, [x, FLOOR, 38]);
    does(sim, { take: 'chair' });
    does(sim);
    click(sim);
  }
  expect(sim.things.all.map((t) => t.name)).toEqual(['chair', 'chair#2', 'chair#3']);
  const kept = JSON.parse(JSON.stringify(sim.things.arrangement()));
  expect(kept).toMatchObject({ sofa: false, 'chair 2': false });
  const next = room();
  next.things.arrange(kept);
  expect(next.things.arrangement()).toEqual(kept);
  // Whatever it says there, only what there is comes back, and not without end.
  const many = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`succulent#${i + 2}`, [54.5 + 0.2 * (i % 35), FLOOR, 35.5 + 0.2 * Math.floor(i / 35), 0]]));
  next.things.arrange({ ...many, 'dragon#2': [58, FLOOR, 40, 0], 'stool#2': [58, NaN, 40, 0], 'bowl#2': 3 as never });
  expect(next.things.all.length).toBe(MOST);
  expect(next.things.all.some((t) => !home.yours!.catalogue.some((k) => k.kind === t.kind))).toBe(false);
  does(next, { take: 'stool' });
  expect([held(next), next.things.refusal]).toEqual([null, { why: 'full' }]);
});

it('something else out of the catalogue takes the place of what was only looked at, and nothing is left of it', () => {
  const sim = room();
  const { moves } = sim.things;
  const before = sim.things.arrangement();
  face(sim, [58, FLOOR, 40]);
  does(sim, { take: 'stool' });
  does(sim, { take: 'pouf' });
  expect(held(sim)?.kind).toBe('pouf');
  does(sim, { clear: true });
  expect(held(sim)).toBeNull();
  does(sim, { take: 'pouf' });
  // Whoever stops decorating or goes away hasn't put it down.
  sim.step(still);
  expect(held(sim)).toBeNull();
  expect(sim.things.arrangement()).toEqual(before);
  expect(sim.things.moves).toBe(moves);
});

it('it turns by quarters as they like, and not with them', () => {
  const sim = room();
  empty(sim);
  face(sim, [58, FLOOR, 38.5]);
  does(sim, { take: 'sofa' });
  const quarters = () => ((Math.round(held(sim)!.yaw / (Math.PI / 2)) % 4) + 4) % 4;
  expect(quarters()).toBe(0);
  does(sim, { turn: 1 });
  expect(quarters()).toBe(1);
  face(sim, [55.5, FLOOR, 42]);
  does(sim);
  expect(quarters()).toBe(1);
  does(sim, { turn: -2 });
  expect(quarters()).toBe(3);
});

it('what hangs and lies there can only be moved and cleared away by whoever decorates', () => {
  for (const [name, stand, look] of [
    ['rug', [57.5, 41.4], [57.5, FLOOR, 40]],
    ['pendant', [58, 41.5], [58, FLOOR + 2.4, 38.4]],
    ['rack', [57, 37], [57, FLOOR + 2.62, 34.6]],
    ['picture', [58, 41], [62.5, FLOOR + 1.75, 38.9]],
  ] as const) {
    const sim = room(stand[0], stand[1]);
    face(sim, look as Vec);
    sim.step({ ...still, use: true });
    sim.step(still);
    expect(held(sim), name).toBeNull();
    does(sim);
    expect(sim.things.before(sim.you)?.name).toBe(name);
    click(sim);
    expect(held(sim)?.name).toBe(name);
    does(sim, { clear: true });
    expect(named(sim, name)).toBeUndefined();
    expect(sim.things.arrangement()[name]).toBe(false);
    // It is gone at the next visit too, and can be taken out again.
    const next = room(stand[0], stand[1]);
    next.things.arrange(JSON.parse(JSON.stringify(sim.things.arrangement())));
    expect(named(next, name)).toBeUndefined();
    face(next, look as Vec);
    does(next, { take: name });
    expect(held(next)?.name).toBe(name);
  }
});

it('wherever they look, what they hold is somewhere it can be, on every wall and away from the door', () => {
  for (const kind of ['picture', 'wardrobe', 'neon', 'pendant', 'swing', 'round rug', 'bed']) {
    const sim = room(58, 41);
    does(sim, { take: kind });
    const spots = new Set<string>();
    let seed = 11;
    const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 150; i++) {
      face(sim, [53 + 10 * random(), FLOOR + 4 * random(), 34 + 12 * random()]);
      does(sim);
      const it = held(sim);
      if (!it) {
        does(sim, { take: kind });
        continue;
      }
      spots.add(it.at.join());
      const others = [...sim.solidsOf(home)].filter((b) => it.on !== 'floor' || b.of !== 'thing');
      for (const b of boxesAt(it, it)) {
        for (const o of others) expect(meet(b, o), `${kind} at ${it.at} in ${o.of} ${o.min}`).toBe(false);
        if (it.on !== 'floor') expect(b.max[0] > homeDoorway.at[0] - 1.8 && b.min[2] < homeDoorway.at[2] + 0.9 && b.max[2] > homeDoorway.at[2] - 0.9 && b.min[1] < FLOOR + 2.9, `${kind} at ${it.at}`).toBe(false);
      }
    }
    expect(spots.size, kind).toBeGreaterThan(kind === 'swing' || kind === 'wardrobe' ? 3 : 12);
  }
});

it('nothing ends up behind the door, where the other world is seen instead', () => {
  const [x, , z] = homeDoorway.at;
  for (const { kind, on } of home.yours!.catalogue) {
    if (on === 'wall' || on === 'ceiling') continue;
    for (const away of [2.2, 3, 4.5]) {
      const sim = room(x - away, z);
      face(sim, [58, FLOOR, 39]);
      does(sim, { take: kind });
      for (const [up, aside] of [[0.02, 0], [-0.2, 0.3], [0.3, -0.4], [-0.35, 0]] as const) {
        face(sim, [x + 0.6, FLOOR + up, z + aside]);
        does(sim);
        const it = held(sim);
        if (it) for (const b of boxesAt(it, it)) expect(b.min[1] > FLOOR - 0.001 && b.max[0] < x + 0.02, `${kind} at ${it.at}`).toBe(true);
      }
    }
  }
  // Nor if somebody goes out with it in their hands.
  const sim = room(x - 3, z);
  const pouf = named(sim, 'pouf')!;
  sim.things.arrange({ ...sim.things.arrangement(), pouf: [x - 2.6, FLOOR, z + 1.6, 0], mat: false });
  face(sim, named(sim, 'pouf')!.at);
  sim.step({ ...still, use: true });
  expect(held(sim)?.name).toBe(pouf.name);
  face(sim, [x + 3, FLOOR + 0.8, z]);
  for (let i = 0; i < 3 / DT && sim.body.world === home; i++) sim.step({ ...still, walk: { right: 0, ahead: 1 } });
  sim.step(still);
  expect(sim.body.world).toBe(plaza);
  expect(held(sim)).toBeNull();
  expect(named(sim, 'pouf')!.at[1]).toBe(FLOOR);
  expect(named(sim, 'pouf')!.at[0]).toBeLessThan(x);
});

it('they are told why something can not be done, and keep what they had', () => {
  const sim = room(58, 41.2);
  // The corner of its top, beside what it carries.
  const { min, max } = boxesAt(named(sim, 'table')!, named(sim, 'table')!).reduce((a, b) => (b.max[1] > a.max[1] ? b : a));
  face(sim, [min[0] + 0.05, max[1] - 0.05, max[2]]);
  does(sim, { clear: true });
  expect(sim.things.refusal).toEqual({ why: 'bears' });
  expect(named(sim, 'table')).toBeDefined();
  face(sim, [54, FLOOR + 2, 41]);
  does(sim, { finish: 'sage' });
  expect(sim.things.refusal).toEqual({ why: 'side' });
  // Out on the terrace there is no wall for a coat rack.
  const out = room(51, 42);
  face(out, [50, FLOOR, 42]);
  does(out, { take: 'pouf' });
  const it = held(out);
  expect(it?.kind).toBe('pouf');
  does(out, { take: 'wardrobe' });
  expect(out.things.refusal).toEqual({ why: 'room' });
  expect(held(out)).toBe(it);
});

it('they do up the wall or the floor they look at, and it stays so', () => {
  const sim = room(58, 40);
  for (const [look, side, finish] of [
    [[58, FLOOR + 1, 34.5], 'north', 'sage'],
    [[58, FLOOR + 1, 45.5], 'south', 'brick'],
    [[62.5, FLOOR + 1, 40], 'east', 'navy'],
    [[58, FLOOR, 41], 'floor', 'stone'],
  ] as const) {
    face(sim, look as Vec);
    does(sim, { finish });
    expect(sim.things.finishes[side]).toBe(finish);
    // What is for floors isn't for walls.
    does(sim, { finish: side === 'floor' ? 'sage' : 'stone' });
    expect(sim.things.finishes[side]).toBe(finish);
  }
  const next = room();
  next.things.refinish(JSON.parse(JSON.stringify({ ...sim.things.finishes, roof: 'gold', south: 'glass' })));
  expect(next.things.finishes).toEqual({ ...sim.things.finishes, south: 'cream' });
  for (const nothing of [null, 3, 'x', [], undefined]) next.things.refinish(nothing);
  expect(next.things.finishes.north).toBe('sage');
});

it('nobody decorates the plaza, or out of the car', () => {
  const out = new Sim(worlds, doors, { world: plaza, at: [0, 0, 8], yaw: 0, pitch: -0.4 });
  does(out, { take: 'chair' });
  does(out, { finish: 'brick' });
  expect(out.things.held(out.you)).toBeNull();
  const { at } = home.parking!;
  const sim = new Sim(worlds, doors, { world: home, at: [at[0], at[1], at[2] - 1.6], yaw: Math.PI, pitch: -0.4 });
  sim.step({ ...still, use: true });
  expect(sim.you.car).not.toBeNull();
  does(sim, { take: 'chair' });
  expect(held(sim)).toBeNull();
});

it('looking about with something in the hands is quick enough, however full the room is', () => {
  const sim = room(58, 41);
  sim.things.arrange({ ...sim.things.arrangement(), ...Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`succulent#${i + 2}`, [49 + 0.25 * (i % 15), FLOOR, 44.9 - 0.25 * Math.floor(i / 15), 0]])) });
  does(sim, { take: 'bed' });
  const from = performance.now();
  for (let i = 0; i < 1 / DT; i++) {
    sim.turn({ left: 0.05, up: 0 });
    does(sim);
  }
  expect(performance.now() - from).toBeLessThan(1000);
});
