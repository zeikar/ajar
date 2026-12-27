import type { Intent, Senses } from '../sim/someone';

/** Whoever moves a body. It is asked once before every step. */
export interface Mind {
  think(senses: Senses): Intent;
}
