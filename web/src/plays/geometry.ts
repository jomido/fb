/**
 * Points and the field, in the strip's frame (strip.ts): yards, `x` downfield from the line
 * of scrimmage (the offense attacks +x), `y` across from the ball, + to the offense's right.
 */

import type { Point } from './strip';

export const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
export const scale = (a: Point, k: number): Point => [a[0] * k, a[1] * k];
export const dist = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lerp = (a: Point, b: Point, s: number): Point => [
  a[0] + (b[0] - a[0]) * s,
  a[1] + (b[1] - a[1]) * s,
];

/** Half the field's width: 160 feet. */
export const HALF_WIDTH = 160 / 6;

/** The sideline on a side (-1 the offense's left, +1 its right), for a ball `hash` from the middle. */
export const sideline = (hash: number, side: -1 | 1): number => side * HALF_WIDTH - hash;

/** The middle of the field across, for a ball `hash` from it. */
export const middle = (hash: number): number => -hash;
