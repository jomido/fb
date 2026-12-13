import { describe, expect, it } from 'vite-plus/test';
import { ramp } from './palette';
import { colourCounts, parsePixmap, pixelAt, pixmapRgba } from './pixmap';

const legend = { a: ramp('ink', 0), b: ramp('sky', 3) };

describe('parsePixmap', () => {
  it('maps characters to colours and . to clear', () => {
    const p = parsePixmap(['ab', '.a'], legend);
    expect([p.width, p.height]).toEqual([2, 2]);
    expect(p.pixels).toEqual([ramp('ink', 0), ramp('sky', 3), null, ramp('ink', 0)]);
    expect(pixelAt(p, 1, 0)).toBe(ramp('sky', 3));
    expect(pixelAt(p, 5, 0)).toBeNull();
  });

  it('refuses ragged rows, unknown characters, off-palette colours and a legend for .', () => {
    expect(() => parsePixmap(['ab', 'a'], legend)).toThrow(/row 1/);
    expect(() => parsePixmap(['ax'], legend)).toThrow(/'x'/);
    expect(() => parsePixmap(['a'], { a: 0x123456 })).toThrow(/palette/);
    expect(() => parsePixmap(['a'], { '.': ramp('ink', 0) })).toThrow(/clear/);
  });
});

it('counts colours, most used first', () => {
  expect(colourCounts(parsePixmap(['abb.'], legend))).toEqual([
    [ramp('sky', 3), 2],
    [ramp('ink', 0), 1],
  ]);
});

it('rgba is opaque or clear, never between', () => {
  const rgba = pixmapRgba(parsePixmap(['b.'], legend));
  expect([...rgba]).toEqual([0x4d, 0x9b, 0xe6, 255, 0, 0, 0, 0]);
});
