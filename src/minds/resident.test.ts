import { expect, it } from 'vitest';
import { ajar, doors, worlds } from '../sim/ajar';
import type { Pose } from '../sim/door';
import { placedAt } from '../sim/door';
import { low } from '../sim/low';
import { neon } from '../sim/neon';
import { leftDoorway, plaza, rightDoorway } from '../sim/plaza';
import { Sim } from '../sim/sim';
import type { Body, Intent } from '../sim/someone';
import { DT } from '../sim/someone';
import type { Doorway, Vec, World } from '../sim/world';
import type { Lines } from './resident';
import { HOME, LOW, PLAZA, Resident } from './resident';
import { readingTime } from './mind';
import type { Answers } from './talk';
import { walkTo } from './walker';

const still: Intent = { walk: { right: 0, ahead: 0 }, look: { left: 0, up: 0 }, jump: false, wave: false };
/** Every line another, to know which it was. */
const LINES: Lines = { low: { soon: 'low, soon', later: ['low 1', 'low 2'] }, neon: { soon: 'neon, soon', later: ['neon 1', 'neon 2'] }, home: { soon: 'home, soon', later: ['home 1', 'home 2'] } };
/** Says the same back. */
const answers: Answers = { to: (words) => ({ say: `${words}?` }) };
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
function live(sim: Sim, seed: number, seconds: number, seen: (one: Body, intent: Intent, time: number) => boolean | void, you: (one: Body, time: number) => Intent = () => still): boolean {
  const resident = new Resident(LINES, answers, seeded(seed));
  const one = sim.others[0]!;
  for (let i = 0; i < seconds / DT; i++) {
    const intent = resident.think(sim.senses(one));
    sim.step(you(one.body, i * DT), intent);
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
    if (seed % 2) Object.assign(sim.body, pose(low, [-21, -9, -14]));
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
    // With somebody there who hasn't been anywhere yet, it stays about for longer.
    expect(first, `${seed}`).toBeGreaterThan(seed % 2 ? 20 : 70);
    expect(first, `${seed}`).toBeLessThan(seed % 2 ? 50 : 160);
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

it('waves back, also when it is with you already, and not for as long as you go on waving', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const sim = ajar(HOME);
    // After the first hello, and each time at another moment.
    const from = 15 + seed;
    let [first, waved] = [Infinity, 0];
    const beside = after(sim, 1.8);
    live(sim, seed, from + 20, (_, { wave }, time) => {
      if (time < 15 || !wave) return;
      expect(time, `${seed}`).toBeGreaterThan(from);
      waved += DT;
      first = Math.min(first, time);
    }, (one, time) => ({ ...beside(one), wave: time > from }));
    expect(first - from, `${seed}`).toBeLessThan(3);
    expect(waved, `${seed}`).toBeLessThan(9);
  }
});

it('does not say hello again to somebody who has been with it all along', () => {
  const sim = ajar(HOME);
  live(sim, 1, 110, (_, { wave }, time) => {
    if (time > 40) expect(wave).toBe(false);
  }, after(sim, 1.6));
});

/** You go in at a door, stay for as long as `away` says, come out a few steps and stand there. */
function visit(sim: Sim, outer: Doorway, away: (gone: number) => boolean): { you: (time: number) => Intent; back: () => number } {
  let [went, back] = [0, 0];
  const you = (time: number): Intent => {
    const { world, at, yaw } = sim.body;
    const through = (doorway: Doorway): Intent => walkTo(placedAt(doorway, [0, 0, Math.abs(at[0] - doorway.at[0]) < 0.4 || world !== plaza ? -1 : 3]), at, yaw);
    if (world !== plaza) return away(time - (went ||= time)) ? still : through(world.doorways[0]!);
    if (!went) return through(outer);
    return time - (back ||= time) < 1 ? walkTo(placedAt(outer, [0, 0, 6]), at, yaw) : still;
  };
  return { you, back: () => back };
}

