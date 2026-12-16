import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vite-plus/test';
import { m5x7, m6x11 } from '../gfx/fonts';
import { lineWidth } from '../gfx/text';
import type { ServerMessage } from '../net/messages';
import { SET } from '../plays/choreo';
import {
  type DownOut,
  type DowntimeNow,
  EMPTY,
  FEED_KEEP,
  type Play,
  applyMessage,
  downTick,
  goesLeft,
  downtimeLine,
  clockText,
  downText,
  feedLines,
  quarterText,
  scoreLine,
  situationLine,
  tick,
  timeoutDots,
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
  home_timeouts: null,
  away_timeouts: null,
  players: [],
  ...over,
});

const joined = (plays: Play[], extra: Partial<ServerMessage> = {}): ServerMessage => ({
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
  clock: null,
  downtime: null,
  down: null,
  drawn: null,
  ...(extra as object),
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
      trim: true,
    });
    expect(parseTarget('?game=g1&trim=0')).toMatchObject({ trim: false });
    expect(parseTarget('')).toBeNull();
  });
});

describe('the game clock', () => {
  const running = (clock: number) =>
    applyMessage(EMPTY, joined([play(0)], { clock: { qtr: 2, clock, running: true } }));

  it('counts down while running, at the session speed', () => {
    let s = running(130);
    s = tick(s, 1);
    expect(s.clock?.clock).toBe(129);
    s = applyMessage(s, { type: 'speed', session: 's1', speed: 4 });
    s = tick(s, 0.5);
    expect(s.clock?.clock).toBe(127);
    expect(situationLine(s)).toBe('Q2 2:07  x4');
    expect(tick(running(0.2), 1).clock?.clock).toBe(0);
  });

  it('starts and stops when the server says, and not otherwise', () => {
    let s = running(130);
    s = applyMessage(s, { type: 'clock', session: 's1', qtr: 2, clock: 120, running: false });
    expect(tick(s, 5)).toBe(s);
    expect(situationLine(s)).toBe('Q2 2:00');
    s = applyMessage(s, { type: 'clock', session: 'other', qtr: 3, clock: 900, running: true });
    expect(s.clock).toEqual({ qtr: 2, clock: 120, running: false });
  });

  it('shows whole seconds rounded up', () => {
    expect(situationLine(tick(running(900), 0.25))).toBe('Q2 15:00');
    expect(situationLine(tick(running(900), 1))).toBe('Q2 14:59');
  });

  it('stops at the end', () => {
    const s = applyMessage(running(30), { type: 'session_ended', session: 's1' });
    expect(s.clock?.running).toBe(false);
    expect(situationLine(s)).toBe('Final');
  });
});

describe('down time', () => {
  const on = (key: DowntimeNow['key'], side: 'home' | 'away' | null = null) =>
    applyMessage(applyMessage(EMPTY, joined([])), {
      type: 'downtime',
      session: 's1',
      key,
      side,
      started: true,
    });

  it('names what it is', () => {
    expect(downtimeLine(on('timeout', 'away'))).toBe('Timeout DRV');
    expect(downtimeLine(on('timeout'))).toBe("Officials' timeout");
    expect(downtimeLine(on('halftime'))).toBe('Halftime');
    expect(downtimeLine(on('incomplete-pass'))).toBe('Incomplete pass');
    expect(downtimeLine(applyMessage(EMPTY, joined([])))).toBe('');
  });

  it('ends only the down time that ends', () => {
    const s = on('halftime');
    const other = { type: 'downtime', session: 's1', key: 'timeout', side: null, started: false };
    expect(applyMessage(s, other as ServerMessage)).toBe(s);
    const done = applyMessage(s, { ...other, key: 'halftime' } as ServerMessage);
    expect(done.downtime).toBeNull();
  });

  it('comes with a join, which replaces everything held', () => {
    let s = on('timeout', 'home');
    s = applyMessage(s, joined([play(0)], { downtime: { key: 'halftime', side: null } }));
    expect(downtimeLine(s)).toBe('Halftime');
    expect(s.feed).toEqual(['play 0']);
  });
});

describe('timeouts', () => {
  it('follow the latest play that has them, as dots under each team', () => {
    let s = applyMessage(EMPTY, joined([play(0, { home_timeouts: 3, away_timeouts: 3 })]));
    s = applyMessage(s, {
      type: 'play',
      session: 's1',
      play: play(1, { home_timeouts: 2, away_timeouts: 3 }),
    });
    s = applyMessage(s, { type: 'play', session: 's1', play: play(2) });
    expect([s.homeTimeouts, s.awayTimeouts]).toEqual([2, 3]);
    const dots = timeoutDots(m6x11, s);
    expect(dots.map((d) => d.used)).toEqual([false, false, false, false, false, true]);
    expect(dots[3]!.x).toBe(lineWidth(m6x11, 'DRV 0  '));
    expect(timeoutDots(m6x11, applyMessage(EMPTY, joined([])))).toEqual([]);
  });
});

