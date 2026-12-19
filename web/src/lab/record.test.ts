import { describe, expect, it } from 'vite-plus/test';
import { FIXTURE } from '../plays/fixture';
import type { Down } from '../plays/down';
import { SET } from '../plays/strip';
import { choreograph } from '../plays/choreograph';
import { beatRows, breakRows, factRows, lanes, marks, marksAt, namer } from './record';
import type { GameRecord } from './situation';

const down: Down = FIXTURE.find((f) => f.down.beats.some((b) => b.kind === 'throw'))!.down;

describe('the record beside the field', () => {
  it('shows each fact, a dash where the record lacks it, and marks true fills', () => {
    const d: Down = { ...down, hash: 3.1, concept: null, filled: ['hash'] };
    const rows = factRows(d);
    expect(rows.find((r) => r.label === 'hash')).toEqual({
      label: 'hash',
      value: '3.1',
      filled: true,
    });
    expect(rows.find((r) => r.label === 'concept')).toEqual({
      label: 'concept',
      value: '-',
      filled: false,
    });
  });

  it("names the beats' men from the roster, and marks a beat's filled parts", () => {
    const record = {
      roster: [
        {
          ref: 'p2',
          side: 'home',
          name: 'Abel Name',
          short: 'A. Name',
          number: 12,
          position: 'QB',
        },
      ],
    } as unknown as GameRecord;
    const name = namer(record);
    expect(name('p2')).toBe('#12 A. Name QB');
    expect(name('p99')).toBe('p99');
    const d: Down = { ...down, filled: ['beats.0.at'] };
    const [first] = beatRows(d, name);
    expect(first!.kind).toBe(d.beats[0]!.kind);
    expect(first!.filled).toEqual(['at']);
  });

  it("puts the record's timed beats on the timeline at the snap plus their time, beside the drawn events", () => {
    const strip = choreograph(down, 1)!;
    const ms = marks(down, strip);
    const timed = down.beats.filter((b) => b.t !== null && b.kind !== 'foul');
    expect(ms.filter((m) => m.record)).toHaveLength(timed.length);
    expect(ms.filter((m) => !m.record).map((m) => m.label)).toEqual(
      strip.events.map((e) => e.kind),
    );
    expect(ms.map((m) => m.tick)).toEqual(ms.map((m) => m.tick).toSorted((a, b) => a - b));
    expect(strip.snap).toBe(SET);
  });

  it('lays labels out in rows so none overlaps', () => {
    expect(
      lanes([
        { x: 0, width: 30 },
        { x: 10, width: 30 },
        { x: 40, width: 10 },
        { x: 45, width: 10 },
      ]),
    ).toEqual([0, 1, 0, 1]);
  });
});

describe('rules on the page', () => {
  const breaks = [
    { rule: 'linemenStand' as const, who: 'p1', from: 100, to: 200 },
    { rule: 'linemenStand' as const, who: 'p2', from: 100, to: 200 },
  ];
  it('lists each rule and span once, its men named', () => {
    expect(breakRows(breaks, (r) => `#${r}`)).toEqual([
      { n: 1, says: expect.any(String), men: ['#p1', '#p2'], from: 100, to: 200 },
    ]);
  });
  it('outlines the men while they break it', () => {
    expect([...(marksAt(breaks, 150, 7).outline ?? [])]).toEqual([
      ['p1', 7],
      ['p2', 7],
    ]);
    expect(marksAt(breaks, 99, 7).outline?.size).toBe(0);
  });
});
