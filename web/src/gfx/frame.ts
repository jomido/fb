/**
 * A frame composited in memory: a window onto a ground pixmap, with sprites
 * stamped over it, as RGBA words (little-endian ABGR, as ImageData and GPU
 * textures take them). No DOM: the lab puts the words on a canvas, the game
 * into a texture.
 *
 * - Each ground is made RGBA once, with its shadowed twin, and kept (by
 *   pixmap) for every frame and every down that shows it.
 * - Shadows step the ground under them one darker along its ramp
 *   (pixel-art.md 4), never alpha.
 * - Drawing what is already shown costs nothing.
 */

import { darker, ramp } from './palette';
import type { Pixmap } from './pixmap';
import { ANCHOR } from '../players/body';
import type { Lit } from '../players/light';

/** Something drawn at (x, y): a sprite (anchor ANCHOR) or a marker (its own anchor). */
export type Placed = {
  lit: Pick<Lit, 'pixmap' | 'shadow'>;
  anchor?: number;
  x: number;
  y: number;
};

/** A palette colour (0xRRGGBB) as an opaque RGBA word. */
export const rgba = (c: number): number =>
  (0xff000000 | ((c & 0xff) << 16) | (c & 0xff00) | ((c >> 16) & 0xff)) >>> 0;

const rgbaCache = new WeakMap<Pixmap, Uint32Array>();
/** A pixmap's RGBA, 0 where clear. */
export const rgbaOf = (p: Pixmap): Uint32Array => {
  let out = rgbaCache.get(p);
  if (!out) {
    out = Uint32Array.from(p.pixels, (c) => (c === null ? 0 : rgba(c)));
    rgbaCache.set(p, out);
  }
  return out;
};

/** Ground (and its shadowed twin) for a w x h window at (gx, gy) of a pixmap; outside is ink. */
export const groundOf = (
  ground: Pixmap,
  gx: number,
  gy: number,
  w: number,
  h: number,
): [Uint32Array, Uint32Array] => {
  const base = new Uint32Array(w * h);
  const shaded = new Uint32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [fx, fy] = [gx + x, gy + y];
      const inside = fx >= 0 && fy >= 0 && fx < ground.width && fy < ground.height;
      const c = (inside ? ground.pixels[fy * ground.width + fx] : null) ?? ramp('ink', 0);
      base[y * w + x] = rgba(c);
      shaded[y * w + x] = rgba(darker(c));
    }
  return [base, shaded];
};

const wholeGrounds = new WeakMap<Pixmap, [Uint32Array, Uint32Array]>();
/** A whole ground and its shadowed twin, made once per pixmap. */
const wholeGround = (ground: Pixmap): [Uint32Array, Uint32Array] => {
  let both = wholeGrounds.get(ground);
  if (!both) {
    both = groundOf(ground, 0, 0, ground.width, ground.height);
    wholeGrounds.set(ground, both);
  }
  return both;
};

export type Clip = { x0: number; y0: number; x1: number; y1: number };

/** Shadows then pixels of each sprite into `out` (width w), inside the clip. */
export const stamp = (
  out: Uint32Array,
  w: number,
  shaded: Uint32Array,
  sprites: readonly Placed[],
  c: Clip,
): void => {
  for (const { lit, x, y, anchor = ANCHOR } of sprites)
    for (const [sx, sy] of lit.shadow) {
      const [px, py] = [x - anchor + sx, y - anchor + sy];
      if (px >= c.x0 && py >= c.y0 && px < c.x1 && py < c.y1)
        out[py * w + px] = shaded[py * w + px]!;
    }
  for (const { lit, x, y, anchor = ANCHOR } of sprites) {
    const src = rgbaOf(lit.pixmap);
    const pw = lit.pixmap.width;
    for (let i = 0; i < src.length; i++) {
      const v = src[i]!;
      if (v === 0) continue;
      const [px, py] = [x - anchor + (i % pw), y - anchor + Math.floor(i / pw)];
      if (px >= c.x0 && py >= c.y0 && px < c.x1 && py < c.y1) out[py * w + px] = v;
    }
  }
};

/** Whether two lists of sprites draw the same. */
export const same = (a: readonly Placed[], b: readonly Placed[]): boolean =>
  a.length === b.length &&
  a.every((p, i) => {
    const q = b[i]!;
    return p.lit.pixmap === q.lit.pixmap && p.x === q.x && p.y === q.y && p.anchor === q.anchor;
  });

export type Frame = {
  /** What the frame shows, `w` x `h` RGBA words. */
  readonly pixels: Uint32Array;
  /**
   * The window's top left on the ground, and sprites anchored at window coordinates.
   * Returns whether the pixels changed.
   */
  readonly draw: (gx: number, gy: number, sprites: readonly Placed[]) => boolean;
};

/**
 * A moving window of `w` x `h` art px onto a ground pixmap, so it can follow the ball.
 * Each draw copies the window's rows out of the ground, then stamps the sprites. `out`
 * is where the words go (a canvas's ImageData buffer, say); else its own.
 */
export const createFrame = (
  ground: Pixmap,
  w: number,
  h: number,
  out: Uint32Array = new Uint32Array(w * h),
): Frame => {
  const [all, allShaded] = wholeGround(ground);
  const base = new Uint32Array(w * h);
  const shaded = new Uint32Array(w * h);
  const ink = rgba(ramp('ink', 0));
  let last: { gx: number; gy: number; sprites: readonly Placed[] } | null = null;
  return {
    pixels: out,
    draw: (gx, gy, sprites) => {
      if (last && last.gx === gx && last.gy === gy && same(last.sprites, sprites)) return false;
      last = { gx, gy, sprites: [...sprites] };
      for (let y = 0; y < h; y++) {
        const fy = gy + y;
        for (let x = 0; x < w; x++) {
          const fx = gx + x;
          const inside = fx >= 0 && fy >= 0 && fx < ground.width && fy < ground.height;
          const i = fy * ground.width + fx;
          base[y * w + x] = inside ? all[i]! : ink;
          shaded[y * w + x] = inside ? allShaded[i]! : ink;
        }
      }
      out.set(base);
      stamp(out, w, shaded, sprites, { x0: 0, y0: 0, x1: w, y1: h });
      return true;
    },
  };
};
