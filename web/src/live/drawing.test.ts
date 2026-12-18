import { describe, expect, it } from 'vite-plus/test';
import { FIXTURE } from '../plays/fixture';
import type { Down } from '../plays/down';
import type { ActionStrip } from '../plays/strip';
import { seedOf } from '../plays/choreograph';
import { createDrawings } from './drawing';
import { type DownOut, EMPTY, type LiveState } from './state';

const down: Down = { ...FIXTURE[0]!.down, yardline: 30, hash: -3 };
const STRIP = { ticks: 1, whistle: 99 } as ActionStrip;

const out = (over: Partial<DownOut> = {}): DownOut => ({
  seq: 9,
  qtr: 2,
  offense: 'home',
  down,
  lead: 0.75,
  live: 5,
  ...over,
});
const at = (over: Partial<DownOut> = {}): LiveState => ({
  ...EMPTY,
  game: 'g',
  down: { out: out(over), age: 0, whistle: null },
});

describe('the down the field draws', () => {
  it('is the latest down choreographed, snapped on its spot, going its way', () => {
    const seeds: number[] = [];
    const { drawingOf } = createDrawings((_, seed) => (seeds.push(seed), STRIP));
    expect(drawingOf(at())).toEqual({
      seq: 9,
      strip: STRIP,
      spot: { yardline: 30, hash: -3 },
      offense: 'home',
      left: true,
    });
    expect(seeds).toEqual([seedOf('g', down)]);
  });

  it('is choreographed once a down, however often the field and the state ask', () => {
    let made = 0;
    const { drawingOf, whistleOf } = createDrawings(() => (made++, STRIP));
    expect(whistleOf('g', out())).toBe(99);
    drawingOf(at());
    drawingOf(at());
    expect(made).toBe(1);
    drawingOf(at({ seq: 10 }));
    expect(made).toBe(2);
  });

  it('is none with no down, one the record cannot tell, or one not drawn yet', () => {
    expect(createDrawings(() => STRIP).drawingOf(EMPTY)).toBeNull();
    expect(createDrawings(() => STRIP).drawingOf(at({ down: null }))).toBeNull();
    expect(createDrawings(() => null).drawingOf(at())).toBeNull();
    expect(createDrawings(() => null).whistleOf('g', out())).toBeNull();
  });
});
