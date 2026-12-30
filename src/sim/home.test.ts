import { expect, it } from 'vitest';
import { walkTo } from '../minds/walker';
import { doors, worlds } from './ajar';
import { frame } from './door';
import { home, homeDoorway } from './home';
import { homewardDoorway, plaza } from './plaza';
import { Sim } from './sim';
import type { Intent } from './someone';
import { BODY, DT } from './someone';
import { boxesAt, foot } from './things';
import type { Box, Vec } from './world';
import { add } from './world';

const still: Intent = { walk: { right: 0, ahead: 0 }, look: { left: 0, up: 0 }, jump: false, wave: false };
const ahead: Intent = { ...still, walk: { right: 0, ahead: 1 } };
const FLOOR = homeDoorway.at[1];
const room = (x: number, z: number, yaw = Math.PI / 2, pitch = 0): Sim => new Sim(worlds, doors, { world: home, at: [x, FLOOR, z], yaw, pitch });
const thing = (sim: Sim, name: string) => sim.things.all.find((t) => t.name === name)!;
function run(sim: Sim, seconds: number, intent: Intent = still): void {
  for (let t = 0; t < seconds; t += DT) sim.step(intent);
}
/** Turns the head to a place. */
function face(sim: Sim, [x, y, z]: Vec): void {
  const { at, yaw, pitch } = sim.body;
  const [dx, dy, dz] = [x - at[0], y - at[1] - BODY.eye, z - at[2]];
  sim.turn({ left: Math.atan2(-dx, -dz) - yaw, up: Math.atan2(dy, Math.hypot(dx, dz)) - pitch });
}
/** Presses the key once. */
function use(sim: Sim): void {
  sim.step({ ...still, use: true });
  sim.step(still);
}

/** Puts somebody a step before something, on the side where there is room, with a look at the middle of it. */
function before(sim: Sim, name: string, [dx, dz]: readonly [number, number]): void {
  const { at, parts } = thing(sim, name);
  const high = Math.max(...parts.map((p) => p.max[1]));
  sim.body.at = [at[0] + dx, FLOOR, at[2] + dz];
  sim.body.velocity = [0, 0, 0];
  face(sim, [at[0], at[1] + high * 0.8, at[2]]);
}
/** What is wrong with where things are: what floats, and what is inside of something else. */
function wrong(sim: Sim): string[] {
  const placed = sim.things.all.map((t) => ({ name: t.name, on: t.on, floor: t.at[1], boxes: boxesAt(t, t) }));
  const room = [...home.solids.filter((b) => !b.bare), ...frame(homeDoorway)];
  return placed.flatMap(({ name, on, floor, boxes }) => {
    // Rugs are only in the way of each other.
    const others = [...room, ...placed.filter((o) => o.name !== name && (o.on === 'floor') === (on === 'floor')).flatMap((o) => o.boxes)];
    const grounds = [...room, ...placed.filter((o) => o.name !== name && !o.on).flatMap((o) => o.boxes)];
    const [x0, z0, x1, z1] = foot(boxes);
    // What hangs touches a wall or a ceiling.
    const [low, high] = [Math.min(...boxes.map((b) => b.min[1])), Math.max(...boxes.map((b) => b.max[1]))];
    const touches = (b: Box): boolean => b.of === 'plaster' && [x0 - b.max[0], b.min[0] - x1, z0 - b.max[2], b.min[2] - z1, low - b.max[1], b.min[1] - high].every((gap) => gap < 0.001);
    const stands = on === 'wall' || on === 'ceiling' ? room.some(touches) : [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].every(([x, z]) => grounds.some(({ min, max }) => Math.abs(max[1] - floor) < 0.001 && x! > min[0] - 0.001 && x! < max[0] + 0.001 && z! > min[2] - 0.001 && z! < max[2] + 0.001));
    const inside = boxes.some((a) => others.some((b) => [0, 1, 2].every((k) => a.min[k]! < b.max[k]! - 0.001 && a.max[k]! > b.min[k]! + 0.001)));
    return [...(stands ? [] : [`${name} floats`]), ...(inside ? [`${name} is in something`] : [])];
  });
}

