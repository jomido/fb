/**
 * GRASS: two passes that make flat turf read as grass, both pure and seeded.
 *
 * 1. Texture: small blade marks on a jittered grid (even, never clumped),
 *    each a cluster of 2-4 pixels, never a lone one. Marks walk the ramp of
 *    the turf under them: a lit tip one step lighter, a shaded root one step
 *    darker, light from the top left (pixel-art.md, sections 3 and 4).
 * 2. Features: tufts, clover, dandelions and their seed heads, fallen
 *    leaves, pebbles, and divots (worn into the middle of the field). They
 *    are scattered in yards, from the seed alone, so each stands in the same
 *    place at every zoom level; each level draws it with a sprite drawn for
 *    its size. A feature that would touch paint, or push a tile past 8
 *    colours, is left out at that level.
 *
 * Sprites are rows. Relative characters take the turf under them: '+' a
 * step lighter, '^' two (sunlit tips), '-' a step darker, '=' the turf
 * itself. The rest are fixed colours (FIXED); '.' is clear.
 */

import { type Rng, createRng } from '../core/rng';
import { darker, lighter, ramp } from '../gfx/palette';
import type { Canvas } from './canvas';

/** The turf's own colour at a pixel, before any detail: what relative characters resolve against. */
export type Turf = (x: number, y: number) => number;

const RELATIVE: Readonly<Record<string, (turf: number) => number>> = {
  '+': (t) => lighter(t),
  '^': (t) => lighter(t, 2),
  '-': (t) => darker(t),
  '=': (t) => t,
};

const FIXED: Readonly<Record<string, number>> = {
  /** Dandelion head: lit, shaded. */
  Y: ramp('flame', 4),
  y: ramp('flame', 3),
  /** Seed head (a dandelion clock). */
  W: ramp('ash', 4),
  w: ramp('ash', 3),
  /** Fallen leaf. */
  L: ramp('olive', 3),
  l: ramp('olive', 2),
  /** Pebble. */
  P: ramp('ash', 3),
  p: ramp('ash', 2),
  /** A divot: earth in the shaded wall, dead turf on the floor. */
  D: ramp('olive', 0),
  d: ramp('olive', 1),
};

/** The colour a sprite character paints over turf `t`, or null for clear. */
const resolve = (ch: string, t: number): number | null => {
  if (ch === '.') return null;
  const rel = RELATIVE[ch];
  if (rel) return rel(t);
  const fixed = FIXED[ch];
  if (fixed === undefined) throw new Error(`'${ch}' is not a grass sprite character`);
  return fixed;
};

type Cell = [x: number, y: number, c: number];

/** The pixels a sprite paints with its top-left at (x, y). */
const cellsOf = (rows: readonly string[], x: number, y: number, turf: Turf): Cell[] => {
  const out: Cell[] = [];
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const c = resolve(row[i]!, turf(x + i, y + j));
      if (c !== null) out.push([x + i, y + j, c]);
    }
  });
  return out;
};

// ---- 1. Texture ---------------------------------------------------------

/**
 * Blade marks, lit from the top left, mostly shade: a shaded blade, a
 * shaded fork, a lit tip over its shaded root. Repeats weight the pick.
 */
export const MARKS: readonly (readonly string[])[] = [
  ['-', '-'],
  ['-', '-'],
  ['-.-', '.-.'],
  ['-.', '.-'],
  ['.-', '-.'],
  ['+', '-'],
];

/** Pixels per side of the jittered grid's cells. */
const MARK_CELL = 4;
/** The chance a cell gets a mark at 16 px per yard: zoomed out, each pixel holds more grass, so fewer. */
const MARK_CHANCE = 0.35;
export const markChance = (yard: number): number => MARK_CHANCE * Math.sqrt(Math.min(1, yard / 16));

