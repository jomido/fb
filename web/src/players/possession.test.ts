import { describe, expect, it } from 'vite-plus/test';
import { ramp } from '../gfx/palette';
import { OUTLINE } from './kit';
import {
  HALO,
  ORBIT_TICKS,
  RING_FRAMES,
  type RingLevel,
  TRAIL,
  drawRing,
  haloOf,
  ringFrame,
} from './possession';

const LEATHER = ramp('ink', 2);
const centroid = (level: RingLevel, frame: number, of: number): [number, number] => {
  const { pixmap, anchor } = drawRing(level, frame);
  let [sx, sy, n] = [0, 0, 0];
  pixmap.pixels.forEach((p, i) => {
    if (p !== of) return;
    sx += (i % pixmap.width) - anchor;
    sy += Math.floor(i / pixmap.width) - anchor;
    n++;
  });
  return [sx / n, sy / n];
};

describe('ringFrame', () => {
  it('runs once round every ORBIT_TICKS', () => {
    expect(ringFrame(0)).toBe(0);
    expect(ringFrame(ORBIT_TICKS - 1)).toBe(RING_FRAMES - 1);
    expect(ringFrame(ORBIT_TICKS)).toBe(0);
    expect(ringFrame(-1)).toBe(RING_FRAMES - 1);
  });
});

describe('drawRing', () => {
  it.each([5, 8, 16] as RingLevel[])('at %i px per yard keeps to its colours', (level) => {
    for (let f = 0; f < RING_FRAMES; f++) {
      const { pixmap, anchor } = drawRing(level, f);
      expect(pixmap.width).toBe(anchor * 2 + 1);
      expect(pixmap.pixels[anchor * pixmap.width + anchor], 'clear where he stands').toBeNull();
      const allowed = new Set<number | null>([null, OUTLINE, LEATHER, ramp('ash', 4), ...TRAIL]);
      expect(pixmap.pixels.every((p) => allowed.has(p))).toBe(true);
      expect(pixmap.pixels).toContain(TRAIL[0]);
      expect(pixmap.pixels).toContain(LEATHER);
    }
  });

  it('carries the football round the circle, clockwise, the gold just behind it', () => {
    // Frame 0: the ball at the east; a quarter round: the south (screen y runs down).
    const [ex, ey] = centroid(16, 0, LEATHER);
    expect(ex).toBeGreaterThan(9);
    expect(Math.abs(ey)).toBeLessThan(1.5);
    const [sx, sy] = centroid(16, RING_FRAMES / 4, LEATHER);
    expect(sy).toBeGreaterThan(9);
    expect(Math.abs(sx)).toBeLessThan(1.5);
    // Clockwise means the trail lies anticlockwise of the ball: at frame 0, above it.
    const [, gy] = centroid(16, 0, TRAIL[0]);
    const [, oy] = centroid(16, 0, TRAIL[2]);
    expect(gy).toBeLessThan(0);
    expect(oy).toBeLessThan(gy);
  });

  it('laces the ball only at 16 px per yard', () => {
    expect(drawRing(16, 3).pixmap.pixels).toContain(ramp('ash', 4));
    expect(drawRing(8, 3).pixmap.pixels).not.toContain(ramp('ash', 4));
  });
});

describe('haloOf', () => {
  it('rings a drawing one pixel out, edge to edge, and nowhere inside it', () => {
    const dot = {
      width: 3,
      height: 3,
      pixels: [null, null, null, null, 1, null, null, null, null],
    };
    const h = haloOf(dot);
    expect([h.width, h.height]).toEqual([5, 5]);
    const at = (x: number, y: number) => h.pixels[y * 5 + x];
    expect(at(2, 2)).toBeNull();
    expect([at(2, 1), at(1, 2), at(3, 2), at(2, 3)]).toEqual([HALO, HALO, HALO, HALO]);
    expect(at(1, 1)).toBeNull();
    expect(h.pixels.filter((p) => p === HALO)).toHaveLength(4);
  });

  it('rings it wider in a colour of its own: two steps out, edge to edge', () => {
    const dot = { width: 1, height: 1, pixels: [1] };
    const h = haloOf(dot, 7, 2);
    expect([h.width, h.height]).toEqual([5, 5]);
    const at = (x: number, y: number) => h.pixels[y * 5 + x];
    expect(at(2, 2)).toBeNull();
    expect([at(2, 0), at(1, 1), at(2, 1), at(0, 2), at(4, 2)]).toEqual([7, 7, 7, 7, 7]);
    expect(at(0, 0)).toBeNull();
    // A diamond: four one step out, eight two steps out.
    expect(h.pixels.filter((p) => p === 7)).toHaveLength(12);
  });
});
