/**
 * THE LOOP, the shell around the clock: once per display frame it asks the
 * clock how many fixed steps to run, runs them, then renders once with the
 * interpolation alpha. Timings are refilled every frame (two clock reads).
 */

import type { Ticker } from 'pixi.js';
import { STEP, advanceClock } from './clock';

export type FrameTimings = {
  frameMs: number;
  simMs: number;
  renderMs: number;
  steps: number;
  dropped: boolean;
};

export type LoopHooks = {
  /** One fixed sim step of STEP seconds. */
  step: (dt: number) => void;
  /** One display frame: alpha in [0, 1), frameDt the real elapsed seconds (capped). */
  render: (alpha: number, frameDt: number) => void;
};

export type Loop = { readonly timings: FrameTimings; stop: () => void };

export const startLoop = (ticker: Ticker, hooks: LoopHooks): Loop => {
  const timings: FrameTimings = { frameMs: 0, simMs: 0, renderMs: 0, steps: 0, dropped: false };
  let acc = 0;

  const frame = (t: Ticker): void => {
    const simStart = performance.now();
    const tick = advanceClock(acc, t.deltaMS / 1000);
    acc = tick.acc;
    for (let i = 0; i < tick.steps; i++) hooks.step(STEP);
    const renderStart = performance.now();
    hooks.render(tick.alpha, Math.min(0.1, t.deltaMS / 1000));
    const renderEnd = performance.now();
    timings.frameMs = t.deltaMS;
    timings.simMs = renderStart - simStart;
    timings.renderMs = renderEnd - renderStart;
    timings.steps = tick.steps;
    timings.dropped = tick.dropped;
  };

  ticker.add(frame);
  return { timings, stop: () => void ticker.remove(frame) };
};
