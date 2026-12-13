/**
 * TURNING AND STEPPING: how a player's drawing follows its movement, pure.
 *
 * - Facing is one of eight (body.ts). A player turning never skips a
 *   facing: it sweeps through each 45 degrees in turn, holding each for
 *   TURN_TICKS, so a reversal takes four steps and reads as a turn, not a pop.
 * - Facing and direction of travel are separate: a backpedalling DB faces
 *   upfield and moves down it. Until backpedal and shuffle are drawn, the
 *   facing follows travel.
 * - Stride cycles (walk, run) advance a frame per STRIDE_PX travelled, so
 *   feet don't slide at any speed; other states advance by their ticks.
 */

import { FACINGS, type Facing } from './body';

/** Ticks held on each facing while turning. */
export const TURN_TICKS = 3;
/** Art px travelled per frame of a stride cycle. */
export const STRIDE_PX: Readonly<Record<'walk' | 'run', number>> = { walk: 4, run: 6 };

/** The facing nearest a direction of travel (screen y down). */
export const facingOf = (dx: number, dy: number): Facing => {
  const eighth = Math.round(Math.atan2(-dy, dx) / (Math.PI / 4));
  return FACINGS[((eighth % 8) + 8) % 8]!;
};

/** One facing toward `to`, the shorter way round (counter-clockwise on a tie). */
export const turnToward = (from: Facing, to: Facing): Facing => {
  const [a, b] = [FACINGS.indexOf(from), FACINGS.indexOf(to)];
  const d = (((b - a) % 8) + 8) % 8;
  if (d === 0) return from;
  return FACINGS[(a + (d <= 4 ? 1 : 7)) % 8]!;
};

export type Heading = { readonly facing: Facing; readonly hold: number };

/** One tick of turning toward a target facing. */
export const stepHeading = (h: Heading, target: Facing): Heading => {
  if (h.facing === target) return { facing: target, hold: 0 };
  if (h.hold > 0) return { facing: h.facing, hold: h.hold - 1 };
  return { facing: turnToward(h.facing, target), hold: TURN_TICKS - 1 };
};

/** Frame `index` of a timed animation `ticks` in: loops wrap, one-shots hold their last frame. */
export const frameAt = (durations: readonly number[], ticks: number, loop: boolean): number => {
  const total = durations.reduce((a, b) => a + b, 0);
  let t = loop ? ticks % total : Math.min(ticks, total - 1);
  for (let i = 0; i < durations.length; i++) {
    if (t < durations[i]!) return i;
    t -= durations[i]!;
  }
  return durations.length - 1;
};

/** The frame of a stride cycle after travelling `px`. */
export const strideFrame = (px: number, frames: number, stride: number): number =>
  Math.floor(px / stride) % frames;
