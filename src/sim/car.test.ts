import { expect, it } from 'vitest';
import { doors, worlds } from './ajar';
import { CAR } from './car';
import type { Pose } from './door';
import { carry, OPENING, placedAt, seenFrom } from './door';
import { home, homeDoorway } from './home';
import { low, lowDoorway } from './low';
import { neon, neonDoorway } from './neon';
import { homewardDoorway, leftDoorway, plaza, rightDoorway } from './plaza';
import { Sim } from './sim';
import type { Intent } from './someone';
import { BODY, DT } from './someone';
import type { Doorway, Vec, World } from './world';
import { overlap, turn } from './world';

const still: Intent = { walk: { right: 0, ahead: 0 }, look: { left: 0, up: 0 }, jump: false, wave: false };
const pedals = (ahead: number, right = 0, jump = false): Intent => ({ ...still, walk: { right, ahead }, jump });
const far = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const round = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const speed = (sim: Sim): number => Math.hypot(sim.body.velocity[0], sim.body.velocity[2]);

/** Somebody who sits in the car somewhere. */
function seated(world: World, at: Vec, yaw: number): Sim {
  const sim = new Sim(worlds, doors, { world, at, yaw, pitch: 0 });
  sim.car!.set(yaw, [at[1], at[1]]);
  sim.car!.driver = sim.you;
  sim.you.car = sim.car;
  sim.step(still);
  return sim;
}

/** Keys as somebody would press them to get to a place, no faster than that. */
function towards([x, , z]: Vec, fast: number) {
  return (sim: Sim): Intent => {
    const { at } = sim.body;
    const off = round(Math.atan2(at[0] - x, at[2] - z) - sim.car!.yaw);
    return pedals(speed(sim) < fast ? 1 : speed(sim) > fast + 1 ? -1 : 0, off > 0.06 ? -1 : off < -0.06 ? 1 : 0);
  };
}
function drive(sim: Sim, keys: (sim: Sim) => Intent, done: () => boolean, each: () => void = () => {}, most = 40): void {
  for (let t = 0; !done(); t += DT) {
    if (t > most) throw new Error(`still at ${sim.body.at} in ${sim.body.world.name}, turned ${sim.car!.yaw}`);
    sim.step(keys(sim));
    each();
  }
}
/** How deep any of it is inside of something solid, on whichever side of a door. */
function deepest(sim: Sim): number {
  const car = sim.car!;
  return Math.max(0, ...CAR.circles.flatMap((o) => {
    const { world, at } = car.part(o);
    return sim.solidsOf(world).filter((b) => b.max[1] > at[1] + 0.33 && b.min[1] < at[1] + 1.4).map((b) => overlap(b, at[0], at[2], CAR.radius)?.depth ?? 0);
  }));
}
const pressed = { ...still, use: true };

it('you get in from beside it, and out again onto the ground beside it, and your eyes go all the way', () => {
  const { at } = home.parking!;
  const sim = new Sim(worlds, doors, { world: home, at: [at[0], at[1], at[2] - 1.6], yaw: Math.PI, pitch: -0.4 });
  const car = sim.car!;
  expect(sim.boards(sim.you)).toBe(true);
  let eye = sim.eye(1);
  const step = (intent: Intent): void => {
    sim.step(intent);
    for (const between of [0.5, 1]) {
      const next = sim.eye(between);
      expect(far(next.at, eye.at)).toBeLessThan(0.04);
      eye = next;
    }
  };
  step(pressed);
  expect(car.driver).toBe(sim.you);
  // As long as it is held, nothing more happens.
  for (let t = 0; t < 1; t += DT) step(pressed);
  expect(car.driver).toBe(sim.you);
  expect(far(sim.eye(1).at, [at[0], at[1] + CAR.eye, at[2]])).toBeLessThan(1e-6);
  step(still);
  step(pressed);
  expect(car.driver).toBe(null);
  for (let t = 0; t < 1; t += DT) step(still);
  expect(sim.body.on).not.toBe(null);
  expect(Math.hypot(sim.body.at[0] - at[0], sim.body.at[2] - at[2])).toBeGreaterThan(CAR.radius + BODY.radius - 0.01);
  expect(far(car.at, at)).toBeLessThan(1e-6);
});