describe('the down on the field', () => {
  // A call as the server sends it (server/src/fb/nfl/contract.py).
  const [{ call }] = JSON.parse(
    readFileSync(new URL('../plays/completed.json', import.meta.url), 'utf8'),
  ) as [{ call: DownOut['call'] }];
  const out = (over: Partial<DownOut> = {}): DownOut => ({
    seq: 2,
    qtr: 1,
    offense: 'home',
    call,
    lead: 0.75,
    live: 5,
    whistle: 5,
    ...over,
  });
  const snap = (down: DownOut): ServerMessage => ({ type: 'snap', session: 's1', down });

  it('arrives with its snap message, and a join mid-down carries it', () => {
    const s = applyMessage(applyMessage(EMPTY, joined([play(0)])), snap(out()));
    expect(s.down).toEqual({ out: out(), age: 0 });
    const late = applyMessage(EMPTY, joined([play(0)], { down: out({ lead: -1 }) }));
    expect(late.down?.out.lead).toBe(-1);
    expect(applyMessage(s, { type: 'snap', session: 'other', down: out({ seq: 9 }) })).toBe(s);
  });

  it('keeps the latest down drawn, for one with no call to be marked on', () => {
    const s = applyMessage(applyMessage(EMPTY, joined([play(0)])), snap(out()));
    expect(s.drawn?.seq).toBe(2);
    const kick = applyMessage(s, snap(out({ seq: 3, call: null })));
    expect(kick.down?.out.seq).toBe(3);
    expect(kick.drawn?.seq).toBe(2);
    const late = applyMessage(
      EMPTY,
      joined([play(0)], { down: out({ seq: 3, call: null }), drawn: out() }),
    );
    expect(late.drawn?.seq).toBe(2);
    expect(applyMessage(EMPTY, joined([play(0)], { down: out() })).drawn?.seq).toBe(2);
  });

  it('ages at the session speed, the clock running or not', () => {
    const s = applyMessage(applyMessage(EMPTY, joined([play(0)])), snap(out()));
    expect(s.clock).toBeNull();
    const fast = tick({ ...s, speed: 2 }, 0.5);
    expect(fast.down?.age).toBe(1);
  });

  it('is at its snap `lead` seconds after it came, on the strip`s ticks', () => {
    const d = { out: out({ lead: 0.75 }), age: 0 };
    expect(downTick(d)).toBe(SET - 45);
    expect(downTick({ ...d, age: 0.75 })).toBe(SET);
    expect(downTick({ out: out({ lead: -1 }), age: 0 })).toBe(SET + 60);
  });

  it('holds its text and score till the drawn whistle when drawn past the record', () => {
    const msg = (seq: number): ServerMessage => ({
      type: 'play',
      session: 's1',
      play: play(seq, { text: `play ${seq}`, home_score: 7 }),
    });
    const long = applyMessage(applyMessage(EMPTY, joined([play(0)])), snap(out({ whistle: 7 })));
    // The record's whistle comes at 0.75 + 5 s; the drawing's at 0.75 + 7 s.
    const early = applyMessage(tick(long, 5.75), msg(2));
    expect(early.feed).not.toContain('play 2');
    expect(early.homeScore).toBe(0);
    expect(tick(early, 1.9).feed).not.toContain('play 2');
    const landed = tick(early, 2);
    expect(landed.feed.at(-1)).toBe('play 2');
    expect(landed.homeScore).toBe(7);
    expect(landed.held).toEqual([]);
    // The next snap lets it in at once, and a down within the record holds nothing.
    expect(applyMessage(early, snap(out({ seq: 3 }))).feed.at(-1)).toBe('play 2');
    const short = applyMessage(applyMessage(EMPTY, joined([play(0)])), snap(out()));
    expect(applyMessage(tick(short, 5.75), msg(2)).feed.at(-1)).toBe('play 2');
  });

  it('goes left for home in the second and fourth quarters, the visitors the others', () => {
    expect([1, 2, 3, 4, 5].map((qtr) => goesLeft(out({ qtr })))).toEqual([
      false,
      true,
      false,
      true,
      false,
    ]);
    expect([1, 2].map((qtr) => goesLeft(out({ qtr, offense: 'away' })))).toEqual([true, false]);
  });
});