/** Scatter blade marks over every pixel `where` allows (the turf, not the paint). */
export const textureGrass = (
  cv: Canvas,
  turf: Turf,
  rng: Rng,
  chance: number,
  where: (x: number, y: number) => boolean,
): void => {
  for (let cy = 0; cy < cv.height; cy += MARK_CELL)
    for (let cx = 0; cx < cv.width; cx += MARK_CELL) {
      if (rng.next() >= chance) continue;
      const mark = rng.pick(MARKS);
      // Inside the cell, so neighbouring marks never touch.
      const x = cx + rng.int(0, MARK_CELL - mark[0]!.length);
      const y = cy + rng.int(0, Math.max(0, MARK_CELL - mark.length));
      const cells = cellsOf(mark, x, y, turf);
      if (cells.every(([px, py]) => where(px, py)))
        for (const [px, py, c] of cells) cv.set(px, py, c);
    }
};

// ---- 2. Features --------------------------------------------------------

export type FeatureKind =
  | 'clump'
  | 'tuft'
  | 'clover'
  | 'dandelion'
  | 'seedHead'
  | 'leaf'
  | 'pebble'
  | 'divot';

/** A feature at (x, y) in yards: x from the left goal line, y in from the top sideline. */
export type Feature = { kind: FeatureKind; x: number; y: number };

/** Sprites per kind: `large` for 12 px per yard and up, `small` below. Drawn, not scaled. */
export const FEATURE_SPRITES: Readonly<
  Record<FeatureKind, { large: readonly string[]; small: readonly string[] }>
> = {
  clump: {
    large: [
      '........^...^', //
      '^...^...+..+.',
      '.+..+.^+..+..',
      '..+.+.++++...',
      '...+++^++----',
      '^++++--=-+...',
      '...=--+-+.-..',
      '..-.-.-+----.',
      '.-..-.=--...-',
      '....--.-.-...',
      '....-..-..-..',
    ],
    small: [
      '+.+.+.', //
      '.+^+..',
      '^+=+--',
      '.=-+-.',
      '.-.-.-',
    ],
  },
  tuft: {
    large: [
      '^..^..^', //
      '.+.+.+.',
      '..+++..',
      '^+++---',
      '..=--..',
      '.-.-.-.',
      '...-..-',
    ],
    small: [
      '^.^', //
      '.+-',
      '-.-',
    ],
  },
  clover: {
    large: [
      '.++..', //
      '+^+++',
      '.+^^-',
      '+^+=-',
      '.--..',
    ],
    small: [
      '+^', //
      '^-',
    ],
  },
  dandelion: {
    large: [
      '+..+..+', //
      '.+.+.+.',
      '.+YYY-.',
      '++YYy--',
      '.+Yyy-.',
      '.-.-.-.',
      '-..-..-',
    ],
    small: [
      '+Y.', //
      '.y-',
    ],
  },
  seedHead: {
    large: [
      '.W.W.', //
      'WWWWw',
      '.WWw-',
      'WwWw-',
      '.w-..',
    ],
    small: [
      'Ww', //
      'w-',
    ],
  },
  leaf: {
    large: [
      '...LL.', //
      '..LLLl',
      '.LLLl-',
      'LLll-.',
      '.l-...',
      'l.....',
    ],
    small: [
      'Ll', //
      'l-',
    ],
  },
  pebble: {
    large: [
      '.PP..', //
      'PPPp.',
      'Pppp-',
      '.pp-.',
    ],
    small: [
      'Pp', //
      'p-',
    ],
  },
  divot: {
    large: [
      '.DDDd..', //
      'DDdddd+',
      'Dddddd+',
      '.dddd+.',
      '..++...',
    ],
    small: [
      'Dd', //
      'd+',
    ],
  },
};

