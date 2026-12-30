import { expect, it } from 'vitest';
import { home } from '../sim/home';
import { furniture } from './furniture';

it('everything at home looks to be where one bumps into it, but for leaves', () => {
  for (const thing of home.yours!.catalogue) {
    const parts = furniture(thing);
    // Leaves reach out over the edge, and sway aside.
    const off = parts.some((p) => p.look === 'leaf') ? 0.25 : 0.1;
    const shapes = parts.map(({ shape }) => (shape.computeBoundingBox(), shape.boundingBox!));
    for (const [i, axis] of (['x', 'y', 'z'] as const).entries()) {
      const least = Math.min(...shapes.map((b) => b.min[axis])) - Math.min(...thing.parts.map((b) => b.min[i]!));
      const most = Math.max(...shapes.map((b) => b.max[axis])) - Math.max(...thing.parts.map((b) => b.max[i]!));
      expect(Math.max(Math.abs(least), Math.abs(most)), `${thing.kind} ${axis}`).toBeLessThan(off);
    }
  }
});