/** You stand and look there. */
const look = ({ body }: Sim, to: Vec): Intent => ({ ...walkTo(to, body.at, body.yaw), walk: still.walk });

/** Everything you hear, each once and in turn, and what `check` makes of the moment it begins. */
function hears(sim: Sim, seed: number, seconds: number, you: (time: number, one: Body) => Intent, check: (one: Body, time: number) => void = () => {}): string[] {
  const heard: string[] = [];
  let [now, before] = [0, null as string | null];
  live(sim, seed, seconds, (one, _, time) => {
    now = time;
    if (sim.heard && sim.heard !== before) {
      heard.push(sim.heard);
      check(one, time);
    }
    before = sim.heard;
  }, (one) => you(now, one));
  return heard;
}

it('has a word for you when you come back, about where it saw you go', () => {
  let missed = 0;
  for (const [outer, to] of [[leftDoorway, 'low'], [rightDoorway, 'neon']] as const) {
    for (const [seconds, line] of [[6, LINES[to].soon], [25, LINES[to].later[0]]] as const) {
      for (let seed = 1; seed < 7; seed++) {
        const sim = ajar(HOME);
        const { you, back } = visit(sim, outer, (gone) => gone < seconds);
        const heard = hears(sim, seed, 90 + seconds, (time) => (time < 3 * seed ? still : you(time)), (one, time) => {
          // Not long after, and only to your face or right beside you. It has turned to you by then.
          expect(time - back()).toBeLessThan(43);
          const facing = (from: Body, to: Body): number => {
            const [x, z] = [to.at[0] - from.at[0], to.at[2] - from.at[2]];
            return -(Math.sin(from.yaw) * x + Math.cos(from.yaw) * z) / Math.hypot(x, z);
          };
          expect(flat(one.at, sim.body.at)).toBeLessThan(7);
          if (flat(one.at, sim.body.at) > 2.6) expect(facing(sim.body, one)).toBeGreaterThan(0.8);
          expect(facing(one, sim.body)).toBeGreaterThan(0.9);
        });
        if (heard.length) expect(heard, `${to}, ${seed}`).toEqual([line]);
        else missed++;
      }
    }
  }
  // It may look elsewhere just then, like anybody.
  expect(missed).toBeLessThan(5);
});

it('never says the same thing twice', () => {
  const sim = ajar(HOME);
  let [trip, from, trips] = [visit(sim, leftDoorway, (gone) => gone < 20), 0, 1];
  const heard = hears(sim, 3, 400, (time, one) => {
    if (trip.back() && time - trip.back() > 25) [trip, from, trips] = [visit(sim, leftDoorway, (gone) => gone < 20), time, trips + 1];
    // Goes to where it is in between, so that it sees most of them.
    if (trip.back() && time - trip.back() > 2) return after(sim, 3)(one);
    return time - from < 1 ? still : trip.you(time);
  });
  expect(trips).toBeGreaterThan(3);
  expect(heard).toEqual(LINES.low.later);
});

it('stays about for a while when you go in at a door', () => {
  for (const [seed, outer] of [[1, leftDoorway], [2, rightDoorway]] as const) {
    const sim = ajar(HOME);
    const { you } = visit(sim, outer, () => true);
    let [went, left, now] = [0, 0, 0];
    live(sim, seed, 200, (one, _, time) => {
      now = time;
      if (sim.body.world !== plaza) went ||= time;
      if (one.world !== plaza) left ||= time;
    }, () => (now < 5 ? still : you(now)));
    expect(left - went, `${seed}`).toBeGreaterThan(120);
    expect(left - went, `${seed}`).toBeLessThan(190);
  }
});

/** You stand before it and say these things, each at its time, and type for so long before. */
const talking = (lines: readonly (readonly [at: number, words: string])[], typing = 0) => (time: number): Intent => {
  const now = lines.find(([at]) => time >= at && time < at + 2);
  const soon = lines.some(([at]) => time >= at - typing && time < at);
  return now ? { ...still, say: now[1] } : soon ? { ...still, say: '' } : still;
};