it('everything stands on something at first, clear of the rest, and can be picked up', () => {
  expect(wrong(room(58, 42))).toEqual([]);
  const from: Record<string, readonly [number, number]> = { shelf: [0, 1.2], lamp: [0, 1.2], books: [0, 1.2], plant: [0, -1.2], 'plant 2': [-0.7, 1], sofa: [-1.3, 0], chair: [1.2, 0], 'chair 2': [1.2, 0], stool: [1.2, 0], fern: [0, 1.4], bowl: [0, -1.4], tea: [-1.3, 0], table: [0, 1.4], pouf: [0, 1.2], palm: [-0.5, -1.2], monstera: [-1.2, 0],
    rocks: [0, 1.2], crystal: [0, 1.2], succulent: [0, 1.2], workbench: [0, -1.4], trunk: [0, -1.4], telescope: [0, -1.4], map: [0, -1.4], herbs: [0, -1.4], 'desk lamp': [0, -1.4], 'map basket': [0, -1.4], cabinet: [0, -1.4], globe: [0, -1.4], turntable: [0, -1.4] };
  // What stands on others first.
  for (const names of [['fern', 'bowl', 'tea', 'table'], ['books', 'lamp', 'rocks', 'crystal', 'succulent', 'shelf'], ['telescope', 'map', 'herbs', 'desk lamp', 'workbench', 'trunk'], ['globe', 'turntable', 'cabinet'], ['map basket'], ['pouf'], ['palm'], ['monstera'], ['sofa'], ['chair'], ['chair 2'], ['stool'], ['plant'], ['plant 2']]) {
    const sim = room(58, 42);
    for (const name of names) {
      before(sim, name, from[name]!);
      use(sim);
      expect(sim.things.held(sim.you)?.name).toBe(name);
      // Out of the way for the next one.
      const held = sim.things.held(sim.you)!;
      [held.by, held.at] = [null, [49 + names.indexOf(name), 0, 0]];
    }
  }
});

it('what makes no sense goes back to where it was at first, and nothing floats after that', () => {
  const sim = room(58, 42);
  const first = sim.things.arrangement();
  sim.things.arrange({ ...first, sofa: [58, FLOOR + 1, 43, 0], fern: [1, 2, NaN, 0], bowl: [], lamp: 7 as never, books: null as never, nothing: [1, 2, 3, 4] });
  expect(sim.things.arrangement()).toEqual(first);
  // The table is somewhere else, so there is nothing under the first place of the fern.
  sim.things.arrange({ ...first, table: [56, FLOOR, 43, 0], fern: [0, 0, 0, 0], bowl: [56, FLOOR + 0.36, 43, 0] });
  expect(wrong(sim)).toEqual([]);
  // Nor does anything stand on the coat on the wall.
  for (const { max } of thing(sim, 'wardrobe').parts) {
    sim.things.arrange({ ...first, lamp: [59.75, FLOOR + max[1], 34.65, 0] });
    expect(sim.things.arrangement()).toEqual(first);
  }
  // Only the one thing is wrong, and there is room for it.
  sim.things.arrange({ ...first, stool: [52.5, FLOOR, 37.9, 0], sofa: [0, 0, 0, 0] });
  expect(sim.things.arrangement()).toEqual({ ...first, stool: [52.5, FLOOR, 37.9, 0] });
});

it('what is new since the last visit makes room for what you put somewhere, and not the other way round', () => {
  const sim = room(58, 42);
  const { workbench, telescope: _, trunk, ...known } = sim.things.arrangement();
  // Where the workbench would stand, with the lamp on the seat.
  const kept = { ...known, sofa: [57.8, FLOOR, 44.8, 2], lamp: [57.8, FLOOR + 0.42, 44.8, 0] };
  delete (kept as Partial<typeof known>).map;
  sim.things.arrange(kept);
  expect(sim.things.arrangement()).toMatchObject({ sofa: kept.sofa, lamp: kept.lamp, books: known.books });
  expect(wrong(sim)).toEqual([]);
  // It is as near as it can be.
  expect(Math.abs(thing(sim, 'workbench').at[2] - (workbench as number[])[2]!)).toBeLessThan(1.5);
  expect([thing(sim, 'telescope').at[1], thing(sim, 'trunk').at[1]]).toEqual([FLOOR + 0.86, (trunk as number[])[1]]);
});

it('what is new is not put under a table when its place on it is taken', () => {
  const { tea: _, ...known } = room(58, 42).things.arrangement();
  for (const moved of [{ fern: [58, FLOOR + 0.36, 38.4, 0] }, { bowl: [58, FLOOR + 0.36, 38.3, 0] }]) {
    const sim = room(58, 42);
    sim.things.arrange({ ...known, ...moved });
    expect(thing(sim, 'tea').at[1]).toBe(FLOOR + 0.36);
    expect(wrong(sim)).toEqual([]);
  }
});

