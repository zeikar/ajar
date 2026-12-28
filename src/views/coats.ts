import type { Vec } from '../sim/world';

/** What somebody wears, as far as people differ in it. */
export interface Dye {
  coat: Vec;
  lining: Vec;
  scarf: Vec;
}

/** Whoever lives on the plaza has this one to themselves, or you would look like them. */
export const RUST: Dye = { coat: [0.52, 0.115, 0.027], lining: [0.012, 0.115, 0.125], scarf: [0.62, 0.49, 0.34] };

/** What there is to choose from. Told apart by how light they are as well, since the neon world leaves little of any colour but red. */
export const COATS: readonly Dye[] = [
  // Night blue and amber.
  { coat: [0.03, 0.09, 0.32], lining: [0.68, 0.27, 0.03], scarf: [0.62, 0.62, 0.58] },
  // Ivory and crimson.
  { coat: [0.66, 0.6, 0.48], lining: [0.4, 0.014, 0.03], scarf: [0.045, 0.045, 0.055] },
  // Moss and mustard.
  { coat: [0.05, 0.13, 0.035], lining: [0.52, 0.3, 0.02], scarf: [0.55, 0.48, 0.32] },
  // Plum and rose.
  { coat: [0.13, 0.018, 0.11], lining: [0.75, 0.24, 0.3], scarf: [0.6, 0.46, 0.5] },
  // Black and turquoise.
  { coat: [0.012, 0.013, 0.017], lining: [0.01, 0.42, 0.42], scarf: [0.02, 0.24, 0.25] },
  // Sun yellow and slate.
  { coat: [0.72, 0.38, 0.02], lining: [0.05, 0.075, 0.12], scarf: [0.09, 0.12, 0.17] },
];
