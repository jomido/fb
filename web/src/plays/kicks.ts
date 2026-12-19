/**
 * KICKS: a field goal or a try, a punt, a kickoff, as the record tells them. The kicking
 * team is the down's offense (a kickoff's too: down.py), going +x.
 *
 * A place kick: the long snap to the holder seven yards back, the hold, the kick, the ball
 * through the uprights above the crossbar, wide of one, off an upright or the crossbar, or
 * short, as the record says; the line holds, the front pushes. A punt: the long snap to the
 * punter fifteen yards back, the punt, the coverage down its lanes (the gunners from the
 * snap), the return team's front holding them up then falling back to make a wall. A
 * kickoff: the kicker's run to the tee, the coverage in a line across the field level with
 * the ball, the receivers deep. Then the ball comes down where the record says: caught and
 * returned (the carry ends as every carry does: tackle.ts), caught after a fair catch signal,
 * caught in the end zone and downed for a touchback, or let go: bouncing to where a man of
 * the coverage downs it, out of bounds, or into the end zone.
 *
 * Planned forward from the snap at its natural times, the hang of the kick fitted to the
 * record's length where the record timed it.
 */

import { FLIGHTS, type FlightKind, flightAt, flightTicks } from '../players/ball';
import { facingOf } from '../players/motion';
import type { StateName } from '../players/poses';
import type { Down } from './down';
import { add, clamp, dist, lerp, middle, sideline } from './geometry';
import type { Spot } from './lineup';
import { type Player, speedOf } from './men';
import { type KindMind, type Plan, type Setting, atSet } from './script';
import type { Body } from './sim';
import { type BallPose, HZ, type Point, SET, type StripEvent } from './strip';
import {
  BREAKAWAY,
  CARRIER_ACCEL,
  DOWN_TO_WHISTLE,
  LONG_CARRY,
  RUN_PACE,
  type Finish,
  carrierMind,
  endAt,
  endEvent,
  endSignal,
  endingOf,
  finish,
  pursuerMind,
  runDistance,
  runTicks,
  tacklerMind,
  teammateMind,
} from './tackle';

export type KickKind = 'fieldGoal' | 'punt' | 'kickoff';

/** Half the width between the uprights, yards (18 feet 6 inches apart). */
export const UPRIGHT = 18.5 / 6;
/** The crossbar's height, yards (10 feet). */
export const CROSSBAR = 10 / 3;
/** How far behind the line the holder sets the ball, and the punter stands, yards. */
const HOLD_BACK = 7;
const PUNT_BACK = 14;
/** Ticks into the place kick and the punt drawings that the foot meets the ball. */
const KICK_CONTACT = 14;
const PUNT_CONTACT = 16;
/** Ticks from the holder's having the ball to the kick, and the punter's. */
const HOLD_TO_KICK = 50;
const CATCH_TO_PUNT = 54;
/** A kickoff: from the snap (the clock starts with the kick) to the kick, and the tick his
 * run-up starts in the set. */
const KICKOFF_AFTER = KICK_CONTACT + 6;
const RUN_UP = 4;
/** How fast the coverage gets down the field, yards a second, all told. */
const COVER_PACE = 7.5;
/** Ticks before a kickoff that its coverage sets off. */
const KICKOFF_RUN_UP = 24;
/** Ticks before the ball gets to him that a catcher reaches for it. */
const CATCH_REACH = 10;
/** The fastest and slowest a kick may hang, as shares of its kind's speed. */
const KICK_SPEEDS: readonly [number, number] = [0.75, 1.3];

/** A return out of bounds is caught within this share of the room the record leaves to get
 * there, and no nearer the sideline than `OUT_IN` yards. */
const OUT_ROOM = 0.8;
const OUT_IN = 2;
/** Ticks from the catch to the return under way. */
const RETURN_FROM = 8;
/** From a field goal passing the posts to the whistle. */
const PASS_TO_WHISTLE = 6;

/** How far short of a timed record a kick left to lie may blow its whistle, in seconds. */
const BEND_SHORT = 0.5;

/** Which kick a down is, by its concept and its beats' kinds in order, if one drawn. */
export const kickOf = (down: Down, kinds: string): KickKind | null => {
  const c = down.concept;
  if ((c === 'field goal' || c === 'extra point') && kinds === 'attempt') return 'fieldGoal';
  const rest = /^(dead|fairCatch|fielded (tackle|outOfBounds|touchdown))$/;
  if (c === 'punt' && kinds.startsWith('punt ') && rest.test(kinds.slice(5))) return 'punt';
  if (c === 'kickoff' && kinds.startsWith('kickoff ') && rest.test(kinds.slice(8)))
    return 'kickoff';
  return null;
};

