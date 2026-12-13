import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vite-plus/test';
import { RAMPS, type RampName, ramp } from '../gfx/palette';
import { colourCounts, parsePixmap, pixelAt } from '../gfx/pixmap';
import { NEUTRALS, TEAM_COLOURS } from './colours';
import { LOGOS, LOGO_BUDGET, LOGO_SIZE } from './logos/logo';

// Test-only: the curated file maps franchise keys to fictional identities.
// Only fictional abbreviations and nicknames are compared; nothing from it is imported by the client.
const CURATED = new URL('../../../server/curated/teams.json', import.meta.url);
const curated = Object.values(
  JSON.parse(readFileSync(CURATED, 'utf8')) as Record<
    string,
    { city: string; nickname: string; abbr: string }
  >,
);

const STEPS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

const rampOf = (c: number): RampName =>
  (Object.keys(RAMPS) as RampName[]).find((r) => (RAMPS[r] as readonly number[]).includes(c))!;

describe.each(Object.entries(LOGOS))('logo %s', (abbr, logo) => {
  const map = parsePixmap(logo.rows, logo.legend);

  it('belongs to a current team, by abbreviation, city and nickname', () => {
    const team = curated.find((t) => t.abbr === abbr);
    expect([team?.city, team?.nickname]).toEqual([logo.city, logo.nickname]);
  });

  it(`is ${LOGO_SIZE}x${LOGO_SIZE}`, () => {
    expect([map.width, map.height]).toEqual([LOGO_SIZE, LOGO_SIZE]);
  });

  it('stays within the colour budget, every legend entry used', () => {
    const used = colourCounts(map);
    expect(used.length).toBeLessThanOrEqual(LOGO_BUDGET);
    expect(used.length).toBe(new Set(Object.values(logo.legend)).size);
  });

  it("draws only from its team's ramps and the neutrals", () => {
    const team = TEAM_COLOURS[abbr];
    expect(team).toBeDefined();
    const allowed = new Set<RampName>([team!.primary, team!.secondary, ...NEUTRALS]);
    const stray = colourCounts(map)
      .map(([c]) => rampOf(c))
      .filter((r) => !allowed.has(r));
    expect(stray).toEqual([]);
  });

  const touches = (x: number, y: number, want: (c: number | null) => boolean): boolean =>
    STEPS.some(([dx, dy]) => want(pixelAt(map, x + dx, y + dy)));
  const each = (f: (x: number, y: number, c: number) => string | null): string[] => {
    const bad: string[] = [];
    for (let y = 0; y < map.height; y++)
      for (let x = 0; x < map.width; x++) {
        const c = pixelAt(map, x, y);
        const why = c === null ? null : f(x, y, c);
        if (why) bad.push(`${x},${y}: ${why}`);
      }
    return bad;
  };
  const ink = ramp('ink', 0);
  const halo = logo.halo;

  if (halo === undefined) {
    it('is ringed by a 1px ink outline: every pixel touching clear is ink 0', () => {
      expect(
        each((x, y, c) => (c !== ink && touches(x, y, (n) => n === null) ? 'not ink' : null)),
      ).toEqual([]);
    });
  } else {
    it('is ringed twice: ink 0 inside a 1px halo, the halo colour only outside the ink', () => {
      expect(
        each((x, y, c) => {
          const edge = touches(x, y, (n) => n === null);
          if (c === halo)
            return touches(x, y, (n) => n !== null && n !== ink && n !== halo)
              ? 'halo colour inside the ink line'
              : null;
          if (edge) return 'touches clear but is not the halo';
          return c !== ink && touches(x, y, (n) => n === halo)
            ? 'inside the halo but not ink'
            : null;
        }),
      ).toEqual([]);
    });
  }
});

describe('team colours', () => {
  it('every logo has team colours', () => {
    expect(Object.keys(LOGOS).filter((k) => !TEAM_COLOURS[k])).toEqual([]);
  });

  it('no two teams share a primary and secondary pair; each pair is two ramps', () => {
    const pairs = Object.values(TEAM_COLOURS).map((t) => `${t.primary}/${t.secondary}`);
    expect(new Set(pairs).size).toBe(pairs.length);
    for (const t of Object.values(TEAM_COLOURS)) expect(t.primary).not.toBe(t.secondary);
  });

  it('team colours are not neutrals', () => {
    for (const t of Object.values(TEAM_COLOURS)) {
      expect(NEUTRALS).not.toContain(t.primary);
      expect(NEUTRALS).not.toContain(t.secondary);
    }
  });
});
