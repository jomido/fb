/**
 * THE FLAG, MADE OBVIOUS: a penalty flag in flight trails a streak, at every
 * zoom level, and the official who threw it blinks in the flag's colour for a
 * while after. Pure: points and pixmaps; plays/view.ts places them.
 *
 * - **Streak:** the flag's last positions, a solid line from the flag back
 *   along its flight, gold at the flag fading through the darker flame steps
 *   (the ring's trail, players/possession.ts). About STREAK_PX long at any
 *   zoom; after the flag lands its tail catches up, and it is gone.
 * - **Far levels** (5 and 8 px per yard): the flag itself is a small gold
 *   square with an ink outline, as players are discs there.
 * - **The thrower:** HALO round him (the flag's own colour), blinking, from
 *   the throw for HIGHLIGHT_TICKS; blinking keeps it apart from the
 *   carrier's steady halo.
 */

import { ramp } from '../gfx/palette';
import type { Pixmap } from '../gfx/pixmap';
import { flightAt, flightTicks } from '../players/ball';
import { OUTLINE } from '../players/kit';
import { TRAIL } from '../players/possession';
import type { FlagThrow } from './strip';

type Point = readonly [x: number, y: number];

/** The streak's length on screen, px, at any zoom. */
export const STREAK_PX = 64;
/** How long the thrower blinks, ticks from the start of his throw. */
export const HIGHLIGHT_TICKS = 150;
/** The throw's art lets the flag go this many ticks in (the choreographer lets it go then). */
export const THROW_LEAD = 10;
/** On for this many ticks of each BLINK. */
const BLINK = 16;
const BLINK_ON = 10;

/** The flag's colour (players/kit.ts `flag`). */
const FLAG = ramp('flame', 4);

/** Ticks of flight the streak covers at a zoom: STREAK_PX at the flag's speed. */
export const streakTicks = (zoom: number): number => {
  const pxPerTick = (10 * zoom) / 60; // ball.ts FLIGHTS.flag.speed, yards a second
  return Math.round(STREAK_PX / pxPerTick);
};

/** The flag's ground points behind it, oldest first, `ticks` into its throw: empty once gone. */
export const streakPoints = (flag: FlagThrow, ticks: number, zoom: number): Point[] => {
  const total = flightTicks('flag', flag.from, flag.to, 1);
  const from = Math.max(0, ticks - streakTicks(zoom));
  const to = Math.min(ticks, total);
  const out: Point[] = [];
  for (let t = from; t <= to; t++) {
    const f = flightAt('flag', flag.from, flag.to, 1, t);
    out.push([f.x, f.y]);
  }
  return out.length > 1 ? out : [];
};

/**
 * Screen points (oldest first) into one pixmap: a line through them, its colour by how far
 * back each piece is (TRAIL: gold, then darker). At 16 px per yard it is two
 * pixels thick. Placed at `x`, `y` (its top left), or null when there is nothing to draw.
 */
export const streakPixmap = (
  points: readonly Point[],
  thick: boolean,
): { pixmap: Pixmap; x: number; y: number } | null => {
  if (points.length < 2) return null;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const [w, h] = [Math.max(...xs) - x0 + 2, Math.max(...ys) - y0 + 2];
  const pixels: (number | null)[] = Array.from({ length: w * h }, () => null);
  const set = (x: number, y: number, c: number): void => {
    pixels[(y - y0) * w + (x - x0)] = c;
  };
  const n = points.length - 1;
  for (let i = 0; i < n; i++) {
    const share = Math.min(TRAIL.length - 1, Math.floor(((n - 1 - i) / n) * TRAIL.length));
    const c = TRAIL[share]!;
    const [a, b] = [points[i]!, points[i + 1]!];
    const steps = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), 1);
    for (let s = 0; s <= steps; s++) {
      const x = Math.round(a[0] + ((b[0] - a[0]) * s) / steps);
      const y = Math.round(a[1] + ((b[1] - a[1]) * s) / steps);
      set(x, y, c);
      if (thick) set(x + 1, y + 1, c);
    }
  }
  return { pixmap: { width: w, height: h, pixels }, x: x0, y: y0 };
};

/** The flag at a far level: a gold square, 2 px at 5 px per yard and 3 at 8, outlined in ink. */
export const flagMarker = (zoom: number): Pixmap => {
  const core = zoom >= 8 ? 3 : 2;
  const size = core + 2;
  const pixels: (number | null)[] = [];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const edge = x === 0 || y === 0 || x === size - 1 || y === size - 1;
      pixels.push(edge ? OUTLINE : FLAG);
    }
  return { width: size, height: size, pixels };
};

/** Whether an official is lit at a tick: he threw a flag, and the blink is on. */
export const thrower = (flags: readonly FlagThrow[], id: string, tick: number): boolean =>
  flags.some((f) => {
    const since = tick - (f.tick - THROW_LEAD);
    return f.by === id && since >= 0 && since < HIGHLIGHT_TICKS && since % BLINK < BLINK_ON;
  });