type Roles = {
  readonly kicker: Player;
  readonly snapper: Player | null;
  readonly holder: Player | null;
  readonly returner: Player | null;
};

const rolesOf = (s: Setting, kind: KickKind): Roles | null => {
  const { down, men } = s;
  const kicking = men.filter((m) => m.team === 'offense');
  const receiving = men.filter((m) => m.team === 'defense');
  const named = (k: string, from: readonly Player[]) => {
    const who = down.beats.find((b) => b.kind === k)?.who ?? [];
    return from.find((m) => who.includes(m.id));
  };
  const byPos = (from: readonly Player[], ...pos: string[]) =>
    pos.map((p) => from.find((m) => m.pos === p)).find((m) => m !== undefined);
  const beat = kind === 'fieldGoal' ? 'attempt' : kind;
  const kicker =
    named(beat, kicking) ?? byPos(kicking, kind === 'punt' ? 'P' : 'K', 'K', 'P') ?? kicking[0];
  if (!kicker) return null;
  const others = kicking.filter((m) => m !== kicker);
  const heaviest = [...others].sort(
    (a, b) => (b.build === 'heavy' ? 1 : 0) - (a.build === 'heavy' ? 1 : 0),
  );
  const snapper = kind === 'kickoff' ? null : (byPos(others, 'LS', 'C') ?? heaviest[0] ?? null);
  const holder =
    kind === 'fieldGoal'
      ? (byPos(
          others.filter((m) => m !== snapper),
          'P',
          'QB',
          'K',
        ) ??
        others.find((m) => m !== snapper) ??
        null)
      : null;
  const returner =
    named('fielded', receiving) ??
    named('fairCatch', receiving) ??
    byPos(receiving, 'WR', 'RB', 'CB', 'DB', 'FS', 'S') ??
    receiving[0] ??
    null;
  return { kicker, snapper, holder, returner };
};

/** Spread `n` points evenly between `lo` and `hi`. */
const spread = (n: number, lo: number, hi: number): number[] =>
  Array.from({ length: n }, (_, i) => (n === 1 ? (lo + hi) / 2 : lo + ((hi - lo) * i) / (n - 1)));

/** Where a kick lands across: in the field, `inside` yards in from the sidelines. */
const across = (hash: number, inside: number): readonly [number, number] => [
  sideline(hash, -1) + inside,
  sideline(hash, 1) - inside,
];

