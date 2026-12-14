import { describe, expect, it } from 'vite-plus/test';
import { FACINGS } from '../players/body';
import { kitFor } from '../players/kit';
import { TEAM_COLOURS } from '../teams/colours';
import { EXAMPLES } from './examples';
import { sample } from './strip';
import { ZOOMS, createDownView, turned } from './view';

const SIZE = [640, 360] as const;
const view = (id: string, left: boolean) =>
  createDownView({
    call: EXAMPLES.find((c) => c.id === id) ?? EXAMPLES[0]!,
    size: SIZE,
    kits: 'test',
    kitOf: (unit, skin) =>
      kitFor(
        TEAM_COLOURS[unit === 'offense' ? 'MON' : 'CAP']!,
        unit === 'offense' ? 'home' : 'away',
        skin,
      ),
    left,
  });

describe('a down as seen', () => {
  const call = EXAMPLES[0]!;
  const right = view(call.id, false);

  it('fills the frame at every level, opaque', () => {
    for (const zoom of ZOOMS) {
      const { pixels } = right.frameAt(zoom, right.strip.snap ?? 0);
      expect(pixels).toHaveLength(SIZE[0] * SIZE[1]);
      expect(pixels.every((p) => p >>> 24 === 0xff)).toBe(true);
    }
  });

  it('haloes whoever holds the ball, and nobody when it is in the air', () => {
    const s = right.strip;
    const held = s.ball.findIndex((b, t) => t > (s.snap ?? 0) && b.holder !== null);
    const loose = s.ball.findIndex((b) => b.holder === null);
    expect(right.frameAt(16, held).halo).not.toBeNull();
    if (loose >= 0) expect(right.frameAt(16, loose).halo).toBeNull();
  });

  it('turns a down going left half round: the same down through the middle of the frame', () => {
    const left = view(call.id, true);
    for (const zoom of ZOOMS)
      for (let t = 0; t < right.strip.ticks; t += 25) {
        const b = sample(right.strip, t).ball;
        const [rx, ry] = right.screenAt(zoom, t, b.x, b.y);
        const [lx, ly] = left.screenAt(zoom, t, b.x, b.y);
        expect(Math.abs(rx + lx - SIZE[0])).toBeLessThanOrEqual(2);
        expect(Math.abs(ry + ly - SIZE[1])).toBeLessThanOrEqual(2);
      }
  });

  it('turns facings half round', () => {
    expect(FACINGS.map(turned)).toEqual(['W', 'SW', 'S', 'SE', 'E', 'NE', 'N', 'NW']);
  });
});
