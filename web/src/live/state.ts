/**
 * LIVE GAME STATE, pure. Server messages in, a scoreboard, a feed and the
 * down on the field out. The client only ever holds what the server has
 * sent: plays that have happened, and the one down being snapped (its record
 * holds its outcome, for those few seconds; never a later play's).
 */

import { type PixelFont, lineWidth, wrap } from '../gfx/text';
import type { ServerMessage } from '../net/messages';
import type { components } from '../net/schema';
import { HZ, SET } from '../plays/strip';

type Schemas = components['schemas'];
export type Team = Schemas['TeamOut'];
export type Play = Schemas['PlayOut'];
export type GameClock = Schemas['ClockState'];
export type DowntimeNow = Schemas['DowntimeState'];
export type DownOut = Schemas['DownOut'];

/** The down on the field: as the server sent it, and how long ago (session seconds). */
/** A down on the field: as it came, seconds since, and its strip's whistle tick (null: no
 * strip, so nothing to wait for). */
export type DownNow = {
  readonly out: DownOut;
  readonly age: number;
  readonly whistle: number | null;
};

/** The strip's whistle tick for a down as it comes (live/drawing.ts), or null. */
export type WhistleOf = (game: string, out: DownOut) => number | null;

export type LiveState = {
  readonly session: string | null;
  /** The game's ref: with a down's id, its seed (plays/choreograph.ts). */
  readonly game: string | null;
  readonly home: Team | null;
  readonly away: Team | null;
  readonly homeScore: number;
  readonly awayScore: number;
  /** The latest play, for the situation line. */
  readonly last: Play | null;
  /** The game clock as of now: the server says when it starts and stops; it
   * counts down here in between (`tick`). */
  readonly clock: GameClock | null;
  /** Down time under way (a timeout, halftime, an incomplete pass...), or null. */
  readonly downtime: DowntimeNow | null;
  readonly homeTimeouts: number | null;
  readonly awayTimeouts: number | null;
  readonly speed: number;
  readonly ended: boolean;
  /** Play text, oldest first, at most FEED_KEEP. */
  readonly feed: readonly string[];
  readonly lastSeq: number;
  /** A server error to show in place of the situation (e.g. no such session). */
  readonly notice: string | null;
  /** The latest down snapped (or about to be): the field draws it, then holds its end. */
  readonly down: DownNow | null;
  /** Plays come before their down's strip has reached its whistle: shown when it does. */
  readonly held: readonly Play[];
};

export const FEED_KEEP = 64;

