/**
 * Lab compositing: frames (gfx/frame.ts) onto 2D canvases, kept cheap enough
 * to animate hundreds of cells at 60 Hz.
 *
 * - Canvases hold art pixels at 1x; CSS scales them by whole device pixels
 *   with `image-rendering: pixelated`, so nothing is redrawn at scale.
 * - A view redraws only when what it shows changed; a grid (a sheet of
 *   cells on one canvas) redraws only the cells that changed.
 */

import { type Placed, createFrame, groundOf, rgba, same, stamp } from '../gfx/frame';
import { GLOW_REACH, glowAlpha, glowOf } from '../gfx/glow';
import { ramp } from '../gfx/palette';
import type { Pixmap } from '../gfx/pixmap';
import { el } from './dom';

export type { Placed };

/** A canvas of w x h art px, shown at `scale` device px each. */
const pixelCanvas = (
  w: number,
  h: number,
  scale: number,
): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  image: ImageData;
  out: Uint32Array;
} => {
  const canvas = el('canvas', {
    width: `${(w * scale) / devicePixelRatio}px`,
    height: `${(h * scale) / devicePixelRatio}px`,
    imageRendering: 'pixelated',
    display: 'block',
  });
  [canvas.width, canvas.height] = [w, h];
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(w, h);
  return { canvas, ctx, image, out: new Uint32Array(image.data.buffer) };
};

/**
 * A window of `w` x `h` art px onto a ground pixmap at (gx, gy). `draw`
 * composites sprites anchored at window coordinates; drawing what is
 * already shown costs nothing.
 */
export const createView = (
  ground: Pixmap,
  gx: number,
  gy: number,
  w: number,
  h: number,
  scale: number,
): { canvas: HTMLCanvasElement; draw: (sprites: readonly Placed[]) => void } => {
  const [base, shaded] = groundOf(ground, gx, gy, w, h);
  const { canvas, ctx, image, out } = pixelCanvas(w, h, scale);
  let last: readonly Placed[] | null = null;
  return {
    canvas,
    draw: (sprites) => {
      if (last && same(last, sprites)) return;
      last = [...sprites];
      out.set(base);
      stamp(out, w, shaded, sprites, { x0: 0, y0: 0, x1: w, y1: h });
      ctx.putImageData(image, 0, 0);
    },
  };
};

/**
 * A sheet: `cols` x `rows` cells of `cell` art px on one canvas, each over
 * the same patch of ground at (gx, gy), with a 1 px ink line between them.
 * `set` puts sprites in a cell; `flush` redraws only the cells that changed.
 */
export const createGrid = (
  ground: Pixmap,
  gx: number,
  gy: number,
  cols: number,
  rows: number,
  cell: number,
  scale: number,
): {
  canvas: HTMLCanvasElement;
  pitch: number;
  set: (col: number, row: number, sprites: readonly Placed[]) => void;
  flush: () => void;
} => {
  const pitch = cell + 1;
  const [w, h] = [cols * pitch - 1, rows * pitch - 1];
  const [patch, patchShaded] = groundOf(ground, gx, gy, cell, cell);
  const base = new Uint32Array(w * h).fill(rgba(ramp('ink', 1)));
  const shaded = new Uint32Array(w * h);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      for (let y = 0; y < cell; y++)
        for (let x = 0; x < cell; x++) {
          const i = (r * pitch + y) * w + c * pitch + x;
          base[i] = patch[y * cell + x]!;
          shaded[i] = patchShaded[y * cell + x]!;
        }
  const { canvas, ctx, image, out } = pixelCanvas(w, h, scale);
  out.set(base);
  const shown: (readonly Placed[])[] = Array.from({ length: cols * rows }, () => []);
  const dirty = new Set<number>();
  let first = true;
  return {
    canvas,
    pitch,
    set: (col, row, sprites) => {
      const k = row * cols + col;
      const moved = sprites.map((p) => ({ ...p, x: p.x + col * pitch, y: p.y + row * pitch }));
      if (same(shown[k]!, moved)) return;
      shown[k] = moved;
      dirty.add(k);
    },
    flush: () => {
      for (const k of dirty) {
        const [x0, y0] = [(k % cols) * pitch, Math.floor(k / cols) * pitch];
        const clip = { x0, y0, x1: x0 + cell, y1: y0 + cell };
        for (let y = y0; y < clip.y1; y++)
          out.set(base.subarray(y * w + x0, y * w + clip.x1), y * w + x0);
        stamp(out, w, shaded, shown[k]!, clip);
        if (!first) ctx.putImageData(image, 0, 0, x0, y0, cell, cell);
      }
      if (first && dirty.size > 0) {
        ctx.putImageData(image, 0, 0);
        first = false;
      }
      dirty.clear();
    },
  };
};

