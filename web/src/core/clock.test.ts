import { describe, expect, it } from 'vite-plus/test';
import { MAX_STEPS, STEP, advanceClock } from './clock';

describe('advanceClock', () => {
  it('runs no step and carries time below one step', () => {
    const t = advanceClock(0, STEP / 2);
    expect(t.steps).toBe(0);
    expect(t.alpha).toBeCloseTo(0.5);
  });
  it('carries the remainder into alpha', () => {
    const t = advanceClock(0, STEP * 2.25);
    expect(t.steps).toBe(2);
    expect(t.alpha).toBeCloseTo(0.25);
    expect(t.dropped).toBe(false);
  });
  it('accumulates across frames', () => {
    const a = advanceClock(0, STEP * 0.6);
    const b = advanceClock(a.acc, STEP * 0.6);
    expect(a.steps + b.steps).toBe(1);
    expect(b.alpha).toBeCloseTo(0.2);
  });
  it('caps catch-up and drops the rest, keeping alpha continuous', () => {
    const t = advanceClock(0, STEP * 10.5);
    expect(t.steps).toBe(MAX_STEPS);
    expect(t.dropped).toBe(true);
    expect(t.acc).toBeLessThan(STEP);
    expect(t.alpha).toBeCloseTo(0.5);
  });
  it('ignores negative time', () => {
    expect(advanceClock(0, -1).steps).toBe(0);
  });
  it('averages to one step per 60Hz frame', () => {
    let acc = 0;
    let steps = 0;
    for (let i = 0; i < 600; i++) {
      const t = advanceClock(acc, 1 / 60);
      acc = t.acc;
      steps += t.steps;
    }
    expect(Math.abs(steps - 600)).toBeLessThanOrEqual(1);
  });
});
