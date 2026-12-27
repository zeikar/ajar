import type { Door } from './door';
import { hall, hallDoorway } from './hall';
import { low, lowDoorway } from './low';
import { Sim } from './sim';

export const worlds = [hall, low];
export const doors: Door[] = [{ outer: hallDoorway, inner: lowDoorway }];

/** Everything there is, with you in the hall, a few steps before the door. */
export const ajar = (): Sim => new Sim(worlds, doors, { world: hall, at: [1.2, 0, 1.6], yaw: 0.18, pitch: 0 });
