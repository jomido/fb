import { describe, expect, it } from 'vite-plus/test';
import { laneRange } from './geometry';
import { sharp } from './script';
import {
  DOWN_TO_WHISTLE,
  RUN_PACE,
  TRAIL_NEAR,
  endSignal,
  finish,
  runTicks,
  safetySignal,
  trail,
} from './tackle';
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

  it('stops and turns first when he is running the other way, and is sooner running his', () => {
    const base = { from: [0, 0] as const, start: 100, end: [-20, 0] as const, tacklers: [] };
    const still = finish({ ...base, record: null, how: 'score' });
    const turning = finish({ ...base, record: null, how: 'score', moving: [7, 0] });
    const along = finish({ ...base, record: null, how: 'score', moving: [-7, 0] });
    expect(turning.meet).toBeGreaterThan(still.meet + HZ);
    expect(along.meet).toBeLessThan(still.meet);
  });

  it('leaves him room to reach the sideline before an untimed whistle, not a timed one', () => {
    const base = { from: [0, 0] as const, start: 100, end: [5, 20] as const, tacklers: [] };
    const untimed = finish({ ...base, record: null, how: 'out' });
    const timed = finish({ ...base, record: 400, how: 'out' });
    expect(untimed.whistle).toBeGreaterThan(untimed.downTick + DOWN_TO_WHISTLE);
    expect(timed.whistle).toBe(400 + DOWN_TO_WHISTLE);
  });
});

describe('the signal at the end of a carry', () => {
  const to = (end: [number, number], how: 'tackle' | 'out' | 'score') =>
    finish({ from: [0, 0], start: 100, end, tacklers: [[2, 0]], record: 300, how });

  it('is the referee`s for a touchdown, and none for a tackle', () => {
    expect(endSignal(to([10, 0], 'score'))).toMatchObject({ state: 'touchdown' });
    expect(endSignal(to([10, 0], 'score'))?.by).toBeUndefined();
    expect(endSignal(to([10, 0], 'tackle'))).toBeUndefined();
  });

  it('is the judge`s on that sideline, stopping the clock, out of bounds', () => {
    expect(endSignal(to([10, -26], 'out'))).toMatchObject({ state: 'timeOut', by: 'LJ' });
    expect(endSignal(to([10, 26], 'out'))).toMatchObject({ state: 'timeOut', by: 'DJ' });
  });

  it('is a safety when the offense`s carry dies in its own end zone', () => {
    const f = to([-6, 0], 'tackle');
    expect(safetySignal(f, true, 5)).toMatchObject({ state: 'safety', from: f.whistle });
    expect(safetySignal(f, true, 20)).toBeUndefined();
    expect(safetySignal(f, false, 5)).toBeUndefined();
    expect(safetySignal(to([-6, 0], 'score'), true, 5)).toBeUndefined();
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

describe('a man trailing the ball', () => {
  it('goes after it at his pace, to a few yards off it, facing it', () => {
    const go = trail([0, 0], [20, 0], 5);
    expect(go).toEqual({ to: [20 - TRAIL_NEAR, 0], pace: 5, face: [20, 0] });
  });

  it('stays where he is once he is near it', () => {
    expect(trail([18, 1], [20, 0], 5)).toEqual({ to: [18, 1], face: [20, 0] });
  });
});
