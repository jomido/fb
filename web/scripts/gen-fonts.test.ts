import { readFile } from 'node:fs/promises';
import { expect, it } from 'vite-plus/test';
import { fontFiles, generateFont, outFile } from './gen-fonts';

it('src/gfx/fonts/*.ts are current with the TTFs (else: `vp run gen:fonts` from the root)', async () => {
  const files = await fontFiles();
  expect(files).toEqual(['m5x7.ttf', 'm6x11.ttf']);
  for (const file of files)
    expect(await readFile(outFile(file), 'utf8'), file).toBe(await generateFont(file));
});
