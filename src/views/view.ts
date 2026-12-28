import type { Sim } from '../sim/sim';
import type { Posture } from './figure';
import type { Gait } from './gait';

/** Shows what the simulation says and never changes it. `between` is how far time is from the step before (0) to the last one (1), `gait` is yours, and `postures` are those of `Sim.everybody`. */
export interface View {
  show(sim: Sim, between: number, gait: Gait, postures: readonly Posture[]): void;
}
