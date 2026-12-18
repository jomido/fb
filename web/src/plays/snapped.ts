/**
 * Downs that end at the snap, or never get to it: a kneel (the quarterback takes it and goes
 * down on a knee), a spike (he throws it into the ground at his feet), and a foul that stops
 * play before the snap (a false start, offside, a neutral zone infraction: the man moves, a
 * flag, a whistle; nobody snaps the ball).
 */

import { flightAt, flightTicks } from '../players/ball';
import { add } from './geometry';
import { type KindMind, type Plan, type Setting, atSet, held, stance } from './script';
import type { Body, Intent } from './sim';
import { HZ, type Point, SET } from './strip';

export type Snapped = 'kneel' | 'spike' | 'deadFoul';

/** Ticks the quarterback takes the snap before he kneels or spikes. */
const TAKE = 10;
/** Ticks into the spike that the ball leaves his hand (players/poses.ts `spike`). */
const SPIKE_RELEASE = 16;
/** Ticks after a foul before the snap that the whistle blows. */
const FOUL_WHISTLE = 18;

const line = (group: string) => group === 'OL' || group === 'DL';

export const planSnapped = (s: Setting, kind: Snapped): Plan | null => {
  const { down, men, spots, rng, qb } = s;
  if (!qb && kind !== 'deadFoul') return null;
  const snap = kind === 'deadFoul' ? null : SET;
  const length = Math.round((down.length ?? 0.7) * HZ);
  const qbAt = qb ? spots.get(qb.id)!.at : ([-1.2, 0] as Point);
  const release = SET + TAKE + SPIKE_RELEASE;
  const hand: Point = add(qbAt, [0.6, 0.3]);
  const landing: Point = add(qbAt, [2.4, 0.5]);
  const flight = flightTicks('loose', hand, landing, 1);
  const whistle =
    kind === 'deadFoul'
      ? SET + FOUL_WHISTLE
      : kind === 'spike'
        ? Math.max(release + flight, SET + length)
        : Math.max(SET + TAKE + 20, SET + length);

  const fouls = down.beats.filter((b) => b.kind === 'foul' && b.dead === true);
  const foulers = new Set(fouls.flatMap((f) => f.who));
  const react = new Map(men.map((m) => [m.id, rng.int(2, 10)]));

  const minds = new Map<string, KindMind>();
  for (const m of men) {
    const spot = spots.get(m.id)!;
    const start = spot.at;
    const ahead = m.team === 'offense' ? 1 : -1;
    const go = SET + react.get(m.id)!;
    minds.set(m.id, (t: number, me: Body): Intent | null => {
      if (t >= whistle) return null;
      if (kind === 'deadFoul') {
        if (foulers.has(m.id) && t >= SET - 6 && t < SET + 30) {
          const into: Point = m.team === 'defense' ? [-0.3, start[1]] : add(start, [0.6, 0]);
          return { to: into, pace: m.team === 'defense' ? 5 : 3 };
        }
        return t < go ? stance(spot) : { to: me.at };
      }
      const set = atSet(s, m, t, snap);
      if (set) return set;
      if (m === qb) {
        if (t < SET + TAKE) return { act: { state: 'takeSnap', since: SET } };
        if (kind === 'kneel') return { act: { state: 'kneel', since: SET + TAKE } };
        if (t < SET + TAKE + 36) return { act: { state: 'spike', since: SET + TAKE } };
        return { to: me.at };
      }
      if (line(m.group)) {
        if (t < SET + 4) return stance(spot);
        const step = ahead * (m.team === 'offense' ? 0.1 : 0.2);
        return {
          to: add(start, [step, 0]),
          act: { state: 'block', since: SET + 4 },
          face: ahead > 0 ? 'E' : 'W',
        };
      }
      if (t < go) return { act: { state: spot.stance, since: 0 } };
      if (kind === 'spike' && m.team === 'offense' && (m.group === 'WR' || m.group === 'TE'))
        return { to: add(start, [1.5, 0]), pace: 3.5 };
      if (m.group === 'DB') return { to: add(start, [1.2, 0]), pace: 3, face: 'W' };
      if (m.group === 'LB') return { to: add(start, [-0.6, 0]), pace: 2, face: 'W' };
      return { to: start };
    });
  }
  // The quarterback stays down on his knee a moment past the whistle.
  if (kind === 'kneel' && qb) {
    const kneel = minds.get(qb.id)!;
    minds.set(qb.id, (t, me, all) =>
      t >= whistle && t < whistle + 40
        ? { act: { state: 'kneel', since: SET + TAKE } }
        : kneel(t, me, all),
    );
  }

  return {
    snap,
    whistle,
    minds,
    ball: (t, where) => {
      if (snap === null || t < snap || !qb) return held(s.center.id, where);
      if (kind === 'spike' && t >= release) {
        const into = t - release;
        if (into < flight) {
          const f = flightAt('loose', hand, landing, 1, into);
          return {
            x: f.x,
            y: f.y,
            height: f.height,
            holder: null,
            flight: { kind: 'loose', tick: into, facing: 'E' },
          };
        }
        return { x: landing[0], y: landing[1], height: 0, holder: null, flight: null };
      }
      return held(qb.id, where);
    },
    dead: kind === 'kneel' ? qbAt : [0, 0],
    signal:
      kind === 'spike' ? { state: 'incomplete', from: whistle + 10, to: whistle + 70 } : undefined,
  };
};
