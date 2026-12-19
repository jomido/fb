import { describe, expect, it } from 'vite-plus/test';
import { HZ } from '../plays/strip';
import {
  advance,
  formatParams,
  parseParams,
  seek,
  shownTick,
  startOf,
  stepTicks,
  toggle,
} from './playback';

describe('playback', () => {
  it('plays at its speed and stops at the last tick', () => {
    const p = startOf(100);
    expect(shownTick(advance(p, 0.5))).toBe(HZ / 2);
    expect(shownTick(advance({ ...p, speed: 0.25 }, 1))).toBe(HZ / 4);
    const end = advance(p, 10);
    expect([end.tick, end.playing]).toEqual([99, false]);
    expect(advance(end, 1)).toBe(end);
  });

  it('pauses on a whole tick, and plays again from the start at the end', () => {
    const paused = toggle(advance(startOf(100), 0.51));
    expect([paused.playing, paused.tick]).toEqual([false, 30]);
    expect(toggle(seek(paused, 99))).toMatchObject({ playing: true, tick: 0 });
  });

  it('seeks and steps paused, inside the strip', () => {
    const p = startOf(100);
    expect(seek(p, 250)).toMatchObject({ tick: 99, playing: false });
    expect(stepTicks(seek(p, 5), -10).tick).toBe(0);
    expect(stepTicks(seek(p, 5), 1).tick).toBe(6);
  });

  it('a one-tick strip does not play', () => {
    expect(startOf(1).playing).toBe(false);
  });
});

describe("the page's URL", () => {
  it('round-trips, leaving defaults out', () => {
    const q =
      '?page=downs&game=abc&seq=12&tick=80&seed=7&seed2=9&zoom=8&dir=left&speed=0.25&f.down=3&f.outcome=sack&q=deep+left';
    const p = parseParams(new URLSearchParams(q));
    expect(p).toEqual({
      game: 'abc',
      seq: 12,
      tick: 80,
      seed: 7,
      seed2: 9,
      zoom: 8,
      dir: 'left',
      speed: 0.25,
      search: { picks: { down: '3', outcome: 'sack' }, text: 'deep left' },
    });
    expect(formatParams(p)).toBe(q);
    expect(formatParams(parseParams(new URLSearchParams('?page=downs&zoom=3&seq=x')))).toBe(
      '?page=downs',
    );
  });
});
