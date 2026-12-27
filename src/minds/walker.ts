import { placedAt } from '../sim/door';
import type { Intent, Senses } from '../sim/someone';
import { DT } from '../sim/someone';
import type { Doorway, Vec } from '../sim/world';
import type { Mind } from './mind';

/** Radians per second. */
const TURN = 3;

/** Goes through every door it finds and back, for ever: out into the world a few steps, round, and in at the next door. */
export class Walker implements Mind {
  private world: readonly Doorway[] | null = null;
  /** For each world, which of its doors comes next. */
  private readonly turns = new Map<readonly Doorway[], number>();
  private door!: Doorway;
  private goingIn = false;

  think({ at, yaw, doorways }: Senses): Intent {
    if (doorways !== this.world) {
      this.world = doorways;
      const n = this.turns.get(doorways) ?? 0;
      this.turns.set(doorways, n + 1);
      this.door = doorways[n % doorways.length]!;
      this.goingIn = false;
    }
    const before = placedAt(this.door, [0, 0, 3]);
    if (!this.goingIn && Math.hypot(before[0] - at[0], before[2] - at[2]) < 0.4) this.goingIn = true;
    return walkTo(this.goingIn ? placedAt(this.door, [0, 0, -1]) : before, at, yaw);
  }
}

/** Turns towards a place, and walks once it is roughly ahead. */
export function walkTo(goal: Vec, at: Vec, yaw: number): Intent {
  const off = Math.atan2(at[0] - goal[0], at[2] - goal[2]) - yaw;
  const left = Math.atan2(Math.sin(off), Math.cos(off));
  const most = TURN * DT;
  return {
    walk: { right: 0, ahead: Math.abs(left) < 0.3 ? 1 : 0 },
    look: { left: Math.min(most, Math.max(-most, left)), up: 0 },
    jump: false,
    wave: false,
  };
}
