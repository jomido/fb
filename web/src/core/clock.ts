/**
 * THE FIXED-STEP CLOCK, pure. The sim advances in exact STEPs; the frame's
 * wall time accumulates and is spent a step at a time, and the remainder
 * becomes the render's interpolation `alpha`.
 *
 * Catch-up is CAPPED at MAX_STEPS and the time past it DROPPED: a frame
 * over budget would otherwise schedule more steps next frame and spiral.
 * Under load the sim slows visibly instead of freezing.
 */

export const STEP = 1 / 60;
export const MAX_STEPS = 3;

export type ClockTick = {
  /** Accumulated time carried to the next frame, always < step. */
  acc: number;
  /** Fixed steps to run this frame, 0..maxSteps. */
  steps: number;
  /** Fraction [0, 1) of the next step already elapsed. */
  alpha: number;
  /** Whether time past the cap was thrown away. */
  dropped: boolean;
};

export const advanceClock = (
  acc: number,
  dt: number,
  step = STEP,
  maxSteps = MAX_STEPS,
): ClockTick => {
  let left = acc + Math.max(0, dt);
  let steps = 0;
  while (left >= step && steps < maxSteps) {
    left -= step;
    steps++;
  }
  const dropped = left >= step;
  if (dropped) left %= step;
  return { acc: left, steps, alpha: left / step, dropped };
};
