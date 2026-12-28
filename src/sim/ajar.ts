import type { Door, Pose } from './door';
import { home, homeDoorway } from './home';
import { low, lowDoorway } from './low';
import { neon, neonDoorway } from './neon';
import { homewardDoorway, leftDoorway, plaza, rightDoorway } from './plaza';
import { Sim } from './sim';

export const worlds = [plaza, low, neon, home];
export const doors: Door[] = [
  { outer: leftDoorway, inner: lowDoorway },
  { outer: rightDoorway, inner: neonDoorway },
  { outer: homewardDoorway, inner: homeDoorway },
];

/** Everything there is, with you on the plaza, a few steps before the doors, and whoever else is there. */
export const ajar = (...others: readonly Pose[]): Sim => new Sim(worlds, doors, { world: plaza, at: [1.8, 0, 8.4], yaw: 0.12, pitch: 0.05 }, others);