it('answers whoever talks to it, to their face, each thing once', () => {
  for (const seed of [1, 2, 3, 4]) {
    const sim = ajar(HOME);
    const you = talking([[12, 'one'], [20, 'two'], [23, 'three'], [40, 'two']]);
    const at: number[] = [];
    const heard = hears(sim, seed, 60, (time, one) => ({ ...after(sim, 2)(one), ...('say' in you(time) && { say: you(time).say! }) }), (one, time) => {
      at.push(time);
      const [x, z] = [sim.body.at[0] - one.at[0], sim.body.at[2] - one.at[2]];
      expect(-(Math.sin(one.yaw) * x + Math.cos(one.yaw) * z) / Math.hypot(x, z)).toBeGreaterThan(0.9);
    });
    expect(heard, `${seed}`).toEqual(['one?', 'two?', 'three?', 'two?']);
    [12, 20, 23, 40].forEach((asked, i) => expect(at[i]! - asked, `${seed}`).toBeLessThan(3));
  }
});

it('hears whoever talks behind its back, but nobody far away or in another world', () => {
  const says = (you: Pose): string[] => {
    const sim = new Sim(worlds, doors, you, [HOME]);
    return hears(sim, 1, 12, talking([[1, 'hey']]));
  };
  expect(says(pose(plaza, [-0.3, 0, -4]))).toEqual(['hey?']);
  expect(says(pose(plaza, [5, 0, 8]))).toEqual(['hey?']);
  expect(says(pose(low, [-12, 0, 0]))).toEqual([]);
  // In plain sight, but too far off.
  const sim = new Sim(worlds, doors, pose(plaza, [0, 0, -8]), [pose(plaza, [0, 0, 8])]);
  live(sim, 1, 12, (_, { say }) => void expect(say).toBeUndefined(), (_, time) => talking([[1, 'hey']])(time));
});

it('says all of it to somebody it can no longer see', () => {
  const long = 'as long as this one here, which takes a while';
  const sim = new Sim(worlds, doors, pose(plaza, [-3, 0, -2]), [HOME]);
  let steps = 0;
  live(sim, 1, 15, (_, { say }) => void (say && steps++), (_, time) => talking([[1, long]])(time));
  expect(steps * DT).toBeCloseTo(readingTime(`${long}?`), 1);
});

it('waves back in the middle of a talk', () => {
  const sim = ajar(HOME);
  let [spoke, waved] = [false, false];
  live(sim, 1, 24, (_, { say, wave }) => void ((spoke ||= !!say), (waved ||= spoke && !!wave)), (one, time) => ({ ...after(sim, 2)(one), ...(time > 12 && time < 14 && { say: 'hey' }), wave: time > 16 && time < 18 }));
  expect(waved).toBe(true);
});

it('stays with whoever is typing, but not for ever', () => {
  const sim = ajar(HOME);
  let moved = 0;
  let from: Vec | null = null;
  live(sim, 2, 120, (one, { say }, time) => {
    if (time > 14 && time < 30) from ??= one.at;
    if (from && time < 45) moved = Math.max(moved, flat(one.at, from));
    if (say) throw new Error('nobody has said anything yet');
  }, (one, time) => ({ ...after(sim, 2)(one), ...(time > 12 && { say: '' }) }));
  expect(moved).toBeLessThan(0.8);
  expect(flat(sim.others[0]!.body.at, from!) + (sim.others[0]!.body.world === plaza ? 0 : 9)).toBeGreaterThan(1);
});