it('it is something to bump into, and nobody gets into it through a wall or while they carry something', () => {
  const { at } = home.parking!;
  const sim = new Sim(worlds, doors, { world: home, at: [at[0], at[1], at[2] - 1.8], yaw: Math.PI, pitch: 0 });
  for (let t = 0; t < 1.5; t += DT) sim.step(pedals(1));
  expect(Math.abs(sim.body.at[2] - at[2])).toBeGreaterThan(CAR.radius + BODY.radius - 0.05);
  const holds = new Sim(worlds, doors, { world: home, at: [at[0], at[1], at[2] - 1.8], yaw: Math.PI, pitch: -0.4 });
  holds.things.all.find((t) => t.name === 'pouf')!.by = holds.you;
  expect(holds.boards(holds.you)).toBe(false);
});

/** Up to the door, through it and a few metres on, from a place before it that is a little to the side and at a slant. */
const doorways: [World, Doorway, World, Doorway][] = [
  [plaza, leftDoorway, low, lowDoorway],
  [low, lowDoorway, plaza, leftDoorway],
  [plaza, rightDoorway, neon, neonDoorway],
  [neon, neonDoorway, plaza, rightDoorway],
  [plaza, homewardDoorway, home, homeDoorway],
  [home, homeDoorway, plaza, homewardDoorway],
];
it.each(doorways)('it goes through a door by itself if it roughly heads for it, either way round (%#)', (from, doorway, to) => {
  for (const slant of [-0.3, 0, 0.3]) {
    for (const aside of [-0.5, 0, 0.5]) {
      const sim = seated(from, placedAt(doorway, [aside, 0, 4]), doorway.yaw + slant);
      const { you, car } = { you: sim.you, car: sim.car! };
      let [eye, seat] = [sim.eye(1), you.seat(1)];
      let most = 0;
      const apart = (a: Pose, b: Pose): number => far(a.world === b.world ? a.at : carry(sim.waysOut(a.world).find((w) => w.world === b.world)!, a).at, b.at);
      const been = (): boolean => sim.body.world === to && seenFrom(sim.body.world.doorways.find((d) => sim.waysOut(from).some((w) => w.there === d))!, sim.body.at)[2] > 2.4;
      drive(sim, () => pedals(speed(sim) < 3 ? 1 : 0), been, () => {
        for (const between of [0.5, 1]) {
          const [now, sits] = [sim.eye(between), you.seat(between)];
          expect(apart(eye, now)).toBeLessThan(0.05);
          expect(apart(seat, sits)).toBeLessThan(0.05);
          // It turns by no more than its wheels make it, whichever world tells it.
          const turns = seat.world === sits.world ? sits.yaw - seat.yaw : sits.yaw - carry(sim.waysOut(seat.world).find((w) => w.world === sits.world)!, seat).yaw;
          expect(Math.abs(round(turns))).toBeLessThan(0.06);
          [eye, seat] = [now, sits];
        }
        most = Math.max(most, deepest(sim));
      }, 12);
      expect(most).toBeLessThan(0.06);
      expect(car.world).toBe(to);
      expect(Math.abs(sim.body.at[1] - to.doorways[0]!.at[1])).toBeLessThan(0.01);
    }
  }
});

it.each(doorways)('it backs through a door by itself as well (%#)', (from, doorway, to) => {
  for (const slant of [-0.15, 0, 0.15]) {
    const sim = seated(from, placedAt(doorway, [0.3, 0, 3]), doorway.yaw + Math.PI + slant);
    drive(sim, () => pedals(-1), () => sim.body.world === to, () => {}, 6);
  }
});

it('of several doors it finds the one that it heads for', () => {
  for (const at of [[4.5, 0, 6.5], [4.4, 0, 5], [1, 0, 6.5]] as const) {
    const sim = seated(plaza, at, Math.atan2(at[0] - homewardDoorway.at[0], at[2]));
    if (at[0] === 1) sim.car!.set(Math.atan2(at[0] - rightDoorway.at[0], at[2]), [0, 0]);
    drive(sim, () => pedals(1), () => sim.body.world !== plaza, () => {}, 6);
    expect(sim.body.world).toBe(at[0] === 1 ? neon : home);
  }
});

