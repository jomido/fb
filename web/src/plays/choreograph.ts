/**
 * THE CHOREOGRAPHER: a `Down` (down.ts, the record and its true fills) to an ActionStrip
 * (strip.ts), on the client, pure and seeded: the same down and seed make the same strip
 * for every watcher. What it is and how it works: docs/choreographer.md.
 *
 * Every down starts the same way: the men line up (lineup.ts), hold the set for `SET`
 * ticks, and the ball is snapped; everyone then moves through one simulation (sim.ts), the
 * officials with them (crew.ts). What each man does comes from the kind of down. Drawn so
 * far: a kneel, a spike, and a foul that stops play before the snap, with any foul after
 * the whistle. Any other down gives null, and the field draws nothing for it.
 */

import { createRng } from '../core/rng';
import type { Official } from '../players/officials';
import { flightAt, flightTicks } from '../players/ball';
import type { Down } from './down';
import { type Signal, crew, nearest } from './crew';
import { add, dist } from './geometry';
import { type Spot, lineup } from './lineup';
import { type Player, menOf } from './men';
import { type Agent, type Body, type Intent, simulate } from './sim';
import {
  type ActionStrip,
  type BallPose,
  type FlagThrow,
  type Point,
  type StripEvent,
  HZ,
  SET,
} from './strip';

