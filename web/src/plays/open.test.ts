import { describe, expect, it } from 'vite-plus/test';
import type { PlayCall } from './call';
import { SET, choreograph } from './choreo';
import COMPLETED from './completed.json';
import { opening } from './open';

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
