import { expect, it } from 'vitest';
import { home } from './sim/home';
import { texts } from './text';

it('everything that can be picked up has a word for it in both languages', () => {
  for (const [language, { things }] of Object.entries(texts)) for (const { name } of home.things!) expect(things[name], `${name} ${language}`).toBeTruthy();
});