/**
 * A moving window of `w` x `h` art px onto a ground pixmap: `draw` takes the
 * window's top left on the ground each time, so it can follow the ball. The
 * whole ground and its shadowed twin are made RGBA once; each draw copies
 * the window's rows out, then stamps the sprites (window coordinates).
 */
export const createCamera = (
  ground: Pixmap,
  w: number,
  h: number,
  scale: number,
): {
  canvas: HTMLCanvasElement;
  draw: (gx: number, gy: number, sprites: readonly Placed[]) => void;
  /** What the canvas shows, as RGBA words: to mix two cameras on a screen. */
  pixels: Uint32Array;
} => {
  const { canvas, ctx, image, out } = pixelCanvas(w, h, scale);
  const frame = createFrame(ground, w, h, out);
  return {
    canvas,
    pixels: out,
    draw: (gx, gy, sprites) => {
      if (frame.draw(gx, gy, sprites)) ctx.putImageData(image, 0, 0);
    },
  };
};

/** A canvas of w x h art px that shows RGBA words it is given (`put`), as a camera's would. */
export const createScreen = (
  w: number,
  h: number,
  scale: number,
): { canvas: HTMLCanvasElement; pixels: Uint32Array; put: () => void } => {
  const { canvas, ctx, image, out } = pixelCanvas(w, h, scale);
  return { canvas, pixels: out, put: () => ctx.putImageData(image, 0, 0) };
};

/**
 * The carrier's glow (gfx/glow.ts) over an art canvas, at device pixels. Lay its canvas
 * over the art's. `draw` lights a halo (art px, top left in the frame); `strength` 0..1
 * brightens it. Null clears it.
 */
export const createGlow = (
  w: number,
  h: number,
  scale: number,
  colour: number,
): {
  canvas: HTMLCanvasElement;
  draw: (halo: { pixmap: Pixmap; x: number; y: number } | null, strength: number) => void;
} => {
  const canvas = el('canvas', {
    width: `${(w * scale) / devicePixelRatio}px`,
    height: `${(h * scale) / devicePixelRatio}px`,
    position: 'absolute',
    left: '0',
    top: '0',
    pointerEvents: 'none',
  });
  [canvas.width, canvas.height] = [w * scale, h * scale];
  const ctx = canvas.getContext('2d')!;
  const made = new WeakMap<Pixmap, HTMLCanvasElement>();
  const canvasOf = (p: Pixmap): HTMLCanvasElement => {
    let out = made.get(p);
    if (out) return out;
    const glow = glowOf(p, scale, colour);
    out = document.createElement('canvas');
    [out.width, out.height] = [glow.width, glow.height];
    const octx = out.getContext('2d')!;
    const image = octx.createImageData(glow.width, glow.height);
    image.data.set(glow.rgba);
    octx.putImageData(image, 0, 0);
    made.set(p, out);
    return out;
  };
  return {
    canvas,
    draw: (halo, strength) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!halo) return;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = glowAlpha(strength);
      ctx.drawImage(
        canvasOf(halo.pixmap),
        (halo.x - GLOW_REACH) * scale,
        (halo.y - GLOW_REACH) * scale,
      );
      ctx.restore();
    },
  };
};