it('what has no room on the shelf any more moves up on it, and goes with it, but never onto something else', () => {
  const { rocks: _, crystal: __, ...known } = room(58, 42).things.arrangement();
  // The books in the way of the rocks, on the same board, and then the shelf at the other wall, turned round, with the workbench gone from there.
  for (const moved of [{ books: [56.8, FLOOR + 0.54, 34.7, 0] }, { workbench: [50.5, FLOOR, 44, 2], trunk: [53, FLOOR, 44, 0], shelf: [57.2, FLOOR, 45.3, 2] }]) {
    const sim = room(58, 42);
    sim.things.arrange({ ...known, ...moved });
    expect(wrong(sim)).toEqual([]);
    const [x0, z0, x1, z1] = foot(boxesAt(thing(sim, 'shelf'), thing(sim, 'shelf')));
    for (const [name, y] of [['rocks', 0.54], ['crystal', 0.98]] as const) {
      const { at } = thing(sim, name);
      expect(at[1], name).toBeCloseTo(FLOOR + y, 5);
      expect(at[0] > x0 && at[0] < x1 && at[2] > z0 && at[2] < z1, `${name} ${at}`).toBe(true);
    }
  }
});

it('two things never end up in the same place', () => {
  const sim = room(58, 42);
  const first = sim.things.arrangement();
  sim.things.arrange({ ...first, chair: first['chair 2']!, plant: first['plant 2']! });
  expect(wrong(sim)).toEqual([]);
});

it('what rests on two things keeps both of them where they are', () => {
  const sim = room(58, 42);
  const first = sim.things.arrangement();
  // Face to face, with the bowl across both seats.
  sim.things.arrange({ ...first, chair: [51.5, FLOOR, 37, 0], 'chair 2': [51.5, FLOOR, 37.76, 2], stool: [53, FLOOR, 35.5, 0], bowl: [51.5, FLOOR + 0.4, 37.38, 0] });
  expect(thing(sim, 'bowl').at[1]).toBe(FLOOR + 0.4);
  expect(wrong(sim)).toEqual([]);
  for (const name of ['chair', 'chair 2']) {
    before(sim, name, [1.2, 0]);
    face(sim, add(thing(sim, name).at, [0.36, 0.2, 0]));
    expect(sim.things.before(sim.you)).toBeNull();
  }
});

it('nothing is put down on the way back from a fall, nor in the air, and a fall never leads back into something', () => {
  const sim = room(50, 41, Math.PI / 2);
  thing(sim, 'sofa').by = sim.you;
  run(sim, 0.2);
  sim.body.at = [47.8, FLOOR + 1.6, 41];
  sim.body.velocity = [-3, 0, 0];
  let ways = 0;
  for (let i = 0; i < 15 / DT && ways < 2; i++) {
    const was = sim.rewinding;
    sim.step({ ...still, use: i % 4 === 0 });
    if (was !== sim.rewinding) ways++;
    if (ways < 2) expect(sim.things.held(sim.you)?.name).toBe('sofa');
  }
  expect(ways).toBe(2);
  // Put down where you have just been: a fall right after that ends where you were when you let go.
  const next = room(50, 43, 0);
  thing(next, 'plant').by = next.you;
  run(next, 1, ahead);
  next.turn({ left: Math.PI, up: -0.6 });
  run(next, 0.1);
  use(next);
  expect(next.things.held(next.you)).toBeNull();
  const [, , z] = next.body.at;
  next.body.at = [47.8, FLOOR + 1.6, z];
  next.body.velocity = [-3, 0, 0];
  for (let i = 0; i < 5 / DT && !next.rewinding; i++) next.step(still);
  for (let i = 0; i < 5 / DT && next.rewinding; i++) next.step(still);
  expect(next.body.at[2]).toBeCloseTo(z, 1);
});

it('what you pick up goes where you look, and stays where you put it down, also for the next visit', () => {
  const sim = room(58, 41.5);
  face(sim, [58, FLOOR + 0.45, 38.7]);
  expect(sim.things.before(sim.you)?.name).toBe('fern');
  // Holding the key does it once.
  run(sim, 0.5, { ...still, use: true });
  expect(sim.things.held(sim.you)?.name).toBe('fern');
  sim.step(still);
  face(sim, [56.5, FLOOR, 42]);
  run(sim, 0.1);
  use(sim);
  expect(sim.things.held(sim.you)).toBeNull();
  const { at } = thing(sim, 'fern');
  expect(Math.hypot(at[0] - 56.5, at[2] - 42)).toBeLessThan(0.1);
  expect(at[1]).toBe(FLOOR);
  // Out and in again, and there it is.
  for (let i = 0; i < 60 / DT && sim.body.world === home; i++) sim.step(walkTo(Math.abs(sim.body.at[2] - 43) < 0.2 ? [64, FLOOR, 43] : [60, FLOOR, 43], sim.body.at, sim.body.yaw));
  expect(sim.body.world).toBe(plaza);
  expect(thing(sim, 'fern').at).toEqual(at);
  const kept = JSON.parse(JSON.stringify(sim.things.arrangement()));
  const next = room(58, 42);
  next.things.arrange(kept);
  expect(next.things.arrangement()).toEqual(kept);
});

