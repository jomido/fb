/**
 * FEATS, AS SEEN. Pure: points and pixmaps; plays/view.ts places them.
 *
 * - **Burst:** wind lines behind the man, white fading to grey, while he
 *   bursts and a moment after: two lines either side of his track at 16 px
 *   per yard, one at the far levels. They trail his own last positions, so
 *   they bend with him.
 * - **The star:** when a feat ends, a gold star pops up over the man who made
 *   it and pulses (gold, then pale), with the feat's name above it in m5x7
 *   capitals, gold on an ink shadow; for FEAT_SHOW ticks. It rides with him.
 * - **The down arrow:** a failure that decided the down (`called`) is its
 *   opposite: from when it starts, a cold blue arrow drops into the star's
 *   place over the man who made it and settles, with the failure's name
 *   above it in pale blue on the same shadow; as long as a star. No pulse.
 */

import { m5x7 } from '../gfx/fonts';
import { ramp } from '../gfx/palette';
import { type Pixmap, parsePixmap } from '../gfx/pixmap';
import { layoutText } from '../gfx/text';
import { OUTLINE } from '../players/kit';
import type { FeatKind } from './strip';

type Point = readonly [x: number, y: number];

/** The lines' colours: white nearest him, then grey. */
export const WIND = [ramp('ash', 4), ramp('ash', 3)] as const;
/** Ticks behind him the lines run, at 16 px per yard (further back at the far levels). */
const BEHIND: readonly [number, number] = [5, 14];
/** The lines linger this many ticks after the burst. */
export const WIND_AFTER = 8;

/** Which of his past ticks the lines run between at a zoom: [nearest, furthest] back. */
export const windTicks = (zoom: number): [number, number] => [
  Math.round((BEHIND[0] * 16) / zoom),
  Math.round((BEHIND[1] * 16) / zoom),
];

/**
 * His past screen points (oldest first) into wind lines: `spread` px either side of his
 * track (two lines), or on it when 0 (one). The newer half white, the older grey. Its top
 * left is (`x`, `y`); null with nothing to draw.
 */
export const windPixmap = (
  points: readonly Point[],
  spread: number,
): { pixmap: Pixmap; x: number; y: number } | null => {
  if (points.length < 2) return null;
  const [a, b] = [points[0]!, points.at(-1)!];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < 2) return null; // standing: no wind
  const [nx, ny] = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
  const offsets = spread > 0 ? [spread, -spread] : [0];
  const lines = offsets.map((o) =>
    points.map(([x, y]): Point => [Math.round(x + nx * o), Math.round(y + ny * o)]),
  );
  const flat = lines.flat();
  const [x0, y0] = [Math.min(...flat.map((p) => p[0])), Math.min(...flat.map((p) => p[1]))];
  const w = Math.max(...flat.map((p) => p[0])) - x0 + 1;
  const h = Math.max(...flat.map((p) => p[1])) - y0 + 1;
  const pixels: (number | null)[] = Array.from({ length: w * h }, () => null);
  for (const line of lines)
    for (let i = 0; i + 1 < line.length; i++) {
      const c = i * 2 >= line.length - 1 ? WIND[0] : WIND[1];
      const [p, q] = [line[i]!, line[i + 1]!];
      const steps = Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1]), 1);
      for (let s = 0; s <= steps; s++) {
        const x = Math.round(p[0] + ((q[0] - p[0]) * s) / steps);
        const y = Math.round(p[1] + ((q[1] - p[1]) * s) / steps);
        pixels[(y - y0) * w + (x - x0)] = c;
      }
    }
  return { pixmap: { width: w, height: h, pixels }, x: x0, y: y0 };
};

/** How long the star and its name stay, ticks from the end of the feat. */
export const FEAT_SHOW = 120;
/** It pops up over this many ticks, then pulses every PULSE: gold, then pale. */
export const POP = 8;
const PULSE = 12;

/** A feat's name over the star: a burst that makes the tackle runs the carrier down. */
export const featLabel = (kind: FeatKind, chase: boolean, shoestring = false): string =>
  ({
    burst: shoestring ? 'SHOESTRING TACKLE' : chase ? 'CHASE-DOWN' : 'BREAKAWAY',
    pancake: 'PANCAKE',
    leadBlock: 'LEAD BLOCK',
    sack: 'SACK',
    hit: 'QB HIT',
    stiffArm: 'STIFF ARM',
    spin: 'SPIN MOVE',
    juke: 'JUKE',
    hurdle: 'HURDLE',
    brokenTackle: 'BROKEN TACKLE',
    leapingCatch: 'LEAPING CATCH',
    divingCatch: 'DIVING CATCH',
    oneHandedCatch: 'ONE-HANDED',
    toeTap: 'TOE TAP',
    breakup: 'BROKEN UP',
    divingBreakup: 'DIVING BREAKUP',
    pick: 'PICKED OFF',
    leapingPick: 'LEAPING PICK',
    escape: 'ESCAPE',
    dive: 'PUNCHED IN',
    reach: 'BROKE THE PLANE',
  })[kind];

