import { describe, expect, it } from 'vite-plus/test';
import { ROOM, separate } from './crowd';
import type { Pose } from './strip';

const TICKS = 120;
/** A body walking from `a` to `b` over the ticks, in `state`. */
const path = (a: [number, number], b: [number, number], state = 'run'): Pose<string>[] =>
  Array.from({ length: TICKS }, (_, t) => ({
    x: a[0] + ((b[0] - a[0]) * t) / (TICKS - 1),
    y: a[1] + ((b[1] - a[1]) * t) / (TICKS - 1),
    facing: 'E',
    state,
    frame: 0,
    hand: 'right',
  }));
const gap = (p: Pose<string>[][], t: number): number =>
  Math.hypot(p[0]![t]!.x - p[1]![t]!.x, p[0]![t]!.y - p[1]![t]!.y);

describe('separate', () => {
  it('parts two teammates converging on one spot', () => {
    const out = separate(
      [
        { team: 'defense', poses: path([0, -3], [5, 0]), pinned: 0 },
        { team: 'defense', poses: path([0, 3], [5, 0]), pinned: 0 },
      ],
      TICKS,
    );
    expect(gap(out, TICKS - 1)).toBeGreaterThan(ROOM - 0.01);
  });

  it('never moves a pinned body, and moves the other aside', () => {
    const carrier = path([0, 0], [6, 0]);
    const out = separate(
      [
        { team: 'offense', poses: carrier, pinned: TICKS },
        { team: 'offense', poses: path([0, 0.2], [6, 0.2]), pinned: 0 },
      ],
      TICKS,
    );
    expect(out[0]).toEqual(carrier);
    expect(gap(out, TICKS - 1)).toBeGreaterThan(ROOM - 0.01);
  });

  it('lets opponents locked in a block touch', () => {
    const a = path([0, 0], [0, 0], 'block');
    const b = path([0.5, 0], [0.5, 0], 'anchor');
    const out = separate(
      [
        { team: 'offense', poses: a, pinned: 0 },
        { team: 'defense', poses: b, pinned: 0 },
      ],
      TICKS,
    );
    expect(out).toEqual([a, b]);
  });

  it('shoulders aside, never jumps', () => {
    const out = separate(
      [
        { team: 'defense', poses: path([0, 0], [0, 0], 'idle'), pinned: 0 },
        { team: 'defense', poses: path([0, 0], [0, 0], 'idle'), pinned: 0 },
      ],
      TICKS,
    );
    for (const poses of out)
      for (let t = 1; t < TICKS; t++)
        expect(
          Math.hypot(poses[t]!.x - poses[t - 1]!.x, poses[t]!.y - poses[t - 1]!.y),
        ).toBeLessThan(0.13);
    expect(gap(out, TICKS - 1)).toBeGreaterThan(ROOM - 0.01);
  });
});
