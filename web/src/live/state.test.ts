import { describe, expect, it } from 'vite-plus/test';
import { m5x7 } from '../gfx/fonts';
import { lineWidth } from '../gfx/text';
import type { ServerMessage } from '../net/messages';
import {
  EMPTY,
  FEED_KEEP,
  type Play,
  applyMessage,
  clockText,
  downText,
  feedLines,
  quarterText,
  scoreLine,
  situationLine,
} from './state';
import { parseTarget } from './target';

const play = (seq: number, over: Partial<Play> = {}): Play => ({
  seq,
  qtr: 1,
  clock: 900,
  down: null,
  distance: null,
  yardline: null,
  possession: null,
  kind: 'run',
  text: `play ${seq}`,
  yards: 0,
  scoring: false,
  home_score: 0,
  away_score: 0,
  home_wp: null,
  players: [],
  ...over,
});

const joined = (plays: Play[]): ServerMessage => ({
  type: 'session',
  session: {
    id: 's1',
    game: {
      ref: 'g',
      season: 2025,
      week: 1,
      stage: 'regular',
      home: { city: 'Thrushford', nickname: 'Thrushes', abbr: 'THR' },
      away: { city: 'Drovesby', nickname: 'Drovers', abbr: 'DRV' },
      stadium: null,
    },
    speed: 1,
    trim: false,
    plays_total: 10,
    emitted: plays.length,
    ended: false,
  },
  roster: [],
  plays,
});

describe('applyMessage', () => {
  it('joins with the plays so far', () => {
    const s = applyMessage(EMPTY, joined([play(0), play(1, { home_score: 7 })]));
    expect(s.session).toBe('s1');
    expect(s.feed).toEqual(['play 0', 'play 1']);
    expect(scoreLine(s)).toBe('DRV 0  THR 7');
  });

  it('appends plays in order, once, for its own session only', () => {
    let s = applyMessage(EMPTY, joined([play(0)]));
    s = applyMessage(s, { type: 'play', session: 's1', play: play(1, { away_score: 3 }) });
    const again = applyMessage(s, { type: 'play', session: 's1', play: play(1) });
    expect(again).toBe(s);
    expect(applyMessage(s, { type: 'play', session: 'other', play: play(2) })).toBe(s);
    expect(s.feed).toEqual(['play 0', 'play 1']);
    expect(s.awayScore).toBe(3);
  });

  it('keeps the score through plays without one', () => {
    let s = applyMessage(EMPTY, joined([play(0, { home_score: 7 })]));
    s = applyMessage(s, { type: 'play', session: 's1', play: play(1, { home_score: null }) });
    expect(s.homeScore).toBe(7);
  });

  it('caps the feed', () => {
    const many = Array.from({ length: FEED_KEEP + 5 }, (_, i) => play(i));
    const s = applyMessage(EMPTY, joined(many));
    expect(s.feed).toHaveLength(FEED_KEEP);
    expect(s.feed[0]).toBe('play 5');
  });

  it('tracks speed and the end', () => {
    let s = applyMessage(EMPTY, joined([]));
    s = applyMessage(s, { type: 'speed', session: 's1', speed: 4 });
    s = applyMessage(s, { type: 'session_ended', session: 's1' });
    expect(situationLine(s)).toBe('Final  x4');
  });
});

describe('notices', () => {
  it('shows a server error, and a join clears it', () => {
    const lost = applyMessage(EMPTY, { type: 'error', message: 'no such session' });
    expect(situationLine(lost)).toBe('no such session');
    expect(applyMessage(lost, joined([])).notice).toBeNull();
  });
});

describe('text', () => {
  it('formats the clock, quarter and down', () => {
    expect(clockText(754)).toBe('12:34');
    expect(clockText(5)).toBe('0:05');
    expect([1, 4, 5, 6].map(quarterText)).toEqual(['Q1', 'Q4', 'OT', '2OT']);
    expect(downText(3, 4)).toBe('3rd & 4');
  });

  it('builds the situation line', () => {
    const s = applyMessage(
      EMPTY,
      joined([
        play(0, {
          qtr: 2,
          clock: 192,
          down: 3,
          distance: 4,
          yardline: 'THR 30',
          possession: 'away',
        }),
      ]),
    );
    expect(situationLine(s)).toBe('Q2 3:12  3rd & 4 at THR 30  DRV ball');
  });
});

describe('feedLines', () => {
  it('fits the newest whole entries', () => {
    const long = 'word '.repeat(30).trim();
    const lines = feedLines(m5x7, ['old', long, 'new'], 100, 4);
    expect(lines.at(-1)).toBe('new');
    expect(lines).not.toContain('old');
    expect(lines.length).toBeLessThanOrEqual(4);
    for (const l of lines) expect(lineWidth(m5x7, l)).toBeLessThanOrEqual(100);
    expect(feedLines(m5x7, ['a', 'b', 'c'], 100, 2)).toEqual(['b', 'c']);
  });
});

describe('parseTarget', () => {
  it('reads the URL', () => {
    expect(parseTarget('?session=abc')).toEqual({ kind: 'session', id: 'abc' });
    expect(parseTarget('?game=g1&speed=8&trim')).toEqual({
      kind: 'game',
      ref: 'g1',
      speed: 8,
      trim: true,
    });
    expect(parseTarget('?game=g1&speed=-2')).toEqual({
      kind: 'game',
      ref: 'g1',
      speed: 1,
      trim: false,
    });
    expect(parseTarget('')).toBeNull();
  });
});