it('from the terrace through your room and the door, over the plaza and into another world and back', () => {
  const { at, yaw } = home.parking!;
  const sim = seated(home, at, yaw);
  const via = (goal: Vec, near = 1, fast = 4): void => drive(sim, towards(goal, fast), () => Math.hypot(sim.body.at[0] - goal[0], sim.body.at[2] - goal[2]) < near);
  via([57, 12, 42.4]);
  drive(sim, towards(placedAt(homeDoorway, [0, 0, -1]), 3), () => sim.body.world === plaza);
  via([8.2, 0, 14]);
  via([0, 0, 17], 1.5);
  via([-3, 0, 10], 1.5);
  drive(sim, towards([-3, 0, -1], 3), () => sim.body.world === low);
  drive(sim, () => pedals(-1), () => speed(sim) < 0.3 || sim.body.at[0] > -10);
  expect(sim.body.world).toBe(low);
  drive(sim, () => pedals(-1), () => sim.body.world === plaza);
  expect(sim.car!.world).toBe(plaza);
});

it('with less weight it hops higher and flies over the gap between the islands', () => {
  const highest = (world: World, at: Vec): number => {
    const sim = seated(world, at, 0);
    let high = 0;
    sim.step(pedals(0, 0, true));
    for (let t = 0; t < 4; t += DT) {
      sim.step(still);
      high = Math.max(high, sim.body.at[1] - at[1]);
    }
    expect(sim.body.at[1]).toBeCloseTo(at[1], 3);
    return high;
  };
  expect(highest(plaza, [0, 0, 8])).toBeCloseTo(0.46, 1);
  expect(highest(low, [-10, 0, 0])).toBeCloseTo(2.75, 1);
  const sim = seated(low, [-12, 0, 0], -Math.PI / 2);
  drive(sim, () => pedals(1, 0, sim.body.at[0] > -7.5 && sim.body.at[0] < -7), () => sim.body.at[0] > 4, () => {}, 12);
  expect(sim.body.at[1]).toBeGreaterThan(-0.5);
});

it('on the neon road it is faster than feet, never comes to an end, and a fall leads back', () => {
  const sim = seated(neon, [4, 0, 0], -Math.PI / 2);
  let fastest = 0;
  let falls = 0;
  let was = false;
  let gone = 0;
  let x = 4;
  for (let t = 0; t < 58; t += DT) {
    const { at } = sim.body;
    // Over the gaps: it hops where the road ends.
    const ends = !sim.solidsOf(neon).some((b) => !b.bare && b.max[1] <= at[1] + 0.31 && b.max[1] > at[1] - 1 && at[0] + 6 > b.min[0] && at[0] + 6 < b.max[0] && Math.abs((b.min[2] + b.max[2]) / 2) < 4);
    sim.step(pedals(1, 0, ends));
    fastest = Math.max(fastest, speed(sim));
    if (sim.rewinding && !was) falls++;
    was = sim.rewinding;
    const by = sim.body.at[0] - x;
    gone += by < -700 ? by + neon.forever!.length : by;
    x = sim.body.at[0];
    expect(Math.abs(sim.body.at[2])).toBeLessThan(4);
  }
  expect(fastest).toBeGreaterThan(46);
  expect(gone).toBeGreaterThan(neon.forever!.length);
  expect(falls).toBeLessThan(3);

  const off = seated(neon, [350, 0.5, 0], -Math.PI / 2);
  drive(off, () => pedals(1), () => off.rewinding);
  drive(off, () => still, () => !off.rewinding);
  expect(off.body.at[1]).toBeGreaterThan(-0.2);
  expect(off.car!.tilt).toBeCloseTo(0, 1);
}, 30000);

it('rails, walls and frames turn it along, and it never gets into anything', () => {
  for (const angle of [0.2, 0.6, 1.2, 1.57]) {
    const sim = seated(neon, [20, 0, 0], -Math.PI / 2 + angle);
    let most = 0;
    for (let t = 0; t < 4; t += DT) {
      sim.step(pedals(1));
      most = Math.max(most, deepest(sim));
    }
    expect(most).toBeLessThan(0.12);
    expect(Math.abs(sim.body.at[2])).toBeLessThan(4);
  }
  // Against a post, right in the middle.
  const sim = seated(plaza, [leftDoorway.at[0] + OPENING.width / 2 + 0.08, 0, 5], 0);
  let most = 0;
  for (let t = 0; t < 4; t += DT) {
    sim.step(pedals(1, 1e-9));
    most = Math.max(most, deepest(sim));
  }
  expect(most).toBeLessThan(0.12);
});

