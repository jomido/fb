import { describe, expect, it } from 'vite-plus/test';
import {
  type GameScores,
  type ScorePoint,
  clockLabel,
  dotsOf,
  elapsed,
  knotsOf,
  labelOf,
  linesOf,
  marginExtent,
  matching,
  overtimeRoom,
  queryOf,
  queryParams,
  runsOf,
  sample,
  sampleCurve,
  scoreExtent,
  xOf,
} from './scorelines';

const pt = (qtr: number, clock: number, home: number, away: number): ScorePoint => ({
  qtr,
  clock,
  home,
  away,
});

const game = (
  ref: string,
  points: ScorePoint[],
  stage: GameScores['game']['stage'] = 'regular',
): GameScores => ({
  game: {
    ref,
    season: 2023,
    week: 1,
    stage,
    home: { city: 'H', nickname: 'Homes', abbr: 'HOM' },
    away: { city: 'A', nickname: 'Aways', abbr: 'AWY' },
    stadium: null,
  },
  points,
});

describe('the query in the URL', () => {
  it('opens wide by default and round-trips', () => {
    const q = queryOf(new URLSearchParams('page=scores'));
    expect(q).toEqual({
      view: 'margin',
      notable: false,
      n: 12,
      seed: 1,
      home: { min: null, max: null },
      away: { min: null, max: null },
      mode: 'split',
    });
    expect(queryParams(q).toString()).toBe('page=scores');
    const set = queryOf(
      new URLSearchParams(
        'view=tracks&notable=1&n=6&seed=4&homeMin=20&homeMax=30&awayMax=25&mode=cross',
      ),
    );
    expect(queryOf(queryParams(set))).toEqual(set);
    expect(set.home).toEqual({ min: 20, max: 30 });
    expect(set.away).toEqual({ min: null, max: 25 });
  });

  it('keeps N sane and ignores an unknown mode', () => {
    expect(queryOf(new URLSearchParams('n=0&mode=zig')).n).toBe(1);
    expect(queryOf(new URLSearchParams('n=9999')).n).toBe(96);
    expect(queryOf(new URLSearchParams('mode=zig')).mode).toBe('split');
  });
});

describe('which games', () => {
  const games = [
    game('a', [pt(1, 900, 0, 0), pt(4, 0, 24, 17)]),
    game('b', [pt(1, 900, 0, 0), pt(4, 0, 31, 17)]),
    game('c', [pt(1, 900, 0, 0), pt(4, 0, 20, 30)]),
  ];

  it('filters on the final score, both ends inclusive', () => {
    const q = queryOf(new URLSearchParams('homeMin=20&homeMax=30&awayMin=15&awayMax=25'));
    expect(matching(games, q).map((g) => g.game.ref)).toEqual(['a']);
    expect(matching(games, queryOf(new URLSearchParams()))).toHaveLength(3);
  });

  it('reads as a label, home first', () => {
    expect(labelOf(games[0]!)).toBe('HOM 24 - AWY 17, 2023 week 1');
    expect(labelOf(game('o', [pt(1, 900, 0, 0), pt(5, 100, 23, 29)], 'playoff'))).toBe(
      'HOM 23 - AWY 29, 2023 playoff, OT',
    );
  });

  it('samples by seed, the same seed the same games', () => {
    const xs = Array.from({ length: 50 }, (_, i) => i);
    expect(sample(xs, 5, 7)).toEqual(sample(xs, 5, 7));
    expect(sample(xs, 5, 7)).not.toEqual(sample(xs, 5, 8));
    expect(new Set(sample(xs, 50, 3)).size).toBe(50);
    expect(sample(xs, 99, 3)).toHaveLength(50);
  });
});

describe('the game clock', () => {
  it('counts seconds played, overtime shorter in the regular season', () => {
    expect(elapsed(pt(1, 900, 0, 0), 'regular')).toBe(0);
    expect(elapsed(pt(2, 600, 0, 0), 'regular')).toBe(1200);
    expect(elapsed(pt(4, 0, 0, 0), 'regular')).toBe(3600);
    expect(elapsed(pt(5, 195, 0, 0), 'regular')).toBe(3600 + 405);
    expect(elapsed(pt(5, 3, 0, 0), 'championship')).toBe(3600 + 897);
    expect(elapsed(pt(6, 800, 0, 0), 'playoff')).toBe(3600 + 900 + 100);
  });

  it('gives regulation the same width, and overtime its own strip', () => {
    expect(xOf(1800, 200, 40, 600)).toBe(100);
    expect(xOf(3600, 200, 40, 600)).toBe(200);
    expect(xOf(3900, 200, 40, 600)).toBe(220);
    expect(overtimeRoom(game('r', [pt(1, 900, 0, 0), pt(4, 0, 3, 0)]))).toBe(600);
    expect(overtimeRoom(game('p', [pt(1, 900, 0, 0), pt(6, 800, 3, 0)], 'playoff'))).toBe(1000);
  });

  it('reads as a quarter and its clock', () => {
    expect(clockLabel(pt(1, 525, 0, 0))).toBe('Q1 8:45');
    expect(clockLabel(pt(5, 195, 0, 0))).toBe('OT 3:15');
    expect(clockLabel(pt(6, 62, 0, 0))).toBe('2OT 1:02');
  });
});

