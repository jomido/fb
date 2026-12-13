import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vite-plus/test';
import { PALETTE, RAMPS, darker, inPalette, lighter, nearest, ramp, stepAlong } from './palette';

// Lospec's resurrect-64.json, verbatim order.
const LOSPEC =
  '2e222f 3e3546 625565 966c6c ab947a 694f62 7f708a 9babb2 c7dcd0 ffffff 6e2727 b33831 ea4f36 f57d4a ae2334 e83b3b fb6b1d f79617 f9c22b 7a3045 9e4539 cd683d e6904e fbb954 4c3e24 676633 a2a947 d5e04b fbff86 165a4c 239063 1ebc73 91db69 cddf6c 313638 374e4a 547e64 92a984 b2ba90 0b5e65 0b8a8f 0eaf9b 30e1b9 8ff8e2 323353 484a77 4d65b4 4d9be6 8fd3ff 45293f 6b3e75 905ea9 a884f3 eaaded 753c54 a24b6f cf657f ed8099 831c5d c32454 f04f78 f68181 fca790 fdcbb0'
    .split(' ')
    .map((h) => parseInt(h, 16));

const luma = (c: number): number =>
  0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255);

describe('palette', () => {
  it('is exactly Resurrect 64, in order', () => {
    expect(PALETTE).toEqual(LOSPEC);
    expect(new Set(PALETTE).size).toBe(64);
  });

  it('every ramp rises in value', () => {
    for (const colors of Object.values(RAMPS)) {
      const values = colors.map(luma);
      expect(values).toEqual(values.toSorted((a, b) => a - b));
    }
  });

  it('walks ramps, clamped at the ends', () => {
    expect(ramp('leaf', 0)).toBe(0x165a4c);
    expect(ramp('leaf', -1)).toBe(0xcddf6c);
    expect(ramp('leaf', 99)).toBe(0xcddf6c);
    expect(darker(0x1ebc73)).toBe(0x239063);
    expect(lighter(0x1ebc73, 2)).toBe(0xcddf6c);
    expect(darker(0x165a4c)).toBe(0x165a4c);
  });

  it('refuses to step an off-palette colour', () => {
    expect(() => stepAlong(0x123456, 1)).toThrow(/not a palette colour/);
  });

  it('snaps to the nearest palette colour', () => {
    expect(nearest(0x1ebc73)).toBe(0x1ebc73);
    expect(nearest(0x000000)).toBe(0x2e222f);
    expect(nearest(0xfefefe)).toBe(0xffffff);
    expect(nearest(0x1fbd74)).toBe(0x1ebc73);
    for (let i = 0; i < 200; i++) expect(inPalette(nearest((i * 0x51f3b7) & 0xffffff))).toBe(true);
  });
});

describe('palette files for tools (art/palette/)', () => {
  const read = (name: string): string =>
    readFileSync(new URL(`../../../art/palette/${name}`, import.meta.url), 'utf8');
  it('.hex matches', () => {
    expect(
      read('resurrect-64.hex')
        .trim()
        .split('\n')
        .map((h) => parseInt(h, 16)),
    ).toEqual(PALETTE);
  });
  it('.gpl matches', () => {
    const rows = read('resurrect-64.gpl')
      .split('\n')
      .filter((l) => /^\s*\d/.test(l))
      .map((l) => {
        const [r, g, b] = l.trim().split(/\s+/).map(Number);
        return (r! << 16) | (g! << 8) | b!;
      });
    expect(rows).toEqual(PALETTE);
  });
});
