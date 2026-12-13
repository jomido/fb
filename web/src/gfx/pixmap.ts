/**
 * PIXEL MAPS: authored art as text. Each row is a string, one character per
 * pixel; a legend maps characters to palette colours, and '.' is clear. Pure,
 * apart from `pixmapTexture` at the end.
 *
 * Grids keep art reviewable as text and diffable, and the legend keeps every
 * colour a `ramp()` call, so the palette guard covers authored art too.
 */

import { BufferImageSource, Texture } from 'pixi.js';
import { inPalette } from './palette';

export const CLEAR = '.';

/** Character to palette colour. '.' is reserved for clear. */
export type Legend = Readonly<Record<string, number>>;

export type Pixmap = {
  readonly width: number;
  readonly height: number;
  /** Row-major palette colours; null is clear. */
  readonly pixels: readonly (number | null)[];
};

const hex = (c: number): string => `0x${c.toString(16).padStart(6, '0')}`;

/** Rows plus legend to a pixmap. Throws on ragged rows, unknown characters or off-palette colours. */
export const parsePixmap = (rows: readonly string[], legend: Legend): Pixmap => {
  if (CLEAR in legend) throw new Error(`'${CLEAR}' is clear and cannot be in a legend`);
  for (const [ch, c] of Object.entries(legend))
    if (!inPalette(c)) throw new Error(`legend '${ch}': ${hex(c)} is not a palette colour`);
  const width = rows[0]?.length ?? 0;
  const pixels: (number | null)[] = [];
  rows.forEach((row, y) => {
    if (row.length !== width) throw new Error(`row ${y} is ${row.length} wide, not ${width}`);
    for (let x = 0; x < width; x++) {
      const ch = row.charAt(x);
      const c = ch === CLEAR ? null : legend[ch];
      if (c === undefined) throw new Error(`row ${y}, column ${x}: '${ch}' is not in the legend`);
      pixels.push(c);
    }
  });
  return { width, height: rows.length, pixels };
};

/** The colour at (x, y), or null when clear or outside. */
export const pixelAt = (p: Pixmap, x: number, y: number): number | null =>
  x < 0 || y < 0 || x >= p.width || y >= p.height ? null : (p.pixels[y * p.width + x] ?? null);

/** Each colour used, with its pixel count, most used first. */
export const colourCounts = (p: Pixmap): [number, number][] => {
  const counts = new Map<number, number>();
  for (const c of p.pixels) if (c !== null) counts.set(c, (counts.get(c) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
};

/** RGBA bytes, alpha 0 or 255. */
export const pixmapRgba = (p: Pixmap): Uint8Array => {
  const out = new Uint8Array(p.pixels.length * 4);
  p.pixels.forEach((c, i) => {
    if (c === null) return;
    out[i * 4] = (c >> 16) & 0xff;
    out[i * 4 + 1] = (c >> 8) & 0xff;
    out[i * 4 + 2] = c & 0xff;
    out[i * 4 + 3] = 255;
  });
  return out;
};

/** A nearest-sampled texture of the map. Bake once and reuse. */
export const pixmapTexture = (p: Pixmap): Texture =>
  new Texture({
    source: new BufferImageSource({
      resource: pixmapRgba(p),
      width: p.width,
      height: p.height,
      format: 'rgba8unorm',
      scaleMode: 'nearest',
    }),
  });