it.each(doorways)('a hop on the way through a door or over something low throws nobody about (%#)', (from, doorway) => {
  for (const at of [0.8, 1.2, 1.6, 2, 2.5, 3, 3.5]) {
    for (const back of [false, true]) {
      const sim = seated(from, placedAt(doorway, [0.05, 0, back ? 3.5 : 5]), doorway.yaw + (back ? Math.PI : 0));
      let eye = sim.eye(1);
      let hopped = 0;
      for (let t = 0; t < 7; t += DT) {
        const near = sim.body.world === from ? seenFrom(doorway, sim.body.at)[2] : -1;
        hopped ||= near < at ? t || DT : 0;
        const { velocity } = sim.body;
        sim.step(pedals(back ? -1 : 1, 0, hopped > 0 && t < hopped + 0.1));
        const next = sim.eye(1);
        const same = eye.world === next.world ? eye : carry(sim.waysOut(eye.world).find((w) => w.world === next.world)!, eye);
        // As fast as it goes, and a little for being pushed.
        if (!sim.rewinding) expect(far(same.at, next.at) - Math.hypot(...velocity) * DT).toBeLessThan(0.1);
        eye = next;
      }
    }
  }
});

it('wherever it comes down, it is never thrown to the side', () => {
  let seed = 7;
  const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const [world, at] of [[neon, [20, 0, 0]], [plaza, [0, 0, 10]], [home, [58, 12, 41]], [low, [-11, 0, 0]]] as const) {
    for (let run = 0; run < 12; run++) {
      const sim = seated(world, at, random() * 6.3);
      let keys = pedals(1);
      let was = sim.body.at;
      let most = 0;
      for (let i = 0; i < 1200; i++) {
        if (i % 60 === 0) keys = pedals(random() < 0.8 ? 1 : -1, Math.round(random() * 2 - 1), random() < 0.4);
        const { world: before, velocity } = sim.body;
        sim.step(keys);
        const { at: is, world: after } = sim.body;
        // What it was moved by beyond its own speed.
        if (before === after && !sim.rewinding && Math.abs(is[0] - was[0]) < 100) most = Math.max(most, Math.hypot(is[0] - was[0], is[2] - was[2]) - Math.hypot(velocity[0], velocity[2]) * DT);
        was = is;
      }
      expect(most, `${world.name} ${run}`).toBeLessThan(0.15);
    }
  }
});

it('against a rail you get out on the side where the road is, and never over a railing', () => {
  for (const side of [-1, 1]) {
    for (const yaw of [Math.PI / 2, -Math.PI / 2]) {
      const sim = seated(neon, [20, 0, side * 3.25], yaw);
      sim.step(pressed);
      expect(sim.car!.driver).toBe(null);
      expect(Math.abs(sim.body.at[2])).toBeLessThan(3);
    }
  }
  for (const x of [50, 51.5, 53]) {
    for (const [z, yaw] of [[35.17, 0], [35.17, -Math.PI / 2], [44.8, Math.PI / 2]] as const) {
      const sim = seated(home, [x, 12, z], yaw);
      for (let i = 0; i < 20; i++) sim.step(still);
      sim.step(pressed);
      for (let i = 0; i < 60; i++) sim.step(still);
      if (!sim.car!.driver) expect(sim.body.at[1]).toBeCloseTo(12, 2);
    }
  }
});

