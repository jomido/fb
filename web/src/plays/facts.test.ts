import { describe, expect, it } from 'vite-plus/test';
import { OFFICIALS } from '../players/officials';
import type { Down } from './down';
import { factsBroken } from './facts';
import { HALF_WIDTH } from './geometry';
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
  const ticks = SET + 10 * HZ;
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

  it('want a kickoff`s ball lying still on its tee till the kick', () => {
    const down = named('2023 kickoff touchback');
    const s = standing(down);
    const lying = s.ball.map((b) => ({ ...b, x: 0, y: 0, holder: null }));
    expect(factsBroken(down, { ...s, ball: lying })).toEqual([]);
    const moved = lying.map((b, t) => (t === 3 ? { ...b, x: 1 } : b));
    expect(factsBroken(down, { ...s, ball: moved })).toContain(
      'the ball does not lie on its tee till the kick',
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

  it('want a throw at its time, down at its spot, and an incompletion on the ground', () => {
    const down = named('2023 throw incomplete');
    const beat = down.beats.find((b) => b.kind === 'throw')!;
    const s = standing(down);
    expect(factsBroken(down, s)).toContain('no throw');
    const at = SET + Math.round(beat.t! * HZ);
    const x = beat.at!.x!;
    const y = beat.at!.lane === 'left' ? -5 : 5;
    const thrown = (from: number, to: [number, number], holder: string | null = null) =>
      s.ball.map((b, t) =>
        t < from
          ? b
          : t < from + 20
            ? {
                x: to[0],
                y: to[1],
                height: 2,
                holder: null,
                flight: { kind: 'touch' as const, tick: t - from, facing: 'E' as const },
              }
            : { x: to[0], y: to[1], height: 0, holder, flight: null },
      );
    expect(factsBroken(down, { ...s, ball: thrown(at, [x, y]) })).toEqual([]);
    expect(factsBroken(down, { ...s, ball: thrown(at + HZ, [x, y]) }).join()).toMatch(
      /the throw leaves at/,
    );
    expect(factsBroken(down, { ...s, ball: thrown(at, [x + 3, y]) }).join()).toMatch(
      /comes down at .*, not/,
    );
    expect(factsBroken(down, { ...s, ball: thrown(at, [x, -y]) }).join()).toMatch(/across/);
    expect(factsBroken(down, { ...s, ball: thrown(at, [x, y], 'p1') })).toContain(
      'someone has the ball after an incompletion',
    );
    // A drop comes down at its target: here he stands at the snap, yards from it.
    const dropped = { ...down, drop: true };
    expect(factsBroken(dropped, { ...s, ball: thrown(at, [x, y]) })).toContain(
      'the dropped ball does not come down at its target',
    );
  });

  it('want a sack at its spot, the sacker at the ball and the ball the offense`s', () => {
    const down = named('2023 sack');
    const beat = down.beats.find((b) => b.kind === 'sack')!;
    const s = standing(down);
    const qb = down.players.find((m) => m.unit === 'offense')!.person!;
    const there = (x: number, holder: string) => s.ball.map((b) => ({ ...b, x, y: 0, holder }));
    const tracks = s.tracks.map((tr) => ({
      ...tr,
      poses: tr.poses.map((p) => ({ ...p, x: beat.at!.x!, y: 0 })),
    })) as Track[];
    expect(factsBroken(down, { ...s, tracks, ball: there(beat.at!.x!, qb) })).toEqual([]);
    expect(factsBroken(down, { ...s, tracks, ball: there(beat.at!.x! - 3, qb) }).join()).toMatch(
      /the ball dies at/,
    );
    const defender = down.players.find((m) => m.unit === 'defense')!.person!;
    expect(factsBroken(down, { ...s, tracks, ball: there(beat.at!.x!, defender) })).toContain(
      'the sacked ball is not the offense`s',
    );
  });

  it('want a ball out of bounds where the record spots it, on its side', () => {
    const down = named('2023 handoff outOfBounds');
    const beat = down.beats.find((b) => b.kind === 'outOfBounds')!;
    const given = down.beats.find((b) => b.kind === 'handoff')!.who[0]!;
    const s = standing(down);
    const side = beat.at!.lane === 'left' ? -1 : 1;
    const line = side * HALF_WIDTH - (down.hash ?? 0);
    const run = (x: number, y: number) =>
      s.ball.map((b, t) => (t > SET + 30 ? { ...b, x, y, holder: given } : b));
    expect(factsBroken(down, { ...s, ball: run(beat.at!.x!, line + side * 2) })).toEqual([]);
    expect(factsBroken(down, { ...s, ball: run(beat.at!.x! + 3, line + side * 2) }).join()).toMatch(
      /goes out at/,
    );
    expect(factsBroken(down, { ...s, ball: run(beat.at!.x!, 0) }).join()).toMatch(
      /not out of bounds/,
    );
  });

  it('want a touchdown carried over the goal line by the side that scores', () => {
    const down = named('2023 handoff touchdown');
    const beat = down.beats.find((b) => b.kind === 'touchdown')!;
    const given = down.beats.find((b) => b.kind === 'handoff')!.who[0]!;
    const s = standing(down);
    const run = (x: number) =>
      s.ball.map((b, t) => (t > SET + 30 ? { ...b, x, y: 0, holder: given } : b));
    expect(factsBroken(down, { ...s, ball: run(beat.at!.x! + 1) })).toEqual([]);
    expect(factsBroken(down, { ...s, ball: run(beat.at!.x! - 1) })).toContain(
      'nobody carries the ball over the goal line',
    );
  });

  it('want a kick return`s touchdown carried over by the side that receives it', () => {
    const down = named('2023 punt return touchdown');
    const goal = down.beats.find((b) => b.kind === 'touchdown')!.at!.x!;
    const s = standing(down);
    const by = (team: 'offense' | 'defense') =>
      down.players.find((m) => m.unit === team && m.person !== null)!.person!;
    const run = (holder: string) =>
      s.ball.map((b, t) => (t > SET + 30 ? { ...b, x: goal - 1, y: 0, holder } : b));
    const broken = (holder: string) => factsBroken(down, { ...s, ball: run(holder) });
    expect(broken(by('defense'))).not.toContain('nobody carries the ball over the goal line');
    expect(broken(by('offense'))).toContain('nobody carries the ball over the goal line');
  });
});
