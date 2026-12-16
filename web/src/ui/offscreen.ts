/**
 * OFF SCREEN: when the camera can't hold every player (640x360 at 16 px per
 * yard shows 22.5 yd across a 53.3 yd field), each player beyond the frame
 * is a pointer on its edge: a small triangle in his jersey, outlined in ink,
 * aimed at him and slid along the edge to sit level with him.
 *
 * Pure. `pointers` places them; `drawPointer` draws one, a drawing per
 * direction (flat colour, so nothing is lit to break when it turns). A feat's
 * star and name over a man out of sight are pinned inside the edge instead
 * (`pinned`), just clear of the pointers, so a QB HIT the camera has left
 * still shows.
 */

import type { Pixmap } from '../gfx/pixmap';
import { OUTLINE } from '../players/kit';

export type Direction = 'up' | 'down' | 'left' | 'right';

/** The frame's top left on the field, and its size, px. */
export type View = {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
};

export type Pointer<T> = {
  /** The pointer's top left in the frame, px. */
  readonly x: number;
  readonly y: number;
  readonly direction: Direction;
  /** Whatever was passed with the point (his team, say). */
  readonly of: T;
};

/** The triangle's fill, rows from its tip: 1, 3, 5, 7 px. */
const ROWS = 4;
/** Drawn up or down: 9 by 6 with the outline; left or right: 6 by 9. */
const LONG = ROWS * 2 + 1;
const SHORT = ROWS + 2;
/** Px between a pointer and the frame's edge. */
const INSET = 2;
/** How far past the edge a player's middle goes before he is out of sight: half a body, px. */
export const OUT_OF_SIGHT = 8;

/**
 * A pointer for each point out of sight (past the frame by `OUT_OF_SIGHT`: until then some
 * of him still shows), on the edge he is beyond (the further, at a
 * corner), level with him along it.
 */
export const pointers = <T>(
  points: readonly { readonly x: number; readonly y: number; readonly of: T }[],
  view: View,
): Pointer<T>[] =>
  points.flatMap(({ x, y, of }) => {
    const [fx, fy] = [x - view.x, y - view.y];
    const over = {
      left: -fx,
      right: fx - view.w,
      up: -fy,
      down: fy - view.h,
    };
    const [direction, by] = (Object.entries(over) as [Direction, number][]).reduce((a, b) =>
      b[1] > a[1] ? b : a,
    );
    if (by <= OUT_OF_SIGHT) return [];
    const along = (v: number, size: number): number =>
      Math.round(Math.max(INSET, Math.min(size - INSET - LONG, v - (LONG - 1) / 2)));
    const at: Record<Direction, [number, number]> = {
      up: [along(fx, view.w), INSET],
      down: [along(fx, view.w), view.h - INSET - SHORT],
      left: [INSET, along(fy, view.h)],
      right: [view.w - INSET - SHORT, along(fy, view.h)],
    };
    const [px, py] = at[direction];
    return [{ x: px, y: py, direction, of }];
  });

/** Px from the frame's edge a pinned box keeps: clear of a pointer on that edge. */
export const PIN = INSET + SHORT + 1;

/**
 * Where a box (its top left in the frame, px) goes to be seen whole: slid in to `PIN` px
 * from any edge it is nearer or past, never moved when it is already further in.
 */
export const pinned = (
  box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  view: { readonly w: number; readonly h: number },
): [number, number] => {
  const slide = (v: number, size: number, room: number): number =>
    Math.max(PIN, Math.min(room - PIN - size, v));
  return [slide(box.x, box.w, view.w), slide(box.y, box.h, view.h)];
};

/** A pointer in `fill` (a palette colour), outlined in ink, its tip toward `direction`. */
export const drawPointer = (direction: Direction, fill: number): Pixmap => {
  // Drawn pointing up: row r from the tip spans |x - ROWS| <= r, inside a 1 px outline.
  const inside = (x: number, y: number): boolean => {
    const r = y - 1;
    return r >= 0 && r < ROWS && Math.abs(x - ROWS) <= r;
  };
  const near = (x: number, y: number): boolean =>
    inside(x - 1, y) || inside(x + 1, y) || inside(x, y - 1) || inside(x, y + 1);
  const up = (x: number, y: number): number | null =>
    inside(x, y) ? fill : near(x, y) ? OUTLINE : null;
  // Other directions read the upward drawing turned: (x, y) in theirs is a cell in it.
  const cell: Record<Direction, (x: number, y: number) => [number, number]> = {
    up: (x, y) => [x, y],
    down: (x, y) => [x, SHORT - 1 - y],
    left: (x, y) => [y, x],
    right: (x, y) => [y, SHORT - 1 - x],
  };
  const [w, h] = direction === 'up' || direction === 'down' ? [LONG, SHORT] : [SHORT, LONG];
  const pixels: (number | null)[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [ux, uy] = cell[direction](x, y);
      pixels.push(up(ux, uy));
    }
  return { width: w, height: h, pixels };
};
