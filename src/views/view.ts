import type { Sim } from '../sim/sim';
import type { Bearings } from './car';
import type { Posture } from './figure';
import type { Gait } from './gait';

/** Shows what the simulation says and never changes it. `between` is how far time is from the step before (0) to the last one (1), `gait` is yours, `postures` are those of `Sim.everybody`, and `car` is how that holds itself. */
export interface View {
  show(sim: Sim, between: number, gait: Gait, postures: readonly Posture[], car: Bearings): void;
}
