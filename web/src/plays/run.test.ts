import { describe, expect, it } from 'vite-plus/test';
import { choreograph, seedOf } from './choreograph';
import { factsBroken } from './facts';
import { FIXTURE } from './fixture';
import { schemeOf } from './run';

const run = { sneak: false, plain: true, side: 1, gap: 'tackle', room: 60, pick: 0.5 } as const;

describe('a run`s scheme', () => {
  it('is a sneak when the record charts one, whatever else', () => {
    expect(schemeOf({ ...run, sneak: true })).toBe('sneak');
    expect(schemeOf({ ...run, sneak: true, plain: false, pick: 0.1 })).toBe('sneak');
  });

  it('is zone for anything but a handoff to a back for a gain', () => {
    for (const pick of [0.1, 0.5, 0.9])
      expect(schemeOf({ ...run, plain: false, pick })).toBe('zone');
  });

  it('is a draw only inside, and only with time to spare for its late handoff', () => {
    expect(schemeOf({ ...run, side: 0, gap: null, pick: 0.1 })).toBe('draw');
    expect(schemeOf({ ...run, gap: 'guard', pick: 0.1 })).toBe('draw');
    expect(schemeOf({ ...run, gap: 'guard', pick: 0.1, room: 10 })).toBe('zone');
    expect(schemeOf({ ...run, gap: 'end', pick: 0.1 })).toBe('zone');
  });

  it('is power only to a side, inside the end', () => {
    expect(schemeOf(run)).toBe('power');
    expect(schemeOf({ ...run, gap: 'end' })).toBe('zone');
    expect(schemeOf({ ...run, side: 0, gap: null })).toBe('zone');
  });

  it('draws a handoff the same way every time, and meets its facts at other seeds', () => {
    const down = FIXTURE.find((f) => f.name === '2019 handoff tackle')!.down;
    const seed = seedOf('g1', down);
    expect(choreograph(down, seed)).toEqual(choreograph(down, seed));
    // Other seeds choose other schemes.
    for (let n = 0; n < 6; n++) {
      const strip = choreograph(down, seed + n * 256 * 83);
      expect(strip && factsBroken(down, strip)).toEqual([]);
    }
  });
});
