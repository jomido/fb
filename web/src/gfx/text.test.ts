import { describe, expect, it } from 'vite-plus/test';
import { m5x7, m6x11 } from './fonts';
import { type PixelFont, layoutText, lineWidth, maskRows, wrap } from './text';

// A 2-glyph toy font: 'I' is a 1x3 bar, 'L' a 2x3 corner; ascent 3, no descent.
const toy: PixelFont = {
  name: 'toy',
  ascent: 3,
  descent: 0,
  lineHeight: 4,
  glyphs: {
    I: { advance: 2, x: 0, y: 0, rows: ['#', '#', '#'] },
    L: { advance: 3, x: 0, y: 0, rows: ['#.', '#.', '##'] },
    ' ': { advance: 2, x: 0, y: 0, rows: [] },
    '?': { advance: 2, x: 0, y: 0, rows: ['#', '.', '#'] },
  },
};

describe('layout', () => {
  it('places glyphs by advance', () => {
    expect(maskRows(layoutText(toy, 'IL'))).toEqual(['#.#..', '#.#..', '#.##.']);
  });
  it('adds letter spacing between glyphs only', () => {
    expect(lineWidth(toy, 'IL', 1)).toBe(6);
    expect(lineWidth(toy, '', 1)).toBe(0);
  });
  it('stacks lines by line height', () => {
    expect(maskRows(layoutText(toy, 'I\nI'))).toEqual(['#.', '#.', '#.', '..', '#.', '#.', '#.']);
  });
  it('aligns lines', () => {
    expect(maskRows(layoutText(toy, 'LL\nI', { align: 'right' })).at(-1)).toBe('....#.');
    expect(maskRows(layoutText(toy, 'LL\nI', { align: 'center' })).at(-1)).toBe('..#...');
  });
  it('falls back to ? for unknown characters', () => {
    expect(maskRows(layoutText(toy, 'Z'))).toEqual(['#.', '..', '#.']);
  });
});

describe('wrap', () => {
  it('breaks at spaces to fit', () => {
    expect(wrap(toy, 'I I I I', 6)).toEqual(['I I', 'I I']);
  });
  it('keeps an overlong word whole', () => {
    expect(wrap(toy, 'LLLL I', 4)).toEqual(['LLLL', 'I']);
  });
  it('honours newlines', () => {
    expect(wrap(toy, 'I\nI I', 100)).toEqual(['I', 'I I']);
  });
});

describe('the real fonts', () => {
  it('m5x7 capitals are 5x7, on the baseline', () => {
    const A = m5x7.glyphs.A!;
    expect(A.rows).toHaveLength(7);
    expect(A.rows.every((r) => r.length === 5)).toBe(true);
    expect(A.y + A.rows.length).toBe(m5x7.ascent);
  });
  it('m6x11 capitals are 11 tall', () => {
    expect(m6x11.glyphs.A!.rows).toHaveLength(11);
  });
  it('descenders sit below the baseline', () => {
    const g = m5x7.glyphs.g!;
    expect(g.y + g.rows.length - m5x7.ascent).toBe(m5x7.descent);
  });
  it('both cover printable ASCII', () => {
    for (const font of [m5x7, m6x11])
      for (let c = 0x20; c < 0x7f; c++)
        expect(font.glyphs[String.fromCharCode(c)], `${font.name} ${c}`).toBeDefined();
  });
});
