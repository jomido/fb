import { describe, expect, it } from 'vite-plus/test';
import { FIXTURE } from '../plays/fixture';
import {
  type GameRecord,
  downLabel,
  drawable,
  gameLabel,
  situationAt,
  situationParts,
  stepDown,
} from './situation';

type Play = GameRecord['plays'][number];
const play = (seq: number, over: Partial<Play> = {}): Play => ({
  seq,
  qtr: 1,
  clock: 900 - seq * 30,
  down: 1,
  distance: 10,
  yardline: 'KIN 25',
  possession: 'away',
  kind: 'rush',
  text: `play ${seq}`,
  yards: 3,
  scoring: false,
  home_score: 0,
  away_score: 0,
  home_wp: null,
  home_timeouts: 3,
  away_timeouts: 3,
  players: [],
  ...over,
});
const down = FIXTURE[0]!.down;
const RECORD: GameRecord = {
  game: {
    ref: 'abc123',
    season: 2023,
    week: 1,
    stage: 'regular',
    home: { city: 'Cambridge', nickname: 'Captains', abbr: 'CAP' },
    away: { city: 'Kansas', nickname: 'Kings', abbr: 'KIN' },
    stadium: null,
  },
  roster: [],
  plays: [
    play(0, { kind: 'game_start', down: null, yardline: null, possession: null }),
    play(1, { home_score: 0, away_score: 7, scoring: true, text: 'a touchdown' }),
    play(2, { kind: 'timeout', home_timeouts: 2, down: null, away_score: 7 }),
    play(3, {
      down: 3,
      distance: 4,
      yardline: 'CAP 30',
      possession: 'home',
      home_timeouts: 2,
      away_score: 7,
    }),
  ],
  downs: [
    { seq: 1, qtr: 1, offense: 'away', down, lead: 0, live: 5 },
    { seq: 2, qtr: 1, offense: null, down: null, lead: 0, live: 0 },
    { seq: 3, qtr: 1, offense: 'home', down, lead: 0, live: 5 },
  ],
};

describe('the situation at a snap', () => {
  it('has the score before the play, and the play and its score for the whistle', () => {
    const s = situationAt(RECORD, 1)!;
    expect([s.away.score, s.home.score]).toEqual([0, 0]);
    expect(s.after).toEqual({ home: 0, away: 7 });
    expect(s.text).toBe('a touchdown');
    expect(situationAt(RECORD, 3)!.away.score).toBe(7);
  });

  it("has the down's own timeouts, a timeout being a play of its own", () => {
    const s = situationAt(RECORD, 3)!;
    expect([s.home.timeouts, s.away.timeouts]).toEqual([2, 3]);
  });

  it('reads as a broadcast does', () => {
    expect(situationParts(situationAt(RECORD, 3)!)).toEqual([
      'Q1 13:30',
      '3rd & 4 at CAP 30',
      'CAP ball',
    ]);
    expect(situationParts(situationAt(RECORD, 0)!)).toEqual(['Q1 15:00']);
    expect(gameLabel(RECORD.game)).toBe('wk 1  KIN @ CAP');
    expect(downLabel(RECORD, RECORD.downs[2]!)).toBe('Q1 13:30  3rd & 4  play 3');
  });

  it('is null for a play the record lacks', () => {
    expect(situationAt(RECORD, 99)).toBeNull();
  });
});

describe('downs to step through', () => {
  const downs = drawable(RECORD);
  it('are those the record tells', () => {
    expect(downs.map((d) => d.seq)).toEqual([1, 3]);
  });
  it('step in order and stop at the ends', () => {
    expect(stepDown(downs, 1, 1)!.seq).toBe(3);
    expect(stepDown(downs, 3, 1)!.seq).toBe(3);
    expect(stepDown(downs, 1, -1)!.seq).toBe(1);
    expect(stepDown(downs, 2, 1)!.seq).toBe(1); // one not in the list: the first
    expect(stepDown([], 1, 1)).toBeNull();
  });
});
