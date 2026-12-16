/**
 * POSSESSION: whoever has the ball is circled by it, so it is plain at a
 * glance who has it (the strip says, per tick: `ball.holder`). A short arc
 * on the ground orbits him, gold at its head and burning down to orange at
 * its tail (a ramp, never alpha), edged in ink outside so it reads on
 * grass, paint and every kit; a small football rides at its head, along
 * the orbit. It lies under every player, as the ground does. Nothing while
 * the ball is in the air or loose: nobody has it.
 *
 * The orbit runs on the strip's ticks (`ringFrame`), so pausing stops it and
 * scrubbing shows the same picture every time. Each of its RING_FRAMES
 * steps is its own drawing, rasterised here, never an engine rotation. One
 * size per zoom level, around the body drawn there: at 16 px per yard a
 * player's (16 to 20 px across), at 5 and 8 a disc's (markers.ts). Pure.
 */

import { ramp } from '../gfx/palette';
import type { Pixmap } from '../gfx/pixmap';
import { OUTLINE } from './kit';

export type RingLevel = 5 | 8 | 16;

export type Ring = {
  readonly pixmap: Pixmap;
  /** The middle pixel: put it where the carrier stands. */
  readonly anchor: number;
  readonly shadow: readonly (readonly [number, number])[];
};

/** Steps in one orbit. */
export const RING_FRAMES = 16;
/** Ticks for one orbit (0.8 s at 60 Hz). */
export const ORBIT_TICKS = 48;
/** The arc, head to tail: its colours, each for an equal share of ARC. */
export const TRAIL = [ramp('flame', 4), ramp('flame', 3), ramp('flame', 2)] as const;
/** How much of the circle the arc covers, radians (150 degrees). */
const ARC = (Math.PI * 5) / 6;
/** The arc's radius, px, by level: just outside the body drawn there. */
const RADIUS: Readonly<Record<RingLevel, number>> = { 5: 3, 8: 5, 16: 11 };
/** The football's half length and half width along the orbit, px, by level. */
const BALL: Readonly<Record<RingLevel, readonly [number, number]>> = {
  5: [0, 0],
  8: [1.5, 0.5],
  16: [2.6, 1.6],
};
/** The ball's leather and lace (the kit's ball colour: kit.ts), at every level. */
const LEATHER = ramp('ink', 2);
const LACE = ramp('ash', 4);

/** The orbit's step on a tick. */
export const ringFrame = (tick: number): number =>
  Math.floor((((tick % ORBIT_TICKS) + ORBIT_TICKS) % ORBIT_TICKS) * (RING_FRAMES / ORBIT_TICKS));

/** The arc and its football at one step of the orbit (clockwise on screen, from the east). */
export const drawRing = (level: RingLevel, frame: number): Ring => {
  const r = RADIUS[level];
  const [long, wide] = BALL[level];
  const reach = r + Math.ceil(long) + 1;
  const size = reach * 2 + 1;
  // Screen y runs down, so a growing angle runs clockwise.
  const head = (frame / RING_FRAMES) * Math.PI * 2;
  const [hx, hy] = [Math.cos(head) * r, Math.sin(head) * r];
  const [tx, ty] = [-Math.sin(head), Math.cos(head)];
  /** Behind the head along the orbit, radians, 0..2pi. */
  const behind = (x: number, y: number): number => {
    const a = Math.atan2(y, x);
    return (((head - a) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  };
  const onArc = (x: number, y: number): boolean =>
    Math.round(Math.hypot(x, y)) === r && behind(x, y) <= ARC;
  const inBall = (x: number, y: number): boolean => {
    const [dx, dy] = [x - hx, y - hy];
    const [u, v] = [dx * tx + dy * ty, dy * tx - dx * ty];
    return (u / (long + 0.5)) ** 2 + (v / (wide + 0.5)) ** 2 <= 1;
  };
  const near = (f: (x: number, y: number) => boolean, x: number, y: number): boolean =>
    f(x - 1, y) || f(x + 1, y) || f(x, y - 1) || f(x, y + 1);
  const pixels: (number | null)[] = [];
  for (let y = -reach; y <= reach; y++)
    for (let x = -reach; x <= reach; x++) {
      if (inBall(x, y)) {
        const lace = level === 16 && Math.hypot(x - hx, y - hy) < 0.75;
        pixels.push(lace ? LACE : LEATHER);
      } else if (near(inBall, x, y)) pixels.push(OUTLINE);
      else if (onArc(x, y)) {
        const share = Math.min(TRAIL.length - 1, Math.floor((behind(x, y) / ARC) * TRAIL.length));
        pixels.push(TRAIL[share]!);
      } else if (Math.round(Math.hypot(x, y)) === r + 1 && near(onArc, x, y)) pixels.push(OUTLINE);
      else pixels.push(null);
    }
  return { pixmap: { width: size, height: size, pixels }, anchor: reach, shadow: [] };
};

/** The carrier's halo: gold, one pixel out from his silhouette (and a glow over it, where drawn). */
export const HALO = ramp('flame', 4);

/**
 * A halo for a drawing: `width` pixels (1) larger on every side, `colour` (HALO) wherever the
 * drawing is clear but within `width` steps of it (edge to edge), clear elsewhere. Put it
 * `width` pixels up and left of the drawing, under it.
 */
export const haloOf = (p: Pixmap, colour: number = HALO, width = 1): Pixmap => {
  const [w, h] = [p.width + 2 * width, p.height + 2 * width];
  // Steps from the drawing, edge to edge: 0 on it, growing one ring at a time.
  const near = Array.from({ length: w * h }, (_, i) => {
    const [sx, sy] = [(i % w) - width, Math.floor(i / w) - width];
    const on = sx >= 0 && sy >= 0 && sx < p.width && sy < p.height;
    return on && p.pixels[sy * p.width + sx] !== null ? 0 : Infinity;
  });
  for (let step = 1; step <= width; step++) {
    const was = [...near];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (was[y * w + x] !== Infinity) continue;
        const touches = [
          [x - 1, y],
          [x + 1, y],
          [x, y - 1],
          [x, y + 1],
        ].some(([a, b]) => a! >= 0 && b! >= 0 && a! < w && b! < h && was[b! * w + a!] === step - 1);
        if (touches) near[y * w + x] = step;
      }
  }
  return { width: w, height: h, pixels: near.map((d) => (d > 0 && d <= width ? colour : null)) };
};
