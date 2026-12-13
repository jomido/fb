/**
 * PLAYER BODIES, overhead: a pose is a list of shapes in the body's own
 * frame, `f` forward and `s` to the player's right, in art pixels from the
 * anchor (the ground point under the player). Rasterising a pose gives an
 * unlit MASK: each pixel holds a material and a height, never a colour.
 * Light and team colours come later (light.ts), after the mask has been
 * turned to its facing, so the painted light always comes from the top left.
 *
 * Only two facings are rasterised, E and NE. The other six are exact turns
 * of those two masks by 90 degrees (pixel for pixel, no resampling), and a
 * left-handed variant is an exact flip across the facing axis. This is the
 * named exception in docs/art/pixel-art.md, section 6: transforms act on
 * unlit masks only, never on lit art.
 *
 * Pure: shapes in, masks out.
 */

/** What a pixel is made of; kit.ts gives each a colour. */
export type Material =
  | 'helmet'
  | 'stripe'
  | 'facemask'
  | 'jersey'
  | 'trim'
  | 'pants'
  | 'skin'
  | 'cleat'
  | 'ball'
  /** Officials: cap, striped shirt (white, with dark bands), the penalty flag. */
  | 'cap'
  | 'shirt'
  | 'band'
  | 'flag'
  /** The laces on a ball drawn large (in flight, high). */
  | 'lace';

/** A body-frame point: forward, right. */
export type Point = readonly [f: number, s: number];

export type Shape =
  /** A superellipse round (f, s): power 2 is an ellipse, higher is boxier. `turn` rotates it, in radians toward the right. */
  | {
      readonly kind: 'blob';
      readonly m: Material;
      readonly z: number;
      readonly at: Point;
      readonly rf: number;
      readonly rs: number;
      readonly power?: number;
      readonly turn?: number;
      /** Striped front to back in `band` and `m` (`stripe`). */
      readonly banded?: boolean;
    }
  /** Every point within `r` of the segment a-b. */
  | {
      readonly kind: 'limb';
      readonly m: Material;
      readonly z: number;
      readonly a: Point;
      readonly b: Point;
      readonly r: number;
    };

export type Cell = { readonly m: Material; readonly z: number };

/** A square of cells, odd-sized so the anchor is a pixel and turns are exact. Row-major; null is clear. */
export type Mask = {
  readonly size: number;
  readonly cells: readonly (Cell | null)[];
};

/** Mask side: odd, so the anchor is the middle pixel; the sprite cell is one wider (32). */
export const MASK = 31;
export const ANCHOR = (MASK - 1) / 2;

/** The eight facings, counter-clockwise from east; index * 45 degrees. */
export const FACINGS = ['E', 'NE', 'N', 'NW', 'W', 'SW', 'S', 'SE'] as const;
export type Facing = (typeof FACINGS)[number];

/** Rotate a body-frame point by `turn` radians toward the right (positive turns the right side back). */
export const turnPoint = ([f, s]: Point, turn: number): Point => [
  f * Math.cos(turn) - s * Math.sin(turn),
  f * Math.sin(turn) + s * Math.cos(turn),
];

const inside = (shape: Shape, f: number, s: number): boolean => {
  if (shape.kind === 'blob') {
    const [pf, ps] = turnPoint([f - shape.at[0], s - shape.at[1]], -(shape.turn ?? 0));
    const p = shape.power ?? 2;
    return Math.abs(pf / shape.rf) ** p + Math.abs(ps / shape.rs) ** p <= 1;
  }
  const [af, as] = shape.a;
  const [bf, bs] = shape.b;
  const [df, ds] = [bf - af, bs - as];
  const len2 = df * df + ds * ds;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((f - af) * df + (s - as) * ds) / len2));
  const [nf, ns] = [af + t * df - f, as + t * ds - s];
  return nf * nf + ns * ns <= shape.r * shape.r;
};

/**
 * Rasterise shapes facing E (diagonal false) or NE (true). Each pixel takes
 * the highest shape covering its centre; ties go to the later shape.
 */
export const rasterise = (shapes: readonly Shape[], diagonal: boolean): Mask => {
  const angle = diagonal ? Math.PI / 4 : 0;
  // Screen y runs down: forward is (cos, -sin), right is (sin, cos).
  const [ux, uy] = [Math.cos(angle), -Math.sin(angle)];
  const [rx, ry] = [Math.sin(angle), Math.cos(angle)];
  const order = shapes
    .map((shape, i) => ({ shape, i }))
    .sort((a, b) => a.shape.z - b.shape.z || a.i - b.i);
  const cells: (Cell | null)[] = [];
  for (let y = 0; y < MASK; y++)
    for (let x = 0; x < MASK; x++) {
      const [dx, dy] = [x - ANCHOR, y - ANCHOR];
      const f = dx * ux + dy * uy;
      const s = dx * rx + dy * ry;
      let cell: Cell | null = null;
      for (const { shape } of order)
        if (inside(shape, f, s)) {
          const band =
            shape.kind === 'blob' && shape.banded && stripe(diagonal ? dx + dy : dy, diagonal);
          cell = { m: band ? 'band' : shape.m, z: shape.z };
        }
      cells.push(cell);
    }
  return { size: MASK, cells };
};

/**
 * Whether line `v` across a banded shape is dark. Lines are counted in the
 * mask, from the anchor (rows facing E, anti-diagonals facing NE), so the
 * stripes are exact through every turn and flip. Facing E they alternate
 * 1 px; facing NE they alternate in pairs (one diagonal pixel apart would
 * be a checkerboard), which keeps about the same spacing.
 */
export const stripe = (v: number, diagonal: boolean): boolean =>
  diagonal ? [1, 2].includes(Math.abs(v) % 4) : Math.abs(v) % 2 === 1;

/** A new mask whose (x, y) is the old one's `from(x, y)`. */
const remap = (mask: Mask, from: (x: number, y: number) => [number, number]): Mask => {
  const n = mask.size;
  const cells: (Cell | null)[] = [];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const [ox, oy] = from(x, y);
      cells.push(mask.cells[oy * n + ox] ?? null);
    }
  return { size: n, cells };
};

/** Turned 90 degrees counter-clockwise on screen (E becomes N). Exact. */
export const turnLeft = (mask: Mask): Mask => remap(mask, (x, y) => [mask.size - 1 - y, x]);

/**
 * Flipped across the facing axis: the right hand becomes the left. Exact.
 * E's axis is the middle row; NE's is the up-right diagonal.
 */
export const flipSides = (mask: Mask, diagonal: boolean): Mask => {
  const last = mask.size - 1;
  return diagonal
    ? remap(mask, (x, y) => [last - y, last - x])
    : remap(mask, (x, y) => [x, last - y]);
};

/** The mask for any facing, from the E and NE masks. */
export const orient = (east: Mask, northEast: Mask, facing: Facing): Mask => {
  const k = FACINGS.indexOf(facing);
  let mask = k % 2 === 0 ? east : northEast;
  for (let i = 0; i < Math.floor(k / 2); i++) mask = turnLeft(mask);
  return mask;
};

export const cellAt = (mask: Mask, x: number, y: number): Cell | null =>
  x < 0 || y < 0 || x >= mask.size || y >= mask.size
    ? null
    : (mask.cells[y * mask.size + x] ?? null);
