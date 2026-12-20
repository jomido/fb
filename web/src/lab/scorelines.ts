/**
 * The Scores page's maths, pure: which games it shows (`LibraryScores`, written by
 * `fb library`: server/src/fb/nfl/library.py `scores`), and each game's score as it went,
 * drawn against the game clock.
 *
 * The x axis is seconds of game played. Regulation is four 15-minute quarters; overtime
 * periods are 10 minutes in the regular season and 15 after it. A chart gives regulation
 * the same width in every game and overtime a strip of its own beside it, so games line up.
 *
 * The y axis is the margin, home less away, with level at the centre. Two lines leave
 * level, home's and away's, as the mode places them (`linesOf`); the gap between them is
 * the margin, and is shaded in the leader's colour. The curve runs smoothly through the
 * score at each change (monotone cubic, so it never overshoots a score and stays flat
 * while a score holds).
 *
 * The tracks view (`dotsOf`) is the same scores another way: a track for each team, its
 * score up the y axis, a dot at each score on the scorer's track, and a line from each dot
 * to the next, whichever track it is on.
 */

import { createRng } from '../core/rng';
import type { components } from '../net/schema';

type Schemas = components['schemas'];
export type LibraryScores = Schemas['LibraryScores'];
export type GameScores = Schemas['GameScores'];
export type ScorePoint = Schemas['ScorePoint'];
type Stage = GameScores['game']['stage'];

// ---------------------------------------------------------------------------------------
// The query, and the URL that holds it

/** A score band, either end open (null). Inclusive. */
export type Band = { readonly min: number | null; readonly max: number | null };

/**
 * How the two lines sit about level (d = home less away):
 * `split` mirrors them (home at d/2, away at -d/2), `lead` keeps the trailer on level and
 * lifts the leader by the margin, `cross` puts home at d and away at -d.
 */
export const MODES = ['split', 'lead', 'cross'] as const;
export type Mode = (typeof MODES)[number];

/** The chart each game gets: the margin against the clock, or the two teams' tracks. */
export const VIEWS = ['margin', 'tracks'] as const;
export type View = (typeof VIEWS)[number];

export type ScoresQuery = {
  readonly view: View;
  /** Only the games marked notable (scripts/notable.ts), every one: no sample. */
  readonly notable: boolean;
  readonly n: number;
  readonly seed: number;
  readonly home: Band;
  readonly away: Band;
  readonly mode: Mode;
};

export const N_DEFAULT = 12;
export const N_MAX = 96;

const intOr = (s: string | null, fallback: number | null): number | null => {
  if (s === null || s.trim() === '') return fallback;
  const n = Number.parseInt(s, 10);
  return Number.isFinite(n) ? n : fallback;
};

const bandOf = (q: URLSearchParams, key: string): Band => {
  const min = intOr(q.get(`${key}Min`), null);
  const max = intOr(q.get(`${key}Max`), null);
  return {
    min: min === null ? null : Math.max(0, min),
    max: max === null ? null : Math.max(0, max),
  };
};

export const queryOf = (q: URLSearchParams): ScoresQuery => {
  const mode = q.get('mode') ?? '';
  const view = q.get('view') ?? '';
  return {
    view: (VIEWS as readonly string[]).includes(view) ? (view as View) : 'margin',
    notable: q.get('notable') === '1',
    n: Math.min(N_MAX, Math.max(1, intOr(q.get('n'), N_DEFAULT) ?? N_DEFAULT)),
    seed: intOr(q.get('seed'), 1) ?? 1,
    home: bandOf(q, 'home'),
    away: bandOf(q, 'away'),
    mode: (MODES as readonly string[]).includes(mode) ? (mode as Mode) : 'split',
  };
};

/** The page's URL query (`?page=scores&...`); defaults left out. */
export const queryParams = (s: ScoresQuery): URLSearchParams => {
  const q = new URLSearchParams({ page: 'scores' });
  if (s.view !== 'margin') q.set('view', s.view);
  if (s.notable) q.set('notable', '1');
  if (s.n !== N_DEFAULT) q.set('n', String(s.n));
  if (s.seed !== 1) q.set('seed', String(s.seed));
  for (const [key, band] of [
    ['home', s.home],
    ['away', s.away],
  ] as const) {
    if (band.min !== null) q.set(`${key}Min`, String(band.min));
    if (band.max !== null) q.set(`${key}Max`, String(band.max));
  }
  if (s.mode !== 'split') q.set('mode', s.mode);
  return q;
};

// ---------------------------------------------------------------------------------------
// Which games

export const finalOf = (g: GameScores): ScorePoint =>
  g.points[g.points.length - 1] ?? { qtr: 1, clock: 900, home: 0, away: 0 };