it('nothing is taken from under something else, or from behind a wall, or off the plaza', () => {
  const sim = room(58, 41.5);
  // The table has a fern and a bowl on it.
  face(sim, [58.3, FLOOR + 0.3, 39]);
  use(sim);
  expect(sim.things.held(sim.you)).toBeNull();
  const out = new Sim(worlds, doors, { world: plaza, at: [9.5, 0, 4], yaw: 0, pitch: -0.4 });
  use(out);
  expect(out.things.held(out.you)).toBeNull();
});

it('wherever you go with something, it is somewhere it can stand, and never in a doorway', () => {
  for (const name of ['sofa', 'plant', 'lamp', 'chair']) {
    const sim = room(58, 42);
    const it = thing(sim, name);
    it.by = sim.you;
    sim.things.arrange(sim.things.arrangement());
    let seed = 7;
    const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const spots = new Set<string>();
    for (let i = 0; i < 60; i++) {
      face(sim, [49 + 13 * random(), FLOOR + 1.2 * random(), 35 + 10 * random()]);
      run(sim, 0.4, ahead);
      if (sim.body.world !== home) break;
      spots.add(it.at.join());
      const others = home.solids.filter((b) => !b.bare);
      for (const p of it.parts) {
        const [c, s] = [Math.round(Math.cos(it.yaw)), Math.round(Math.sin(it.yaw))];
        const corner = ([x, y, z]: Vec): Vec => [it.at[0] + x * c + z * s, it.at[1] + y, it.at[2] + z * c - x * s];
        const [a, b] = [corner(p.min), corner(p.max)];
        const [min, max] = [a.map((n, k) => Math.min(n, b[k]!)), a.map((n, k) => Math.max(n, b[k]!))];
        for (const o of others) expect([0, 1, 2].every((k) => min[k]! < o.max[k]! - 0.01 && max[k]! > o.min[k]! + 0.01), `${name} at ${it.at} in ${o.of} ${o.min}`).toBe(false);
        expect(max[0]! > homeDoorway.at[0] - 1.8 && min[2]! < homeDoorway.at[2] + 0.9 && max[2]! > homeDoorway.at[2] - 0.9, `${name} at ${it.at}`).toBe(false);
      }
    }
    expect(spots.size, name).toBeGreaterThan(20);
  }
});

it('whoever goes out with something in their hands leaves it at home', () => {
  const sim = room(60, 43, -Math.PI / 2);
  thing(sim, 'lamp').by = sim.you;
  for (let i = 0; i < 5 / DT && sim.body.world === home; i++) sim.step(ahead);
  sim.step(ahead);
  expect(sim.body.world).toBe(plaza);
  expect(sim.things.held(sim.you)).toBeNull();
  expect(sim.things.moves).toBe(1);
});

it('things stand in the way, but not while they are held', () => {
  const sim = room(55, 38.4, -Math.PI / 2);
  run(sim, 2, ahead);
  expect(sim.body.at[0]).toBeLessThan(57.5);
  for (const name of ['fern', 'bowl', 'tea', 'table', 'sofa']) thing(sim, name).by = sim.you;
  sim.things.arrange(sim.things.arrangement());
  run(sim, 2, ahead);
  expect(sim.body.at[0]).toBeGreaterThan(61);
});

it('whoever sails off the terrace, any way, is back at home after that, and has bumped into nothing but the house', () => {
  for (const yaw of [0.2, 0.7, 1.2, 1.57, 2, 2.6, 3]) {
    // Clear of the tree.
    const sim = room(yaw < 2 ? 49.2 : 53.2, yaw < 2 ? 36 : 45);
    sim.turn({ left: yaw - Math.PI / 2, up: 0 });
    run(sim, 0.1);
    // Off something higher than there is.
    sim.body.at = [sim.body.at[0], FLOOR + 1.6, sim.body.at[2]];
    sim.body.velocity = [-3.6 * Math.sin(yaw), 1, -3.6 * Math.cos(yaw)];
    let taken = false;
    for (let i = 0; i < 15 / DT && !taken; i++) {
      sim.step({ ...ahead, sail: true });
      taken = sim.rewinding;
    }
    expect(taken, `${yaw}`).toBe(true);
    for (let i = 0; i < 10 / DT && sim.rewinding; i++) sim.step(still);
    run(sim, 1);
    expect(sim.body.world).toBe(home);
    expect(sim.body.at[1]).toBeGreaterThan(FLOOR - 0.01);
  }
});

it('the plaza is in sight from the window, over the edge of the terrace', () => {
  // The doors of the plaza, from a step behind the window.
  const eye: Vec = [55, FLOOR + BODY.eye, 39];
  for (const { at } of [...plaza.doorways].filter((d) => d !== homewardDoorway)) {
    const share = (eye[0] - 48.5) / (eye[0] - at[0]);
    expect(eye[1] + (2 - eye[1]) * share).toBeGreaterThan(FLOOR);
  }
});
