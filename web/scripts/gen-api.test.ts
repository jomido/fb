import { readFile } from 'node:fs/promises';
import { expect, it } from 'vite-plus/test';
import { OUT, generate } from './gen-api';

it('src/net/schema.ts is current with server/openapi.json (else: `vp run gen:api` from the root)', async () => {
  expect(await readFile(OUT, 'utf8')).toBe(await generate());
});