/** A down's seed: its game's ref and its id, so the same down in two games differs. */
export const seedOf = (game: string, down: Down): number => {
  let h = 2166136261;
  for (const c of `${game}/${down.id}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
};

export type Kind = 'kneel' | 'spike' | 'deadFoul';

const KICKS = new Set(['punt', 'kickoff', 'field goal', 'extra point']);

/** The kind of down this is, of those drawn so far; null for any other. */
export const kindOf = (down: Down): Kind | null => {
  if (down.wiped || down.chain.length > 0 || KICKS.has(down.concept ?? '')) return null;
  const main = down.beats.filter((b) => !(b.kind === 'foul' && b.dead !== true));
  if (main.length === 1 && main[0]!.kind === 'kneel') return 'kneel';
  if (main.length === 1 && main[0]!.kind === 'spike') return 'spike';
  if (main.length > 0 && main.every((b) => b.kind === 'foul' && b.dead === true)) return 'deadFoul';
  return null;
};

/** Ticks drawn after the whistle: the men easing off, the officials coming in. */
export const AFTER = 150;
/** Ticks the quarterback takes the snap before he kneels or spikes. */
const TAKE = 10;
/** Ticks into the spike that the ball leaves his hand (players/poses.ts `spike`). */
const SPIKE_RELEASE = 16;
/** Ticks into the center's snap drawing that the ball goes back (players/poses.ts `snap`). */
const SNAP_BACK = 30;

const line = (p: Player) => p.group === 'OL' || p.group === 'DL';
const speedOf = (p: Player) => (line(p) ? { top: 6.5, accel: 5 } : { top: 8.5, accel: 6 });

/** A strip of just the set, for any down with a scrimmage lineup: for looking at lineups. */
export const setOnly = (down: Down, seed: number): ActionStrip => {
  const rng = createRng(seed);
  const men = menOf(down, rng);
  const spots = lineup(down, men);
  const center = men.find(
    (m) => m.group === 'OL' && spots.find((s) => s.id === m.id)!.stance === 'snap',
  );
  const agents: Agent[] = men.map((m, i) => {
    const spot = spots[i]!;
    return {
      actor: m,
      start: spot.at,
      facing: spot.facing,
      mind: () => ({
        act: { state: spot.stance, since: 0, frame: spot.stance === 'snap' ? 0 : undefined },
      }),
      ...speedOf(m),
    };
  });
  const hash = down.hash ?? 0;
  const yardline = down.yardline ?? 50;
  const officials = crew({
    hash,
    yardline,
    ball: () => [0, 0],
    snap: null,
    whistle: SET * 4,
    dead: [0, 0],
    flags: [],
  });
  const ticks = SET;
  const at = center ? spots.find((s) => s.id === center.id)!.at : ([0, 0] as Point);
  return {
    ticks,
    snap: null,
    whistle: ticks - 1,
    tracks: simulate([...agents, ...officials], ticks),
    ball: Array.from({ length: ticks }, () => ({
      x: at[0],
      y: at[1],
      height: 0,
      holder: center?.id ?? null,
      flight: null,
    })),
    flags: [],
    feats: [],
    failures: [],
    events: [],
  };
};

/** The down's strip, or null when it is not drawn yet. */
export const choreograph = (down: Down, seed: number): ActionStrip | null => {
  const kind = kindOf(down);
  if (kind === null) return null;
  const rng = createRng(seed);
  const men = menOf(down, rng);
  const spots = lineup(down, men);
  const spotOf = new Map(spots.map((s) => [s.id, s]));
  // The man under center or in the shotgun; a kneel or spike needs one.
  const qb = men.find((m) => ['underCenter', 'shotgun'].includes(spotOf.get(m.id)!.stance));
  if (!qb && kind !== 'deadFoul') return null;
  const center = men.find((m) => spotOf.get(m.id)!.stance === 'snap')!;
  const hash = down.hash ?? 0;
  const yardline = down.yardline ?? 50;

  // The timeline.
  const snap = kind === 'deadFoul' ? null : SET;
  const length = Math.round((down.length ?? 0.7) * HZ);
  const release = snap === null ? null : snap + TAKE + SPIKE_RELEASE;
  const qbAt = qb ? spotOf.get(qb.id)!.at : ([-1.2, 0] as Point);
  const hand: Point = add(qbAt, [0.6, 0.3]);
  const landing: Point = add(qbAt, [2.4, 0.5]);
  const flight = kind === 'spike' ? flightTicks('loose', hand, landing, 1) : 0;
  const whistle =
    kind === 'deadFoul'
      ? SET + 18
      : kind === 'spike'
        ? Math.max(release! + flight, snap! + length)
        : Math.max(snap! + TAKE + 20, snap! + length);

  // Fouls: one before the snap stops play at it; one after the whistle comes after it.
  const fouls = down.beats.filter((b) => b.kind === 'foul');
  const byId = new Map(men.map((m) => [m.id, m]));
  const offenders = fouls.map((f) => {
    const named = f.who.map((w) => byId.get(w)).find((m) => m !== undefined);
    if (named) return named;
    if (f.dead) return null;
    const others = men.filter((m) => m !== qb);
    return others[rng.int(0, others.length - 1)]!;
  });
  const late = fouls.flatMap((f, i) => (f.dead ? [] : [{ by: offenders[i] ?? null, i }]));
  const lateAt = whistle + 15;
  const targetOf = new Map<string, string>();
  for (const { by } of late) {
    if (!by) continue;
    const mine = spotOf.get(by.id)!.at;
    const foe = men
      .filter((m) => m.team !== by.team)
      .reduce((a, b) =>
        dist(spotOf.get(b.id)!.at, mine) < dist(spotOf.get(a.id)!.at, mine) ? b : a,
      );
    targetOf.set(by.id, foe.id);
  }
  const ticks = whistle + AFTER + (late.length > 0 ? 60 : 0);

  // The ball: the center's, then the quarterback's, then (a spike) on the ground.
  const ballAt = (t: number): BallPose => {
    const centerAt = spotOf.get(center.id)!.at;
    if (snap === null || t < snap)
      return { x: centerAt[0], y: centerAt[1], height: 0, holder: center.id, flight: null };
    if (kind === 'spike' && t >= release!) {
      const into = t - release!;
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
    return { x: qbAt[0], y: qbAt[1], height: 0, holder: qb?.id ?? null, flight: null };
  };
  const ball = Array.from({ length: ticks }, (_, t) => ballAt(t));
  const ballPoint = (t: number): Point => {
    const b = ball[Math.max(0, Math.min(ticks - 1, t))]!;
    return [b.x, b.y];
  };

  // Each man's mind.
  const react = new Map(men.map((m) => [m.id, rng.int(2, 10)]));
  const ease = new Map(men.map((m) => [m.id, rng.int(20, 60)]));
  const foulTick = SET;
  const mindOf = (m: Player, spot: Spot) => {
    const start = spot.at;
    const ahead = m.team === 'offense' ? 1 : -1;
    const rest: Point = add(start, [-ahead * rng.range(1, 3), rng.range(-1, 1)]);
    const go = (snap ?? foulTick) + react.get(m.id)!;
    const isFouler = kind === 'deadFoul' && offenders.includes(m);
    const foe = targetOf.get(m.id);
    return (t: number, me: Body, all: ReadonlyMap<string, Body>): Intent => {
      // A foul after the whistle: he goes at his man.
      if (foe && t >= lateAt && t < lateAt + 70) {
        const them = all.get(foe)!.at;
        if (dist(them, me.at) > 1) return { to: them, pace: 4.5 };
        return { act: { state: 'block', since: lateAt }, face: them };
      }
      if (t >= whistle + ease.get(m.id)!) return { to: rest, pace: 1.3, face: ballPoint(t) };
      // The set: the stance; the center's hand on the ball until it goes back.
      if (m === center && snap !== null && t >= snap - SNAP_BACK && t < snap + 26)
        return { act: { state: 'snap', since: snap - SNAP_BACK } };
      if (kind === 'deadFoul') {
        if (isFouler && t >= foulTick - 6 && t < foulTick + 30) {
          const into: Point = m.team === 'defense' ? [-0.3, start[1]] : add(start, [0.6, 0]);
          return { to: into, pace: m.team === 'defense' ? 5 : 3 };
        }
        if (t < go)
          return {
            act: { state: spot.stance, since: 0, frame: spot.stance === 'snap' ? 0 : undefined },
          };
        return { to: me.at, face: ballPoint(t) };
      }
      if (t < snap!)
        return {
          act: { state: spot.stance, since: 0, frame: spot.stance === 'snap' ? 0 : undefined },
        };
      // After the snap.
      if (m === qb) {
        if (t < snap! + TAKE) return { act: { state: 'takeSnap', since: snap! } };
        if (kind === 'kneel' && t < whistle + 40)
          return { act: { state: 'kneel', since: snap! + TAKE } };
        if (kind === 'spike' && t < snap! + TAKE + 36)
          return { act: { state: 'spike', since: snap! + TAKE } };
        return { to: me.at, face: ballPoint(t) };
      }
      if (line(m) && t < whistle + 15) {
        if (t < snap! + 4)
          return {
            act: { state: spot.stance, since: 0, frame: spot.stance === 'snap' ? 0 : undefined },
          };
        return {
          to: add(start, [ahead * (m.team === 'offense' ? 0.1 : 0.2), 0]),
          act: { state: 'block', since: snap! + 4 },
          face: ahead > 0 ? 'E' : 'W',
        };
      }
      if (t < go) return { act: { state: spot.stance, since: 0 } };
      if (kind === 'spike' && m.team === 'offense' && (m.group === 'WR' || m.group === 'TE'))
        return { to: add(start, [1.5, 0]), pace: 3.5 };
      if (m.group === 'DB') return { to: add(start, [1.2, 0]), pace: 3, face: 'W' };
      if (m.group === 'LB') return { to: add(start, [-0.6, 0]), pace: 2, face: 'W' };
      return { to: start, face: ballPoint(t) };
    };
  };
  const agents: Agent[] = men.map((m) => {
    const spot = spotOf.get(m.id)!;
    return { actor: m, start: spot.at, facing: spot.facing, mind: mindOf(m, spot), ...speedOf(m) };
  });

  // The officials: a flag for each foul, from the one nearest the man.
  const flagTicks = fouls.map((f, i) => (f.dead ? foulTick + 12 : lateAt + 25 + i * 10));
  const flaggers: Official[] = fouls.map((_, i) => {
    const by = offenders[i];
    const at = by ? spotOf.get(by.id)!.at : ([0, 0] as Point);
    return nearest(hash, yardline, at);
  });
  const dead: Point = kind === 'deadFoul' ? [0, 0] : kind === 'spike' ? [0, 0] : qbAt;
  const signal: Signal | undefined =
    kind === 'spike' ? { state: 'incomplete', from: whistle + 10, to: whistle + 70 } : undefined;
  const officials = crew({
    hash,
    yardline,
    ball: ballPoint,
    snap,
    whistle,
    dead,
    flags: flaggers.map((by, i) => ({ by, tick: flagTicks[i]! })),
    signal,
  });

  const tracks = simulate([...agents, ...officials], ticks);
  const where = (id: string, t: number): Point => {
    const p = tracks.find((tr) => tr.actor.id === id)!.poses[Math.min(ticks - 1, t)]!;
    return [p.x, p.y];
  };
  const flags: FlagThrow[] = fouls.map((_, i) => {
    const tick = flagTicks[i]!;
    const by = offenders[i];
    return {
      by: flaggers[i]!,
      from: where(flaggers[i]!, tick),
      to: by ? where(by.id, tick) : add(dead, [rng.range(-2, 2), rng.range(-2, 2)]),
      tick,
    };
  });
  const events: StripEvent[] = [
    ...(snap === null ? [] : [{ tick: snap, kind: 'snap', text: 'snap' }]),
    ...fouls.map((f, i) => ({
      tick: flagTicks[i]!,
      kind: 'foul',
      text: `flag: ${f.foul ?? 'foul'}`,
    })),
    { tick: whistle, kind: 'whistle', text: kind },
  ];
  return { ticks, snap, whistle, tracks, ball, flags, feats: [], failures: [], events };
};
