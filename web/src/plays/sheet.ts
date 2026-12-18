/**
 * A contact sheet: one down's frames side by side, every `every` ticks from the first to
 * the strip's end, in rows of `columns`, as RGBA words (gfx/frame.ts). For looking at a
 * down without a browser (scripts/sheet.ts writes it as a PNG).
 */

import type { DownView, Zoom } from './view';

export type Sheet = {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint32Array;
};

/** The ticks a sheet shows: every `every` from 0, and the last. */
export const sheetTicks = (ticks: number, every: number): number[] => {
  const out: number[] = [];
  for (let t = 0; t < ticks; t += every) out.push(t);
  if (out.at(-1) !== ticks - 1) out.push(ticks - 1);
  return out;
};

export const sheetOf = (
  view: DownView,
  size: readonly [number, number],
  zoom: Zoom,
  every: number,
  columns: number,
): Sheet => {
  const [w, h] = size;
  const ticks = sheetTicks(view.strip.ticks, every);
  const across = Math.min(columns, ticks.length);
  const width = w * across;
  const height = h * Math.ceil(ticks.length / across);
  const pixels = new Uint32Array(width * height);
  ticks.forEach((t, i) => {
    const { pixels: frame } = view.frameAt(zoom, t);
    const [x0, y0] = [(i % across) * w, Math.floor(i / across) * h];
    for (let y = 0; y < h; y++)
      pixels.set(frame.subarray(y * w, (y + 1) * w), (y0 + y) * width + x0);
  });
  return { width, height, pixels };
};
