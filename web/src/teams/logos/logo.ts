/**
 * TEAM LOGOS: one 64x64 pixel map per team, keyed by the team's fictional
 * abbreviation (what the wire sends; never a real team code). Imagery only,
 * no text. The rules (size, outline, colour budget, team colours) are in
 * docs/art/pixel-art.md under Team logos, and checked by logos.test.ts.
 */

import type { Legend } from '../../gfx/pixmap';
import { BLUEBIRDS } from './bluebirds';

export const LOGO_SIZE = 64;
/** Most colours one logo may use, outline included. */
export const LOGO_BUDGET = 12;

export type Logo = {
  /** The nickname the picture shows, as in server/curated/teams.json. */
  readonly nickname: string;
  readonly legend: Legend;
  readonly rows: readonly string[];
};

export const LOGOS: Readonly<Record<string, Logo>> = {
  BBB: BLUEBIRDS,
};