/** The kick's lineup: every man's spot at the set, and who is under it. */
export const castKick = (s: Setting, kind: KickKind): Setting => {
  const roles = rolesOf(s, kind);
  if (!roles) return s;
  const { men, hash } = s;
  const { kicker, snapper, holder, returner } = roles;
  const spots = new Map<string, Spot>();
  const put = (m: Player, at: Point, stance: StateName = 'stance2') =>
    spots.set(m.id, { id: m.id, at, facing: m.team === 'offense' ? 'E' : 'W', stance });
  const kicking = men.filter(
    (m) => m.team === 'offense' && m !== kicker && m !== snapper && m !== holder,
  );
  const receiving = men.filter((m) => m.team === 'defense' && m !== returner);
  const [left, right] = across(hash, 0);
  const byWeight = (a: Player, b: Player) =>
    (b.build === 'heavy' ? 2 : b.build === 'normal' ? 1 : 0) -
    (a.build === 'heavy' ? 2 : a.build === 'normal' ? 1 : 0);
  if (kind === 'kickoff') {
    put(kicker, [-7, 0], 'idle');
    // The coverage level with the ball across the field, five a side.
    const ys = [...spread(5, left + 4, -3), ...spread(5, 3, right - 4)];
    kicking.forEach((m, i) =>
      put(m, [-1, ys[i % ys.length]! + (i >= ys.length ? 1 : 0)], 'stance2'),
    );
    // The receivers: a front line, a second, and the returner deep.
    const front = [...receiving].sort(byWeight);
    const rows: [number, number][] = [
      ...spread(5, left + 8, right - 8).map((y) => [12, y] as [number, number]),
      ...spread(3, left + 12, right - 12).map((y) => [24, y] as [number, number]),
      ...spread(2, -6, 6).map((y) => [48, y] as [number, number]),
    ];
    front.forEach((m, i) => put(m, rows[i % rows.length]!, 'idle'));
    if (returner) put(returner, [100 - (s.down.yardline ?? 35) - 3, 0], 'idle');
    return { ...s, spots, center: kicker, qb: undefined };
  }
  if (snapper) put(snapper, [-0.5, 0], 'snap');
  const line = [...kicking].sort(byWeight);
  if (kind === 'fieldGoal') {
    if (holder) put(holder, [-HOLD_BACK, 0], 'holdReady');
    put(kicker, [-HOLD_BACK - 2.6, -2], 'idle');
    const places: Point[] = [
      [-0.6, -1.5], [-0.6, 1.5], [-0.6, -3], [-0.6, 3], [-0.6, -4.5], [-0.6, 4.5],
      [-1.4, -5.8], [-1.4, 5.8],
    ]; // prettier-ignore
    line.forEach((m, i) => put(m, places[i % places.length]!, 'stance3'));
    // The front packed across the line, two back.
    const d = [...receiving].sort(byWeight);
    const ys = spread(Math.max(1, d.length - 2), -6, 6);
    d.forEach((m, i) =>
      i < d.length - 2 ? put(m, [0.9, ys[i]!], 'stance3') : put(m, [8, i % 2 ? 4 : -4], 'idle'),
    );
    if (returner) put(returner, [8, -4], 'idle');
    return { ...s, spots, center: snapper ?? kicker, qb: holder ?? undefined };
  }
  // A punt: the line, two wings, a personal protector, the gunners wide: the men the record
  // has make the tackle first, then the lightest.
  put(kicker, [-PUNT_BACK, 0], 'shotgun');
  const named = line.filter((m) => endingOf(s.down)?.beat.who.includes(m.id));
  const gunners = [...named, ...[...line].reverse().filter((m) => !named.includes(m))].slice(0, 2);
  const blockers = line.filter((m) => !gunners.includes(m));
  const places: Point[] = [
    [-0.6, -1.5], [-0.6, 1.5], [-0.6, -3], [-0.6, 3], [-1.4, -4.4], [-1.4, 4.4], [-5, 0.6],
  ]; // prettier-ignore
  blockers.forEach((m, i) => put(m, places[i % places.length]!, i < 4 ? 'stance3' : 'stance2'));
  gunners.forEach((m, i) => put(m, [-0.3, i ? right - 6 : left + 6], 'stance2'));
  // The return team: a front across the line, two on each gunner, the returner deep.
  const r = [...receiving].sort(byWeight);
  const jam = r.slice(-4);
  const front = r.slice(0, -4);
  spread(front.length, -6, 6).forEach((y, i) => put(front[i]!, [1, y], 'stance3'));
  jam.forEach((m, i) =>
    put(m, [1.2, (i < 2 ? left + 6 : right - 6) + (i % 2 ? 1 : -1)], 'stance2'),
  );
  const deep = s.down.beats.find((b) => b.kind === 'punt')?.at?.x ?? 40;
  if (returner) put(returner, [Math.min(deep, 100 - (s.down.yardline ?? 50) - 5), 0], 'idle');
  return { ...s, spots, center: snapper ?? kicker, qb: kicker };
};

const still = (at: Point): BallPose => ({
  x: at[0],
  y: at[1],
  height: 0,
  holder: null,
  flight: null,
});

const flying = (
  kind: FlightKind,
  from: Point,
  to: Point,
  tick: number,
  speed?: number,
): BallPose => {
  const f = flightAt(kind, from, to, 1, tick, speed);
  return {
    x: f.x,
    y: f.y,
    height: f.height,
    holder: null,
    flight: { kind, tick, facing: facingOf(to[0] - from[0], to[1] - from[1]) },
  };
};

/** One leg of the ball's way: held, flying, or lying, from a tick. */
type BallLeg =
  | { readonly from: number; readonly held: string }
  | {
      readonly from: number;
      readonly fly: FlightKind;
      readonly a: Point;
      readonly b: Point;
      readonly speed?: number;
    }
  | { readonly from: number; readonly lie: Point };

const ballOf =
  (legs: readonly BallLeg[]) =>
  (t: number, where: (id: string) => Point | undefined): BallPose => {
    const leg = [...legs].reverse().find((l) => t >= l.from) ?? legs[0]!;
    if ('held' in leg) {
      const at = where(leg.held) ?? [0, 0];
      return { x: at[0], y: at[1], height: 0, holder: leg.held, flight: null };
    }
    if ('lie' in leg) return still(leg.lie);
    return flying(leg.fly, leg.a, leg.b, t - leg.from, leg.speed);
  };

/** A kick's hang, fitted between its kind's fastest and slowest to a wanted length. */
const hang = (kind: FlightKind, a: Point, b: Point, want: number | null) => {
  const d = dist(a, b);
  const at = (k: number) => Math.round((d / (FLIGHTS[kind].speed * k)) * HZ);
  const ticks =
    want === null ? at(1) : Math.max(at(KICK_SPEEDS[1]), Math.min(at(KICK_SPEEDS[0]), want));
  return { ticks, speed: d / (ticks / HZ) };
};

