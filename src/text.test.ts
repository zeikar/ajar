import { expect, it } from 'vitest';
import { home } from './sim/home';
import { text } from './text';

it('everything that can be picked up has a word for it', () => {
  for (const { name } of home.things!) expect(text.things[name], name).toBeTruthy();
});