/** Where features may fall, in yards: the field and the apron round it. */
const SPREAD = { x0: -14, x1: 124, y0: -2, y1: 57 } as const;
/** Features per 100 square yards. */
const DENSITY: Readonly<Record<FeatureKind, number>> = {
  clump: 0.6,
  tuft: 2.5,
  clover: 1,
  dandelion: 0.35,
  seedHead: 0.12,
  leaf: 0.2,
  pebble: 0.15,
  divot: 0,
};
/** Divots: worn into the middle of the field, between the 20s and near the hashes, where play is. */
const DIVOTS = { x0: 20, x1: 80, y0: 18, y1: 35, per100: 2 } as const;

/** Every feature for a seed: the same at every zoom level. */
export const scatterFeatures = (seed: number): Feature[] => {
  const rng = createRng(seed ^ 0x5eed);
  const out: Feature[] = [];
  const area = ((SPREAD.x1 - SPREAD.x0) * (SPREAD.y1 - SPREAD.y0)) / 100;
  for (const [kind, per100] of Object.entries(DENSITY) as [FeatureKind, number][])
    for (let i = Math.round(area * per100); i > 0; i--)
      out.push({ kind, x: rng.range(SPREAD.x0, SPREAD.x1), y: rng.range(SPREAD.y0, SPREAD.y1) });
  const worn = ((DIVOTS.x1 - DIVOTS.x0) * (DIVOTS.y1 - DIVOTS.y0)) / 100;
  for (let i = Math.round(worn * DIVOTS.per100); i > 0; i--)
    out.push({
      kind: 'divot',
      x: rng.range(DIVOTS.x0, DIVOTS.x1),
      y: rng.range(DIVOTS.y0, DIVOTS.y1),
    });
  return out;
};

const BUDGET = 8;
const TILE = 16;

/** Would painting `cells` keep every tile they touch within the colour budget? */
const fitsBudget = (cv: Canvas, cells: readonly Cell[]): boolean => {
  const tiles = new Map<number, Set<number>>();
  for (const [x, y, c] of cells) {
    const [tx, ty] = [Math.floor(x / TILE), Math.floor(y / TILE)];
    const key = ty * 1e4 + tx;
    let used = tiles.get(key);
    if (!used) {
      used = new Set();
      for (let j = 0; j < TILE; j++)
        for (let i = 0; i < TILE; i++) {
          const p = cv.get(tx * TILE + i, ty * TILE + j);
          if (p !== null) used.add(p);
        }
      tiles.set(key, used);
    }
    used.add(c);
    if (used.size > BUDGET) return false;
  }
  return true;
};

/**
 * Draw features at one level. `toPx` maps yards to the pixel the sprite
 * centres on; `where` says which pixels are turf (no paint, inside).
 */
export const drawFeatures = (
  cv: Canvas,
  turf: Turf,
  features: readonly Feature[],
  large: boolean,
  toPx: (x: number, y: number) => [number, number],
  where: (x: number, y: number) => boolean,
): void => {
  const taken = new Uint8Array(cv.width * cv.height);
  const free = (x: number, y: number): boolean => where(x, y) && !taken[y * cv.width + x];
  for (const f of features) {
    const rows = FEATURE_SPRITES[f.kind][large ? 'large' : 'small'];
    const [cx, cy] = toPx(f.x, f.y);
    const x = cx - Math.floor(rows[0]!.length / 2);
    const y = cy - Math.floor(rows.length / 2);
    // The sprite's box and a pixel round it must be free turf: nothing grows over a line or into a neighbour.
    let clear = true;
    for (let j = -1; j <= rows.length && clear; j++)
      for (let i = -1; i <= rows[0]!.length && clear; i++) clear = free(x + i, y + j);
    if (!clear) continue;
    const cells = cellsOf(rows, x, y, turf);
    if (!fitsBudget(cv, cells)) continue;
    for (const [px, py, c] of cells) cv.set(px, py, c);
    for (let j = 0; j < rows.length; j++)
      for (let i = 0; i < rows[0]!.length; i++) taken[(y + j) * cv.width + x + i] = 1;
  }
};
