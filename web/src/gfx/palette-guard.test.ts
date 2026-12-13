/**
 * Guard: no colour literal outside the palette module. Draw with `ramp(...)`
 * or RAMPS. A non-drawn colour (a mask's fill) may carry `palette-exempt`
 * on its line, with a reason.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect, it } from 'vite-plus/test';

const SRC = new URL('..', import.meta.url).pathname;
const SKIP = [/\.test\.ts$/, /^gfx\/palette\.ts$/, /^net\/schema\.ts$/, /^gfx\/fonts\/m.*\.ts$/];
const COLOR = /0x[0-9a-f]{6}\b|#[0-9a-f]{6}\b/i;

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? files(join(dir, d.name)) : d.name.endsWith('.ts') ? [join(dir, d.name)] : [],
  );

it('colours come only from gfx/palette.ts', () => {
  const found: string[] = [];
  for (const file of files(SRC)) {
    const rel = relative(SRC, file);
    if (SKIP.some((re) => re.test(rel))) continue;
    readFileSync(file, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (COLOR.test(line) && !line.includes('palette-exempt'))
          found.push(`src/${rel}:${i + 1}: ${line.trim()}`);
      });
  }
  expect(found, 'use ramp(...) from gfx/palette.ts').toEqual([]);
});
