import type { Door } from './door';
import { low, lowDoorway } from './low';
import { plaza, plazaDoorway } from './plaza';
import { Sim } from './sim';

export const worlds = [plaza, low];
export const doors: Door[] = [{ outer: plazaDoorway, inner: lowDoorway }];

/** Everything there is, with you on the plaza, a few steps before the door. */
export const ajar = (): Sim => new Sim(worlds, doors, { world: plaza, at: [1.6, 0, 7.6], yaw: 0.17, pitch: 0.05 });
