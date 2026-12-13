/**
 * THE FIELD, overhead: a pure drawing of a football field as a pixmap, at
 * any whole number of art pixels per yard. It is the tactical region (pure
 * overhead, see docs/art/pixel-art.md, Projections): the playing field
 * painted on turf, with an apron of sideline grass all round, the whole
 * thing filling whole tiles.
 *
 * Zoom is a choice of drawing, never a scale: each zoom level is this field
 * drawn again at its own px per yard, shown at x1, so every screen has one
 * pixel size. FIELD_SCALES are the levels on trial: 5 shows the whole field
 * across the screen; 16 makes a yard one tile, so overhead players (16-20
 * px across) stand about a yard wide, as they do.
 *
 * Every size derives from the scale (`fieldGeometry`) and follows the NFL's
 * field, rounded to whole pixels: 120 yd by 160 ft; lines 4 in (at least
 * 1 px); the border 2 lines wide; hashes 70'9" in from each sideline and
 * 18'6" apart (as wide as the crossbar); numbers 6 ft tall, tops 12 yd from
 * the sideline, from the digit set nearest 6 ft (field/digits.ts), with
 * arrows half as tall; yard ticks 2 ft.
 * Line `k` yards from the left goal line sits at `yardX(g, k)`, and the
 * geometry mirrors about the 50 (numbers and their arrows aside, which read
 * toward the nearer sideline and goal). The turf is grass, from a seed
 * (field/grass.ts): a texture under the paint, features around it. Pure:
 * the shell bakes the result to a texture (pixmapTexture).
 */

import { darker, ramp } from '../gfx/palette';
import type { Pixmap } from '../gfx/pixmap';
import { createRng } from '../core/rng';
import { type Canvas, createCanvas } from './canvas';
import { DIGIT_SETS, type DigitSet, type FieldDigit } from './digits';
import { drawFeatures, markChance, scatterFeatures, textureGrass } from './grass';

export const TILE = 16;
/** The zoom levels on trial, in art px per yard. */
export const FIELD_SCALES = [5, 8, 16] as const;

/** Feet to pixels at `yard` px per yard. */
const ft = (yard: number, feet: number): number => (feet * yard) / 3;

export type FieldGeometry = {
  /** Art pixels per yard. */
  readonly yard: number;
  /** The region, whole tiles. */
  readonly width: number;
  readonly height: number;
  /** Column of the left end line (the back of the left end zone). */
  readonly left: number;
  /** Row of the top sideline. */
  readonly top: number;
  /** End line to end line: 120 yd. */
  readonly length: number;
  /** Sideline to sideline: 160 ft, rounded down to even so the field has a middle row. */
  readonly breadth: number;
  /** Yard lines, ticks and marks. */
  readonly line: number;
  /** The white border outside the end lines and sidelines. */
  readonly border: number;
  /** Rows of the hash marks' inner ends. */
  readonly hashTop: number;
  readonly hashBottom: number;
  /** Yard ticks' length, and the gap between a sideline and its ticks. */
  readonly tick: number;
  readonly tickGap: number;
  /** The numbers' digits, their arrow (pointing left), and the gap between digit and line, and digit and arrow. */
  readonly digits: DigitSet;
  readonly arrow: readonly string[];
  readonly digitGap: number;
  /** Top rows of the near (bottom, upright) and far (top, turned) numbers. */
  readonly numbersNear: number;
  readonly numbersFar: number;
  /** Goalposts: bar thickness, gooseneck length; shadow offsets of crossbar and pylons. */
  readonly bar: number;
  readonly gooseneck: number;
  readonly postShadow: number;
  readonly pylon: number;
  readonly pylonShadow: number;
};

/** The digit set whose height is nearest `px` (the smaller on a tie). */
const nearestDigits = (px: number): DigitSet =>
  DIGIT_SETS.reduce((best, set) =>
    Math.abs(set.height - px) < Math.abs(best.height - px) ? set : best,
  );

/** A triangle pointing left: about half the numbers' height, odd so its tip is one row, sides at 45 degrees. */
export const arrowRows = (numberHeight: number): string[] => {
  const h = 2 * Math.floor((numberHeight / 2 - 1) / 2) + 1;
  const w = (h + 1) / 2;
  return Array.from({ length: h }, (_, i) => {
    const n = Math.min(i, h - 1 - i) + 1;
    return '.'.repeat(w - n) + '#'.repeat(n);
  });
};

