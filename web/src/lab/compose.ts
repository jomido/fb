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

/** How far the glow reaches past the halo, art px. */
const GLOW_REACH = 6;

/**
 * A glow over an art canvas, at device pixels: the one effect the page draws past the pixel
 * rules (Jon, 2026-12-13: the ball carrier's halo glows). Lay its canvas over the art's.
 * `draw` lights a halo (art px, top left in the frame): each device pixel within
 * GLOW_REACH of a gold cell glows by its distance, worked out once per halo drawing (not
 * left to a canvas blur, which not every browser draws); `strength` 0..1 brightens it.
 * Null clears it.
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
  const [r, g, b] = [(colour >> 16) & 0xff, (colour >> 8) & 0xff, colour & 0xff];
  const made = new WeakMap<Pixmap, HTMLCanvasElement>();
  /** A halo's glow: its cells padded by GLOW_REACH, alpha falling off with distance. */
  const glowOf = (p: Pixmap): HTMLCanvasElement => {
    let out = made.get(p);
    if (out) return out;
    const cells: [number, number][] = [];
    p.pixels.forEach((c, i) => {
      if (c !== null) cells.push([i % p.width, Math.floor(i / p.width)]);
    });
    // Inside the halo is the player: the glow spreads only outward. Outside is whatever the
    // halo's border reaches without crossing gold.
    const outside = new Uint8Array(p.width * p.height);
    const queue: number[] = [];
    for (let i = 0; i < p.pixels.length; i++) {
      const [x, y] = [i % p.width, Math.floor(i / p.width)];
      const edge = x === 0 || y === 0 || x === p.width - 1 || y === p.height - 1;
      if (edge && p.pixels[i] === null) [outside[i], queue[queue.length]] = [1, i];
    }
    while (queue.length) {
      const i = queue.pop()!;
      const [x, y] = [i % p.width, Math.floor(i / p.width)];
      for (const [nx, ny] of [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ] as const) {
        const j = ny * p.width + nx;
        if (nx < 0 || ny < 0 || nx >= p.width || ny >= p.height || outside[j]) continue;
        if (p.pixels[j] !== null) continue;
        outside[j] = 1;
        queue.push(j);
      }
    }
    const inside = (ax: number, ay: number): boolean => {
      const [x, y] = [Math.floor(ax), Math.floor(ay)];
      if (x < 0 || y < 0 || x >= p.width || y >= p.height) return false;
      const i = y * p.width + x;
      return p.pixels[i] === null && !outside[i];
    };
    const [gw, gh] = [(p.width + GLOW_REACH * 2) * scale, (p.height + GLOW_REACH * 2) * scale];
    out = document.createElement('canvas');
    [out.width, out.height] = [gw, gh];
    const octx = out.getContext('2d')!;
    const image = octx.createImageData(gw, gh);
    for (let y = 0; y < gh; y++)
      for (let x = 0; x < gw; x++) {
        // The pixel's centre in the halo's art px.
        const [ax, ay] = [(x + 0.5) / scale - GLOW_REACH, (y + 0.5) / scale - GLOW_REACH];
        if (inside(ax, ay)) continue;
        let d = Infinity;
        for (const [cx, cy] of cells) {
          const dx = Math.max(cx - ax, 0, ax - cx - 1);
          const dy = Math.max(cy - ay, 0, ay - cy - 1);
          d = Math.min(d, Math.hypot(dx, dy));
        }
        if (d >= GLOW_REACH) continue;
        const i = (y * gw + x) * 4;
        [image.data[i], image.data[i + 1], image.data[i + 2]] = [r, g, b];
        image.data[i + 3] = Math.round(255 * 0.75 * (1 - d / GLOW_REACH) ** 2);
      }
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
      ctx.globalAlpha = 0.45 + 0.55 * strength;
      ctx.drawImage(
        glowOf(halo.pixmap),
        (halo.x - GLOW_REACH) * scale,
        (halo.y - GLOW_REACH) * scale,
      );
      ctx.restore();
    },
  };
};
