import type { Intent, Senses } from '../sim/someone';

/** Whoever moves a body. It is asked once before every step. */
export interface Mind {
  think(senses: Senses): Intent;
}

/** Seconds that words are said for, which is as long as they take to read. */
export const readingTime = (words: string): number => 1.8 + words.length / 13;