it('it comes to rest on something and not beside it in the air, and stays inside of the railing', () => {
  let seed = 5;
  const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
  /** How far whatever carries it is under it, at most: a wheel on the ground, or its belly on an edge. */
  const over = (sim: Sim): number => {
    const car = sim.car!;
    const heights = [-0.85, -0.7, -0.35, 0, 0.35, 0.7, 0.85].map((o) => {
      const { world, at } = car.part(o);
      const y = at[1] + (car.heights[0] - car.heights[1]) * (o / 1.7);
      return Math.min(...sim.solidsOf(world).filter((b) => b.max[1] < y + 0.32 && (overlap(b, at[0], at[2], 0.31)?.depth ?? 0) > 0).map((b) => y - b.max[1]));
    });
    return Math.min(...heights);
  };
  for (const [world, at] of [[plaza, [10.6, 0, 6.6]], [plaza, [9.2, 0, 11]], [home, [51, 12, 39]], [home, [52.5, 12, 41.25]], [low, [-9, 0, 1]], [neon, [20, 0, 2.5]]] as const) {
    for (let run = 0; run < 14; run++) {
      const sim = seated(world, at, random() * 6.3);
      let keys = pedals(1);
      // Until it stands, which takes a while with less weight.
      for (let i = 0; i < 1100 || (!sim.body.on && i < 3000); i++) {
        if (i % 60 === 0) keys = i < 700 ? pedals(random() < 0.8 ? 1 : -1, Math.round(random() * 2 - 1), random() < 0.6) : still;
        sim.step(keys);
        if (world === home && sim.body.world === home) expect(sim.body.at[0]).toBeGreaterThan(48);
      }
      if (sim.rewinding) continue;
      expect(sim.body.on, `${world.name} ${run} ${sim.body.at}`).not.toBe(null);
      expect(over(sim), `${world.name} ${run} ${sim.body.at}`).toBeLessThan(0.01);
    }
  }
});

it('gets out of the narrowest place on the plaza', () => {
  const sim = seated(plaza, [14.55, 0, 1], -Math.PI / 2);
  let t = 0;
  // To and fro with the wheels turned, as anybody would.
  for (; Math.hypot(sim.body.at[0] - 14.55, sim.body.at[2] - 1) < 3 && t < 20; t += DT) sim.step(Math.floor(t / 1.2) % 2 ? pedals(-1, -1) : pedals(1, 1));
  expect(t).toBeLessThan(20);
});

it('gets out of a pool that it fell into', () => {
  const sim = seated(plaza, [2.5, 0, 8], -Math.PI / 2);
  drive(sim, () => pedals(1), () => sim.body.at[0] > 7);
  expect(sim.body.at[1]).toBeLessThan(-0.2);
  drive(sim, () => pedals(-1), () => sim.body.at[0] < 3);
  expect(sim.body.at[1]).toBeCloseTo(0, 3);
});

it('left behind in another world, it is back at your place as soon as you no longer see it', () => {
  const sim = seated(low, [-10, 0, 1.5], Math.PI / 2);
  sim.step(pressed);
  expect(sim.car!.driver).toBe(null);
  const walk = (goal: Vec, done: () => boolean): void => {
    for (let t = 0; !done(); t += DT) {
      if (t > 20) throw new Error(`still at ${sim.body.at}`);
      const { at, yaw } = sim.body;
      sim.step({ ...pedals(1), look: { left: round(Math.atan2(at[0] - goal[0], at[2] - goal[2]) - yaw), up: 0 } });
    }
  };
  walk([-12, 0, 0], () => sim.body.at[0] < -11.8);
  expect(sim.car!.world).toBe(low);
  walk([-15, 0, 0], () => sim.body.world === plaza);
  // Also when you look away: from behind you it could still be seen.
  walk([-4, 0, 1.5], () => sim.body.at[2] > 1);
  expect(sim.car!.world).toBe(low);
  walk([-11, 0, 4], () => sim.body.at[0] < -9);
  expect(sim.car!.world).toBe(home);
  expect(sim.car!.at).toEqual(home.parking!.at);

  // Straight from the neon road into your room, and it doesn't come before your eyes.
  const next = seated(neon, [6, 0, 0], -Math.PI / 2);
  next.step(pressed);
  const go = (goal: Vec, done: () => boolean): void => {
    for (let t = 0; !done(); t += DT) {
      if (t > 20) throw new Error(`still at ${next.body.at}`);
      const { at, yaw } = next.body;
      next.step({ ...pedals(1), look: { left: round(Math.atan2(at[0] - goal[0], at[2] - goal[2]) - yaw), up: 0 } });
    }
  };
  go([3, 0, -0.6], () => next.body.world === neon);
  go([1.5, 0, 0.3], () => Math.abs(next.body.at[2]) < 0.35 && next.body.at[0] < 3.2);
  go([-1, 0, 0], () => next.body.world === plaza);
  go([5.5, 0, 2.2], () => next.body.at[0] > 5);
  go([8.2, 0, 1.5], () => next.body.at[0] > 7.8);
  expect(next.car!.world).toBe(home);
  go([8.2, 0, -1], () => next.body.world === home);

  // On the plaza it stays, and so does it at home.
  const left = seated(plaza, [0, 0, 10], 0);
  left.step(pressed);
  left.body.world = low;
  left.body.at = [-12, 0, 0];
  for (let i = 0; i < 5; i++) left.step(still);
  expect(left.car!.world).toBe(plaza);
});

