/**
 * The ball carrier's glow: the one effect drawn past the pixel rules (Jon, 2026-12-13;
 * docs/art/pixel-art.md). Worked out at device pixels, once per halo drawing, never left
 * to a blur (which not every browser draws): each device pixel within GLOW_REACH art px
 * of a gold cell glows by its distance, falling off squared. Only outward: inside the
 * halo is the player. Pure; the lab lays it on a canvas, the game on a Pixi sprite.
 */

import type { Pixmap } from './pixmap';

/** How far the glow reaches past the halo, art px. */
export const GLOW_REACH = 6;
/** The glow's alpha at the halo itself, before breathing. */
const PEAK = 0.75;

/** A glow as straight (not premultiplied) RGBA bytes, `width` x `height` device px. */
export type Glow = {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8ClampedArray;
};

/**
 * The glow of a halo drawing at `scale` device px per art px, in `colour` (0xRRGGBB).
 * Its top left lies GLOW_REACH art px up and left of the halo's. Pure.
 */
export const glowOf = (p: Pixmap, scale: number, colour: number): Glow => {
  const cells: [number, number][] = [];
  p.pixels.forEach((c, i) => {
    if (c !== null) cells.push([i % p.width, Math.floor(i / p.width)]);
  });
  // Outside is whatever the halo's border reaches without crossing gold; the rest is him.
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
  const [width, height] = [(p.width + GLOW_REACH * 2) * scale, (p.height + GLOW_REACH * 2) * scale];
  const rgba = new Uint8ClampedArray(width * height * 4);
  const [r, g, b] = [(colour >> 16) & 0xff, (colour >> 8) & 0xff, colour & 0xff];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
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
      const i = (y * width + x) * 4;
      [rgba[i], rgba[i + 1], rgba[i + 2]] = [r, g, b];
      rgba[i + 3] = Math.round(255 * PEAK * (1 - d / GLOW_REACH) ** 2);
    }
  return { width, height, rgba };
};

/** How bright the glow is at a strip tick (60 Hz): it breathes once a second. Pure. */
export const breathAt = (tick: number): number => 0.5 + 0.5 * Math.sin((tick / 60) * Math.PI * 2);

/** The glow's overall alpha for a breath (0..1): never gone, brightest at the top. Pure. */
export const glowAlpha = (breath: number): number => 0.45 + 0.55 * breath;
