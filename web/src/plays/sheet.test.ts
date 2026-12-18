import { describe, expect, it } from 'vite-plus/test';
import { sheetOf, sheetTicks } from './sheet';
import type { ActionStrip } from './strip';
import type { DownView } from './view';

/** A view whose every frame is filled with its tick. */
const view = (ticks: number): DownView => ({
  strip: { ticks } as ActionStrip,
  frameAt: (_zoom, tick) => ({ pixels: new Uint32Array(6).fill(tick), halo: null }),
  screenAt: () => [0, 0],
});

describe('a contact sheet', () => {
  it('shows every few ticks and the last', () => {
    expect(sheetTicks(100, 30)).toEqual([0, 30, 60, 90, 99]);
    expect(sheetTicks(91, 30)).toEqual([0, 30, 60, 90]);
    expect(sheetTicks(100, 30, 40, 80)).toEqual([40, 70, 79]);
  });

  it('lays the frames out in rows, left to right', () => {
    const s = sheetOf(view(70), [3, 2], 8, 30, 2);
    expect([s.width, s.height]).toEqual([6, 4]);
    const row = (left: number, right: number): number[] => [left, left, left, right, right, right];
    expect([...s.pixels]).toEqual([row(0, 30), row(0, 30), row(60, 69), row(60, 69)].flat());
  });
});
