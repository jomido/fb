/**
 * Rasterise the pixel fonts in src/assets/fonts/ into exact glyph tables,
 * src/gfx/fonts/<name>.ts. Run as `vp run gen:fonts` from the root.
 *
 * Why not Pixi's BitmapFont.install: it draws through canvas fillText, which
 * anti-aliases glyph edges into partial alpha and off-palette greys. These
 * fonts are outlines of squares on a 64-unit grid (1024 units/em = 16 px), so
 * sampling each pixel's centre against the outline recovers every font pixel
 * exactly. Text is then built from palette colours, alpha 0 or 1 (gfx/text.ts).
 *
 * The staleness test imports `generate`, so output and test cannot disagree.
 */

import { readFile, readdir, writeFile } from 'node:fs/promises';
import opentype from 'opentype.js';

export const FONTS_DIR = new URL('../src/assets/fonts/', import.meta.url);
export const OUT_DIR = new URL('../src/gfx/fonts/', import.meta.url);

type Point = { x: number; y: number };
type Glyph = { advance: number; x: number; y: number; rows: string[] };

/** Font units per font pixel, checked against every mapped glyph. */
const UNIT = 64;

/** Closed polygons from a glyph path (these fonts have no curves). */
const contours = (path: opentype.Path): Point[][] => {
  const out: Point[][] = [];
  let current: Point[] = [];
  for (const c of path.commands) {
    if (c.type === 'M') {
      if (current.length) out.push(current);
      current = [{ x: c.x, y: c.y }];
    } else if (c.type === 'L') current.push({ x: c.x, y: c.y });
    else if (c.type === 'Z') {
      if (current.length) out.push(current);
      current = [];
    } else throw new Error(`unexpected curve (${c.type}) in a pixel font`);
  }
  if (current.length) out.push(current);
  return out;
};

/** Non-zero winding test of a point against closed polygons. */
const inside = (polys: Point[][], px: number, py: number): boolean => {
  let winding = 0;
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!;
      const b = poly[(i + 1) % poly.length]!;
      if (a.y <= py) {
        if (b.y > py && (b.x - a.x) * (py - a.y) - (px - a.x) * (b.y - a.y) > 0) winding++;
      } else if (b.y <= py && (b.x - a.x) * (py - a.y) - (px - a.x) * (b.y - a.y) < 0) winding--;
    }
  }
  return winding !== 0;
};

const toPx = (units: number, what: string): number => {
  if (units % UNIT !== 0)
    throw new Error(`${what}: ${units} units is off the ${UNIT}-unit pixel grid`);
  return units / UNIT;
};

const rasterise = (ascent: number, g: opentype.Glyph): Glyph => {
  const advance = toPx(g.advanceWidth ?? 0, `${g.name} advance`);
  const polys = contours(g.path);
  if (polys.length === 0) return { advance, x: 0, y: 0, rows: [] };
  const box = g.getBoundingBox();
  const x0 = Math.floor(box.x1 / UNIT);
  const x1 = Math.ceil(box.x2 / UNIT);
  const top = Math.ceil(box.y2 / UNIT); // pixels above the baseline
  const bottom = Math.floor(box.y1 / UNIT);
  const rows: string[] = [];
  for (let py = top - 1; py >= bottom; py--) {
    let row = '';
    for (let px = x0; px < x1; px++)
      row += inside(polys, (px + 0.5) * UNIT, (py + 0.5) * UNIT) ? '#' : '.';
    rows.push(row);
  }
  return { advance, x: x0, y: ascent - top, rows };
};

const fontName = (file: string): string => file.replace(/\.ttf$/i, '');

export const generateFont = async (file: string): Promise<string> => {
  const buf = await readFile(new URL(file, FONTS_DIR));
  const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  if (font.unitsPerEm !== 16 * UNIT)
    throw new Error(`${file}: expected ${16 * UNIT} units/em, got ${font.unitsPerEm}`);

  const mapped: opentype.Glyph[] = [];
  for (let i = 0; i < font.glyphs.length; i++) {
    const g = font.glyphs.get(i);
    if (g.unicode !== undefined && g.unicode >= 0x20) mapped.push(g);
  }
  mapped.sort((a, b) => a.unicode! - b.unicode!);

  // The line: tall enough that no glyph (accented capitals included) clips.
  let ascent = 0;
  let descent = 0;
  for (const g of mapped) {
    if (g.path.commands.length === 0) continue;
    const box = g.getBoundingBox();
    ascent = Math.max(ascent, Math.ceil(box.y2 / UNIT));
    descent = Math.max(descent, -Math.floor(box.y1 / UNIT));
  }
  // The usual line, from ASCII alone: what text is spaced by.
  let asciiTop = 0;
  let asciiBottom = 0;
  for (const g of mapped) {
    if (g.unicode! > 0x7e || g.path.commands.length === 0) continue;
    const box = g.getBoundingBox();
    asciiTop = Math.max(asciiTop, Math.ceil(box.y2 / UNIT));
    asciiBottom = Math.max(asciiBottom, -Math.floor(box.y1 / UNIT));
  }

  const glyphs: Record<string, Glyph> = {};
  for (const g of mapped) glyphs[String.fromCodePoint(g.unicode!)] = rasterise(ascent, g);

  const name = fontName(file);
  const id = name.replace(/[^a-zA-Z0-9_]/g, '_');
  const body = Object.entries(glyphs)
    .map(
      ([ch, g]) =>
        `    ${JSON.stringify(ch)}: { advance: ${g.advance}, x: ${g.x}, y: ${g.y}, rows: ${JSON.stringify(g.rows)} },`,
    )
    .join('\n');
  return [
    `// GENERATED by web/scripts/gen-fonts.ts from src/assets/fonts/${file}. Do not edit.`,
    `import type { PixelFont } from '../text';`,
    ``,
    `export const ${id}: PixelFont = {`,
    `  name: ${JSON.stringify(name)},`,
    `  /** Glyph rows above the baseline (tallest glyph, accents included). */`,
    `  ascent: ${ascent},`,
    `  /** Glyph rows below the baseline. */`,
    `  descent: ${descent},`,
    `  /** Default line advance: ASCII ascent + descent + 1 px of gap. */`,
    `  lineHeight: ${asciiTop + asciiBottom + 1},`,
    `  glyphs: {`,
    body,
    `  },`,
    `};`,
    ``,
  ].join('\n');
};

export const fontFiles = async (): Promise<string[]> =>
  (await readdir(FONTS_DIR)).filter((f) => /\.ttf$/i.test(f)).sort();

export const outFile = (file: string): URL => new URL(`${fontName(file)}.ts`, OUT_DIR);

if (import.meta.main) {
  for (const file of await fontFiles()) {
    await writeFile(outFile(file), await generateFont(file));
    console.log(`wrote ${outFile(file).pathname}`);
  }
}
