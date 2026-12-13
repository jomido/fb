/**
 * KITS: which palette colour each material of a player takes. A kit is
 * built from the team's two ramps (teams/colours.ts), the side (home in the
 * primary colour, away in white, so opponents differ in value as well as
 * hue), and a skin tone. Lit and shaded pixels take one step along the
 * paint's ramp, within each material's STEPS (light.ts).
 */

import { RAMPS, type RampName, ramp } from '../gfx/palette';
import type { TeamColours } from '../teams/colours';
import type { Material } from './body';

export type Paint = { readonly ramp: RampName; readonly step: number };
export type Kit = Readonly<Record<Material, Paint>>;
export type Side = 'home' | 'away';

/** Skin tones, a range across players (pixel-art.md section 3). */
export const SKINS: readonly Paint[] = [
  { ramp: 'clay', step: 1 },
  { ramp: 'clay', step: 2 },
  { ramp: 'clay', step: 3 },
  { ramp: 'blush', step: 4 },
];

/** The outline: the darkest ink. Never pure black: the palette has none. */
export const OUTLINE = ramp('ink', 0);
/** The glint on a helmet's dome, top left of its middle. */
export const GLINT = ramp('ash', 4);
/** Actor budget, outline included (pixel-art.md section 3). */
export const PLAYER_BUDGET = 12;

/** A ramp's middle step, so one step either way stays on the ramp. */
const mid = (r: RampName): number => Math.floor((RAMPS[r].length - 1) / 2);
const paint = (r: RampName, step = mid(r)): Paint => ({ ramp: r, step });

export const kitFor = (team: TeamColours, side: Side, skin: number): Kit => {
  const { primary, secondary } = team;
  const home = side === 'home';
  return {
    // A step lighter than a home jersey, so the helmet stands off the pads.
    helmet: paint(primary, home ? mid(primary) + 1 : mid(primary)),
    stripe: paint(secondary),
    facemask: paint('ash', 3),
    jersey: home ? paint(primary) : paint('ash', 3),
    trim: home ? paint(secondary) : paint(primary),
    pants: home ? paint('ash', 4) : paint(primary),
    skin: SKINS[((skin % SKINS.length) + SKINS.length) % SKINS.length]!,
    cleat: paint('ink', 1),
    ...SHARED,
  };
};

/** Paints every kit shares: the ball, the flag, and the officials' pieces (unused on players). */
const SHARED = {
  // A neutral brown, on no team's or skin's ramp, so it never vanishes into a hand or a jersey.
  ball: paint('ink', 2),
  lace: paint('ash', 4),
  flag: paint('flame', 4),
  cap: paint('ink', 2),
  shirt: paint('ash', 4),
  band: paint('ink', 1),
} as const;

/**
 * Officials: striped shirt (white with dark bands), black pants and shoes,
 * a black cap, or white for the referee. Their markers (markers.ts) read
 * `jersey` and `trim`, so those are the shirt's white and its band.
 */
export const officialKit = (referee: boolean, skin: number): Kit => ({
  ...kitFor({ primary: 'ash', secondary: 'ink' }, 'home', skin),
  helmet: paint('ash', 4),
  jersey: paint('ash', 4),
  trim: paint('ink', 1),
  pants: paint('ink', 2),
  cleat: paint('ink', 1),
  cap: referee ? paint('ash', 4) : paint('ink', 2),
});
