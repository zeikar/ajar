import { expect, it } from 'vitest';

// CLAUDE.md: minds → sim ← views.
it('the simulation knows neither who moves in it nor who draws it', () => {
  const files = import.meta.glob<string>(['./sim/*.ts', './minds/*.ts', './views/*.ts', '!./**/*.test.ts'], { query: '?raw', import: 'default', eager: true });
  const allowed: Record<string, RegExp> = { sim: /^\.\//, minds: /^\.\/|^\.\.\/sim\//, views: /^\.\/|^\.\.\/sim\/|^three($|\/addons\/)/ };
  for (const [file, source] of Object.entries(files)) {
    const folder = file.split('/')[1]!;
    const imports = [...source.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]!);
    expect(imports.filter((from) => !allowed[folder]!.test(from)), file).toEqual([]);
    if (folder === 'sim') expect(source, file).not.toMatch(/Math\.random|\bDate\b|performance\.|\bdocument[.[]|\bwindow[.[]/);
  }
});
