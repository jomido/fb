import { describe, expect, it } from 'vite-plus/test';
import type { PlayCall } from './call';
import { SET, choreograph } from './choreo';
import COMPLETED from './completed.json';
import { opening } from './open';
import { r4, r14, r15 } from './rules';

const real = (id: string): PlayCall =>
  (COMPLETED as unknown as { call: PlayCall }[]).find((c) => c.call.id === id)!.call;

const BOUT = new Set(['block', 'drive', 'anchor']);

describe('the open field', () => {
  // A screen caught behind the line and run out of bounds ten seconds later.
  const call = real('2023 throw catch outOfBounds foul');
  const s = choreograph(call);
  const open = opening(call, s, SET)!;
  const end = SET + Math.round(open.end.t * 60);
  const players = s.tracks.filter((t) => t.actor.kind === 'player');

  it('draws runs and catches, not loose balls, chains or picks', () => {
    expect(open.carrier).toBe('SL');
    expect(
      opening(real('2023 throw catch tackle'), choreograph(real('2023 throw catch tackle')), SET),
    ).not.toBeNull();
    for (const id of ['2023 fumble run lost', '2019 throw interception touchdown'])
      expect(opening(real(id), choreograph(real(id)), SET)).toBeNull();
  });

  it('never splits the field into two packs, one side ahead of the other', () => {
    for (const t of [open.from + 120, Math.round((open.from + end) / 2), end - 30]) {
      const along = players
        .filter((p) => p.actor.id !== open.carrier && call.assignments[p.actor.id]?.kind !== 'qb')
        .map((p) => ({ x: p.poses[t]!.x, team: p.actor.kind === 'player' ? p.actor.team : '' }))
        .sort((a, b) => a.x - b.x);
      const switches = along.filter((p, i) => i > 0 && p.team !== along[i - 1]!.team).length;
      expect(switches).toBeGreaterThanOrEqual(4);
    }
  });

  it('has blockers take a man after the catch, facing him', () => {
    let pairs = 0;
    for (const b of players.filter((p) => p.actor.kind === 'player' && p.actor.team === 'offense'))
      for (const d of players.filter(
        (p) => p.actor.kind === 'player' && p.actor.team === 'defense',
      )) {
        const together = b.poses.slice(open.from + 30, end).filter((pb, i) => {
          const pd = d.poses[open.from + 30 + i]!;
          return (
            BOUT.has(pb.state) && BOUT.has(pd.state) && Math.hypot(pb.x - pd.x, pb.y - pd.y) < 1.6
          );
        }).length;
        if (together >= 30) pairs++;
      }
    expect(pairs).toBeGreaterThanOrEqual(3);
  });

  it('is the same drawing every time', () => {
    expect(choreograph(call)).toEqual(s);
  });
});

describe('the open field on a run', () => {
  // A handoff held up and tackled: the line lets its men go 50 ticks after the handoff, as
  // first drawn.
  const call = real('2023 handoff tackle');
  const s = choreograph(call);
  const open = opening(call, s, SET)!;
  const end = SET + Math.round(open.end.t * 60);
  const team = (id: string) =>
    s.tracks.find((t) => t.actor.id === id)!.actor.kind === 'player'
      ? (s.tracks.find((t) => t.actor.id === id)!.actor as { team: string }).team
      : '';
  const players = s.tracks.filter((t) => t.actor.kind === 'player');
  const mine = players.filter((p) => team(p.actor.id) === team(open.carrier));
  const theirs = players.filter((p) => team(p.actor.id) !== team(open.carrier));

  it('keeps the line on its men past their drawn release, while the play is there', () => {
    const from = open.from + 55;
    let held = 0;
    for (const b of mine)
      for (const d of theirs) {
        const together = b.poses.slice(from, end).filter((pb, i) => {
          const pd = d.poses[from + i]!;
          return (
            BOUT.has(pb.state) && BOUT.has(pd.state) && Math.hypot(pb.x - pd.x, pb.y - pd.y) < 1.6
          );
        }).length;
        if (together >= 20) held++;
      }
    expect(held).toBeGreaterThanOrEqual(2);
  });

  it('leaves nobody in a blocking pose with nobody to block', () => {
    for (const b of mine) {
      let alone = 0;
      for (let t = open.from + 30; t < end; t++) {
        const p = b.poses[t]!;
        const near = theirs.some((d) => Math.hypot(d.poses[t]!.x - p.x, d.poses[t]!.y - p.y) < 2.6);
        alone = BOUT.has(p.state) && !near ? alone + 1 : 0;
        expect(alone, `${b.actor.id} at ${t}`).toBeLessThan(30);
      }
    }
  });
});

describe('a missed tackle', () => {
  // A run tackled 7 yd on: a corner gets there first, from the side, with time to spare.
  const call = real('2023 handoff tackle foul');
  const s = choreograph(call);
  const [miss] = s.failures;
  const track = s.tracks.find((t) => t.actor.id === miss?.by)!;

  it('is two a down at most, by different men, with no label', () => {
    expect(s.failures.length).toBeGreaterThan(0);
    expect(s.failures.length).toBeLessThanOrEqual(2);
    expect(new Set(s.failures.map((f) => f.by)).size).toBe(s.failures.length);
    for (const f of s.failures) expect(f).toMatchObject({ kind: 'missedTackle', called: false });
  });

  it('dives, lies there, gets up and goes after him again', () => {
    const states: string[] = track.poses.slice(miss!.from, miss!.to).map((p) => p.state);
    const runs = (st: string): number => states.indexOf(st);
    expect(states[0]).toBe('diveTackle');
    expect(runs('diveTackle')).toBeLessThan(runs('down'));
    expect(runs('down')).toBeLessThan(runs('getUp'));
    const [a, b] = [track.poses[miss!.to]!, track.poses[miss!.to + 30]!];
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(1);
  });

  it('lands where nobody else is, and is a cause for his fall', () => {
    const down = track.poses.findIndex((p, t) => t > miss!.from && p.state === 'down');
    const p = track.poses[down]!;
    for (const o of s.tracks)
      if (o !== track && o.actor.kind === 'player')
        expect(
          Math.hypot(o.poses[down]!.x - p.x, o.poses[down]!.y - p.y),
          o.actor.id,
        ).toBeGreaterThan(1);
    const who = (b: { who: string }) => b.who === miss!.by;
    expect([...r4(s, call), ...r14(s, call), ...r15(s, call)].filter(who)).toEqual([]);
  });
});