const up = (n: number): number => Math.ceil(n / TILE) * TILE;
/** Cast shadow offset for a height in px (pixel-art.md, section 4): ceil(h / 8), at most 4. */
const shadowFor = (height: number): number => Math.min(4, Math.max(1, Math.ceil(height / 8)));

export const fieldGeometry = (yard: number): FieldGeometry => {
  if (!Number.isInteger(yard) || yard < 4) throw new Error(`${yard} px per yard: whole, 4 or more`);
  const length = 120 * yard;
  const breadth = 2 * Math.floor(ft(yard, 160) / 2);
  const left = 4 * yard;
  const top = 2 * yard;
  const line = Math.max(1, Math.round(ft(yard, 1 / 3)));
  const digits = nearestDigits(ft(yard, 6));
  const numberHeight = digits.height;
  const numbersNear = top + breadth - 12 * yard;
  const hashTop = top + Math.round(ft(yard, 70.75));
  return {
    yard,
    // The left apron is `left` less the border; the right takes what the tiles leave.
    width: Math.floor((length + 2 * left) / TILE) * TILE,
    height: up(breadth + 2 * top),
    left,
    top,
    length,
    breadth,
    line,
    border: 2 * line,
    hashTop,
    hashBottom: top + breadth - (hashTop - top),
    tick: Math.round(ft(yard, 2)),
    tickGap: Math.max(1, Math.round(ft(yard, 1 / 3))),
    digits,
    arrow: arrowRows(digits.height),
    digitGap: Math.max(2, Math.round(ft(yard, 1))),
    numbersNear,
    // Mirrored about the middle row: tops 12 yd from the far sideline, reading from it.
    numbersFar: top + 12 * yard - numberHeight + 1,
    bar: 2 * line,
    gooseneck: Math.round(ft(yard, 5)),
    postShadow: shadowFor(ft(yard, 10)),
    pylon: Math.max(2, line + 1),
    pylonShadow: shadowFor(ft(yard, 1.5)),
  };
};

/** Column of the line `yards` from the left goal line (0 and 100 are the goal lines; -10 and 110 the end lines). */
export const yardX = (g: FieldGeometry, yards: number): number => g.left + (yards + 10) * g.yard;
/** Row `feet` in from the top sideline. */
export const feetY = (g: FieldGeometry, feet: number): number =>
  g.top + Math.round((feet * g.breadth) / 160);
/** The middle row, sideline to sideline. */
export const midY = (g: FieldGeometry): number => g.top + g.breadth / 2;

/** The colours, by material (pixel-art.md, section 3). The same at every scale. */
export const FIELD_COLOURS = {
  /** Mowing stripes, alternating every 5 yards between the goal lines. */
  stripe: [ramp('leaf', 2), ramp('leaf', 1)],
  endZone: ramp('leaf', 1),
  apron: ramp('sage', 2),
  paint: ramp('ash', 4),
  /** Goalposts: lit and shaded sides. */
  post: [ramp('flame', 4), ramp('flame', 3)],
  /** Pylons: lit corner and body. */
  pylon: [ramp('flame', 3), ramp('flame', 2)],
} as const;

/** Stamp rows at (x, y), turned 180 degrees when `turned` (flat paint, so the turn is allowed). */
const stamp = (
  cv: Canvas,
  rows: readonly string[],
  x: number,
  y: number,
  c: number,
  turned: boolean,
): void => {
  const h = rows.length;
  rows.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      if (row[rx] !== '#') continue;
      const [cx, cy] = turned ? [row.length - 1 - rx, h - 1 - ry] : [rx, ry];
      cv.set(x + cx, y + cy, c);
    }
  });
};

/** Rows reversed left to right: the arrow pointing right (flat paint, so the mirror is allowed). */
const mirrored = (rows: readonly string[]): string[] =>
  rows.map((r) => Array.from(r).reverse().join(''));

/** The first column a line at `x` covers: `line` wide, as centred on `x` as whole pixels allow. */
const lineLeft = (g: FieldGeometry, x: number): number => x - Math.floor((g.line - 1) / 2);
/** The field's outer columns, inclusive: the outer edges of the end lines. Rows run top to top + breadth. */
export const fieldLeft = (g: FieldGeometry): number => lineLeft(g, yardX(g, -10));
export const fieldRight = (g: FieldGeometry): number => lineLeft(g, yardX(g, 110)) + g.line - 1;

