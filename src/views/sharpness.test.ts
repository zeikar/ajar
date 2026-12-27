import { expect, it } from 'vitest';
import { Sharpness } from './sharpness';

/** So many seconds on a machine that takes `work` for a picture at full sharpness, of which `fixed` whatever the sharpness. */
function run(s: Sharpness, seconds: number, work: number, fixed = 0, refresh = 0): number {
  let took = 0;
  for (let t = 0; t < seconds; t += took) {
    took = fixed + (work - fixed) * s.share ** 2;
    if (refresh) took = Math.ceil(took / refresh - 1e-9) * refresh;
    s.tell(took);
  }
  return took;
}

it('a fast machine keeps every pixel, also after a pause', () => {
  const s = new Sharpness();
  run(s, 5, 1 / 60);
  s.tell(40);
  run(s, 5, 1 / 60);
  expect(s.share).toBe(1);
});

it('a slow machine gives up pixels until it keeps up, whatever it looks at', () => {
  for (const refresh of [0, 1 / 60]) {
    for (const work of [0.03, 0.045, 0.055]) {
      const s = new Sharpness();
      run(s, 2.5, work, 0.002, refresh);
      expect(run(s, 20, work * 1.5, 0.002, refresh), `${work} ${refresh}`).toBeLessThan(1 / 45);
    }
  }
});

it('where fewer pixels change nothing, they all come back, and go again only if it gets worse', () => {
  const s = new Sharpness();
  run(s, 20, 1 / 30, 1 / 30);
  expect(s.share).toBe(1);
  run(s, 20, 0.08);
  expect(s.share).toBeLessThan(1);
});
