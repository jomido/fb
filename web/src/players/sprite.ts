/**
 * A player's sprite for one moment: state and frame, facing, build, kit and
 * handedness to lit pixels (light.ts). The pose is rasterised facing E and NE,
 * flipped for a left-hander, turned to the facing, then lit. Pure; callers
 * cache (`createSpriteCache`).
 */

import { type Facing, flipSides, orient, rasterise } from './body';
import type { Kit } from './kit';
import { type Lit, type Toned, paintTones, toneMask } from './light';
import { BUILDS, type BuildName, STATES, type StateName, figure, shadowOffset } from './poses';

export type Hand = 'right' | 'left';

export type SpriteKey = {
  readonly state: StateName;
  readonly frame: number;
  readonly facing: Facing;
  readonly build: BuildName;
  /** Which arm carries, throws and reaches. */
  readonly hand: Hand;
};

export const frameCount = (state: StateName, build: BuildName): number =>
  STATES[state].frames(BUILDS[build]).length;

/** The team-free drawing: tones for one moment. */
export const playerTones = (key: SpriteKey): Toned => {
  const frames = STATES[key.state].frames(BUILDS[key.build]);
  const { figure: g } = frames[key.frame % frames.length]!;
  const { shapes, height, air } = figure(BUILDS[key.build], g);
  const masks = [false, true].map((diagonal) => {
    const mask = rasterise(shapes, diagonal);
    return key.hand === 'left' ? flipSides(mask, diagonal) : mask;
  });
  return toneMask(orient(masks[0]!, masks[1]!, key.facing), shadowOffset(height, air));
};

export const playerSprite = (key: SpriteKey, kit: Kit): Lit => paintTones(playerTones(key), kit);

/** Memoises tones per moment and sprites per kit name: the lab and the game draw the same few hundred over and over. */
export const createSpriteCache = (): {
  get: (key: SpriteKey, kitName: string, kit: Kit) => Lit;
} => {
  const toned = new Map<string, Toned>();
  const lit = new Map<string, Lit>();
  return {
    get: (key, kitName, kit) => {
      const id = `${key.state}|${key.frame}|${key.facing}|${key.build}|${key.hand}`;
      const full = `${kitName}|${id}`;
      let sprite = lit.get(full);
      if (!sprite) {
        let t = toned.get(id);
        if (!t) {
          t = playerTones(key);
          toned.set(id, t);
        }
        sprite = paintTones(t, kit);
        lit.set(full, sprite);
      }
      return sprite;
    },
  };
};
