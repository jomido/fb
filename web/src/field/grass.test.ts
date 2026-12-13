import { describe, expect, it } from 'vite-plus/test';
import { FEATURE_SPRITES, MARKS, markChance } from './grass';

const CHARS = /^[.+^\-=YyWwLlPpDd]+$/;

/** Pixels with no painted neighbour, diagonals included: noise (pixel-art.md, section 4). */
const lonePixels = (rows: readonly string[]): string[] => {
  const on = (x: number, y: number): boolean => (rows[y]?.[x] ?? '.') !== '.';
  const out: string[] = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!on(x, y)) continue;
      let n = 0;
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) if ((i || j) && on(x + i, y + j)) n++;
      if (n === 0) out.push(`${x},${y}`);
    }
  });
  return out;
};

const wellFormed = (rows: readonly string[]): void => {
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    expect(row).toHaveLength(rows[0]!.length);
    expect(row).toMatch(CHARS);
  }
};

describe('grass texture marks', () => {
  it.each(MARKS.map((m) => [m.join('/'), m] as const))('%s is a cluster', (_, mark) => {
    wellFormed(mark);
    expect(lonePixels(mark)).toEqual([]);
  });

  it('thins out as the view zooms out', () => {
    expect(markChance(5)).toBeLessThan(markChance(8));
    expect(markChance(8)).toBeLessThan(markChance(16));
    expect(markChance(32)).toBe(markChance(16));
  });
});

describe.each(Object.entries(FEATURE_SPRITES))('the %s sprites', (_, { large, small }) => {
  it('are well formed, with no lone pixels', () => {
    for (const rows of [large, small]) {
      wellFormed(rows);
      expect(lonePixels(rows)).toEqual([]);
    }
  });

  it('are drawn smaller for the zoomed-out levels', () => {
    expect(small.length * small[0]!.length).toBeLessThan(large.length * large[0]!.length);
  });
});
