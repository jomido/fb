import { describe, expect, it } from 'vite-plus/test';
import { OFFICIALS } from '../players/officials';
import type { Down } from './down';
import { factsBroken } from './facts';
import { FIXTURE } from './fixture';
import { type ActionStrip, HZ, type Pose, SET, type Track } from './strip';

/** Where a stand-in strip's ball dies: the record's tackle spot, else the snap. */
const spotOf = (down: Down): [number, number] => {
  const at = down.beats.find((b) => b.kind === 'tackle')?.at;
  const y = at?.lane === 'left' ? -1 : at?.lane === 'right' ? 1 : 0;
  return [at?.x ?? 0, y];
};

/** Everyone standing still: the down's men (an unnamed one as `u<i>`) and seven officials. */
const standing = (down: Down, over: Partial<ActionStrip> = {}): ActionStrip => {
  const ticks = SET + 5 * HZ;
  const [x, y] = spotOf(down);
  const STILL: Pose<'idle'> = { x, y, facing: 'E', state: 'idle', frame: 0, hand: 'right' };
  const given = down.beats.find((b) => b.kind === 'handoff')?.who[0];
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
  const center = down.players.find((m) => m.unit === 'offense')!.person ?? 'u0';
  return {
    ticks,
    snap: SET,
    whistle: SET + Math.round((down.length ?? 4) * HZ),
    tracks: [...men, ...officials],
    ball: Array.from({ length: ticks }, (_, t) => ({
      x,
      y,
      height: 0,
      holder: given && t > SET + 30 ? given : center,
      flight: null,
    })),
    flags: down.beats
      .filter((b) => b.kind === 'foul')
      .map((b) => ({ by: 'R', from: [0, 0], to: [0, 0], tick: b.dead ? SET : SET + 10 })),
    feats: [],
    failures: [],
    events: [],
    ...over,
  };
};

const named = (name: string): Down => FIXTURE.find((f) => f.name === name)!.down;
const plain = (d: Down) => d.beats.every((b) => ['handoff', 'tackle'].includes(b.kind));
const timed = FIXTURE.map((f) => f.down).find(
  (d) => d.length !== null && !d.filled.includes('length') && plain(d),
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

  it('want the ball the center`s till the snap', () => {
    const s = standing(timed);
    const ball = s.ball.map((b, t) => (t === 3 ? { ...b, holder: null } : b));
    expect(factsBroken(timed, { ...s, ball })).toContain(
      'the ball is not the center`s till the snap',
    );
  });

  it('want a kneel down on a knee with the ball, and a spike on the ground', () => {
    const kneel = named('2023 kneel');
    expect(factsBroken(kneel, standing(kneel)).join()).toMatch(/down on a knee/);
    const spike = named('2023 spike');
    const broken = factsBroken(spike, standing(spike));
    expect(broken).toContain('nobody spikes the ball');
    expect(broken).toContain('the ball is not on the ground at the whistle');
  });

  it('want each flag thrown at the man the record names', () => {
    const fouled = FIXTURE.map((f) => f.down).find((d) =>
      d.beats.some((b) => b.kind === 'foul' && b.who.length > 0),
    )!;
    const by = fouled.beats.find((b) => b.kind === 'foul')!.who[0]!;
    const s = standing(fouled);
    const flags = s.flags.map((f) => ({ ...f, to: [9, 9] as const }));
    expect(factsBroken(fouled, { ...s, flags })).toContain(
      `the flag for ${by} lands away from him`,
    );
  });
});