export const planKick = (s: Setting, kind: KickKind): Plan | null => {
  const roles = rolesOf(s, kind);
  if (!roles) return null;
  return kind === 'fieldGoal' ? placeKick(s, roles) : kickAway(s, roles, kind);
};

/** A field goal or a try. */
const placeKick = (s: Setting, roles: Roles): Plan | null => {
  const { down, men, spots, rng, hash } = s;
  const { kicker, snapper, holder } = roles;
  const attempt = down.beats.find((b) => b.kind === 'attempt');
  if (!attempt || !snapper || !holder) return null;
  const snap = SET;
  const at = (m: Player) => spots.get(m.id)!.at;
  const hands: Point = [-HOLD_BACK + 0.6, 0];
  const snapTicks = flightTicks('longSnap', [-0.5, 0], hands, 1);
  const held = snap + snapTicks;
  const kickTick = held + HOLD_TO_KICK;
  const tee: Point = [-HOLD_BACK + 0.3, -0.4];
  // The posts: on the end line, the uprights either side of the middle of the field.
  const goal = 100 - (down.yardline ?? 85) + 10;
  const mid = middle(hash);
  const side =
    attempt.at?.lane === 'left' ? -1 : attempt.at?.lane === 'right' ? 1 : rng.next() < 0.5 ? -1 : 1;
  const result = attempt.result ?? 'good';
  const y =
    result === 'good'
      ? mid + rng.range(-1.6, 1.6)
      : result === 'wide'
        ? mid + side * (UPRIGHT + rng.range(0.6, 2.5))
        : result === 'upright'
          ? mid + side * UPRIGHT
          : mid + rng.range(-2, 2);
  const legs: BallLeg[] = [
    { from: 0, held: s.center.id },
    { from: snap, fly: 'longSnap', a: [-0.5, 0], b: hands },
    { from: held, held: holder.id },
  ];
  // Timed, the record's whistle: the ticks from a tick to it.
  const timed = down.length !== null && !down.filled.includes('length');
  const recorded = snap + Math.round((down.length ?? 0) * HZ);
  const want = (from: number) => (timed ? recorded - from : null);
  let end: number;
  let rest: Point;
  let passed: number | null = null;
  if (result === 'short') {
    rest = [goal - rng.range(3, 9), y];
    legs.push({ from: kickTick, fly: 'shortKick', a: tee, b: rest });
    end = kickTick + flightTicks('shortKick', tee, rest, 1);
  } else {
    const plane: Point = [goal, y];
    const { ticks, speed } = hang('fieldGoal', tee, plane, want(kickTick + PASS_TO_WHISTLE));
    const there = kickTick + ticks;
    legs.push({ from: kickTick, fly: 'fieldGoal', a: tee, b: plane, speed });
    // Through or past it, it comes down beyond; off the iron, it drops back in front.
    const back = result === 'upright' || result === 'crossbar';
    rest = back
      ? [goal - rng.range(2, 4), y - side * rng.range(0, 2)]
      : [goal + rng.range(4, 8), y];
    legs.push({ from: there, fly: 'carom', a: plane, b: rest });
    end = there + flightTicks('carom', plane, rest, 1);
    passed = there + PASS_TO_WHISTLE;
  }
  legs.push({ from: end, lie: rest });
  // The clock stops as it passes the posts; the record's whistle where it timed one.
  const whistle = Math.max(
    passed ?? end + DOWN_TO_WHISTLE,
    timed ? recorded - Math.round(BEND_SHORT * HZ) : 0,
  );

  const minds = new Map<string, KindMind>();
  const kickFrom = at(kicker);
  const plant: Point = add(tee, [-0.9, -0.7]);
  minds.set(kicker.id, (t) => {
    if (t < kickTick - KICK_CONTACT - 30) return { to: kickFrom, face: tee };
    if (t < kickTick - KICK_CONTACT) return { to: plant, by: kickTick - KICK_CONTACT, face: 'E' };
    if (t < kickTick + 40)
      return { act: { state: 'kick', since: kickTick - KICK_CONTACT }, face: 'E' };
    return t < whistle ? { to: add(plant, [1.5, 0]), pace: 2, face: rest } : null;
  });
  minds.set(holder.id, (t) => {
    if (t < held - 8) return { act: { state: 'holdReady', since: 0 } };
    if (t < whistle) return { act: { state: 'hold', since: held - 8 } };
    return null;
  });
  for (const m of men) {
    if (m === kicker || m === holder) continue;
    const go = snap + rng.int(2, 8);
    const start = at(m);
    const push: Point =
      m.team === 'defense'
        ? [Math.max(-0.2, start[0] - 1.2), start[1]]
        : [start[0] - 0.6, start[1]];
    minds.set(m.id, (t, me) => {
      const set = atSet(s, m, t, snap);
      if (set) return set;
      if (t >= whistle) return null;
      if (t < go) return { to: me.at };
      const front = start[0] < 3;
      if (front && t < end)
        return {
          to: push,
          pace: 1.5,
          act: { state: m.team === 'defense' ? 'drive' : 'block', since: go },
          face: m.team === 'defense' ? 'W' : 'E',
        };
      return { to: me.at, face: rest };
    });
  }
  const good = result === 'good';
  return {
    snap,
    whistle,
    minds,
    ball: ballOf(legs),
    dead: [0, 0],
    signal: { state: good ? 'touchdown' : 'incomplete', from: whistle + 6, to: whistle + 80 },
    events: [
      { tick: kickTick, kind: 'kick', text: 'kick' },
      { tick: end, kind: good ? 'good' : 'miss', text: good ? 'good' : `no good: ${result}` },
    ],
  };
};