/** The number for a yard line, read from the nearer sideline: the turned set faces the far one. */
const drawNumber = (cv: Canvas, g: FieldGeometry, yards: number, turned: boolean): void => {
  const x0 = lineLeft(g, yardX(g, yards));
  const top = turned ? g.numbersFar : g.numbersNear;
  const shown = String(Math.min(yards, 100 - yards));
  const [tens, ones] = [shown[0] as FieldDigit, shown[1] as FieldDigit];
  const { width, height, glyphs } = g.digits;
  const left = x0 - g.digitGap - width;
  const right = x0 + g.line + g.digitGap;
  const { paint } = FIELD_COLOURS;
  // Turned, the pair reads right to left on screen.
  stamp(cv, glyphs[turned ? ones : tens], left, top, paint, turned);
  stamp(cv, glyphs[turned ? tens : ones], right, top, paint, turned);
  if (yards === 50) return;
  // The arrow points to the nearer goal, beside the digit on that side, level with the numbers' tops.
  const toLeft = yards < 50;
  const rows = toLeft ? g.arrow : mirrored(g.arrow);
  const ax = toLeft ? left - g.digitGap - g.arrow[0]!.length : right + width + g.digitGap;
  const ay = turned ? top + height - g.arrow.length : top;
  stamp(cv, rows, ax, ay, paint, false);
};

/** The shadow pass: each marked pixel steps the colour beneath it one ramp step darker. */
const castShadow = (cv: Canvas, cells: readonly [number, number][], d: number): void => {
  const seen = new Set<number>();
  for (const [x, y] of cells) {
    const [sx, sy] = [x + d, y + d];
    const key = sy * 1e5 + sx;
    if (seen.has(key)) continue;
    seen.add(key);
    const under = cv.get(sx, sy);
    if (under !== null) cv.set(sx, sy, darker(under));
  }
};

/** One goalpost, seen from above: a crossbar over the end line and a gooseneck back to its base. */
const drawPost = (cv: Canvas, g: FieldGeometry, side: 'left' | 'right'): void => {
  const [lit, shade] = FIELD_COLOURS.post;
  // The crossbar sits over the end line's border; its left (lit) half faces the light.
  const barX = side === 'left' ? fieldLeft(g) - g.bar : fieldRight(g) + 1;
  const neckY = midY(g) - g.bar / 2;
  const neckX = side === 'left' ? barX - g.gooseneck : barX + g.bar;
  const cells: [number, number, number][] = [];
  for (let y = g.hashTop; y <= g.hashBottom; y++)
    for (let i = 0; i < g.bar; i++) cells.push([barX + i, y, i < g.bar / 2 ? lit : shade]);
  for (let x = neckX; x < neckX + g.gooseneck; x++)
    for (let j = 0; j < g.bar; j++) cells.push([x, neckY + j, j < g.bar / 2 ? lit : shade]);
  castShadow(
    cv,
    cells.map(([x, y]) => [x, y]),
    g.postShadow,
  );
  for (const [x, y, c] of cells) cv.set(x, y, c);
};

/** A pylon, square, its top-left corner lit. */
const drawPylon = (cv: Canvas, g: FieldGeometry, x: number, y: number): void => {
  const [lit, body] = FIELD_COLOURS.pylon;
  const n = g.pylon;
  const cells: [number, number][] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) cells.push([x + i, y + j]);
  castShadow(cv, cells, g.pylonShadow);
  cv.fill(x, y, n, n, body);
  cv.fill(x, y, n - 1, 1, lit);
  cv.fill(x, y, 1, n - 1, lit);
};

/** Sprites drawn for this many px per yard and up are the large ones (field/grass.ts). */
const LARGE_FEATURES = 12;

/**
 * The whole region, ground up: apron and turf, grass texture, paint, grass
 * features, then shadows and what stands on it. The seed picks the grass;
 * the same seed puts each feature in the same place at every scale.
 */
export const drawField = (g: FieldGeometry, seed = 1): Pixmap =>
  paintField(g, seed, { grass: true, props: true });

