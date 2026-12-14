/**
 * THE GAME PICKER, pure: what the bare URL shows. A cursor over the selected
 * games, a pace, and the query string that starts the chosen one.
 */

import type { components } from '../net/schema';

export type Game = components['schemas']['GameOut'];

export const SPEEDS = [1, 2, 4, 8, 16, 32, 64] as const;

export type Picker = {
  readonly games: readonly Game[];
  readonly index: number;
  /** Index into SPEEDS. */
  readonly speed: number;
  readonly trim: boolean;
};

export const createPicker = (games: readonly Game[]): Picker => ({
  games,
  index: 0,
  speed: 0,
  trim: true,
});

/** Up and down wrap round the list. */
export const moveCursor = (p: Picker, delta: number): Picker =>
  p.games.length === 0 ? p : { ...p, index: (p.index + delta + p.games.length) % p.games.length };

/** Left and right step the pace, stopping at the ends. */
export const stepSpeed = (p: Picker, delta: number): Picker => ({
  ...p,
  speed: Math.min(SPEEDS.length - 1, Math.max(0, p.speed + delta)),
});

export const toggleTrim = (p: Picker): Picker => ({ ...p, trim: !p.trim });

/** '?game=<ref>&speed=8&trim=0' for the game under the cursor, or null with no games. */
export const startSearch = (p: Picker): string | null => {
  const game = p.games[p.index];
  if (!game) return null;
  const speed = SPEEDS[p.speed]!;
  return `?game=${encodeURIComponent(game.ref)}${speed === 1 ? '' : `&speed=${speed}`}${p.trim ? '' : '&trim=0'}`;
};

const STAGE: Record<Game['stage'], string> = {
  regular: '',
  playoff: 'playoffs',
  championship: 'final',
};

/** '2025 wk5  Marshport Smiths @ Burrford Drovers' (no scores: no spoilers). */
export const gameTitle = (g: Game): string => {
  const when = g.stage === 'regular' ? `${g.season} wk${g.week}` : `${g.season} ${STAGE[g.stage]}`;
  return `${when}  ${g.away.city} ${g.away.nickname} @ ${g.home.city} ${g.home.nickname}`;
};

/** First row to show so the cursor stays in a window of `rows`. */
export const windowStart = (index: number, count: number, rows: number): number =>
  Math.max(0, Math.min(index - Math.floor(rows / 2), count - rows));

export const paceLine = (p: Picker): string =>
  `left/right  pace x${SPEEDS[p.speed]}      T  down time ${p.trim ? 'short' : 'in full'}`;