it('says nothing about what it has not seen, or saw too long ago', () => {
  const quiet = (seed: number, seconds: number, what: string, you: (sim: Sim) => (time: number) => Intent): void => {
    const sim = ajar(HOME);
    expect(hears(sim, seed, seconds, you(sim)), `${what}, ${seed}`).toEqual([]);
  };
  for (const seed of [1, 2, 3]) {
    quiet(seed, 60, 'gone and back, but by no door', (sim) => (time) => {
      if (Math.abs(time - 12) < DT / 2) Object.assign(sim.body, pose(low, [0, 0, 0]));
      if (Math.abs(time - 30) < DT / 2) Object.assign(sim.body, pose(plaza, [-3, 0, 3], Math.PI));
      return still;
    });
    quiet(seed, 200, 'only looks in', (sim) => (time) => {
      const { at, yaw } = sim.body;
      const z = time % 20 < 14 ? 0.05 : 3;
      return Math.hypot(at[0] + 3, at[2] - z) < 0.04 ? still : walkTo(placedAt(leftDoorway, [0, 0, Math.abs(at[0] + 3) < 0.4 ? z : 3]), at, yaw);
    });
    quiet(seed, 60, 'only a foot over the sill', (sim) => visit(sim, leftDoorway, (gone) => gone < 0.5).you);
    // And looks round then, to see it come home.
    quiet(seed, 330, 'back while it was away itself', (sim) => {
      const { you, back } = visit(sim, rightDoorway, () => sim.others[0]!.body.world === plaza);
      return (time) => (time < 5 ? still : back() && time - back() > 1 ? look(sim, HOME.at) : you(time));
    });
  }
});

it('tells going in from looking in, and lets a word go that it had no chance to say', () => {
  /** What it says when it sees you on the sill of the left door, then nothing of you, and then you near it again. */
  const says = (speed: number, turnsAfter: number, again = false): (string | undefined)[] => {
    const resident = new Resident(LINES, answers, seeded(1));
    const you = { ...ajar(HOME).body, at: placedAt(leftDoorway, [0, 0, 0.05]), velocity: [0, 0, -speed] as Vec };
    const [at, back] = [[-3, 0, 8], [-3, 0, 3]] as const;
    let yaw = 0;
    const said: (string | undefined)[] = [];
    for (let time = 0; time < 120; time += DT) {
      // Away for 20 seconds. Then with its back to it, for as long as that.
      if (time > 21) Object.assign(you, { at: back, velocity: [0, 0, 0], yaw: time > 21 + turnsAfter ? Math.PI : 0 });
      // And in once more, but only for two.
      const over = again && time > 24 && time < 26;
      if (again && time > 23.5 && time < 24) Object.assign(you, { at: placedAt(leftDoorway, [0, 0, 0.05]), velocity: [0, 0, -speed] });
      const intent = resident.think({ at, yaw, pitch: 0, stands: true, doorways: plaza.doorways, others: over || (time > 1 && time < 21) ? [] : [you], heard: [] });
      yaw += intent.look.left;
      if (intent.say !== said.at(-1)) said.push(intent.say);
    }
    return said.filter(Boolean);
  };
  expect(says(3.6, 5)).toEqual(['low 1']);
  expect(says(0, 5)).toEqual([]);
  expect(says(3.6, 50)).toEqual([]);
  expect(says(3.6, 7, true)).toEqual([]);
});

it('talks about a door only on this side of it', () => {
  for (const seed of [1, 2]) {
    const sim = ajar(HOME);
    const { you, back } = visit(sim, leftDoorway, (gone) => gone < 20);
    hears(sim, seed, 300, (time, one) => (back() && time - back() > 1 ? after(sim, 3)(one) : you(time)), () => expect(sim.body.world).toBe(plaza));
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

it('goes in at the other door when a car stands in one', () => {
  for (const blocked of [leftDoorway, rightDoorway]) {
    const sim = ajar(HOME);
    Object.assign(sim.body, corner);
    const car = sim.car!;
    sim.you.enter(car);
    Object.assign(sim.body, { world: plaza, at: placedAt(blocked, [0, 0, 0.6]) });
    car.set(0, [0, 0]);
    car.leave();
    sim.you.car = null;
    Object.assign(sim.body, corner);
    const other = blocked === leftDoorway ? neon : low;
    expect(live(sim, 3, 240, (one) => one.world === other)).toBe(true);
  }
});