describe('the curve', () => {
  const g = game('a', [
    pt(1, 900, 0, 0),
    pt(1, 525, 3, 0),
    pt(1, 147, 3, 6),
    pt(1, 147, 3, 7), // the kick at the same clock: one knot
    pt(2, 900, 10, 7),
    pt(4, 0, 10, 7),
  ]);

  it('has one knot a moment, the last score at it winning', () => {
    expect(knotsOf(g)).toEqual([
      { t: 0, d: 0 },
      { t: 375, d: 3 },
      { t: 753, d: -4 },
      { t: 900, d: 3 },
      { t: 3600, d: 3 },
    ]);
  });

  it('passes through every score, never beyond the scores either side, and holds flat', () => {
    const ks = knotsOf(g);
    const s = sampleCurve(ks, 10);
    for (const k of ks) expect(s.find((x) => x.t === k.t)?.d).toBeCloseTo(k.d);
    for (let i = 0; i < ks.length - 1; i++) {
      const a = ks[i]!;
      const b = ks[i + 1]!;
      const lo = Math.min(a.d, b.d);
      const hi = Math.max(a.d, b.d);
      for (const x of s.filter((x) => x.t >= a.t && x.t <= b.t)) {
        expect(x.d).toBeGreaterThanOrEqual(lo - 1e-9);
        expect(x.d).toBeLessThanOrEqual(hi + 1e-9);
      }
    }
    expect(s.filter((x) => x.t >= 900).every((x) => x.d === 3)).toBe(true);
  });

  it('places the lines by mode, the gap always the margin or twice it', () => {
    expect(linesOf(10, 'split')).toEqual({ home: 5, away: -5 });
    expect(linesOf(-10, 'lead')).toEqual({ home: 0, away: 10 });
    expect(linesOf(10, 'cross')).toEqual({ home: 10, away: -10 });
    expect(linesOf(0, 'split')).toEqual({ home: 0, away: -0 });
  });

  it('shares a y extent in whole touchdowns', () => {
    expect(marginExtent([g])).toBe(7);
    expect(marginExtent([g, game('b', [pt(1, 900, 0, 0), pt(4, 0, 38, 0)])])).toBe(42);
    expect(marginExtent([])).toBe(7);
  });

  it('cuts runs where the lead changes, at level, sharing their ends', () => {
    const runs = runsOf([
      { t: 0, d: 0 },
      { t: 10, d: 0 },
      { t: 20, d: 2 },
      { t: 30, d: -2 },
      { t: 40, d: 0 },
    ]);
    expect(runs.map((r) => r.lead)).toEqual([0, 1, -1, 0]);
    expect(runs[0]!.knots).toEqual([
      { t: 0, d: 0 },
      { t: 10, d: 0 },
    ]);
    expect(runs[1]!.knots).toEqual([
      { t: 10, d: 0 },
      { t: 20, d: 2 },
      { t: 25, d: 0 },
    ]);
    expect(runs[2]!.knots).toEqual([
      { t: 25, d: 0 },
      { t: 30, d: -2 },
      { t: 40, d: 0 },
    ]);
    expect(runs[3]!.knots).toEqual([{ t: 40, d: 0 }]);
  });

  it('counts a margin near level as level', () => {
    const runs = runsOf(
      [
        { t: 0, d: 0 },
        { t: 10, d: 0.5 },
        { t: 20, d: 3 },
      ],
      1,
    );
    expect(runs.map((r) => r.lead)).toEqual([0, 1]);
    expect(runs[0]!.knots).toHaveLength(2);
  });
});

describe('the tracks', () => {
  it("puts a dot on the scorer's track at each score, in order", () => {
    const g = game('a', [
      pt(1, 900, 0, 0),
      pt(1, 500, 0, 7),
      pt(2, 300, 3, 7),
      pt(3, 100, 5, 9), // both at once: home first
      pt(4, 0, 5, 9),
    ]);
    expect(dotsOf(g).map((d) => [d.side, d.score])).toEqual([
      ['away', 7],
      ['home', 3],
      ['home', 5],
      ['away', 9],
    ]);
    expect(dotsOf(game('z', [pt(1, 900, 0, 0), pt(4, 0, 0, 0)]))).toEqual([]);
  });

  it('shares a score axis in whole touchdowns', () => {
    expect(scoreExtent([game('a', [pt(1, 900, 0, 0), pt(4, 0, 31, 9)])])).toBe(35);
    expect(scoreExtent([game('z', [pt(1, 900, 0, 0), pt(4, 0, 0, 0)])])).toBe(7);
  });
});
