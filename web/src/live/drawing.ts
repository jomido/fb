/**
 * The live state to the down the field draws: the latest down's strip from the
 * choreographer, made once per down (the field and the live state both ask), where it is
 * snapped, and which way it goes. None while there is no down, the record cannot tell it,
 * or the choreographer does not draw it yet. `whistleOf` is the strip's whistle, so the
 * live state can hold a play's text and score till the field gets there.
 */

import type { Drawing } from '../ecs/systems/field';
import type { Down } from '../plays/down';
import type { ActionStrip } from '../plays/strip';
import { seedOf } from '../plays/choreograph';
import { type DownOut, type LiveState, type WhistleOf, goesLeft } from './state';

export type Drawings = {
  readonly drawingOf: (s: LiveState) => Drawing | null;
  readonly whistleOf: WhistleOf;
};

export const createDrawings = (
  choreograph: (down: Down, seed: number) => ActionStrip | null,
): Drawings => {
  let kept: { key: string; strip: ActionStrip | null } | null = null;
  const stripOf = (game: string, out: DownOut): ActionStrip | null => {
    const down = out.down;
    if (!down || down.yardline === null) return null;
    const key = `${game}/${out.seq}`;
    if (kept?.key !== key) kept = { key, strip: choreograph(down, seedOf(game, down)) };
    return kept.strip;
  };
  return {
    whistleOf: (game, out) => stripOf(game, out)?.whistle ?? null,
    drawingOf: (s) => {
      const now = s.down;
      const strip = now ? stripOf(s.game ?? '', now.out) : null;
      if (!now || !strip) return null;
      const down = now.out.down!;
      return {
        seq: now.out.seq,
        strip,
        spot: { yardline: down.yardline!, hash: down.hash ?? 0 },
        offense: now.out.offense,
        left: goesLeft(now.out),
      };
    },
  };
};
