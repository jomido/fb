import { describe, expect, it } from 'vite-plus/test';
import { laneRange } from './geometry';
import { sharp } from './script';
import { DOWN_TO_WHISTLE, RUN_PACE, finish, runTicks } from './tackle';
import { HZ } from './strip';

describe('the end of a carry', () => {
  it('takes longer from a standstill than at speed, and longer the further', () => {
    expect(runTicks(10, RUN_PACE, 6)).toBeGreaterThan(Math.round((10 / RUN_PACE) * HZ));
    expect(runTicks(20, RUN_PACE, 6)).toBeGreaterThan(runTicks(10, RUN_PACE, 6));
  });

  it('meets him short of the spot and drives him onto it by the record`s whistle', () => {
    const f = finish({ from: [0, 0], start: 100, end: [10, 0], tacklers: [[12, 0]], record: 400 });
    expect(f.contact[0]).toBeLessThan(10);
    expect(f.meet).toBeGreaterThanOrEqual(100 + runTicks(f.contact[0], RUN_PACE, 6));
    expect(f.downTick).toBe(400);
    expect(f.whistle).toBe(400 + DOWN_TO_WHISTLE);
  });

  it('goes past the record when he cannot get there sooner', () => {
    const f = finish({ from: [0, 0], start: 100, end: [40, 0], tacklers: [[45, 0]], record: 150 });
    expect(f.downTick).toBeGreaterThan(150);
  });

  it('drives a sacked passer back: met in front of the spot', () => {
    const f = finish({
      from: [-7, 0],
      start: 100,
      end: [-9, 0],
      tacklers: [[0, 0]],
      record: 300,
      pushed: [-1, 0],
    });
    expect(f.contact[0]).toBeGreaterThan(-9);
  });
});

describe('the way a man runs', () => {
  it('turns sharply past 60 degrees', () => {
    expect(sharp([0, 0], [10, 0], [10, 5])).toBe(true);
    expect(sharp([0, 0], [10, 0], [15, 2])).toBe(false);
  });

  it('keeps a lane on its side, two yards in from the sidelines', () => {
    const [lo, hi] = laneRange('left', 0);
    expect(hi).toBeLessThan(0);
    expect(lo).toBeCloseTo(-(160 / 6 - 2));
    expect(laneRange('middle', 3)).toEqual([-2.5, 2.5]);
  });
});
