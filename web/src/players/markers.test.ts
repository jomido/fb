import { describe, expect, it } from 'vite-plus/test';
import { inPalette, toOklab } from '../gfx/palette';
import { colourCounts } from '../gfx/pixmap';
import { TEAM_COLOURS } from '../teams/colours';
import { FACINGS } from './body';
import { PLAYER_BUDGET, kitFor } from './kit';
import { MARKER_LEVELS, drawMarker } from './markers';
import { BUILDS, type BuildName } from './poses';

const BUILD_NAMES = Object.keys(BUILDS) as BuildName[];
const KITS = Object.values(TEAM_COLOURS).flatMap((t) => [
  kitFor(t, 'home', 0),
  kitFor(t, 'away', 0),
]);

describe('markers', () => {
  it('stay on the palette and within budget, anchored in the middle, in every kit', () => {
    for (const level of MARKER_LEVELS)
      for (const build of BUILD_NAMES)
        for (const facing of FACINGS)
          for (const ball of [false, true])
            for (const kit of KITS) {
              const m = drawMarker({ level, build, facing, ball }, kit);
              const used = colourCounts(m.pixmap);
              expect(used.every(([c]) => inPalette(c))).toBe(true);
              expect(used.length).toBeLessThanOrEqual(PLAYER_BUDGET);
              expect([m.pixmap.width, m.pixmap.height]).toEqual([
                m.anchor * 2 + 1,
                m.anchor * 2 + 1,
              ]);
            }
  });

  it('fit a player a yard wide: 5 px at 5 px per yard, 7 or 9 (linemen) at 8, outline included', () => {
    const kit = KITS[0]!;
    const across = (level: 5 | 8, build: BuildName): number => {
      const m = drawMarker({ level, build, facing: 'N', ball: false }, kit);
      const row = m.pixmap.pixels.slice(m.anchor * m.pixmap.width, (m.anchor + 1) * m.pixmap.width);
      return row.filter((p) => p !== null).length;
    };
    expect(BUILD_NAMES.map((b) => across(5, b))).toEqual([5, 5, 5]);
    expect(BUILD_NAMES.map((b) => across(8, b))).toEqual([7, 7, 9]);
  });

  it('point the nub the way the player faces at 8, and show no facing at 5', () => {
    const kit = KITS[0]!;
    for (const facing of FACINGS) {
      const m = drawMarker({ level: 8, build: 'normal', facing, ball: false }, kit);
      let [sx, sy, n] = [0, 0, 0];
      m.pixmap.pixels.forEach((p, i) => {
        if (p === null) return;
        sx += (i % m.pixmap.width) - m.anchor;
        sy += Math.floor(i / m.pixmap.width) - m.anchor;
        n++;
      });
      const a = (FACINGS.indexOf(facing) * Math.PI) / 4;
      // The shape's centre of mass leans toward the facing.
      expect(sx * Math.cos(a) - sy * Math.sin(a)).toBeGreaterThan(0);
      expect(Math.hypot(sx, sy) / n).toBeLessThan(1);
    }
    const ids = FACINGS.map((facing) =>
      drawMarker({ level: 5, build: 'normal', facing, ball: false }, kit).pixmap.pixels.join(','),
    );
    expect(new Set(ids).size).toBe(1);
  });

  it('set home and away apart in value', () => {
    for (const team of Object.values(TEAM_COLOURS)) {
      const fill = (side: 'home' | 'away'): number => {
        const m = drawMarker(
          { level: 5, build: 'normal', facing: 'E', ball: false },
          kitFor(team, side, 0),
        );
        return toOklab(m.pixmap.pixels[m.anchor * m.pixmap.width + m.anchor - 1]!)[0];
      };
      expect(Math.abs(fill('home') - fill('away'))).toBeGreaterThan(0.15);
    }
  });
});