/** How a game reads in a list: `FAU 23 - LAM 29, 2023 week 4, OT` (home first). */
export const labelOf = (g: GameScores): string => {
  const f = finalOf(g);
  const { game } = g;
  const when = game.stage === 'regular' ? `week ${game.week}` : game.stage;
  const ot = f.qtr > 4 ? ', OT' : '';
  return `${game.home.abbr} ${f.home} - ${game.away.abbr} ${f.away}, ${game.season} ${when}${ot}`;
};

export const inBand = (v: number, b: Band): boolean =>
  (b.min === null || v >= b.min) && (b.max === null || v <= b.max);

/** The games whose final score is in both bands, in the library's order. */
export const matching = (games: readonly GameScores[], s: ScoresQuery): GameScores[] =>
  games.filter((g) => {
    const f = finalOf(g);
    return inBand(f.home, s.home) && inBand(f.away, s.away);
  });

/** `n` of the games, picked at random by the seed (the same seed, the same games). */
export const sample = <T>(items: readonly T[], n: number, seed: number): T[] => {
  const rng = createRng(seed);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out.slice(0, n);
};

// ---------------------------------------------------------------------------------------
// The game clock

export const QUARTER = 900;
export const REGULATION = 4 * QUARTER;

/** The length of a period: a quarter, or an overtime period (shorter in the regular season). */
export const periodLength = (qtr: number, stage: Stage): number =>
  qtr <= 4 ? QUARTER : stage === 'regular' ? 600 : QUARTER;

/** Seconds of game played at a point: the periods before it, and its own so far. */
export const elapsed = (p: ScorePoint, stage: Stage): number => {
  let t = 0;
  for (let q = 1; q < p.qtr; q++) t += periodLength(q, stage);
  return t + Math.max(0, periodLength(p.qtr, stage) - p.clock);
};

/** The overtime a chart makes room for: one period, or as much as was played if more. */
export const overtimeRoom = (g: GameScores): number =>
  Math.max(periodLength(5, g.game.stage), elapsed(finalOf(g), g.game.stage) - REGULATION);

export const wentToOvertime = (g: GameScores): boolean => finalOf(g).qtr > 4;

/**
 * Where a moment falls across a chart, in pixels: regulation over [0, regWidth], overtime
 * over [regWidth, regWidth + otWidth] at its own scale.
 */
export const xOf = (t: number, regWidth: number, otWidth: number, otRoom: number): number =>
  t <= REGULATION
    ? (t / REGULATION) * regWidth
    : regWidth + (Math.min(t - REGULATION, otRoom) / otRoom) * otWidth;

/** `Q1 8:45`, `OT 3:15`, `2OT 1:02`. */
export const clockLabel = (p: ScorePoint): string => {
  const period = p.qtr <= 4 ? `Q${p.qtr}` : p.qtr === 5 ? 'OT' : `${p.qtr - 4}OT`;
  const m = Math.floor(p.clock / 60);
  const s = String(p.clock % 60).padStart(2, '0');
  return `${period} ${m}:${s}`;
};

// ---------------------------------------------------------------------------------------
// The curve

export type Knot = { readonly t: number; readonly d: number };

/**
 * The margin at each moment it changed, in time order, one per moment (a later point at
 * the same moment wins: a touchdown and its kick at one clock).
 */
export const knotsOf = (g: GameScores): Knot[] => {
  const out: Knot[] = [];
  for (const p of g.points) {
    const k = { t: elapsed(p, g.game.stage), d: p.home - p.away };
    const last = out[out.length - 1];
    if (last && k.t <= last.t) out[out.length - 1] = { t: last.t, d: k.d };
    else out.push(k);
  }
  return out;
};

/**
 * Tangents for a monotone cubic through the knots (Fritsch and Carlson): flat at a knot
 * where the margin turns or holds, so the curve never overshoots a score and stays level
 * exactly while a score holds.
 */
export const tangents = (ks: readonly Knot[]): number[] => {
  const n = ks.length;
  if (n < 2) return ks.map(() => 0);
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = ks[i] as Knot;
    const b = ks[i + 1] as Knot;
    slope.push((b.d - a.d) / (b.t - a.t));
  }
  const m = ks.map((_, i) => {
    if (i === 0) return slope[0] as number;
    if (i === n - 1) return slope[n - 2] as number;
    const l = slope[i - 1] as number;
    const r = slope[i] as number;
    return l * r <= 0 ? 0 : (l + r) / 2;
  });
  for (let i = 0; i < n - 1; i++) {
    const s = slope[i] as number;
    if (s === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = (m[i] as number) / s;
    const b = (m[i + 1] as number) / s;
    const h = a * a + b * b;
    if (h > 9) {
      const tau = 3 / Math.sqrt(h);
      m[i] = tau * a * s;
      m[i + 1] = tau * b * s;
    }
  }
  return m;
};

