/**
 * TEAM COLOURS: each team's identity as palette ramps, keyed by its fictional
 * abbreviation. Logos draw from these (plus the neutrals: ink for outlines
 * and darks, ash for whites); jerseys and UI will too. No two teams share a
 * primary and secondary pair (colours.test.ts).
 */

import type { RampName } from '../gfx/palette';

export type TeamColours = {
  readonly primary: RampName;
  readonly secondary: RampName;
};

/** Ramps any team may use: outlines, darks and whites. */
export const NEUTRALS: readonly RampName[] = ['ink', 'ash'];

export const TEAM_COLOURS: Readonly<Record<string, TeamColours>> = {
  BBB: { primary: 'sky', secondary: 'clay' },
  TIG: { primary: 'flame', secondary: 'leaf' },
  KIN: { primary: 'plum', secondary: 'flame' },
  LAM: { primary: 'rose', secondary: 'leaf' },
  SWO: { primary: 'brick', secondary: 'flame' },
  FOR: { primary: 'clay', secondary: 'olive' },
  CRO: { primary: 'sky', secondary: 'olive' },
  MAN: { primary: 'sea', secondary: 'sage' },
  BLU: { primary: 'sky', secondary: 'leaf' },
  SPO: { primary: 'brick', secondary: 'leaf' },
  ARR: { primary: 'blush', secondary: 'sage' },
  RAS: { primary: 'sage', secondary: 'rose' },
  FAU: { primary: 'clay', secondary: 'leaf' },
  ELE: { primary: 'sea', secondary: 'plum' },
  CAP: { primary: 'flame', secondary: 'sky' },
  DIG: { primary: 'plum', secondary: 'rose' },
  YEL: { primary: 'olive', secondary: 'flame' },
  CLA: { primary: 'brick', secondary: 'sea' },
  BUL: { primary: 'rose', secondary: 'olive' },
  BOI: { primary: 'clay', secondary: 'sky' },
  SAS: { primary: 'sea', secondary: 'flame' },
  PER: { primary: 'flame', secondary: 'sage' },
  HER: { primary: 'leaf', secondary: 'blush' },
  PIR: { primary: 'blush', secondary: 'flame' },
  BBU: { primary: 'rose', secondary: 'sky' },
  ALA: { primary: 'leaf', secondary: 'olive' },
  WWY: { primary: 'flame', secondary: 'clay' },
  STA: { primary: 'olive', secondary: 'sea' },
  GRG: { primary: 'clay', secondary: 'sage' },
  MON: { primary: 'sky', secondary: 'brick' },
  TRA: { primary: 'plum', secondary: 'olive' },
  TAL: { primary: 'olive', secondary: 'brick' },
};
