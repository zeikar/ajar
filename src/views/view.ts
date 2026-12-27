import type { Sim } from '../sim/sim';

/** Shows what the simulation says and never changes it. `between` is how far time is from the step before (0) to the last one (1). */
export interface View {
  show(sim: Sim, between: number): void;
}
