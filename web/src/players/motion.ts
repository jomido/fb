/**
 * TURNING AND STEPPING: how a player's drawing follows its movement, pure.
 *
 * - Facing is one of eight (body.ts). A player turning never skips a
 *   facing: it sweeps through each 45 degrees in turn, holding each for
 *   TURN_TICKS, so a reversal takes four steps and reads as a turn, not a pop.
 * - A runner's turn of 135 degrees or more is a CUT instead: a drawn plant
 *   (poses.ts, `cut`) leaning into the new direction, after which the
 *   facing has already come two steps round (`sharpTurn`, `turnBy`).
 * - Facing and direction of travel are separate: a player who keeps facing
 *   one way runs, backpedals or shuffles by the angle between the two
 *   (`gaitFor`). Shuffles and cuts are drawn to the right; to the left is
 *   the flipped drawing (hand 'left').
 * - Stride cycles (walk, run) advance a frame per STRIDE_PX travelled, so
 *   feet don't slide at any speed; other states advance by their ticks.
 */

import { FACINGS, type Facing } from './body';
import type { Hand } from './sprite';

/** Ticks held on each facing while turning. */
export const TURN_TICKS = 3;
/** Art px travelled per frame of a stride cycle; states not listed take RUN_STRIDE. */
export const STRIDE_PX: Readonly<Record<string, number>> = {
  walk: 4,
  backpedal: 4,
  shuffle: 5,
  passSet: 5,
};
export const RUN_STRIDE = 6;
export const strideOf = (state: string): number => STRIDE_PX[state] ?? RUN_STRIDE;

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

/** `n` facings round, counter-clockwise for positive `n`. */
export const turnBy = (f: Facing, n: number): Facing =>
  FACINGS[(((FACINGS.indexOf(f) + n) % 8) + 8) % 8]!;

/** The side a runner cuts to when turning from `from` to `to`, or null when the turn is gentle enough to sweep. */
export const sharpTurn = (from: Facing, to: Facing): Hand | null => {
  const d = (((FACINGS.indexOf(to) - FACINGS.indexOf(from)) % 8) + 8) % 8;
  if (d === 3) return 'left';
  if (d === 4 || d === 5) return 'right';
  return null;
};

/** How a player facing `facing` moves along (dx, dy): forward, back, or sideways (and to which side). */
export const gaitFor = (
  facing: Facing,
  dx: number,
  dy: number,
): { state: 'run' | 'backpedal' | 'shuffle'; hand: Hand } => {
  const a = (FACINGS.indexOf(facing) * Math.PI) / 4;
  const len = Math.hypot(dx, dy) || 1;
  const ahead = (dx * Math.cos(a) - dy * Math.sin(a)) / len;
  const right = dx * Math.sin(a) + dy * Math.cos(a);
  if (ahead > Math.cos((3 * Math.PI) / 8)) return { state: 'run', hand: 'right' };
  if (ahead < -Math.cos((3 * Math.PI) / 8)) return { state: 'backpedal', hand: 'right' };
  return { state: 'shuffle', hand: right >= 0 ? 'right' : 'left' };
};
