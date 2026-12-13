/**
 * LIVE GAME STATE, pure. Server messages in, a scoreboard and a feed out.
 * The client only ever holds plays the server has already sent: there is
 * nothing here to peek ahead with.
 */

import { type PixelFont, lineWidth, wrap } from '../gfx/text';
import type { ServerMessage } from '../net/messages';
import type { components } from '../net/schema';

type Schemas = components['schemas'];
export type Team = Schemas['TeamOut'];
export type Play = Schemas['PlayOut'];
export type GameClock = Schemas['ClockState'];
export type BreakNow = Schemas['BreakState'];

export type LiveState = {
  readonly session: string | null;
  readonly home: Team | null;
  readonly away: Team | null;
  readonly homeScore: number;
  readonly awayScore: number;
  /** The latest play, for the situation line. */
  readonly last: Play | null;
  /** The game clock as of now: the server says when it starts and stops; it
   * counts down here in between (`tick`). */
  readonly clock: GameClock | null;
  /** A break under way (halftime, a timeout...), or null. */
  readonly brk: BreakNow | null;
  readonly homeTimeouts: number | null;
  readonly awayTimeouts: number | null;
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
  clock: null,
  brk: null,
  homeTimeouts: null,
  awayTimeouts: null,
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
    homeTimeouts:
      fresh.findLast((p) => p.home_timeouts !== null)?.home_timeouts ?? state.homeTimeouts,
    awayTimeouts:
      fresh.findLast((p) => p.away_timeouts !== null)?.away_timeouts ?? state.awayTimeouts,
    feed: [...state.feed, ...fresh.map((p) => p.text)].slice(-FEED_KEEP),
    lastSeq: last.seq,
  };
};

/** The next state after one server message. Same object back when nothing changed. */
export const applyMessage = (state: LiveState, message: ServerMessage): LiveState => {
  switch (message.type) {
    case 'session': {
      // Every join is the whole game so far: a client that fell behind starts over.
      const { session, plays } = message;
      const base: LiveState = {
        ...EMPTY,
        session: session.id,
        home: session.game.home,
        away: session.game.away,
        speed: session.speed,
        ended: session.ended,
        clock: message.clock ?? null,
        brk: message.brk ?? null,
      };
      return addPlays(base, plays);
    }
    case 'play':
      return message.session === state.session ? addPlays(state, [message.play]) : state;
    case 'clock': {
      if (message.session !== state.session) return state;
      const { qtr, clock, running } = message;
      return { ...state, clock: { qtr, clock, running } };
    }
    case 'break': {
      if (message.session !== state.session) return state;
      if (message.started) return { ...state, brk: { kind: message.kind, side: message.side } };
      return state.brk?.kind === message.kind ? { ...state, brk: null } : state;
    }
    case 'speed':
      return message.session === state.session ? { ...state, speed: message.speed } : state;
    case 'session_ended':
      return message.session === state.session
        ? {
            ...state,
            ended: true,
            brk: null,
            clock: state.clock && { ...state.clock, running: false },
          }
        : state;
    case 'error':
      return { ...state, notice: message.message };
    default:
      return state;
  }
};

/** The clock counted down by `dt` real seconds at the session's speed. Same
 * object back when it is not running. */
export const tick = (state: LiveState, dt: number): LiveState => {
  const c = state.clock;
  if (!c?.running || state.ended || c.clock <= 0) return state;
  return { ...state, clock: { ...c, clock: Math.max(0, c.clock - dt * state.speed) } };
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

/** The clock as shown: whole seconds, rounded up (15:00 until a full second has run). */
const shownClock = (c: GameClock): string =>
  `${quarterText(c.qtr)} ${clockText(Math.ceil(c.clock))}`;

/** 'Q2 3:12  3rd & 4 at THR 30  DRV ball', or 'Final', or the server's notice. Missing parts drop out. */
export const situationLine = (s: LiveState): string => {
  if (s.notice) return s.notice;
  const parts: string[] = [];
  if (s.ended) parts.push('Final');
  const p = s.last;
  if (!s.ended && s.clock) parts.push(shownClock(s.clock));
  if (!s.ended && p) {
    if (!s.clock && p.qtr !== null)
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

/** 'Halftime', 'Timeout DRV', 'Two-minute warning'... or '' with no break on. */
export const breakLine = (s: LiveState): string => {
  const b = s.brk;
  if (!b || s.ended) return '';
  switch (b.kind) {
    case 'halftime':
      return 'Halftime';
    case 'quarter':
      return s.clock ? `End of ${quarterText(s.clock.qtr)}` : 'End of quarter';
    case 'timeout': {
      const team = b.side === 'home' ? s.home : b.side === 'away' ? s.away : null;
      return team ? `Timeout ${team.abbr}` : "Officials' timeout";
    }
    case 'two_minute_warning':
      return 'Two-minute warning';
    case 'review':
      return 'Under review';
    case 'injury':
      return 'Injury timeout';
    case 'suspension':
      return 'Weather delay';
    case 'tv':
      return 'TV break';
  }
};

/** Each team's three timeouts as dots under its part of the score line (away
 * first): x from the line's left, and whether it is used. None until known. */
export const timeoutDots = (font: PixelFont, s: LiveState): { x: number; used: boolean }[] => {
  if (!s.home || !s.away || s.homeTimeouts === null || s.awayTimeouts === null) return [];
  const homeX = lineWidth(font, `${s.away.abbr} ${s.awayScore}  `);
  const row = (x0: number, left: number) =>
    [0, 1, 2].map((i) => ({ x: x0 + i * DOT_STEP, used: i >= left }));
  return [...row(0, s.awayTimeouts), ...row(homeX, s.homeTimeouts)];
};

export const DOT_STEP = 4;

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
