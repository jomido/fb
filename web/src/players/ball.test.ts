import { describe, expect, it } from 'vite-plus/test';
import { inPalette } from '../gfx/palette';
import { colourCounts } from '../gfx/pixmap';
import { FACINGS, MASK } from './body';
import {
  BIG_ABOVE,
  FLIGHTS,
  type FlightKind,
  ballShadow,
  ballSprite,
  flightAt,
  flightTicks,
  spinFrames,
} from './ball';
import { PLAYER_BUDGET, SKINS, officialKit } from './kit';
import { CELL, paintTones } from './light';
import { drawBallMarker, drawMarker } from './markers';
import { OFFICIAL_BUILD, OFFICIAL_STATES, type OfficialStateName } from './officials';
import { playerTones } from './sprite';

const YARD = 16;
const KINDS = Object.keys(FLIGHTS) as FlightKind[];

describe('flights', () => {
  const from = [0, 0] as const;
  const to = [20 * YARD, 0] as const;

  it('start and end at the release and arrival heights, on the ground points', () => {
    for (const kind of KINDS) {
      const n = flightTicks(kind, from, to, YARD);
      const [a, z] = [flightAt(kind, from, to, YARD, 0), flightAt(kind, from, to, YARD, n)];
      expect([a.x, a.y, a.height, a.done]).toEqual([0, 0, FLIGHTS[kind].from * YARD, false]);
      expect([z.x, z.y, z.done]).toEqual([to[0], 0, true]);
      expect(z.height).toBeCloseTo(FLIGHTS[kind].to * YARD);
    }
  });

  it('take longer for slower kinds, and peak mid-flight at the apex', () => {
    expect(flightTicks('lob', from, to, YARD)).toBeGreaterThan(
      flightTicks('bullet', from, to, YARD),
    );
    const n = flightTicks('lob', from, to, YARD);
    const mid = flightAt('lob', from, to, YARD, n / 2).height;
    const { apex, from: h0, to: h1 } = FLIGHTS.lob;
    expect(mid).toBeCloseTo((apex + (h0 + h1) / 2) * YARD);
  });

  it('go at a pace of their own when given one: the same arc, sooner', () => {
    expect(flightTicks('lob', from, to, YARD)).toBe(75); // 20 yd at 16 yd/s
    expect(flightTicks('lob', from, to, YARD, 20)).toBe(60);
    const mid = flightAt('lob', from, to, YARD, 30, 20);
    expect(mid.x).toBeCloseTo(to[0] / 2);
    expect(mid.height).toBeCloseTo(flightAt('lob', from, to, YARD, 37.5).height);
    expect(flightAt('lob', from, to, YARD, 60, 20).done).toBe(true);
  });

  it('bounce a loose ball: it touches down between hops', () => {
    const n = flightTicks('loose', from, to, YARD);
    const heights = Array.from(
      { length: n + 1 },
      (_, t) => flightAt('loose', from, to, YARD, t).height,
    );
    const lows = heights.filter(
      (h, i) => i > 0 && i < n && h < heights[i - 1]! && h <= heights[i + 1]!,
    );
    expect(lows.length).toBe((FLIGHTS.loose.hops ?? 1) - 1);
  });

  it('cast the shadow further the higher the ball, with no cap', () => {
    expect([ballShadow(0), ballShadow(32), ballShadow(240)]).toEqual([0, 4, 30]);
  });
});

describe('ball drawings', () => {
  it('stay on the palette and in the cell, in every facing, frame and size', () => {
    for (const object of ['ball', 'flag'] as const)
      for (const spin of ['spiral', 'tumble', 'flutter'] as const)
        for (const facing of FACINGS)
          for (const big of [false, true])
            for (let frame = 0; frame < spinFrames(spin); frame++) {
              const lit = ballSprite({ object, spin, facing, frame, big, shadow: 3 });
              const used = colourCounts(lit.pixmap);
              expect(used.every(([c]) => inPalette(c))).toBe(true);
              expect(used.length).toBeLessThanOrEqual(PLAYER_BUDGET);
              expect(lit.shadow.length).toBeGreaterThan(0);
            }
  });

  it(`are larger above ${BIG_ABOVE} yards`, () => {
    const count = (big: boolean): number =>
      ballSprite({
        object: 'ball',
        spin: 'spiral',
        facing: 'E',
        frame: 0,
        big,
        shadow: 0,
      }).pixmap.pixels.filter((p) => p !== null).length;
    expect(count(true)).toBeGreaterThan(count(false));
  });
});

describe('officials', () => {
  const STATES = Object.keys(OFFICIAL_STATES) as OfficialStateName[];

  it('stay within budget and inside the cell in every state, facing and cap', () => {
    const bad: string[] = [];
    for (const state of STATES)
      for (let frame = 0; frame < OFFICIAL_STATES[state].frames(OFFICIAL_BUILD).length; frame++)
        for (const facing of FACINGS) {
          // Draw once; recolouring per kit is a lookup.
          const toned = playerTones({ actor: 'official', state, frame, facing, hand: 'right' });
          const edge = toned.tones.some((t, i) => {
            const [x, y] = [i % CELL, Math.floor(i / CELL)];
            return t !== null && (x === 0 || y === 0 || x >= MASK || y >= MASK);
          });
          if (edge) bad.push(`${state} ${frame} ${facing}: edge`);
          for (const referee of [false, true])
            for (const skin of SKINS.keys()) {
              const used = colourCounts(
                paintTones(toned, officialKit(referee, skin)).pixmap,
              ).length;
              if (used > PLAYER_BUDGET)
                bad.push(`${state} ${frame} ${facing} ${referee ? 'R' : ''}${skin}: ${used}`);
            }
        }
    expect(bad).toEqual([]);
  });

  it('wear stripes that run front to back in every facing', () => {
    for (const facing of FACINGS) {
      const toned = playerTones({
        actor: 'official',
        state: 'idle',
        frame: 0,
        facing,
        hand: 'right',
      });
      const count = (m: string): number =>
        toned.tones.filter((t) => typeof t === 'object' && t?.m === m).length;
      // Dark bands and white shirt both show around the cap.
      expect(count('band')).toBeGreaterThan(8);
      expect(count('shirt')).toBeGreaterThan(8);
    }
  });

  it('show a striped marker, unlike any team disc', () => {
    const kit = officialKit(false, 0);
    const m = drawMarker(
      { level: 5, build: 'light', facing: 'E', ball: false, striped: true },
      kit,
    );
    const row = m.pixmap.pixels.slice(m.anchor * m.pixmap.width, (m.anchor + 1) * m.pixmap.width);
    expect(new Set(row.filter((p) => p !== null)).size).toBeGreaterThanOrEqual(3);
  });
});

describe('ball markers', () => {
  it('cast their shadow further as the ball climbs', () => {
    const kit = officialKit(false, 0);
    const far = (h: number): number =>
      Math.max(...drawBallMarker(8, 'E', h, kit).shadow.map(([x]) => x));
    expect(far(240)).toBeGreaterThan(far(0));
  });
});
