/**
 * Lets Node run the client's TypeScript from a script: its modules import each other
 * without extensions, as the bundler allows. Import this first, then the client's
 * modules dynamically (static imports resolve before any hook is in place).
 */

import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve: (spec, context, next) => {
    const relative = spec.startsWith('.') && context.parentURL;
    if (relative && !/\.(ts|js|mjs|json)$/.test(spec))
      for (const ending of ['.ts', '/index.ts']) {
        const url = new URL(spec + ending, context.parentURL);
        if (existsSync(fileURLToPath(url))) return next(url.href, context);
      }
    return next(spec, context);
  },
});