/**
 * The ground alone: everything but the pylons and goalposts and their
 * shadows. The 8-colour tile budget is the ground's (props, like actors,
 * have their own), so the grass is checked against it here.
 */
export const drawGround = (g: FieldGeometry, seed = 1): Pixmap =>
  paintField(g, seed, { grass: true, props: false });

/** Flat turf and paint only: the markings, for checking them by colour. */
export const drawMarkings = (g: FieldGeometry): Pixmap =>
  paintField(g, 1, { grass: false, props: false });

const paintField = (
  g: FieldGeometry,
  seed: number,
  { grass, props }: { grass: boolean; props: boolean },
): Pixmap => {
  const cv = createCanvas(g.width, g.height);
  const { paint } = FIELD_COLOURS;
  const { yard, line, top, breadth } = g;
  const bottom = top + breadth;
  const [left, right] = [fieldLeft(g), fieldRight(g)];
  const stretch = (yards: number, w: number, from: number, h: number): void =>
    cv.fill(lineLeft(g, yardX(g, yards)), from, w, h, paint);

  cv.fill(0, 0, g.width, g.height, FIELD_COLOURS.apron);

  // Turf: end zone, then a mowing stripe per 5 yards between the goals (the paint covers the seams).
  cv.fill(left, top, right - left + 1, breadth + 1, FIELD_COLOURS.endZone);
  for (let s = 0; s < 20; s++)
    cv.fill(yardX(g, 5 * s), top, 5 * yard, breadth + 1, FIELD_COLOURS.stripe[s % 2]!);

  // Grass texture, under the paint: blade marks walking each turf colour's ramp.
  const base = cv.pixels.slice();
  const turf = (x: number, y: number): number => base[y * g.width + x] ?? FIELD_COLOURS.apron;
  const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < g.width && y < g.height;
  if (grass) textureGrass(cv, turf, createRng(seed * 977 + yard), markChance(yard), inside);

  // Yard lines every 5, goal line to goal line; ticks on the other yards.
  for (let y = 0; y <= 100; y++) {
    if (y % 5 === 0) {
      stretch(y, line, top, breadth + 1);
      continue;
    }
    // Each tick mirrors its partner about the middle row.
    stretch(y, line, top + g.tickGap, g.tick);
    stretch(y, line, bottom - g.tickGap - g.tick + 1, g.tick);
    stretch(y, line, g.hashTop - g.tick + 1, g.tick);
    stretch(y, line, g.hashBottom, g.tick);
  }
  for (const y of [-10, 110]) stretch(y, line, top, breadth + 1);
  // The try marks: a yard-long line at each 2, midfield (odd, so it centres on the middle row).
  const half = Math.floor(yard / 2);
  for (const y of [2, 98]) stretch(y, line, midY(g) - half, 2 * half + 1);

  for (let y = 10; y <= 90; y += 10) {
    drawNumber(cv, g, y, false);
    drawNumber(cv, g, y, true);
  }

  // The border, outside the end lines and sidelines.
  const b = g.border;
  const [x0, y0] = [left - b, top - b];
  const [w, h] = [right - left + 1 + 2 * b, breadth + 1 + 2 * b];
  cv.fill(x0, y0, w, b, paint);
  cv.fill(x0, y0 + h - b, w, b, paint);
  cv.fill(x0, y0, b, h, paint);
  cv.fill(x0 + w - b, y0, b, h, paint);

  // Grass features, clear of the paint, each where the seed put it in yards.
  if (grass)
    drawFeatures(
      cv,
      turf,
      scatterFeatures(seed),
      yard >= LARGE_FEATURES,
      (x, y) => [Math.round(yardX(g, x)), feetY(g, 3 * y)],
      (x, y) => inside(x, y) && cv.get(x, y) !== paint,
    );

  if (!props) return { width: g.width, height: g.height, pixels: cv.pixels };

  // Pylons at both ends of each goal line and end line, on the sideline's border, in the end zone.
  const goal = (yards: number): number => lineLeft(g, yardX(g, yards));
  for (const x of [left, goal(0) + line - g.pylon, goal(100), right - g.pylon + 1]) {
    drawPylon(cv, g, x, top - g.pylon);
    drawPylon(cv, g, x, bottom + 1);
  }
  drawPost(cv, g, 'left');
  drawPost(cv, g, 'right');

  return { width: g.width, height: g.height, pixels: cv.pixels };
};
