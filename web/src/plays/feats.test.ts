import { describe, expect, it } from 'vite-plus/test';
import { ramp } from '../gfx/palette';
import {
  ARROW,
  DROP,
  DROP_FROM,
  FAILURE_INK,
  FEAT_SHOW,
  POP,
  STARS,
  WIND,
  arrowAt,
  featLabel,
  labelPixmap,
  starAt,
  windPixmap,
  windTicks,
} from './feats';

describe('a burst', () => {
  it('trails wind: two lines either side of him close in, one far off', () => {
    const track: [number, number][] = Array.from({ length: 10 }, (_, i) => [i * 3, 20]);
    const two = windPixmap(track, 4)!;
    const rows = new Set<number>();
    two.pixmap.pixels.forEach((c, i) => c !== null && rows.add(Math.floor(i / two.pixmap.width)));
    expect([...rows].sort((a, b) => a - b)).toEqual([0, 8]);
    for (const c of two.pixmap.pixels) if (c !== null) expect(WIND).toContain(c);
    expect(windPixmap(track, 0)!.pixmap.height).toBe(1);
    expect(
      windPixmap(
        [
          [0, 0],
          [1, 0],
        ],
        4,
      ),
    ).toBeNull(); // standing: no wind
    expect(windTicks(5)[1]).toBeGreaterThan(windTicks(16)[1]);
  });
});

describe('the star', () => {
  it('pops up when the feat ends, pulses, and goes', () => {
    expect(starAt(100, 99)).toBeNull();
    expect(starAt(100, 100)).toEqual({ frame: 0, rise: 0 });
    expect(starAt(100, 100 + POP / 2)!.rise).toBeGreaterThan(0.5); // quick out, eased in
    const frames = new Set(
      Array.from({ length: FEAT_SHOW - POP }, (_, i) => starAt(100, 100 + POP + i)!.frame),
    );
    expect(frames).toEqual(new Set([0, 1]));
    expect(starAt(100, 100 + FEAT_SHOW)).toBeNull();
    expect(STARS[0].width).toBe(STARS[1].width);
  });

  it('names the feat: gold capitals on a shadow, trimmed to the ink', () => {
    const p = labelPixmap('CHASE-DOWN');
    expect(p.height).toBe(8); // capitals 7, shadow 1
    expect(p.pixels.slice(0, p.width).some((c) => c !== null)).toBe(true);
    expect(new Set(p.pixels.filter((c) => c !== null)).size).toBe(2);
  });

  it('is the opposite of a down arrow: cold blue, falling into its place and settling', () => {
    expect(arrowAt(100, 99)).toBeNull();
    expect(arrowAt(100, 100)).toEqual({ above: DROP_FROM });
    const falls = Array.from({ length: DROP }, (_, i) => arrowAt(100, 100 + i)!.above);
    expect(falls).toEqual([...falls].sort((a, b) => b - a)); // only ever down...
    expect(falls[1]! - falls[2]!).toBeLessThan(falls.at(-2)! - falls.at(-1)!); // ...faster
    expect(arrowAt(100, 100 + DROP)).toEqual({ above: 1 }); // a pixel's bounce
    expect(arrowAt(100, 100 + FEAT_SHOW - 1)).toEqual({ above: 0 });
    expect(arrowAt(100, 100 + FEAT_SHOW)).toBeNull();
    expect(ARROW.width).toBe(STARS[0].width);
    const blue = new Set([ramp('sky', 2), ramp('sky', 3), ramp('sky', 4)]);
    expect(ARROW.pixels.some((c) => c !== null && blue.has(c))).toBe(true);
    // The tip is at the bottom: its last row is narrower than any above it but the shaft.
    const row = (y: number) =>
      ARROW.pixels.slice(y * ARROW.width, (y + 1) * ARROW.width).filter((c) => c !== null).length;
    expect(row(ARROW.height - 1)).toBe(1);
    const name = labelPixmap('STUMBLE', FAILURE_INK);
    expect(name.pixels).toContain(FAILURE_INK);
    expect(name.pixels).not.toContain(ramp('flame', 4));
  });

  it('a burst is named by how it ends: a chase-down, a shoestring tackle, a breakaway', () => {
    expect(featLabel('burst', true)).toBe('CHASE-DOWN');
    expect(featLabel('burst', true, true)).toBe('SHOESTRING TACKLE');
    expect(featLabel('burst', false)).toBe('BREAKAWAY');
    expect(featLabel('stiffArm', false)).toBe('STIFF ARM');
  });
});
