import { describe, expect, it } from 'vite-plus/test';
import { RULES, rulesBroken } from './rules';
import type { ActionStrip, BallPose, Pose, Track } from './strip';

const TICKS = 300;
const THROW = 60;
const WHISTLE = 250;

/** A man from (x0, y0) at the throw to (x1, y1) at the whistle, still before and after. */
const track = (
  id: string,
  team: 'offense' | 'defense',
  pos: string,
  [x0, y0]: readonly [number, number],
  [x1, y1]: readonly [number, number],
): Track => ({
  actor: { kind: 'player', id, team, pos, build: 'normal', skin: 0 },
  poses: Array.from({ length: TICKS }, (_, t): Pose => {
    const k = Math.max(0, Math.min(1, (t - THROW) / (WHISTLE - THROW)));
    return {
      x: x0 + (x1 - x0) * k,
      y: y0 + (y1 - y0) * k,
      facing: 'E',
      state: 'idle',
      frame: 0,
      hand: 'right',
    };
  }),
});

/** The ball goes from the passer to (ex, ey) by the whistle. */
const strip = (
  tracks: Track[],
  [ex, ey]: readonly [number, number],
  whistle = WHISTLE,
): ActionStrip => ({
  ticks: TICKS,
  snap: 30,
  whistle,
  tracks,
  ball: Array.from({ length: TICKS }, (_, t): BallPose => {
    const k = Math.max(0, Math.min(1, (t - THROW) / (whistle - THROW)));
    return { x: -5 + (ex + 5) * k, y: ey * k, height: 1, holder: null, flight: null };
  }),
  flags: [],
  feats: [],
  failures: [],
  events: [
    { tick: 30, kind: 'snap', text: '' },
    { tick: THROW, kind: 'throw', text: '' },
    { tick: whistle, kind: 'whistle', text: '' },
  ],
});

describe('1. linemen stand around after a pass', () => {
  const rule = RULES.find((r) => r.id === 'linemenStand')!;

  it('is broken by a lineman who stays put while the play runs on downfield', () => {
    const s = strip(
      [
        track('p1', 'offense', 'G', [-1, 1], [-0.5, 1]),
        track('p2', 'offense', 'T', [-1, 3], [6, 5]),
        track('p3', 'defense', 'DE', [1, 3], [1, 3]), // a defender is another rule's
        track('p4', 'offense', 'WR', [0, 10], [0, 10]),
      ],
      [20, 4],
    );
    expect(rule.check(s)).toEqual([{ rule: 'linemenStand', who: 'p1', from: THROW, to: WHISTLE }]);
    expect(rulesBroken(s)).toEqual(rule.check(s));
  });

  it('is kept by linemen who go after the ball', () => {
    const s = strip([track('p1', 'offense', 'C', [-1, 0], [8, 2])], [20, 4]);
    expect(rule.check(s)).toEqual([]);
  });

  it('is kept when the ball ends near, or dies soon after the throw', () => {
    expect(rule.check(strip([track('p1', 'offense', 'G', [-1, 1], [-1, 1])], [5, 2]))).toEqual([]);
    const quick = strip([track('p1', 'offense', 'G', [-1, 1], [-1, 1])], [20, 4], THROW + 60);
    expect(rule.check(quick)).toEqual([]);
  });

  it('is kept when the ball falls incomplete soon after the throw, the whistle later', () => {
    const s = strip([track('p1', 'offense', 'G', [-1, 1], [-1, 1])], [20, 4]);
    const events = [...s.events, { tick: THROW + 40, kind: 'incomplete', text: '' }];
    expect(rule.check({ ...s, events })).toEqual([]);
    // Incomplete late, after a long hang, it still counts, to the incompletion.
    const late = [...s.events, { tick: THROW + 120, kind: 'incomplete', text: '' }];
    expect(rule.check({ ...s, events: late })).toEqual([
      { rule: 'linemenStand', who: 'p1', from: THROW, to: THROW + 120 },
    ]);
  });

  it('is kept by a down with no throw', () => {
    const s = strip([track('p1', 'offense', 'G', [-1, 1], [-1, 1])], [20, 4]);
    expect(rule.check({ ...s, events: s.events.filter((e) => e.kind !== 'throw') })).toEqual([]);
  });
});
