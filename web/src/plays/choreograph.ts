/**
 * THE CHOREOGRAPHER: a `Down` (down.ts, the record and its true fills) to an ActionStrip
 * (strip.ts), on the client, pure and seeded: the same down and seed make the same strip
 * for every watcher. What it is and how it works: docs/choreographer.md.
 *
 * It gives null for a down it does not draw yet; the field then draws nothing for it.
 * Today that is every down.
 */

import type { ActionStrip } from './strip';
import type { Down } from './down';

/** A down's seed: its game's ref and its id, so the same down in two games differs. */
export const seedOf = (game: string, down: Down): number => {
  let h = 2166136261;
  for (const c of `${game}/${down.id}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
};

/** The down's strip, or null when it is not drawn yet. */
export const choreograph = (_down: Down, _seed: number): ActionStrip | null => null;