/** A punt or a kickoff. */
const kickAway = (s: Setting, roles: Roles, kind: 'punt' | 'kickoff'): Plan | null => {
  const { down, men, spots, rng, hash } = s;
  const { kicker, snapper, returner } = roles;
  const kickBeat = down.beats.find((b) => b.kind === kind);
  if (!kickBeat) return null;
  const snap = SET;
  const at = (m: Player) => spots.get(m.id)!.at;
  const goal = 100 - (down.yardline ?? (kind === 'kickoff' ? 35 : 50));
  const record = snap + Math.round((down.length ?? 6) * HZ) - DOWN_TO_WHISTLE;
  const timed = !down.filled.includes('length');
  const legs: BallLeg[] = [];
  const minds = new Map<string, KindMind>();
  const events: StripEvent[] = [];

  // The kick: the long snap, the punter's catch and punt; or the kicker's run to the tee.
  let kickTick: number;
  let foot: Point;
  if (kind === 'punt') {
    if (!snapper) return null;
    const hands: Point = [-PUNT_BACK + 0.6, 0];
    const caught = snap + flightTicks('longSnap', [-0.5, 0], hands, 1);
    kickTick = caught + CATCH_TO_PUNT;
    foot = [-PUNT_BACK + 2.6, 0];
    legs.push(
      { from: 0, held: snapper.id },
      { from: snap, fly: 'longSnap', a: [-0.5, 0], b: hands },
      { from: caught, held: kicker.id },
    );
    const step: Point = [-PUNT_BACK + 2, 0];
    minds.set(kicker.id, (t, me) => {
      const set = atSet(s, kicker, t, snap);
      if (set) return set;
      if (t < caught)
        return { act: { state: 'catch', since: caught - CATCH_REACH }, face: 'E', to: me.at };
      if (t < kickTick - PUNT_CONTACT) return { to: step, by: kickTick - PUNT_CONTACT, face: 'E' };
      if (t < kickTick + 30)
        return { act: { state: 'punt', since: kickTick - PUNT_CONTACT }, face: 'E' };
      return null;
    });
  } else {
    // The clock starts with the kick: he runs up through the set, and kicks at the snap.
    kickTick = snap + KICKOFF_AFTER;
    foot = [0, 0];
    legs.push({ from: 0, lie: [0, 0] });
    minds.set(kicker.id, (t) => {
      if (t < RUN_UP) return { act: { state: 'idle', since: 0 } };
      if (t < kickTick - KICK_CONTACT)
        return { to: [-0.9, -0.5], by: kickTick - KICK_CONTACT, face: 'E' };
      if (t < kickTick + 30)
        return { act: { state: 'kick', since: kickTick - KICK_CONTACT }, face: 'E' };
      return null;
    });
  }
  events.push({ tick: kickTick, kind: 'kick', text: kind });

  // Where it comes down, and what follows.
  const ending = endingOf(down);
  const dead = down.beats.find((b) => b.kind === 'dead');
  const fair = down.beats.some((b) => b.kind === 'fairCatch');
  const flight: FlightKind = kind === 'punt' ? 'punt' : 'kickoff';
  const [inL, inR] = across(hash, 8);
  const x = kickBeat.at?.x ?? (kind === 'kickoff' ? 50 + rng.range(0, 10) : 40);
  const side: -1 | 1 = rng.next() < 0.5 ? -1 : 1;
  const sideY = sideline(hash, side);
  let land: Point;
  let rest: Point | null = null;
  let downer: Player | null = null;
  const how = dead?.how ?? null;
  if (how === 'outOfBounds') {
    // Out: down near the sideline and bouncing over it (a kickoff out on the fly).
    land = kind === 'kickoff' ? [x, sideY + side * 1.5] : [x - 4, sideY - side * 3];
    rest = kind === 'kickoff' ? null : [x + 1.2, sideY + side * 2];
  } else if (how === 'touchback') {
    land =
      kind === 'kickoff'
        ? [goal + rng.range(2, 7), rng.range(-6, 6)]
        : [goal - 3, rng.range(inL, inR) * 0.4];
    rest = kind === 'kickoff' ? null : [goal + rng.range(5, 8), land[1]];
  } else if (how === 'downed') {
    land = [x - rng.range(4, 7), clamp(rng.range(-8, 8), [inL, inR])];
    rest = [x, land[1] + rng.range(-1.5, 1.5)];
  } else land = [x, clamp(rng.range(-8, 8), [inL, inR])];
  // Returned out of bounds with too little time to get there from where it comes down at its
  // fastest hang: it is caught nearer that sideline.
  const outX = ending?.how === 'out' ? ending.beat.at?.x : null;
  if (outX !== null && outX !== undefined && timed && returner && !how) {
    const fastest = Math.round((dist(foot, land) / (FLIGHTS[flight].speed * KICK_SPEEDS[1])) * HZ);
    const left = (record - kickTick - fastest - RETURN_FROM) / HZ;
    const can = runDistance(Math.max(0, left), speedOf(returner).top, CARRIER_ACCEL);
    const room = Math.sqrt(Math.max(0, can ** 2 - (outX - x) ** 2)) * OUT_ROOM;
    const near: -1 | 1 = land[1] + hash < 0 ? -1 : land[1] + hash > 0 ? 1 : side;
    const line = sideline(hash, near);
    if (Math.abs(line - land[1]) > room)
      land = [land[0], line - near * Math.max(OUT_IN, Math.min(room, Math.abs(line - land[1])))];
  }

  // Where a return ends, across as well as down the field.
  const returned =
    ending && ending.beat.at?.x !== undefined && ending.beat.at.x !== null
      ? endAt(ending.how, ending.beat.at.x, null, hash, land[1] + rng.range(-6, 6))
      : null;

  // A returner nobody stops (out of bounds, a score) goes at his own top speed.
  const returnTop = returner ? speedOf(returner).top : BREAKAWAY;
  // The hang: fitted so what follows ends when the record does.
  const after =
    rest !== null
      ? flightTicks('bounce', land, rest, 1) + 30
      : returned
        ? RETURN_FROM +
          runTicks(
            dist(land, returned),
            ending!.how !== 'tackle'
              ? returnTop
              : dist(land, returned) <= LONG_CARRY
                ? RUN_PACE
                : BREAKAWAY,
            CARRIER_ACCEL,
          )
        : fair || how === 'touchback'
          ? 40
          : 20;
  const want = timed ? record - kickTick - after : null;
  const { ticks: hangTicks, speed } = hang(flight, foot, land, want);
  const lands = kickTick + hangTicks;
  legs.push({ from: kickTick, fly: flight, a: foot, b: land, speed });

  // Who catches it: the returner, if it is caught; he is under it as it comes.
  const catches = returner && (ending || fair || (how === 'touchback' && kind === 'kickoff'));
  let carry: Finish | null = null;
  let carryFrom = Number.POSITIVE_INFINITY;
  let whistle: number;
  let tacklers: Player[] = [];
  const kicking = men.filter((m) => m.team === 'offense' && m !== kicker && m !== snapper);
  const coverage = men.filter((m) => m.team === 'offense' && m !== kicker);
  // The coverage's lanes across the field, around where it comes down (the kicker's his own).
  const covering = coverage.filter((m) => m !== kicker).sort((a, b) => at(a)[1] - at(b)[1]);
  const isGunner = (m: Player) => kind === 'punt' && Math.abs(at(m)[1]) > 10;
  // The record's tacklers take lanes at the ball, whatever their place in the line.
  const laneOf = (m: Player) => {
    const k = tacklers.indexOf(m);
    if (k >= 0) return land[1] + (k - (tacklers.length - 1) / 2) * 1.5;
    const i = covering.indexOf(m);
    return i < 0 ? land[1] : land[1] + (i - (covering.length - 1) / 2) * 3.2;
  };
  if (catches) legs.push({ from: lands, held: returner.id });
  if (catches && ending && returned) {
    const named = [kicker, ...coverage].filter((m) => ending.beat.who.includes(m.id));
    const end = returned;
    tacklers =
      ending.how === 'score'
        ? []
        : named.length
          ? named
          : [coverage.reduce((a, b) => (dist(at(b), land) < dist(at(a), land) ? b : a))];
    carryFrom = lands + RETURN_FROM;
    carry = finish({
      from: land,
      start: carryFrom,
      end,
      // Where each is when it is caught: near it, or a man the record names, as far down his
      // lane as he gets by then.
      tacklers: tacklers.map((m) => {
        const to: Point = [land[0] - 6, laneOf(m)];
        if (!named.includes(m)) return to;
        const d = dist(at(m), to);
        const from =
          kind === 'kickoff' ? kickTick - KICKOFF_RUN_UP : isGunner(m) ? snap + 4 : kickTick;
        const can = (COVER_PACE * Math.max(0, carryFrom - from)) / HZ;
        return lerp(at(m), to, Math.min(1, can / Math.max(d, 0.01)));
      }),
      paces: tacklers.map((m) => speedOf(m).top),
      record: ending.how === 'tackle' || timed ? record : null,
      how: ending.how,
      top: ending.how === 'tackle' ? undefined : returnTop,
    });
    whistle = carry.whistle;
    events.push({ tick: lands, kind: 'fielded', text: 'fielded' }, ...endEvent(carry));
  } else if (rest) {
    const bounced = lands + flightTicks('bounce', land, rest, 1);
    legs.push({ from: lands, fly: 'bounce', a: land, b: rest }, { from: bounced, lie: rest });
    whistle = bounced + (how === 'downed' ? 30 : DOWN_TO_WHISTLE);
    if (how === 'downed')
      downer = kicking.reduce((a, b) => (Math.abs(at(b)[1]) > Math.abs(at(a)[1]) ? b : a));
    events.push({ tick: bounced, kind: how ?? 'dead', text: how ?? 'dead' });
  } else {
    if (!catches) legs.push({ from: lands, lie: land });
    whistle = lands + (fair || catches ? 30 : DOWN_TO_WHISTLE);
    events.push({
      tick: lands,
      kind: fair ? 'fairCatch' : (how ?? 'dead'),
      text: fair ? 'fair catch' : (how ?? 'dead'),
    });
  }
  // A kick left to lie waits for the record's whistle.
  if (timed && !carry) whistle = Math.max(whistle, record + DOWN_TO_WHISTLE);
  const restAt = rest ?? land;
  const ballAt = ballOf(legs);
  const ballNow = (all: ReadonlyMap<string, Body>, t: number): Point => {
    const b = ballAt(t, (id) => all.get(id)?.at);
    return [b.x, b.y];
  };

  // The returner: under it as it comes down, the signal, the catch; then the carry.
  if (returner) {
    const mine = at(returner);
    minds.set(returner.id, (t, me, all) => {
      if (carry && t >= carryFrom) return carrierMind(carry, add(carry.end, carry.toward))(t, me);
      if (t < kickTick) return { to: mine, face: 'W' };
      if (catches) {
        if (t >= lands + 6 && how === 'touchback')
          return t < whistle + 40 ? { act: { state: 'kneel', since: lands + 6 } } : null;
        if (t >= lands - CATCH_REACH)
          return t < whistle
            ? { act: { state: 'catch', since: lands - CATCH_REACH }, to: land, face: 'W' }
            : null;
        if (fair && t >= lands - 80)
          return { act: { state: 'fairCatch', since: lands - 80 }, to: land, face: 'W' };
        return { to: land, by: lands - CATCH_REACH - 4, face: ballNow(all, t) };
      }
      // Let go: he backs off it.
      const off: Point = add(land, [6, 0]);
      return t < whistle ? { to: off, pace: 4, face: ballNow(all, t) } : null;
    });
  }

  // The kicker: a safety behind the coverage, in on the tackle if the record says so.
  const kicks = minds.get(kicker.id)!;
  const safety: Point = [restAt[0] - 18, land[1] * 0.5];
  minds.set(kicker.id, (t, me, all) => {
    if (carry && t >= carryFrom) {
      const holder = all.get(returner!.id)!.at;
      return tacklers.includes(kicker)
        ? tacklerMind(carry, 8)(t, me, holder)
        : pursuerMind(carry, 6)(t, me, holder);
    }
    if (t < kickTick + 30 || t >= whistle) return kicks(t, me, all);
    return { to: safety, pace: 5, face: ballNow(all, t) };
  });

  // The coverage: down the lanes, the gunners from the snap, the rest once it is kicked.
  const lanes = covering;
  const meetX = Math.min(land[0] - 2, (carry?.contact[0] ?? land[0]) + 1);
  lanes.forEach((m, i) => {
    if (m === snapper && kind === 'punt') return; // set below with the line
    const gunner = isGunner(m);
    const lane = laneOf(m);
    const go =
      kind === 'kickoff'
        ? kickTick - KICKOFF_RUN_UP
        : gunner
          ? snap + 4
          : kickTick + rng.int(0, 14);
    const tackler = tacklers.includes(m);
    // The record's tackler goes all the way to where it comes down, or where he meets the
    // return if that is shorter.
    const target: Point = [
      tackler ? meetX : restAt[0] - 4 - Math.abs(i - lanes.length / 2) * 0.8,
      lane,
    ];
    minds.set(m.id, (t, me, all) => {
      const set = atSet(s, m, t, snap);
      if (set) return set;
      const ball = ballNow(all, t);
      if (carry && t >= carryFrom) {
        const holder = all.get(returner!.id)!.at;
        return tackler
          ? tacklerMind(carry, 8.5)(t, me, holder)
          : pursuerMind(carry, 7)(t, me, holder);
      }
      if (t >= whistle) return null;
      if (m === downer && rest) {
        const bounced = whistle - 30;
        if (t >= bounced)
          return { act: { state: 'downBall', since: bounced }, to: rest, face: 'W' };
        return { to: add(rest, [-0.8, 0]), by: bounced - 4, face: ball };
      }
      if (t < go)
        return kind === 'kickoff' && t >= snap
          ? { to: add(at(m), [-0.2, 0]), pace: 1 }
          : { to: me.at };
      // Breaking down near the ball when nobody returns it.
      if (!carry && dist(me.at, restAt) < 5) return { to: me.at, face: ball };
      return { to: target, face: dist(me.at, target) < 12 ? ball : undefined };
    });
  });

  // The punt's line: blocks till the kick, then down the field after the coverage.
  const receiving = men.filter((m) => m.team === 'defense' && m !== returner);
  if (kind === 'punt' && snapper) {
    const tackler = tacklers.includes(snapper);
    const go = kickTick + (tackler ? 4 : rng.int(4, 16));
    const target: Point = tackler ? [meetX, laneOf(snapper)] : [restAt[0] - 10, land[1]];
    minds.set(snapper.id, (t, me, all) => {
      const set = atSet(s, snapper, t, snap);
      if (set) return set;
      if (carry && t >= carryFrom) {
        const holder = all.get(returner!.id)!.at;
        return tackler
          ? tacklerMind(carry, 8)(t, me, holder)
          : pursuerMind(carry, 6)(t, me, holder);
      }
      if (t >= whistle) return null;
      if (t < go) return { to: me.at, face: 'E' };
      return { to: target, pace: tackler ? undefined : 6 };
    });
  }

  // The return team: the front holds the line up, then falls back to wall; the rest hold up
  // the gunners. After the catch, they lead him.
  receiving.forEach((m, i) => {
    const start = at(m);
    const wall: Point = [
      restAt[0] - 10 - (i % 3) * 3,
      clamp(land[1] + (i - receiving.length / 2) * 2.5, [inL, inR]),
    ];
    const holdUp = kind === 'punt' ? kickTick + 10 : kickTick;
    minds.set(m.id, (t, me, all) => {
      const set = atSet(s, m, t, snap);
      if (set) return set;
      if (carry && t >= carryFrom) return teammateMind(carry)(t, me, all.get(returner!.id)!.at);
      if (t >= whistle) return null;
      const ball = ballNow(all, t);
      if (t < holdUp) {
        if (kind === 'kickoff') return { to: start, face: 'W' };
        return {
          to: add(start, [-0.4, 0]),
          pace: 1,
          act: { state: 'block', since: snap + 2 },
          face: 'W',
        };
      }
      if (!catches || !ending) return { to: lerp(start, wall, 0.5), pace: 4, face: ball };
      return { to: wall, face: dist(me.at, wall) < 4 ? 'W' : undefined };
    });
  });

  const signal = carry ? endSignal(carry) : undefined;
  return {
    snap,
    whistle,
    minds,
    ball: ballAt,
    dead: carry ? carry.end : restAt,
    carry:
      carry && returner
        ? { holder: returner.id, from: lands, finish: carry, tacklers: tacklers.map((m) => m.id) }
        : undefined,
    signal,
    events,
  };
};