it('nobody is shut in: whoever leaves it in a doorway gets out before it or behind it, and gets in again from either side', () => {
  for (const z of [0.3, 0.05]) {
    const sim = seated(plaza, placedAt(rightDoorway, [0, 0, z]), 0);
    sim.step(pressed);
    expect(sim.car!.driver).toBe(null);
    for (let t = 0; t < 0.6; t += DT) sim.step(still);
    expect(sim.body.on).not.toBe(null);
    // From the other side.
    sim.body.world = neon;
    sim.body.at = [2.2, 0, 0];
    sim.turn({ left: Math.PI / 2 - sim.body.yaw, up: -0.4 - sim.body.pitch });
    sim.step(still);
    expect(sim.boards(sim.you)).toBe(true);
    let eye = sim.eye(1);
    for (let i = 0; i < 80; i++) {
      sim.step(i ? still : pressed);
      const next = sim.eye(1);
      const same = eye.world === next.world ? eye : carry(sim.waysOut(eye.world).find((w) => w.world === next.world)!, eye);
      expect(far(same.at, next.at)).toBeLessThan(0.08);
      expect(Math.abs(round(same.yaw - next.yaw))).toBeLessThan(0.01);
      eye = next;
    }
    expect(sim.body.world).toBe(plaza);
    // And out again at once, when the eyes are still on the other side.
    const quick = seated(plaza, placedAt(rightDoorway, [0, 0, z]), 0);
    quick.step(pressed);
    Object.assign(quick.body, { world: neon, at: [2.2, 0, 0] });
    quick.turn({ left: Math.PI / 2 - quick.body.yaw, up: -0.4 - quick.body.pitch });
    for (let t = 0; t < 0.6; t += DT) quick.step(still);
    eye = quick.eye(1);
    for (let i = 0; i < 90; i++) {
      quick.step(i === 0 || i === 6 ? pressed : still);
      const next = quick.eye(1);
      const same = eye.world === next.world ? eye : carry(quick.waysOut(eye.world).find((w) => w.world === next.world)!, eye);
      expect(far(same.at, next.at)).toBeLessThan(0.12);
      eye = next;
    }
  }
});

it('people are pushed aside, and nobody ends up inside of a wall', () => {
  const sim = new Sim(worlds, doors, { world: plaza, at: [0, 0, 16], yaw: 0, pitch: 0 }, [{ world: plaza, at: [0.05, 0, 8], yaw: 0, pitch: 0 }]);
  sim.car!.set(0, [0, 0]);
  sim.car!.driver = sim.you;
  sim.you.car = sim.car;
  const other = sim.others[0]!.body;
  for (let t = 0; t < 3; t += DT) {
    sim.step(pedals(1), still);
    expect(far(other.at, sim.body.at)).toBeGreaterThan(CAR.radius + BODY.radius - 0.15);
  }
  expect(Math.abs(other.at[0])).toBeGreaterThan(0.3);
  // Against the parapet at the edge of the plaza, and in a corner of your room.
  for (const [world, to, yaw] of [[plaza, [0, 0, 21], Math.PI], [home, [55, 12, 35], -0.6]] as const) {
    const back = turn([0, 0, 4], yaw);
    const squeezes = new Sim(worlds, doors, { world, at: [to[0] + back[0], to[1], to[2] + back[2]], yaw, pitch: 0 }, [{ world, at: to, yaw: 0, pitch: 0 }]);
    squeezes.car!.set(yaw, [to[1], to[1]]);
    squeezes.car!.driver = squeezes.you;
    squeezes.you.car = squeezes.car;
    for (let t = 0; t < 4; t += DT) {
      squeezes.step(pedals(1), still);
      const { at } = squeezes.others[0]!.body;
      expect(squeezes.solidsOf(world).every((b) => b.max[1] < at[1] + 0.01 || b.min[1] > at[1] + 1.7 || (overlap(b, at[0], at[2], BODY.radius)?.depth ?? 0) < 0.06)).toBe(true);
      expect(squeezes.others[0]!.rewinding).toBe(false);
    }
  }
});
