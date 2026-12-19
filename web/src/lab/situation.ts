/**
 * The lab's library (server/src/fb/nfl/library.py, served by web/scripts/library.ts in dev)
 * and the game situation at a down's snap, from a game's record. Pure but `load`.
 *
 * A play holds its clock, down, distance and spot as at its snap, but its score as it
 * stands after it: so the score at a snap is the play before's. Its timeouts are as they
 * stand after it too, but a timeout is a play of its own, so a down's are its own play's.
 */

import type { components } from '../net/schema';
import { clockText, downText, quarterText } from '../live/state';

type Schemas = components['schemas'];
export type GameRecord = Schemas['GameRecord'];
export type LibraryIndex = Schemas['LibraryIndex'];
export type DownEntry = Schemas['DownEntry'];
export type GameOut = Schemas['GameOut'];
export type DownOut = Schemas['DownOut'];
type Side = 'home' | 'away';

export const LIBRARY = '/library/';

/** A library file, or null with why (the library not built, a game gone). */
export const load = async <T>(path: string): Promise<T | string> => {
  const r = await fetch(`${LIBRARY}${path}`);
  if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) return (await r.json()) as T;
  return r.status === 404 ? await r.text() : `no library here (${r.status}): run fb library 2023`;
};

export type TeamNow = {
  readonly abbr: string;
  readonly score: number;
  readonly timeouts: number | null;
};

/** What shapes the call at a snap, and what the play came to. */
export type Situation = {
  readonly seq: number;
  readonly qtr: number | null;
  readonly clock: number | null;
  readonly down: number | null;
  readonly distance: number | null;
  readonly yardline: string | null;
  /** Who has the ball by the record (on a kickoff, the receiving side). */
  readonly possession: Side | null;
  readonly home: TeamNow;
  readonly away: TeamNow;
  /** The play's text and the score after it: shown at the whistle. */
  readonly text: string;
  readonly after: { readonly home: number; readonly away: number };
};

/** The situation at the snap of the play `seq`, or null if the record has no such play. */
export const situationAt = (record: GameRecord, seq: number): Situation | null => {
  const i = record.plays.findIndex((p) => p.seq === seq);
  if (i < 0) return null;
  const play = record.plays[i]!;
  const before = record.plays.slice(0, i);
  const score = (side: Side): number =>
    before.findLast((p) => (side === 'home' ? p.home_score : p.away_score) !== null)?.[
      side === 'home' ? 'home_score' : 'away_score'
    ] ?? 0;
  const team = (side: Side): TeamNow => ({
    abbr: record.game[side].abbr,
    score: score(side),
    timeouts: side === 'home' ? (play.home_timeouts ?? null) : (play.away_timeouts ?? null),
  });
  const home = team('home');
  const away = team('away');
  return {
    seq,
    qtr: play.qtr,
    clock: play.clock,
    down: play.down,
    distance: play.distance,
    yardline: play.yardline,
    possession: play.possession,
    home,
    away,
    text: play.text,
    after: { home: play.home_score ?? home.score, away: play.away_score ?? away.score },
  };
};

/** 'Q2 3:12', '3rd & 4 at THR 30', 'THR ball': the parts the record has. */
export const situationParts = (s: Situation): string[] => {
  const parts: string[] = [];
  if (s.qtr !== null)
    parts.push(
      s.clock === null ? quarterText(s.qtr) : `${quarterText(s.qtr)} ${clockText(s.clock)}`,
    );
  if (s.down !== null)
    parts.push(
      s.yardline
        ? `${downText(s.down, s.distance)} at ${s.yardline}`
        : downText(s.down, s.distance),
    );
  else if (s.yardline) parts.push(`at ${s.yardline}`);
  if (s.possession) parts.push(`${s[s.possession].abbr} ball`);
  return parts;
};

/** 'wk 1  KIN @ CAP' (a playoff week by its stage). */
export const gameLabel = (g: GameOut): string =>
  `${g.stage === 'regular' ? `wk ${g.week}` : `${g.stage} ${g.week}`}  ${g.away.abbr} @ ${g.home.abbr}`;

/** A down in a list: 'Q2 3:12  3rd & 4  the play's text'. */
export const downLabel = (record: GameRecord, out: DownOut): string => {
  const s = situationAt(record, out.seq);
  if (!s) return `#${out.seq}`;
  const when =
    s.qtr === null
      ? ''
      : s.clock === null
        ? quarterText(s.qtr)
        : `${quarterText(s.qtr)} ${clockText(s.clock)}`;
  const down = s.down === null ? '' : downText(s.down, s.distance);
  return [when, down, s.text].filter(Boolean).join('  ');
};

/** The downs of a game the lab can draw (the record tells them), in order. */
export const drawable = (record: GameRecord): DownOut[] =>
  record.downs.filter((d) => d.down !== null && d.down.yardline !== null);

/** The down `step` places from `seq` in `downs` (by seq), stopping at the ends. */
export const stepDown = (downs: readonly DownOut[], seq: number, step: number): DownOut | null => {
  if (downs.length === 0) return null;
  const i = downs.findIndex((d) => d.seq === seq);
  const at = i < 0 ? 0 : Math.max(0, Math.min(downs.length - 1, i + step));
  return downs[at]!;
};
