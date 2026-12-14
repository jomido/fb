import { describe, expect, it } from 'vite-plus/test';
import { OUTLINE } from '../players/kit';
import { TRAIL } from '../players/possession';
import { choreograph } from './choreo';
import { EXAMPLES } from './examples';
import {
  HIGHLIGHT_TICKS,
  STREAK_PX,
  THROW_LEAD,
  flagMarker,
  streakPixmap,
  streakPoints,
  streakTicks,
  thrower,
} from './flag';
import type { FlagThrow } from './strip';

const FLAG: FlagThrow = { by: 'U', from: [5, 0], to: [-5, 8], tick: 100 };

describe('the flag', () => {
  it('streaks about the same length on screen at every zoom', () => {
    for (const zoom of [5, 8, 16]) {
      const px = (streakTicks(zoom) * 10 * zoom) / 60;
      expect(Math.abs(px - STREAK_PX), `zoom ${zoom}`).toBeLessThan(2);
    }
  });

  it('streaks from the throw until its tail lands after it', () => {
    expect(streakPoints(FLAG, 0, 16)).toEqual([]);
    const mid = streakPoints(FLAG, 20, 16);
    expect(mid[0]).toEqual([5, 0]); // the whole flight so far
    expect(mid).toHaveLength(21);
    expect(streakPoints(FLAG, 2000, 16)).toEqual([]);
  });

  it('is a line in the trail colours, gold at the flag', () => {
    const s = streakPixmap(
      [
        [0, 0],
        [4, 0],
        [8, 2],
        [12, 4],
      ],
      false,
    )!;
    const colours = new Set(s.pixmap.pixels.filter((c) => c !== null));
    for (const c of colours) expect(TRAIL).toContain(c);
    expect(s.pixmap.pixels[4 * s.pixmap.width + 12]).toBe(TRAIL[0]);
    expect(s.pixmap.pixels[0]).toBe(TRAIL[TRAIL.length - 1]);
  });

  it('far off is a gold square outlined in ink', () => {
    const m = flagMarker(5);
    expect([m.width, m.height]).toEqual([4, 4]);
    expect(m.pixels[0]).toBe(OUTLINE);
    expect(m.pixels[5]).not.toBe(OUTLINE);
    expect(flagMarker(8).width).toBe(5);
  });

  it('lights its thrower, blinking, from the throw for a while', () => {
    const start = FLAG.tick - THROW_LEAD;
    expect(thrower([FLAG], 'U', start - 1)).toBe(false);
    expect(thrower([FLAG], 'U', start)).toBe(true);
    expect(thrower([FLAG], 'R', start)).toBe(false);
    const lit = Array.from({ length: HIGHLIGHT_TICKS }, (_, i) => thrower([FLAG], 'U', start + i));
    expect(lit.filter(Boolean).length).toBeGreaterThan(HIGHLIGHT_TICKS / 2);
    expect(lit.filter((x) => !x).length).toBeGreaterThan(0);
    expect(thrower([FLAG], 'U', start + HIGHLIGHT_TICKS)).toBe(false);
  });

  it('leaves the official where he is when he throws it, toward the fouler', () => {
    const call = EXAMPLES.find((c) => c.id === 'holding')!;
    const s = choreograph(call);
    const [f] = s.flags;
    const pose = (id: string) => s.tracks.find((t) => t.actor.id === id)!.poses[f!.tick]!;
    expect(f!.from).toEqual([pose(f!.by).x, pose(f!.by).y]);
    expect(f!.to).toEqual([pose('RT').x, pose('RT').y]);
  });
});