export const EMPTY: LiveState = {
  session: null,
  game: null,
  home: null,
  away: null,
  homeScore: 0,
  awayScore: 0,
  last: null,
  clock: null,
  downtime: null,
  homeTimeouts: null,
  awayTimeouts: null,
  speed: 1,
  ended: false,
  feed: [],
  lastSeq: -1,
  notice: null,
  down: null,
  held: [],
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
export const applyMessage = (
  state: LiveState,
  message: ServerMessage,
  whistleOf: WhistleOf = () => null,
): LiveState => {
  const now = (out: DownOut, game: string | null): DownNow => ({
    out,
    age: 0,
    whistle: whistleOf(game ?? '', out),
  });
  switch (message.type) {
    case 'session': {
      // Every join is the whole game so far: a client that fell behind starts over.
      const { session, plays } = message;
      const base: LiveState = {
        ...EMPTY,
        session: session.id,
        game: session.game.ref,
        home: session.game.home,
        away: session.game.away,
        speed: session.speed,
        ended: session.ended,
        clock: message.clock ?? null,
        downtime: message.downtime ?? null,
        down: message.down ? now(message.down, session.game.ref) : null,
      };
      return addPlays(base, plays);
    }
    case 'snap':
      return message.session === state.session
        ? { ...release(state), down: now(message.down, state.game) }
        : state;
    case 'play': {
      if (message.session !== state.session) return state;
      const d = state.down;
      const early =
        d?.out.seq === message.play.seq && d.whistle !== null && downTick(d) < d.whistle;
      return early
        ? { ...state, held: [...state.held, message.play] }
        : addPlays(release(state), [message.play]);
    }
    case 'clock': {
      if (message.session !== state.session) return state;
      const { qtr, clock, running } = message;
      return { ...state, clock: { qtr, clock, running } };
    }
    case 'downtime': {
      if (message.session !== state.session) return state;
      const { key, side } = message;
      if (message.started) return { ...state, downtime: { key, side } };
      return state.downtime?.key === key ? { ...state, downtime: null } : state;
    }
    case 'speed':
      return message.session === state.session ? { ...state, speed: message.speed } : state;
    case 'session_ended':
      return message.session === state.session
        ? {
            ...state,
            ended: true,
            downtime: null,
            clock: state.clock && { ...state.clock, running: false },
          }
        : state;
    case 'error':
      return { ...state, notice: message.message };
    default:
      return state;
  }
};

/** The plays held for the down's whistle, shown now. */
const release = (state: LiveState): LiveState =>
  state.held.length === 0 ? state : { ...addPlays(state, state.held), held: [] };

/** `dt` real seconds on at the session's speed: the clock counts down (while
 * it runs) and the down on the field ages, showing what it held at its whistle. Same
 * object back when nothing moves. */
export const tick = (state: LiveState, dt: number): LiveState => {
  const c = state.clock;
  const runs = !!c?.running && !state.ended && c.clock > 0;
  const down = state.down && !state.ended && dt > 0 ? state.down : null;
  if (!runs && !down) return state;
  const s = dt * state.speed;
  const next: LiveState = {
    ...state,
    ...(runs && c ? { clock: { ...c, clock: Math.max(0, c.clock - s) } } : {}),
    ...(down ? { down: { ...down, age: down.age + s } } : {}),
  };
  const d = next.down;
  return d && d.whistle !== null && downTick(d) < d.whistle ? next : release(next);
};

/** The strip's tick for a down now: SET (its snap) `lead` seconds after it came. */
export const downTick = (down: DownNow): number =>
  SET + Math.floor((down.age - down.out.lead) * HZ);

/**
 * Whether a down goes right to left on the screen: home attacks right in the first and
 * third quarters and in overtime, left in the second and fourth; the visitors the other way.
 */
export const goesLeft = (down: DownOut): boolean => {
  const homeLeft = down.qtr === 2 || down.qtr === 4;
  return down.offense === 'away' ? !homeLeft : homeLeft;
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

/** What the down time under way is: 'Incomplete pass', 'Timeout DRV', 'Halftime'... or ''. */
export const downtimeLine = (s: LiveState): string => {
  const d = s.downtime;
  if (!d || s.ended) return '';
  switch (d.key) {
    case 'incomplete-pass':
      return 'Incomplete pass';
    case 'out-of-bounds':
      return 'Out of bounds';
    case 'score':
      return 'Score';
    case 'change-of-possession':
      return 'Change of possession';
    case 'penalty':
      return 'Penalty';
    case 'spike':
      return 'Spike';
    case 'timeout': {
      const team = d.side === 'home' ? s.home : d.side === 'away' ? s.away : null;
      return team ? `Timeout ${team.abbr}` : "Officials' timeout";
    }
    case 'review':
      return 'Under review';
    case 'injury':
      return 'Injury timeout';
    case 'two-minute-warning':
      return 'Two-minute warning';
    case 'end-of-quarter':
      return s.clock ? `End of ${quarterText(s.clock.qtr)}` : 'End of quarter';
    case 'halftime':
      return 'Halftime';
    case 'tv-break':
      return 'TV break';
    case 'suspension':
      return 'Weather delay';
    case 'clock-reset':
      return 'Clock reset';
    case 'unknown':
      return 'Clock stopped';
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
