import { describe, expect, it } from 'vite-plus/test';
import { FIXTURE } from '../plays/fixture';
import { FACETS, NO_SEARCH, optionsOf, prepare, run, searching, stepFound } from './search';
import type { DownEntry } from './situation';

const base = FIXTURE[0]!.down;
const entry = (
  seq: number,
  over: Partial<DownEntry> = {},
  down: Partial<DownEntry['down']> = {},
): DownEntry => ({
  game: 'g1',
  seq,
  qtr: 1,
  clock: 600,
  offense: 'home',
  margin: 0,
  kind: 'pass',
  text: `play ${seq}`,
  yards: 4,
  ...over,
  down: { ...base, players: [], down: 3, distance: 5, yardline: 30, wiped: false, ...down },
});
const facet = (key: string) => FACETS.find((f) => f.key === key)!;

describe('facets', () => {
  it('read the game a down is in, to search one game', () => {
    expect(facet('game').of(entry(1, { game: 'abc' }))).toEqual(['abc']);
    const p = prepare([entry(1, { game: 'a' }), entry(2, { game: 'b' }), entry(3, { game: 'a' })]);
    expect(run(p, { picks: { game: 'a' }, text: '' }).hits).toEqual([0, 2]);
  });

  it('read the situation into ranges', () => {
    const e = entry(1, { qtr: 4, clock: 100, margin: -3 }, { distance: 12, yardline: 97 });
    expect(facet('clock').of(e)).toEqual(['last 2 min of a half']);
    expect(facet('togo').of(e)).toEqual(['11+']);
    expect(facet('zone').of(e)).toEqual(['opp 5-1']);
    expect(facet('margin').of(e)).toEqual(['down 1-8']);
    expect(facet('togo').of(entry(2, {}, { down: null }))).toEqual([]); // a kick has no distance
  });

  it('read the outcome off the beats, and the distance gained off the yards', () => {
    const sack = entry(
      1,
      { yards: -7 },
      {
        beats: [
          {
            kind: 'sack',
            who: ['p1'],
            at: null,
            t: 2,
            dead: null,
            foul: null,
            how: null,
            result: null,
          },
        ],
      },
    );
    expect(facet('outcome').of(sack)).toEqual(['sack']);
    expect(facet('gained').of(sack)).toEqual(['a loss']);
    expect(facet('outcome').of(entry(2, { yards: 6 }, { beats: [] }))).toEqual([
      'gained the distance',
    ]);
    expect(facet('outcome').of(entry(3, { yards: 6 }, { beats: [], wiped: true }))).toEqual([
      'no play (a foul)',
    ]);
  });

  it('give nothing where the record has nothing', () => {
    const e = entry(1, {}, { pressure: null, qb_hit: [], route: null });
    expect(facet('pressure').of(e)).toEqual([]);
    expect(facet('hit').of(e)).toEqual([]);
    expect(facet('route').of(e)).toEqual([]);
  });
});

describe('a search', () => {
  const entries = [
    entry(1, { text: 'Deep pass left' }, { down: 1 }),
    entry(2, { text: 'run up the middle', kind: 'rush' }, { down: 3 }),
    entry(3, { text: 'deep pass right' }, { down: 3 }),
  ];
  const p = prepare(entries);

  it('finds every down when it picks nothing', () => {
    expect(run(p, NO_SEARCH).hits).toEqual([0, 1, 2]);
    expect(searching(NO_SEARCH)).toBe(false);
  });

  it('meets every pick and every word, in any case', () => {
    expect(run(p, { picks: { down: '3' }, text: '' }).hits).toEqual([1, 2]);
    expect(run(p, { picks: { down: '3', play: 'pass' }, text: '' }).hits).toEqual([2]);
    expect(run(p, { picks: {}, text: 'DEEP  pass' }).hits).toEqual([0, 2]);
  });

  it("counts each facet's values under every other pick", () => {
    const found = run(p, { picks: { down: '3', play: 'pass' }, text: '' });
    // The downs: what passes on 3rd down are, by the other picks; the plays: what 3rd downs are.
    expect(Object.fromEntries(found.counts.get('down')!)).toEqual({ '1': 1, '3': 1 });
    expect(Object.fromEntries(found.counts.get('play')!)).toEqual({ pass: 1, rush: 1 });
  });

  it('offers values in their order, or the commonest first, and keeps a pick', () => {
    const counts = new Map([
      ['3', 5],
      ['1', 2],
    ]);
    expect(optionsOf(facet('down'), counts, null).map((o) => o.value)).toEqual(['1', '3']);
    expect(
      optionsOf(
        facet('play'),
        new Map([
          ['rush', 1],
          ['pass', 4],
        ]),
        'punt',
      ),
    ).toEqual([
      { value: 'pass', count: 4 },
      { value: 'rush', count: 1 },
      { value: 'punt', count: 0 },
    ]);
  });
});

describe('stepping through what a search found', () => {
  const hits = [entry(3, { game: 'a' }), entry(9, { game: 'a' }), entry(2, { game: 'b' })];
  const rank = (g: string) => ['a', 'b'].indexOf(g);
  it('steps among them and stops at the ends', () => {
    expect(stepFound(hits, rank, 'a', 9, 1)!.game).toBe('b');
    expect(stepFound(hits, rank, 'b', 2, 1)!.seq).toBe(2);
    expect(stepFound(hits, rank, 'a', 3, -1)!.seq).toBe(3);
  });
  it('goes from a down not found to the nearest found that way', () => {
    expect(stepFound(hits, rank, 'a', 5, 1)!.seq).toBe(9);
    expect(stepFound(hits, rank, 'a', 5, -1)!.seq).toBe(3);
    expect(stepFound(hits, rank, 'a', 1, -1)!.seq).toBe(3); // none before: the first
    expect(stepFound([], rank, 'a', 1, 1)).toBeNull();
  });
});
