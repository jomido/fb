/**
 * A player's or an official's sprite for one moment: state and frame,
 * facing, build, kit and handedness to lit pixels (light.ts). The pose is rasterised facing E and NE,
 * flipped for a left-hander, turned to the facing, then lit. Pure; callers
 * cache (`createSpriteCache`).
 */

import { type Facing, flipSides, orient, rasterise } from './body';
import type { Kit } from './kit';
import { type Lit, type Toned, paintTones, toneMask } from './light';
import { OFFICIAL_BUILD, OFFICIAL_STATES, type OfficialStateName } from './officials';
import {
  BUILDS,
  type Build,
  type BuildName,
  type Figure,
  type Outfit,
  STATES,
  type StateName,
  figure,
  shadowOffset,
} from './poses';

export type Hand = 'right' | 'left';

type Moment = {
  readonly frame: number;
  readonly facing: Facing;
  /** Which arm carries, throws and reaches (or which side a signal points to). */
  readonly hand: Hand;
};

export type SpriteKey =
  | (Moment & { readonly actor?: 'player'; readonly state: StateName; readonly build: BuildName })
  | (Moment & { readonly actor: 'official'; readonly state: OfficialStateName });

const bodyOf = (key: SpriteKey): { build: Build; figure: Figure; outfit: Outfit } => {
  const [build, frames, outfit]: [Build, ReturnType<(typeof STATES)[StateName]['frames']>, Outfit] =
    key.actor === 'official'
      ? [OFFICIAL_BUILD, OFFICIAL_STATES[key.state].frames(OFFICIAL_BUILD), 'official']
      : [BUILDS[key.build], STATES[key.state].frames(BUILDS[key.build]), 'player'];
  return { build, figure: frames[key.frame % frames.length]!.figure, outfit };
};

export const frameCount = (state: StateName, build: BuildName): number =>
  STATES[state].frames(BUILDS[build]).length;

/** The team-free drawing: tones for one moment. */
export const playerTones = (key: SpriteKey): Toned => {
  const body = bodyOf(key);
  const { shapes, height, air } = figure(body.build, body.figure, body.outfit);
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
      const who = key.actor === 'official' ? 'official' : key.build;
      const id = `${who}|${key.state}|${key.frame}|${key.facing}|${key.hand}`;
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
