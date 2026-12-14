import { describe, expect, it } from 'vite-plus/test';
import { BAYER8, dissolve } from './dither';

describe('BAYER8', () => {
  it('gives each of the 64 cells its own turn', () => {
    expect([...BAYER8].sort((a, b) => a - b)).toEqual(Array.from({ length: 64 }, (_, i) => i));
  });

  it('spreads the first turns apart, so half way is a checkerboard', () => {
    const half = BAYER8.map((v) => (v < 32 ? 1 : 0));
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) expect(half[y * 8 + x], `${x},${y}`).toBe((x + y + 1) % 2);
  });
});

describe('dissolve', () => {
  const w = 16;
  const from = new Uint32Array(w * w).fill(1);
  const to = new Uint32Array(w * w).fill(2);
  const share = (p: number): number => {
    const out = new Uint32Array(w * w);
    dissolve(from, to, out, w, p);
    return out.filter((v) => v === 2).length / out.length;
  };

  it('runs from the old frame to the new', () => {
    expect(share(0)).toBe(0);
    expect(share(0.5)).toBe(0.5);
    expect(share(1)).toBe(1);
  });
});
