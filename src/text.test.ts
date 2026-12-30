import { expect, it } from 'vitest';
import { groups } from './catalogue';
import { home } from './sim/home';
import { texts } from './text';

const { catalogue, finishes } = home.yours!;

it('everything at home has a word for it in both languages', () => {
  for (const [language, { things, groups: names, finishes: colours }] of Object.entries(texts)) {
    for (const { kind } of catalogue) expect(things[kind], `${kind} ${language}`).toBeTruthy();
    for (const { name } of groups) expect(names[name], `${name} ${language}`).toBeTruthy();
    for (const finish of [...finishes.floor, ...finishes.wall]) expect(colours[finish], `${finish} ${language}`).toBeTruthy();
  }
});

it('everything there is to get is in one group of the catalogue, and none has more than there are number keys', () => {
  expect(groups.flatMap((g) => g.kinds).sort()).toEqual(catalogue.map((t) => t.kind).sort());
  for (const { name, kinds } of groups) expect(kinds.length, name).toBeLessThanOrEqual(9);
});
