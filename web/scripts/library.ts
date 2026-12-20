/**
 * THE LAB'S LIBRARY, served by the dev server only (`apply: 'serve'`): the files
 * `fb library` writes outside the repo (server/src/fb/nfl/library.py), at /library/:
 * index.json (wire LibraryIndex), scores.json (wire LibraryScores) and games/REF.json
 * (wire GameRecord). Nothing else in the folder can be asked for. FB_LIBRARY moves it, as
 * it does for `fb library`.
 *
 * One file is the lab's own, not `fb library`'s: notable.json (notable.ts), the games the
 * Scores page marks. It reads as empty until the first is marked, and a PUT of a whole
 * list that parses replaces it; `fb library` leaves it be.
 */

import { createReadStream, existsSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Plugin } from 'vite-plus';
import { EMPTY, NOTABLE_FILE, NOTABLE_MAX_BYTES, type Notable, notableOf } from './notable';

export const LIBRARY_URL = '/library/';

/** Where `fb library` writes, by the same rule as server/src/fb/config.py. */
export const libraryRoot = (env: NodeJS.ProcessEnv = process.env): string =>
  env.FB_LIBRARY ?? join(homedir(), '.local', 'share', 'fb', 'library');

/** The file a /library/ path names, relative to the library, or null for anything else. */
export const libraryFile = (path: string): string | null => {
  if (path === 'index.json' || path === 'scores.json' || path === NOTABLE_FILE) return path;
  return /^games\/[0-9a-f]{1,16}\.json$/.test(path) ? path : null;
};

/** A PUT's body as the notable list, or why not. */
export const notableBody = (text: string): Notable | string => {
  if (text.length > NOTABLE_MAX_BYTES) return 'too big';
  try {
    return notableOf(JSON.parse(text)) ?? 'not a notable list';
  } catch {
    return 'not JSON';
  }
};

export const libraryPlugin = (root: string = libraryRoot()): Plugin => ({
  name: 'fb-library',
  apply: 'serve',
  configureServer: (server) => {
    server.middlewares.use(LIBRARY_URL, (req, res, next) => {
      const path = libraryFile((req.url ?? '').replace(/^\//, '').split('?')[0] ?? '');
      if (path === null) return next();
      const file = join(root, path);
      if (path === NOTABLE_FILE && req.method === 'PUT') {
        let text = '';
        req.setEncoding('utf8');
        req.on('data', (chunk: string) => {
          text += chunk;
          if (text.length > NOTABLE_MAX_BYTES) req.destroy();
        });
        req.on('end', () => {
          const list = notableBody(text);
          if (typeof list === 'string') {
            res.statusCode = 400;
            res.end(list);
            return;
          }
          const temp = `${file}.tmp`;
          writeFileSync(temp, `${JSON.stringify(list, null, 2)}\n`);
          renameSync(temp, file);
          res.statusCode = 204;
          res.end();
        });
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.statusCode = 405;
        res.end();
        return;
      }
      if (path === NOTABLE_FILE && !existsSync(file)) {
        res.setHeader('content-type', 'application/json');
        res.setHeader('cache-control', 'no-cache');
        res.end(JSON.stringify(EMPTY));
        return;
      }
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