const STAR_ROWS = [
  '.....o.....',
  '....owo....',
  '...owyyo...',
  'oooowyyoooo',
  'owwyyyyyydo',
  '.oyyyyyydo.',
  '..oyyyyyo..',
  '.oyyyoyydo.',
  '.oyyo.oydo.',
  '.ooo...ooo.',
];

/** The star's two frames: gold, and pale at the top of each pulse. */
export const STARS = [
  parsePixmap(STAR_ROWS, {
    o: OUTLINE,
    w: ramp('olive', 4),
    y: ramp('flame', 4),
    d: ramp('flame', 3),
  }),
  parsePixmap(STAR_ROWS, {
    o: OUTLINE,
    w: ramp('ash', 4),
    y: ramp('olive', 4),
    d: ramp('flame', 4),
  }),
] as const;

/**
 * The star at `tick` for a feat that ends at `to`: which frame, and how far up it has popped
 * (0 to 1); null when it is not showing.
 */
export const starAt = (to: number, tick: number): { frame: 0 | 1; rise: number } | null => {
  const since = tick - to;
  if (since < 0 || since >= FEAT_SHOW) return null;
  const rise = since >= POP ? 1 : 1 - (1 - since / POP) ** 2;
  return { frame: since >= POP && Math.floor((since - POP) / PULSE) % 2 === 1 ? 1 : 0, rise };
};

const ARROW_ROWS = [
  '...ooooo...',
  '...owbdo...',
  '...owbdo...',
  '...owbdo...',
  'oooowbdoooo',
  'owwwbbbbbdo',
  '.owbbbbbdo.',
  '..owbbbdo..',
  '...obbdo...',
  '....odo....',
  '.....o.....',
];

/** The down arrow: cold blue, lit from the top left. */
export const ARROW = parsePixmap(ARROW_ROWS, {
  o: OUTLINE,
  w: ramp('sky', 4),
  b: ramp('sky', 3),
  d: ramp('sky', 2),
});
/** The arrow falls from this many px above its place over DROP ticks, then settles. */
export const DROP_FROM = 10;
export const DROP = 9;
/** ...bouncing a pixel back up for this many ticks after it lands. */
const SETTLE = 4;

/**
 * The arrow at `tick` for a failure from `from`: how many px above its place it is (0 there);
 * null when it is not showing. It falls as things do, slow then fast.
 */
export const arrowAt = (from: number, tick: number): { above: number } | null => {
  const since = tick - from;
  if (since < 0 || since >= FEAT_SHOW) return null;
  if (since < DROP) return { above: Math.round(DROP_FROM * (1 - (since / DROP) ** 2)) };
  return { above: since < DROP + SETTLE ? 1 : 0 };
};

/** The failure's name colour: pale blue, the arrow's lightest. */
export const FAILURE_INK = ramp('sky', 4);

/**
 * A feat's name (or, in `colour`, a failure's): capitals on an ink shadow one pixel down and
 * right, trimmed to the ink.
 */
export const labelPixmap = (text: string, colour = ramp('flame', 4)): Pixmap => {
  const mask = layoutText(m5x7, text);
  const rows = Array.from({ length: mask.height }, (_, y) => y).filter((y) =>
    mask.bits.subarray(y * mask.width, (y + 1) * mask.width).some((b) => b === 1),
  );
  const [top, bottom] = [rows[0] ?? 0, rows.at(-1) ?? 0];
  const [w, h] = [mask.width + 1, bottom - top + 2];
  const pixels: (number | null)[] = Array.from({ length: w * h }, () => null);
  const ink = (x: number, y: number): boolean => mask.bits[(y + top) * mask.width + x] === 1;
  for (let y = 0; y <= bottom - top; y++)
    for (let x = 0; x < mask.width; x++)
      if (ink(x, y)) {
        pixels[(y + 1) * w + x + 1] ??= OUTLINE;
        pixels[y * w + x] = colour;
      }
  return { width: w, height: h, pixels };
};
