/**
 * THE LAB'S LIBRARY, served by the dev server only (`apply: 'serve'`): the files
 * `fb library` writes outside the repo (server/src/fb/nfl/library.py), at /library/:
 * index.json (wire LibraryIndex), scores.json (wire LibraryScores) and games/REF.json
 * (wire GameRecord). Nothing else in
 * the folder can be asked for. FB_LIBRARY moves it, as it does for `fb library`.
 */

import { createReadStream, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Plugin } from 'vite-plus';

export const LIBRARY_URL = '/library/';

/** Where `fb library` writes, by the same rule as server/src/fb/config.py. */
export const libraryRoot = (env: NodeJS.ProcessEnv = process.env): string =>
  env.FB_LIBRARY ?? join(homedir(), '.local', 'share', 'fb', 'library');

/** The file a /library/ path names, relative to the library, or null for anything else. */
export const libraryFile = (path: string): string | null => {
  if (path === 'index.json' || path === 'scores.json') return path;
  return /^games\/[0-9a-f]{1,16}\.json$/.test(path) ? path : null;
};

export const libraryPlugin = (root: string = libraryRoot()): Plugin => ({
  name: 'fb-library',
  apply: 'serve',
  configureServer: (server) => {
    server.middlewares.use(LIBRARY_URL, (req, res, next) => {
      const path = libraryFile((req.url ?? '').replace(/^\//, '').split('?')[0] ?? '');
      if (path === null) return next();
      const file = join(root, path);
      if (!existsSync(file)) {
        res.statusCode = 404;
        res.end(`${path} is not in the library (${root}): run fb library`);
        return;
      }
      res.setHeader('content-type', 'application/json');
      res.setHeader('cache-control', 'no-cache');
      createReadStream(file).pipe(res);
    });
  },
});
