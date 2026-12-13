/**
 * LIVE GAME STATE, pure. Server messages in, a scoreboard and a feed out.
 * The client only ever holds plays the server has already sent: there is
 * nothing here to peek ahead with.
 */

import { type PixelFont, wrap } from '../gfx/text';
import type { ServerMessage } from '../net/messages';
import type { components } from '../net/schema';

type Schemas = components['schemas'];
export type Team = Schemas['TeamOut'];
export type Play = Schemas['PlayOut'];

export type LiveState = {
  readonly session: string | null;
  readonly home: Team | null;
  readonly away: Team | null;
  readonly homeScore: number;
  readonly awayScore: number;
  /** The latest play, for the situation line. */
  readonly last: Play | null;
  readonly speed: number;
  readonly ended: boolean;
  /** Play text, oldest first, at most FEED_KEEP. */
  readonly feed: readonly string[];
  readonly lastSeq: number;
  /** A server error to show in place of the situation (e.g. no such session). */
  readonly notice: string | null;
};

export const FEED_KEEP = 64;

export const EMPTY: LiveState = {
  session: null,
  home: null,
  away: null,
  homeScore: 0,
  awayScore: 0,
  last: null,
  speed: 1,
  ended: false,
  feed: [],
  lastSeq: -1,
  notice: null,
};

const addPlays = (state: LiveState, plays: readonly Play[]): LiveState => {
  const fresh = plays.filter((p) => p.seq > state.lastSeq);
  if (fresh.length === 0) return state;
  const last = fresh.at(-1)!;
  return {
    ...state,
    last,
    homeScore: fresh.findLast((p) => p.home_score !== null)?.home_score ?? state.homeScore,
    awayScore: fresh.findLast((p) => p.away_score !== null)?.away_score ?? state.awayScore,
    feed: [...state.feed, ...fresh.map((p) => p.text)].slice(-FEED_KEEP),
    lastSeq: last.seq,
  };
};

/** The next state after one server message. Same object back when nothing changed. */
export const applyMessage = (state: LiveState, message: ServerMessage): LiveState => {
  switch (message.type) {
    case 'session': {
      const { session, plays } = message;
      const base: LiveState = {
        ...EMPTY,
        session: session.id,
        home: session.game.home,
        away: session.game.away,
        speed: session.speed,
        ended: session.ended,
      };
      return addPlays(base, plays);
    }
    case 'play':
      return message.session === state.session ? addPlays(state, [message.play]) : state;
    case 'speed':
      return message.session === state.session ? { ...state, speed: message.speed } : state;
    case 'session_ended':
      return message.session === state.session ? { ...state, ended: true } : state;
    case 'error':
      return { ...state, notice: message.message };
    default:
      return state;
  }
};

/** 754 -> '12:34'. */
export const clockText = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export const quarterText = (qtr: number): string =>
  qtr <= 4 ? `Q${qtr}` : qtr === 5 ? 'OT' : `${qtr - 4}OT`;

const ORDINAL = ['', '1st', '2nd', '3rd', '4th'];

export const downText = (down: number, distance: number | null): string =>
  `${ORDINAL[down] ?? `${down}th`} & ${distance === null ? '?' : distance}`;

/** 'DRV 10  THR 14' (away first, as broadcasts do). */
export const scoreLine = (s: LiveState): string =>
  s.home && s.away ? `${s.away.abbr} ${s.awayScore}  ${s.home.abbr} ${s.homeScore}` : '';

/** 'Q2 3:12  3rd & 4 at THR 30  DRV ball', or 'Final', or the server's notice. Missing parts drop out. */
export const situationLine = (s: LiveState): string => {
  if (s.notice) return s.notice;
  const parts: string[] = [];
  if (s.ended) parts.push('Final');
  const p = s.last;
  if (!s.ended && p) {
    if (p.qtr !== null)
      parts.push(
        p.clock === null ? quarterText(p.qtr) : `${quarterText(p.qtr)} ${clockText(p.clock)}`,
      );
    if (p.down !== null)
      parts.push(
        p.yardline
          ? `${downText(p.down, p.distance)} at ${p.yardline}`
          : downText(p.down, p.distance),
      );
    const team = p.possession === 'home' ? s.home : p.possession === 'away' ? s.away : null;
    if (team) parts.push(`${team.abbr} ball`);
  }
  if (s.speed !== 1) parts.push(`x${s.speed}`);
  return parts.join('  ');
};

/** The newest entries that fit in `maxLines` once wrapped, oldest first. An
 * entry is shown whole or not at all. */
export const feedLines = (
  font: PixelFont,
  entries: readonly string[],
  maxWidth: number,
  maxLines: number,
): string[] => {
  const out: string[][] = [];
  let used = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    const lines = wrap(font, entries[i]!, maxWidth);
    if (used + lines.length > maxLines) break;
    out.push(lines);
    used += lines.length;
  }
  return out.toReversed().flat();
};
