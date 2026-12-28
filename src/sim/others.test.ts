import { expect, it } from 'vitest';
import { Walker } from '../minds/walker';
import { doors, worlds } from './ajar';
import type { Pose } from './door';
import { LEAF, OPENING, placedAt } from './door';
import { low, lowDoorway } from './low';
import { leftDoorway, plaza } from './plaza';
import { Sim } from './sim';
import type { Intent } from './someone';
import { BODY, DT } from './someone';
import type { Vec, World } from './world';

const still: Intent = { walk: { right: 0, ahead: 0 }, look: { left: 0, up: 0 }, jump: false, wave: false };
const pose = (at: Vec, yaw = 0, world: World = plaza): Pose => ({ world, at, yaw, pitch: 0 });
const sim = (you: Pose, ...others: Pose[]): Sim => new Sim(worlds, doors, you, others);
const seen = (you: Pose, other: Pose): boolean => sim(you, other).senses().others.length === 1;
const apart = ({ body, others: [one] }: Sim): number => Math.hypot(body.at[0] - one!.body.at[0], body.at[2] - one!.body.at[2]);

it('everybody goes by the same rules, whether or not anybody else is there', () => {
  const alone = sim(pose([0, 0, 9]));
  // Not where the way of the one leads into the other.
  const both = sim(pose([14, 0, -11]), pose([0, 0, 9]));
  const [a, b] = [new Walker(), new Walker()];
  const [one] = both.others;
  const worldsSeen = new Set<World>();
  for (let i = 0; i < 40 / DT; i++) {
    alone.step(a.think(alone.senses()));
    both.step(still, b.think(both.senses(one)));
    worldsSeen.add(one!.body.world);
  }
  expect(one!.body).toEqual(alone.body);
  expect(worldsSeen.size).toBe(4);
});

it('two bodies in the same place push each other apart, and neither shuts the other out of a door', () => {
  const together = sim(pose([0, 0, 9]), pose([0.1, 0, 9]));
  for (let i = 0; i < 1 / DT; i++) together.step(still, still);
  expect(apart(together)).toBeGreaterThan(2 * BODY.radius - 0.05);

  const inTheWay = sim(pose(placedAt(leftDoorway, [0, 0, 3])), pose(placedAt(leftDoorway, [0.02, 0, 0.1])));
  let steps = 0;
  while (inTheWay.body.world !== low && steps < 5 / DT) inTheWay.step({ ...still, walk: { right: 0, ahead: 1 } }, still), steps++;
  expect(inTheWay.body.world).toBe(low);

  // One on either side of the sill.
  const over = sim(pose(placedAt(leftDoorway, [0, 0, 0.1])), pose(placedAt(lowDoorway, [0, 0, 0.1]), 0, low));
  for (let i = 0; i < 1 / DT; i++) over.step(still, still);
  expect(over.body.at[2]).toBeGreaterThan(0.28);
  expect(over.others[0]!.body.world).toBe(low);

  // Behind the door it is another place.
  const behind = sim(pose(placedAt(leftDoorway, [0, 0, -1.4])), pose(placedAt(lowDoorway, [0, 0, 1.4]), 0, low));
  behind.step(still, still);
  expect(behind.body.at).toEqual(placedAt(leftDoorway, [0, 0, -1.4]));
  expect(behind.others[0]!.body.at).toEqual(placedAt(lowDoorway, [0, 0, 1.4]));
});

it('somebody is seen in front of the eyes with nothing between, and heard close by', () => {
  expect(seen(pose([0, 0, 9]), pose([0, 0, 2]))).toBe(true);
  expect(seen(pose([0, 0, 9]), pose([0, 0, 17]))).toBe(false);
  expect(seen(pose([0, 0, 9]), pose([0, 0, 11]))).toBe(true);
  // Behind the slab of a door.
  expect(seen(pose([-3, 0, 9]), pose([-3, 0, -5]))).toBe(false);
  expect(seen(pose([0, 0, 9]), pose([-12, 0, 0], 0, low))).toBe(false);
  // At the foot of the cliff.
  expect(seen(pose([-10.6, 0, 4.2], 0, low), pose([-10.6, -9, 5.4], 0, low))).toBe(false);
});

it('you hear what somebody says near you, and only in the same world', () => {
  const hears = (you: Pose, other: Pose): string | null => {
    const both = sim(you, other);
    both.step(still, { ...still, say: 'hello' });
    const { heard } = both;
    both.step(still, still);
    expect(both.heard).toBe(null);
    return heard;
  };
  expect(hears(pose([0, 0, 9]), pose([0, 0, 3]))).toBe('hello');
  expect(hears(pose([0, 0, 15]), pose([0, 0, 3]))).toBe(null);
  // One on either side of the sill.
  expect(hears(pose(placedAt(leftDoorway, [0, 0, 0.5])), pose(placedAt(lowDoorway, [0, 0, 0.5]), 0, low))).toBe(null);
});

it('a door opens for whoever is near it, on either side', () => {
  const [door] = doors;
  const far = pose([0, 0, 18]);
  expect(sim(far, far).leafOf(door!, 1)).toBe(LEAF.ajar);
  expect(sim(far, pose(placedAt(leftDoorway, [0, 0, 1]))).leafOf(door!, 1)).toBe(LEAF.open);
  expect(sim(far, pose(placedAt(lowDoorway, [OPENING.width, 0, 1]), 0, low)).leafOf(door!, 1)).toBe(LEAF.open);
});
