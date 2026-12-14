import { describe, expect, it } from 'vite-plus/test';
import { GLOW_REACH, breathAt, glowAlpha, glowOf } from './glow';
import type { Pixmap } from './pixmap';

// A 5x5 ring of gold around a 3x3 hole: a halo round a tiny player.
const ring: Pixmap = {
  width: 5,
  height: 5,
  pixels: Array.from({ length: 25 }, (_, i) => {
    const [x, y] = [i % 5, Math.floor(i / 5)];
    return x === 0 || y === 0 || x === 4 || y === 4 ? 1 : null;
  }),
};
const alphaAt = (g: ReturnType<typeof glowOf>, x: number, y: number): number =>
  g.rgba[(y * g.width + x) * 4 + 3]!;

describe('the carrier`s glow', () => {
  it('is the halo padded by its reach, at device pixels', () => {
    const g = glowOf(ring, 3, 0xff8800);
    expect([g.width, g.height]).toEqual([(5 + 2 * GLOW_REACH) * 3, (5 + 2 * GLOW_REACH) * 3]);
  });

  it('spreads only outward, fading with distance, and never past its reach', () => {
    const g = glowOf(ring, 1, 0xff8800);
    const o = GLOW_REACH; // the halo's top left in the glow
    expect(alphaAt(g, o + 2, o + 2)).toBe(0); // inside: the player
    expect(alphaAt(g, o - 1, o + 2)).toBeGreaterThan(alphaAt(g, o - 3, o + 2));
    expect(alphaAt(g, 0, 0)).toBe(0); // the corner is past the reach
    const i = ((o + 2) * g.width + o - 1) * 4;
    expect(Array.from(g.rgba.slice(i, i + 3))).toEqual([0xff, 0x88, 0x00]);
  });

  it('breathes once a second and never goes out', () => {
    expect(breathAt(0)).toBeCloseTo(breathAt(60));
    expect(breathAt(15)).toBeCloseTo(1);
    expect(glowAlpha(0)).toBeGreaterThan(0);
    expect(glowAlpha(1)).toBe(1);
  });
});
