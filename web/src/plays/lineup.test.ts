import { describe, expect, it } from 'vite-plus/test';
import { createRng } from '../core/rng';
import type { Down } from './down';
import { FIXTURE } from './fixture';
import { HALF_WIDTH } from './geometry';
import { deepFor, lineup } from './lineup';
import { menOf } from './men';

const KICKS = new Set(['punt', 'kickoff', 'field goal', 'extra point']);
const scrimmage = FIXTURE.filter(({ down }) => !KICKS.has(down.concept ?? ''));
const set = (down: Down) => {
  const men = menOf(down, createRng(1));
  return { men, spots: lineup(down, men) };
};

describe('the lineup', () => {
  it('puts every man on his side of the ball, inside the field, none on top of another', () => {
    const wrong: string[] = [];
    for (const { name, down } of scrimmage) {
      const { men, spots } = set(down);
      const hash = down.hash ?? 0;
      spots.forEach((s, i) => {
        const m = men[i]!;
        if ((m.team === 'offense') !== s.at[0] < 0) wrong.push(`${name}: ${m.id} offside`);
        if (Math.abs(s.at[1] + hash) > HALF_WIDTH) wrong.push(`${name}: ${m.id} out of bounds`);
        spots.forEach((o, j) => {
          // The quarterback under center is right behind him.
          const under = [s.stance, o.stance].includes('underCenter');
          if (j > i && !under && Math.hypot(s.at[0] - o.at[0], s.at[1] - o.at[1]) < 0.9)
            wrong.push(`${name}: ${m.id} on ${men[j]!.id}`);
        });
      });
    }
    expect(wrong).toEqual([]);
  });

  it('has seven on the line when the line has five', () => {
    for (const { name, down } of scrimmage) {
      const { men, spots } = set(down);
      if (men.filter((m) => m.team === 'offense' && m.group === 'OL').length !== 5) continue;
      if (down.beats.some((b) => b.kind === 'kneel')) continue;
      const on = spots.filter((s, i) => men[i]!.team === 'offense' && s.at[0] > -1);
      expect(on.length, name).toBe(7);
    }
  });

  it('puts the quarterback where the formation says', () => {
    for (const { name, down } of scrimmage) {
      const { men, spots } = set(down);
      // Thrown to or handed it, he is not the one who takes the snap.
      const named = new Set(
        down.beats.filter((b) => b.kind === 'throw' || b.kind === 'handoff').flatMap((b) => b.who),
      );
      const qb =
        spots[men.findIndex((m) => m.team === 'offense' && m.group === 'QB' && !named.has(m.id))];
      if (!qb) continue;
      const want =
        down.look.formation === 'shotgun' ? -5 : down.look.formation === 'pistol' ? -4 : -1.2;
      if (down.beats.some((b) => b.kind === 'kneel')) expect(qb.at[0], name).toBe(-1.2);
      else expect(qb.at[0], name).toBe(want);
    }
  });

  it('gives the snap to a back when nobody is a quarterback', () => {
    const run = scrimmage.find(({ down }) => down.beats.some((b) => b.kind === 'handoff'))!;
    const down: Down = {
      ...run.down,
      players: run.down.players.map((p) => (p.pos === 'QB' ? { ...p, pos: 'WR' } : p)),
    };
    const { men, spots } = set(down);
    const taker = men.findIndex((_, i) => ['shotgun', 'underCenter'].includes(spots[i]!.stance));
    expect(taker).toBeGreaterThanOrEqual(0);
    const handed = run.down.beats.find((b) => b.kind === 'handoff')!.who;
    expect(handed).not.toContain(men[taker]!.id);
  });

  it('puts a receiver handed it in the backfield the record counts', () => {
    const run = scrimmage.find(({ down }) => down.beats.some((b) => b.kind === 'handoff'))!;
    const handed = run.down.beats.find((b) => b.kind === 'handoff')!.who[0]!;
    const down: Down = {
      ...run.down,
      players: run.down.players.map((p) =>
        p.unit === 'offense' && ['RB', 'FB', 'HB'].includes(p.pos ?? '') ? { ...p, pos: 'WR' } : p,
      ),
      look: { ...run.down.look, backfield: 1 },
    };
    const { men, spots } = set(down);
    const at = spots[men.findIndex((m) => m.id === handed)]!.at;
    expect(at[0]).toBeLessThan(-1);
    expect(Math.abs(at[1])).toBeLessThan(5);
  });

  it('keeps as many deep as the coverage', () => {
    expect([
      deepFor('cover 0'),
      deepFor('cover 1'),
      deepFor('cover 3'),
      deepFor('cover 2'),
    ]).toEqual([0, 1, 1, 2]);
    for (const { name, down } of scrimmage) {
      if (!down.look.coverage) continue;
      const { men, spots } = set(down);
      const dbs = men.filter((m) => m.group === 'DB').length;
      const deep = spots.filter((s, i) => men[i]!.team === 'defense' && s.at[0] >= 9).length;
      expect(deep, name).toBe(Math.min(dbs, deepFor(down.look.coverage)));
    }
  });
});
