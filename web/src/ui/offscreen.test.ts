import { describe, expect, it } from 'vite-plus/test';
import { ramp } from '../gfx/palette';
import { OUTLINE } from '../players/kit';
import { type Direction, OUT_OF_SIGHT, PIN, drawPointer, pinned, pointers } from './offscreen';

const VIEW = { x: 100, y: 50, w: 640, h: 360 };

describe('pointers', () => {
  it('leaves players in the frame alone, and those still half in sight', () => {
    expect(pointers([{ x: 400, y: 200, of: 'a' }], VIEW)).toEqual([]);
    expect(pointers([{ x: 400, y: 50 - OUT_OF_SIGHT, of: 'a' }], VIEW)).toEqual([]);
    expect(pointers([{ x: 400, y: 50 - OUT_OF_SIGHT - 1, of: 'a' }], VIEW)).toHaveLength(1);
  });

  it('puts one on the edge a player is beyond, level with him', () => {
    const [above] = pointers([{ x: 400, y: 10, of: 'offense' }], VIEW);
    expect(above).toEqual({ x: 296, y: 2, direction: 'up', of: 'offense' });
    const [below] = pointers([{ x: 400, y: 600, of: 'defense' }], VIEW);
    expect(below).toMatchObject({ x: 296, y: 352, direction: 'down' });
    const [right] = pointers([{ x: 900, y: 200, of: 'defense' }], VIEW);
    expect(right).toMatchObject({ x: 632, y: 146, direction: 'right' });
  });

  it('keeps a pointer inside the frame at a corner, on the edge he is further beyond', () => {
    const [p] = pointers([{ x: 0, y: 40, of: 0 }], VIEW);
    expect(p).toMatchObject({ x: 2, y: 2, direction: 'left' });
  });
});

describe('drawPointer', () => {
  const fill = ramp('ash', 4);
  const at = (d: Direction, x: number, y: number): number | null => {
    const p = drawPointer(d, fill);
    return p.pixels[y * p.width + x]!;
  };

  it('is a 7 px triangle outlined in ink, its tip toward the player', () => {
    const up = drawPointer('up', fill);
    expect([up.width, up.height]).toEqual([9, 6]);
    expect(up.pixels.filter((p) => p === fill)).toHaveLength(1 + 3 + 5 + 7);
    expect(at('up', 4, 0)).toBe(OUTLINE);
    expect(at('up', 4, 1)).toBe(fill);
    expect(at('down', 4, 5)).toBe(OUTLINE);
    expect(at('down', 4, 4)).toBe(fill);
    expect(at('left', 0, 4)).toBe(OUTLINE);
    expect(at('left', 1, 4)).toBe(fill);
    expect(at('right', 5, 4)).toBe(OUTLINE);
    expect(at('right', 4, 4)).toBe(fill);
  });
});

describe('pinned', () => {
  const view = { w: 640, h: 360 };
  it('leaves a box well inside where it is', () => {
    expect(pinned({ x: 100, y: 80, w: 40, h: 20 }, view)).toEqual([100, 80]);
  });
  it('slides a box past an edge in, clear of the pointers', () => {
    expect(pinned({ x: -300, y: 80, w: 40, h: 20 }, view)).toEqual([PIN, 80]);
    expect(pinned({ x: 900, y: -50, w: 40, h: 20 }, view)).toEqual([640 - PIN - 40, PIN]);
    expect(pinned({ x: 100, y: 500, w: 40, h: 20 }, view)).toEqual([100, 360 - PIN - 20]);
  });
});
