/**
 * FEATS, AS SEEN (plans/current.md, milestone 4). Pure: points and pixmaps;
 * plays/view.ts places them.
 *
 * - **Burst:** wind lines behind the man, white fading to grey, while he
 *   bursts and a moment after: two lines either side of his track at 16 px
 *   per yard, one at the far levels. They trail his own last positions, so
 *   they bend with him.
 */

import { ramp } from '../gfx/palette';
import type { Pixmap } from '../gfx/pixmap';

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
