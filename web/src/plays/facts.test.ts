import { describe, expect, it } from 'vite-plus/test';
import { OFFICIALS } from '../players/officials';
import type { Down } from './down';
import { factsBroken } from './facts';
import { FIXTURE } from './fixture';
import { type ActionStrip, HZ, type Pose, SET, type Track } from './strip';

const STILL: Pose<'idle'> = { x: 0, y: 0, facing: 'E', state: 'idle', frame: 0, hand: 'right' };

/** Everyone standing still: the down's men (an unnamed one as `u<i>`) and seven officials. */
const standing = (down: Down, over: Partial<ActionStrip> = {}): ActionStrip => {
  const ticks = SET + 5 * HZ;
  const men: Track[] = down.players.map((m, i) => ({
    actor: {
      kind: 'player',
      id: m.person ?? `u${i}`,
      team: m.unit,
      pos: m.pos ?? '',
      build: 'normal',
      skin: 0,
    },
    poses: Array.from({ length: ticks }, () => STILL),
  }));
  const officials: Track[] = OFFICIALS.map((id) => ({
    actor: { kind: 'official', id, skin: 0 },
    poses: Array.from({ length: ticks }, () => STILL),
  }));
  return {
    ticks,
    snap: SET,
    whistle: SET + Math.round((down.length ?? 4) * HZ),
    tracks: [...men, ...officials],
    ball: [],
    flags: [],
    feats: [],
    failures: [],
    events: [],
    ...over,
  };
};

const timed = FIXTURE.map((f) => f.down).find(
  (d) => d.length !== null && !d.filled.includes('length') && !d.beats.some((b) => b.dead),
)!;

describe('the facts', () => {
  it('are met by a strip with every man, seven officials, the snap and the length', () => {
    expect(factsBroken(timed, standing(timed))).toEqual([]);
  });

  it('miss a named man, a man in the wrong unit, or an official', () => {
    const s = standing(timed);
    const named = timed.players.find((m) => m.person !== null)!;
    const without = s.tracks.filter((t) => t.actor.id !== named.person);
    expect(factsBroken(timed, { ...s, tracks: without })).toContain(`${named.person}: no track`);
    const turned = s.tracks.map((t) =>
      t.actor.kind === 'player' && t.actor.id === named.person
        ? { ...t, actor: { ...t.actor, team: named.unit === 'offense' ? 'defense' : 'offense' } }
        : t,
    ) as Track[];
    expect(factsBroken(timed, { ...s, tracks: turned }).join()).toMatch(/on the/);
    const short = s.tracks.filter((t) => t.actor.id !== 'R');
    expect(factsBroken(timed, { ...s, tracks: short })).toContain('6 officials, not 7');
  });

  it('hold a timed down to its length, within a second', () => {
    const s = standing(timed);
    expect(factsBroken(timed, { ...s, whistle: s.whistle + 0.9 * HZ })).toEqual([]);
    expect(factsBroken(timed, { ...s, whistle: s.whistle + 1.2 * HZ }).join()).toMatch(/lasts/);
  });

  it('want no snap when a foul stopped play before it', () => {
    const dead = FIXTURE.map((f) => f.down).find((d) => d.beats.some((b) => b.dead))!;
    expect(factsBroken(dead, standing(dead, { snap: null }))).toEqual([]);
    expect(factsBroken(dead, standing(dead))).toContain(
      'snapped, though a foul stopped play first',
    );
  });
});