/** The curve's margin at moment `t` (clamped to the knots). */
export const marginAt = (ks: readonly Knot[], m: readonly number[], t: number): number => {
  const first = ks[0];
  const last = ks[ks.length - 1];
  if (!first || !last) return 0;
  if (t <= first.t) return first.d;
  if (t >= last.t) return last.d;
  let i = 0;
  while (t > (ks[i + 1] as Knot).t) i++;
  const a = ks[i] as Knot;
  const b = ks[i + 1] as Knot;
  if (a.d === b.d && m[i] === 0 && m[i + 1] === 0) return a.d; // a score held: exactly level
  const h = b.t - a.t;
  const u = (t - a.t) / h;
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    (2 * u3 - 3 * u2 + 1) * a.d +
    (u3 - 2 * u2 + u) * h * (m[i] as number) +
    (-2 * u3 + 3 * u2) * b.d +
    (u3 - u2) * h * (m[i + 1] as number)
  );
};

/** The curve sampled every `step` seconds from the first knot to the last, and at each knot. */
export const sampleCurve = (ks: readonly Knot[], step: number): Knot[] => {
  const first = ks[0];
  const last = ks[ks.length - 1];
  if (!first || !last) return [];
  const m = tangents(ks);
  const ts = new Set<number>(ks.map((k) => k.t));
  for (let t = first.t; t < last.t; t += step) ts.add(t);
  return [...ts].sort((a, b) => a - b).map((t) => ({ t, d: marginAt(ks, m, t) }));
};

// ---------------------------------------------------------------------------------------
// The lines and the gap

/** Where home's and away's lines sit for margin `d`, in points above level. */
export const linesOf = (d: number, mode: Mode): { home: number; away: number } => {
  if (mode === 'split') return { home: d / 2, away: -d / 2 };
  if (mode === 'cross') return { home: d, away: -d };
  return d >= 0 ? { home: d, away: 0 } : { home: 0, away: -d };
};

/** How far the lines go for a margin of one point: the y scale's unit. */
export const spreadOf = (mode: Mode): number => (mode === 'split' ? 0.5 : 1);

/**
 * The extent of a shared y axis, in margin points: the widest margin any of the games
 * reached, rounded up to a whole number of touchdowns (at least one).
 */
export const marginExtent = (games: readonly GameScores[]): number => {
  let widest = 0;
  for (const g of games) for (const k of knotsOf(g)) widest = Math.max(widest, Math.abs(k.d));
  return Math.max(7, Math.ceil(widest / 7) * 7);
};

/** A stretch of the curve where one side leads (1 home, -1 away) or the game is level (0). */
export type Run = { readonly lead: -1 | 0 | 1; readonly knots: Knot[] };

/**
 * The sampled curve cut where the lead changes hands or the game goes level, each run
 * closed at the moment of the cut (the curve crosses level between samples, found by
 * straight line), so neighbouring runs share their end. A margin within `near` of level
 * counts as level: a chart passes the width of its line, so the lines show as one where
 * they touch, not only where the score is tied.
 */
export const runsOf = (samples: readonly Knot[], near = 0): Run[] => {
  const signOf = (d: number): -1 | 0 | 1 => (d > near ? 1 : d < -near ? -1 : 0);
  const runs: Run[] = [];
  let cur: Run | null = null;
  for (const k of samples) {
    const lead = signOf(k.d);
    if (cur === null) {
      cur = { lead, knots: [k] };
      continue;
    }
    if (lead === cur.lead) {
      cur.knots.push(k);
      continue;
    }
    const prev = cur.knots[cur.knots.length - 1] as Knot;
    const cut: Knot =
      lead !== 0 && cur.lead !== 0
        ? { t: prev.t + ((k.t - prev.t) * prev.d) / (prev.d - k.d), d: 0 }
        : lead === 0
          ? k
          : prev;
    if (cut !== prev) cur.knots.push(cut);
    runs.push(cur);
    cur = { lead, knots: cut === k ? [k] : [cut, k] };
  }
  if (cur !== null) runs.push(cur);
  return runs;
};

// ---------------------------------------------------------------------------------------
// The tracks

/** A score on a team's track: the team, its score after it, and the moment. */
export type Dot = {
  readonly side: 'home' | 'away';
  readonly score: number;
  readonly at: ScorePoint;
};

/**
 * A dot for each score, in the order scored (the line joins them in this order). A point
 * where both scores changed at once, which the record can hold, gives home's first.
 */
export const dotsOf = (g: GameScores): Dot[] => {
  const out: Dot[] = [];
  for (let i = 1; i < g.points.length; i++) {
    const p = g.points[i] as ScorePoint;
    const before = g.points[i - 1] as ScorePoint;
    if (p.home !== before.home) out.push({ side: 'home', score: p.home, at: p });
    if (p.away !== before.away) out.push({ side: 'away', score: p.away, at: p });
  }
  return out;
};

/** The top of a shared score axis: the highest score any of the games reached, in whole touchdowns. */
export const scoreExtent = (games: readonly GameScores[]): number => {
  let top = 0;
  for (const g of games) for (const p of g.points) top = Math.max(top, p.home, p.away);
  return Math.max(7, Math.ceil(top / 7) * 7);
};
