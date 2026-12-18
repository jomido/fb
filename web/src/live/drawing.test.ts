import { describe, expect, it } from 'vite-plus/test';
import { FIXTURE } from '../plays/fixture';
import type { Down } from '../plays/down';
import type { ActionStrip } from '../plays/strip';
import { seedOf } from '../plays/choreograph';
import { createDrawingOf } from './drawing';
import { type DownOut, EMPTY, type LiveState } from './state';

const down: Down = { ...FIXTURE[0]!.down, yardline: 30, hash: -3 };
const STRIP = { ticks: 1 } as ActionStrip;

const at = (out: Partial<DownOut> = {}): LiveState => ({
  ...EMPTY,
  game: 'g',
  down: {
    out: { seq: 9, qtr: 2, offense: 'home', down, lead: 0.75, live: 5, ...out },
    age: 0,
  },
});

describe('the down the field draws', () => {
  it('is the latest down choreographed, snapped on its spot, going its way', () => {
    const seeds: number[] = [];
    const drawingOf = createDrawingOf((_, seed) => (seeds.push(seed), STRIP));
    expect(drawingOf(at())).toEqual({
      seq: 9,
      strip: STRIP,
      spot: { yardline: 30, hash: -3 },
      offense: 'home',
      left: true,
    });
    expect(seeds).toEqual([seedOf('g', down)]);
  });

  it('is choreographed once a down, however often the field asks', () => {
    let made = 0;
    const drawingOf = createDrawingOf(() => (made++, STRIP));
    drawingOf(at());
    drawingOf(at());
    expect(made).toBe(1);
    drawingOf(at({ seq: 10 }));
    expect(made).toBe(2);
  });

  it('is none with no down, one the record cannot tell, or one not drawn yet', () => {
    expect(createDrawingOf(() => STRIP)(EMPTY)).toBeNull();
    expect(createDrawingOf(() => STRIP)(at({ down: null }))).toBeNull();
    expect(createDrawingOf(() => null)(at())).toBeNull();
  });
});
