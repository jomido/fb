/**
 * The live state to the down the field draws: the latest down's strip from the
 * choreographer, made once per down (the field asks every step), where it is snapped,
 * and which way it goes. None while there is no down, the record cannot tell it, or the
 * choreographer does not draw it yet.
 */

import type { Drawing } from '../ecs/systems/field';
import type { Down } from '../plays/down';
import type { ActionStrip } from '../plays/strip';
import { seedOf } from '../plays/choreograph';
import { type LiveState, goesLeft } from './state';

export const createDrawingOf = (
  choreograph: (down: Down, seed: number) => ActionStrip | null,
): ((s: LiveState) => Drawing | null) => {
  let kept: { key: string; strip: ActionStrip | null } | null = null;
  return (s) => {
    const now = s.down;
    const down = now?.out.down;
    if (!now || !down || down.yardline === null) return null;
    const game = s.game ?? '';
    const key = `${game}/${now.out.seq}`;
    if (kept?.key !== key) kept = { key, strip: choreograph(down, seedOf(game, down)) };
    if (!kept.strip) return null;
    return {
      seq: now.out.seq,
      strip: kept.strip,
      spot: { yardline: down.yardline, hash: down.hash ?? 0 },
      offense: now.out.offense,
      left: goesLeft(now.out),
    };
  };
};
