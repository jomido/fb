/**
 * TEAM LOGOS: one 64x64 pixel map per team, keyed by the team's fictional
 * abbreviation (what the wire sends; never a real team code). Imagery only,
 * no text. The rules (size, outline, colour budget, team colours) are in
 * docs/art/pixel-art.md under Team logos, and checked by logos.test.ts.
 */

import type { Legend } from '../../gfx/pixmap';
import { ALAMOS } from './alamos';
import { ARROWS } from './arrows';
import { BLUEBELLS } from './bluebells';
import { BLUEBIRDS } from './bluebirds';
import { BOILERS } from './boilers';
import { BULLMEN } from './bullmen';
import { BUTCHERS } from './butchers';
import { CAPTAINS } from './captains';
import { CLAWS } from './claws';
import { CROWS } from './crows';
import { DIGGERS } from './diggers';
import { ELECTRONS } from './electrons';
import { FAUNS } from './fauns';
import { FORKS } from './forks';
import { GREENBROKES } from './greenbrokes';
import { HEROES } from './heroes';
import { KINGS } from './kings';
import { LAMBS } from './lambs';
import { MANATEES } from './manatees';
import { MONGOLS } from './mongols';
import { PEREGRINS } from './peregrins';
import { PIRATES } from './pirates';
import { RASCALS } from './rascals';
import { SEAGULLS } from './seagulls';
import { SPOTS } from './spots';
import { STALKERS } from './stalkers';
import { SWORDS } from './swords';
import { TALONS } from './talons';
import { TIGERS } from './tigers';
import { TRAITORS } from './traitors';
import { WYATTS } from './wyatts';
import { YELLOWS } from './yellows';

export const LOGO_SIZE = 64;
/** Most colours one logo may use, outline included. */
export const LOGO_BUDGET = 12;

export type Logo = {
  /** The team's city and nickname, as in server/curated/teams.json; the picture shows the nickname. */
  readonly city: string;
  readonly nickname: string;
  /**
   * A light ring outside the ink outline, for dark subjects that would sink
   * into dark backgrounds. Used nowhere else in the logo.
   */
  readonly halo?: number;
  readonly legend: Legend;
  readonly rows: readonly string[];
};

export const LOGOS: Readonly<Record<string, Logo>> = {
  BBB: BLUEBIRDS,
  TIG: TIGERS,
  KIN: KINGS,
  LAM: LAMBS,
  SWO: SWORDS,
  FOR: FORKS,
  CRO: CROWS,
  MAN: MANATEES,
  BLU: BLUEBELLS,
  SPO: SPOTS,
  ARR: ARROWS,
  RAS: RASCALS,
  FAU: FAUNS,
  ELE: ELECTRONS,
  CAP: CAPTAINS,
  DIG: DIGGERS,
  YEL: YELLOWS,
  CLA: CLAWS,
  BUL: BULLMEN,
  BOI: BOILERS,
  SAS: SEAGULLS,
  PER: PEREGRINS,
  HER: HEROES,
  PIR: PIRATES,
  BBU: BUTCHERS,
  ALA: ALAMOS,
  WWY: WYATTS,
  STA: STALKERS,
  GRG: GREENBROKES,
  MON: MONGOLS,
  TRA: TRAITORS,
  TAL: TALONS,
};
