/**
 * LOOSE BALLS AND LATERALS: a down that goes on past a break (the ball knocked loose,
 * muffed, blocked or pitched), and the chain of them the record may tell after its end.
 *
 * Drawn as its base down up to the break (`looseOf`: the run, catch, sack, return or kick
 * the record starts with, untimed), then a stretch at a time (`planLoose`). Each stretch is
 * planned from where everyone really is at its break: the plan so far is simulated to that
 * tick, and the next stretch takes over from it. So a fumble's ball pops from where the
 * carrier is hit, the man who falls on it runs from where he stands, and a pitch goes to
 * where its man is going.
 *
 * A stretch is one of three:
 * - **loose**: the ball bounces from where it came out to a spot (the record's last spot if
 *   it ends there), everyone goes for it, and the man the record names (or the nearest of
 *   the side that gets it) falls on it, or scoops it and runs on; or it rolls out of bounds;
 * - **held**: a man runs with it to the next beat: a tackle, out of bounds or a touchdown
 *   that ends the down (fitted to the record's length), or a hit that knocks it loose, or
 *   a pitch as he is about to be hit;
 * - **pitch**: the ball tossed to the man the record names, where he is going.
 *
 * Whoever was in on a hit (the carrier, the tacklers the record names) keeps on with it,
 * going down, while the rest go after the ball.
 */

import { type FlightKind, flightAt, flightTicks } from '../players/ball';
import { facingOf } from '../players/motion';
import type { Beat, Down } from './down';
import { HALF_WIDTH, add, clamp, dist, lerp, middle, scale, sideline, sub } from './geometry';
import { guard } from './encounter';
import { nearer } from './lineup';
import { type Player, speedOf } from './men';
import {
  type Carry,
  type KindMind,
  type Plan,
  type Setting,
  type Where,
  carriesOf,
} from './script';
import { type Agent, type Body, simulate } from './sim';
import { type BallPose, HZ, type Point, SET, type StripEvent, type Track } from './strip';
import {
  DOWN_TO_WHISTLE,
  type Finish,
  HIT,
  type How,
  carrierMind,
  endAt,
  endEvent,
  endSignal,
  finish,
  pursuerMind,
  runTicks,
  tacklerMind,
  teammateMind,
} from './tackle';

/** Where a down's base ends and the rest takes over. */
export type Break = 'hit' | 'catch' | 'kick' | 'pitch';

export type Loose = {
  /** The down up to the break, for its own kind to draw (untimed). */
  readonly base: Down;
  readonly at: Break;
  /** The beats from the break on, the chain's included. */
  readonly rest: readonly Beat[];
};

type Side = 'offense' | 'defense';

const BREAKS = new Set(['fumble', 'muff', 'blocked', 'lateral']);
const ENDS = new Set(['tackle', 'outOfBounds', 'touchdown']);

/** From his being hit to the ball coming out, ticks. */
const HIT_TO_LOOSE = 3;
/** How much earlier or later than planned a hit may land, ticks. */
const HIT_EARLY = 10;
const HIT_LATE = 90;
/** How near a hitter is to be on the carrier, yards. */
const ON_HIM = 1.3;
/** As near as a man the record has hit him must come, yards. */
const IN_ON_IT = 2.5;
/** How near a man is for a pitch (farther, it is thrown), yards. */
const PITCH_NEAR = 7;
/** From the pitch to the hit he pitched it to escape, ticks. */
const PITCH_BEFORE = 8;
/** Room for a man getting to a loose ball later than his best, ticks. */
const RECOVER_SPARE = 6;
/** From his falling on it to the whistle, ticks. */
const PILE_TO_WHISTLE = 30;
/** Yards from the ball a man the record has make a tackle stands at most, around it loose. */
const NAMED_RING = 1.5;
/** How much earlier than the record a down may end when nothing is left to fit, ticks. */
const SHORT = 30;
/** A loose ball's roll, yards per second: its own, the slowest and the fastest. */
const ROLL: readonly [number, number, number] = [6, 4, 14];
/** Ticks before the kick a blocker gets his hands up. */
const BLOCK_REACH = 8;
/** The farthest a loose ball squirts toward the man who gets it, yards. */
const SQUIRT = 5;
/** A man who picks it up to pitch it has it this long first, ticks. */
const HOLD_BEFORE_PITCH = 8;
/** The most stretches a down is drawn in. */
const MOST = 10;

const beatOf = (kind: Beat['kind'], over: Partial<Beat> = {}): Beat => ({
  kind,
  t: null,
  who: [],
  at: null,
  foul: null,
  dead: null,
  result: null,
  how: null,
  ...over,
});

/** The down's beats in order, then its chain's; fouls and bobbles (a snap kept) aside. */
export const sequenceOf = (down: Down): Beat[] =>
  [...down.beats, ...down.chain].filter((b) => b.kind !== 'foul' && b.kind !== 'bobble');

/** The men the record has make a tackle or a sack, anywhere in the down. */
const tacklersOf = (down: Down): Set<string> =>
  new Set(
    sequenceOf(down)
      .filter((b) => b.kind === 'tackle' || b.kind === 'sack')
      .flatMap((b) => b.who),
  );

/** A down with a break in it: its base, where it breaks, and the rest. Null for none. */
export const looseOf = (down: Down): Loose | null => {
  if (down.wiped) return null;
  const seq = sequenceOf(down);
  const i = seq.findIndex((b) => BREAKS.has(b.kind));
  if (i < 0) return null;
  const b = seq[i]!;
  const before = seq.slice(0, i);
  const prev = before.at(-1);
  const rest = seq.slice(i);
  const filled = down.filled.includes('length') ? down.filled : [...down.filled, 'length'];
  const base = (beats: Beat[]): Down => ({ ...down, beats, chain: [], length: null, filled });
  const x = (beat: Beat | undefined) => beat?.at?.x ?? null;
  const kick = down.concept === 'punt' || down.concept === 'kickoff';
  if (b.kind === 'muff') {
    if (down.concept === 'punt' && prev?.kind === 'punt' && x(prev) !== null) {
      const at = { x: x(prev), lane: null };
      const caught = [prev, beatOf('fielded', { who: b.who }), beatOf('tackle', { at })];
      return { base: base(caught), at: 'catch', rest };
    }
    if (before.length > 0 || kick) return null;
    return { base: base([beatOf('tackle', { at: { x: 0, lane: null } })]), at: 'catch', rest };
  }
  if (b.kind === 'blocked') {
    if (down.concept === 'field goal' || down.concept === 'extra point')
      return { base: base([beatOf('attempt', { result: 'short' })]), at: 'kick', rest };
    if (down.concept === 'punt' && prev?.kind === 'punt')
      return { base: base([prev, beatOf('dead', { how: 'downed' })]), at: 'kick', rest };
    return null;
  }
  if (!prev) return null;
  if (b.kind === 'lateral') {
    if (prev.kind === 'tackle' && x(prev) !== null)
      return { base: base([...before.slice(0, -1), { ...prev, who: [] }]), at: 'pitch', rest };
    const at = { x: x(b) ?? 0, lane: null };
    return { base: base([...before, beatOf('tackle', { at })]), at: 'pitch', rest };
  }
  // A fumble: from a hit, a run that takes it out of bounds, or an onside kick.
  // The man who falls on it is in on the hit, if he is one of the hitters' side.
  if ((prev.kind === 'tackle' || prev.kind === 'sack') && x(prev) !== null) {
    const by = b.who.filter((w) => !prev.who.includes(w));
    const hit = { ...prev, who: [...prev.who, ...by] };
    return { base: base([...before.slice(0, -1), hit]), at: 'hit', rest };
  }
  if (prev.kind === 'outOfBounds' && x(prev) !== null) {
    const at = { x: x(prev)! - 2, lane: prev.at?.lane ?? null };
    const out = { ...b, at: b.at?.x !== undefined && b.at.x !== null ? b.at : prev.at };
    return {
      base: base([...before.slice(0, -1), beatOf('tackle', { at })]),
      at: 'hit',
      rest: [out, ...rest.slice(1)],
    };
  }
  if (prev.kind === 'kickoff' && before.length === 1)
    return { base: base([prev, beatOf('dead', { how: 'downed' })]), at: 'kick', rest };
  return null;
};

/**
 * The men the record names where they can do it: a blocker on the front of his side's
 * line (in the place of its man nearest the middle), and the men who hit the carrier and
 * fall on the ball nearer where it comes loose (each in the place of a mate at his
 * position: lineup `nearer`).
 */
export const castLoose = (s: Setting, down: Down, loose: Loose): Setting => {
  const first = loose.rest[0];
  if (!first || loose.at === 'pitch') return s;
  const mid = middle(s.hash);
  const seq = sequenceOf(down);
  const kick = seq.find((b) => b.kind === 'punt' || b.kind === 'kickoff');
  const hit = seq[seq.indexOf(first) - 1];
  const x =
    first.kind === 'blocked'
      ? -6
      : loose.at === 'hit'
        ? (hit?.at?.x ?? 0)
        : (kick?.at?.x ?? (loose.at === 'catch' ? -5 : 10));
  const point: Point = [x, clamp(mid, [-HALF_WIDTH + 8 - s.hash, HALF_WIDTH - 8 - s.hash])];
  const spots = new Map(s.spots);
  const blocker = first.kind === 'blocked' ? s.men.find((m) => m.id === first.who[0]) : undefined;
  const off = (at: Point) => at[0] > 2 || Math.abs(at[1] - mid) > 5;
  if (blocker && off(spots.get(blocker.id)!.at)) {
    const front = s.men
      .filter((m) => m.team === blocker.team && m !== blocker && !off(spots.get(m.id)!.at))
      .sort(
        (a, b) => Math.abs(spots.get(a.id)!.at[1] - mid) - Math.abs(spots.get(b.id)!.at[1] - mid),
      )[0];
    if (front) {
      const [mine, theirs] = [spots.get(blocker.id)!, spots.get(front.id)!];
      spots.set(blocker.id, { ...theirs, id: blocker.id });
      spots.set(front.id, { ...mine, id: front.id });
    }
  }
  const getters = loose.rest
    .filter((b) => b.kind === 'fumble')
    .slice(0, 1)
    .flatMap((b) => b.who);
  const hitters = loose.at === 'hit' ? (hit?.who ?? []) : [];
  return { ...s, spots: nearer(spots, s.men, [...hitters, ...getters], point) };
};

/** Everyone's track over `ticks`, the plan so far played. */
const tracksOf = (s: Setting, plan: Plan, ticks: number): Track[] => {
  const ballAt = (t: number, all: ReadonlyMap<string, Body>): Point => {
    const b = plan.ball(t, (id) => all.get(id)?.at);
    return [b.x, b.y];
  };
  const { minds } = guard(s, plan);
  const agents: Agent[] = s.men.map((m) => {
    const spot = s.spots.get(m.id)!;
    const mind = minds.get(m.id);
    return {
      actor: m,
      start: spot.at,
      facing: spot.facing,
      ...speedOf(m),
      mind: (t, me, all) => mind?.(t, me, all) ?? { to: me.at, face: ballAt(t, all) },
    };
  });
  return simulate(agents, ticks);
};

/** Everyone's body at `tick`, the plan so far played to it. */
const bodiesAt = (s: Setting, plan: Plan, tick: number): Map<string, Body> => {
  const tracks = tracksOf(s, plan, tick + 1);
  return new Map(
    tracks.map((tr) => {
      const p = tr.poses[tick]!;
      const q = tr.poses[Math.max(0, tick - 1)]!;
      const body: Body = {
        at: [p.x, p.y],
        v: [(p.x - q.x) * HZ, (p.y - q.y) * HZ],
        facing: p.facing,
      };
      return [tr.actor.id, body];
    }),
  );
};

/** The plan so far until `from`, then `next`; the men in `keep` go on with the old. */
const join = (prev: Plan, next: Plan, from: number, keep: ReadonlySet<string>): Plan => {
  const ids = new Set([...prev.minds.keys(), ...next.minds.keys()]);
  const minds = new Map<string, KindMind>();
  for (const id of ids) {
    const old = prev.minds.get(id);
    const now = next.minds.get(id);
    minds.set(id, (t, me, all) =>
      t < from || keep.has(id) ? (old?.(t, me, all) ?? null) : (now?.(t, me, all) ?? null),
    );
  }
  return {
    ...next,
    snap: prev.snap,
    minds,
    ball: (t, where) => (t < from ? prev.ball(t, where) : next.ball(t, where)),
    events: [...(prev.events ?? []).filter((e) => e.tick < from), ...(next.events ?? [])],
    feats: [
      ...(prev.feats ?? [])
        .filter((f) => f.from < from)
        .map((f) => ({ ...f, to: Math.min(f.to, from) })),
      ...(next.feats ?? []),
    ],
    carries: [...carriesOf(prev).filter((c) => c.from < from), ...carriesOf(next)],
  };
};

/** Where a stretch leaves off: the next break, and what it is. */
type Next = {
  readonly tick: number;
  readonly mode: 'loose' | 'held' | 'pitch';
  readonly beats: readonly Beat[];
  /** Who has the ball (held, pitch), or who lost it (loose). */
  readonly holder: string | null;
  readonly lostBy: Side;
  readonly keep: ReadonlySet<string>;
  /** A hit that knocks it loose, or a pitch: it comes `after` the first tick from `from`
   * to `to` that one of `by` is within `near` of `holder` (none: at `tick`). */
  readonly wait?: {
    readonly holder: string;
    readonly by: readonly string[];
    readonly near: number;
    readonly from: number;
    readonly to: number;
    readonly after: number;
  };
};

/** Where a hit planned for `tick` may land: when a hitter is on him, about then. */
const hitWindow = (tick: number) => ({
  near: ON_HIM,
  from: tick - HIT_TO_LOOSE - HIT_EARLY,
  to: tick + HIT_LATE,
  after: HIT_TO_LOOSE,
});

/** The tick a hit lands or a pitch goes: the first a man it waits on is near enough, else
 * (a hit none of its men quite gets on) when one is nearest; null when none is even near. */
const waitTick = (s: Setting, plan: Plan, next: Next): number | null => {
  const hit = next.wait;
  if (!hit || hit.by.length === 0) return next.tick;
  const tracks = new Map(tracksOf(s, plan, hit.to + 1).map((tr) => [tr.actor.id, tr.poses]));
  const them = tracks.get(hit.holder);
  if (!them) return next.tick;
  let best: { t: number; d: number } | null = null;
  for (let t = hit.from; t <= hit.to; t++) {
    const me = them[t];
    if (!me) continue;
    const d = Math.min(
      ...hit.by.map((id) => {
        const p = tracks.get(id)?.[t];
        return p === undefined ? Number.POSITIVE_INFINITY : Math.hypot(p.x - me.x, p.y - me.y);
      }),
    );
    if (d <= hit.near) return t + hit.after;
    if (!best || d < best.d) best = { t, d };
  }
  // Nobody named quite gets on him: it comes loose when one is nearest, if he is in on it.
  if (hit.after === 0) return next.tick;
  return best && best.d <= IN_ON_IT ? best.t + hit.after : null;
};

type Stretch = { readonly plan: Plan; readonly next: Next | null };

/** The rest of a loose down, from its base's break; null when it cannot be drawn. */
export const planLoose = (s: Setting, base: Plan, loose: Loose): Plan | null => {
  const carry = base.carry;
  const kickTick = base.events?.find((e) => e.kind === 'kick')?.tick;
  let tick: number;
  if (loose.at === 'kick') {
    if (kickTick === undefined) return null;
    tick = kickTick + 3;
  } else {
    if (!carry) return null;
    const f = carry.finish;
    tick =
      loose.at === 'hit'
        ? f.meet + HIT_TO_LOOSE
        : loose.at === 'pitch'
          ? Math.max(carry.from + 6, f.meet - PITCH_BEFORE)
          : carry.from;
  }
  const byId = new Map(s.men.map((m) => [m.id, m]));
  const holder = carry?.holder ?? null;
  const first = loose.rest[0]!;
  const muffer = first.kind === 'muff' ? byId.get(first.who[0] ?? '') : undefined;
  const lostBy: Side =
    loose.at === 'kick'
      ? 'offense'
      : (muffer?.team ?? (holder ? byId.get(holder)?.team : undefined) ?? 'offense');
  // A hit: the carrier and the tacklers the record names go on with it (a man of his own side
  // named there is in on what follows, not the hit).
  const hitBy =
    loose.at === 'hit'
      ? ([...s.down.beats, ...s.down.chain]
          .filter((b) => b.kind === 'tackle' || b.kind === 'sack')
          .find((b) => b.at?.x !== undefined)
          ?.who.filter((w) => byId.has(w) && byId.get(w)!.team !== lostBy) ?? [])
      : [];
  let next: Next | null = {
    tick,
    mode: loose.at === 'pitch' ? 'pitch' : 'loose',
    beats: loose.rest,
    holder,
    lostBy,
    keep: new Set(loose.at === 'hit' && holder ? [holder, ...hitBy] : []),
    wait:
      loose.at === 'hit' && holder
        ? {
            holder,
            by: hitBy,
            ...hitWindow(tick),
          }
        : loose.at === 'pitch' && holder && carry
          ? {
              holder,
              by: first.who.slice(0, 1),
              near: PITCH_NEAR,
              from: carry.from + 6,
              to: tick,
              after: 0,
            }
          : undefined,
  };
  // The man a carrier pitches to trails him from when he has it.
  const trailer = loose.at === 'pitch' ? byId.get(first.who[0] ?? '') : undefined;
  let plan: Plan =
    trailer && holder && carry
      ? {
          ...base,
          minds: new Map([
            ...base.minds,
            [
              trailer.id,
              trailing(s, trailer, holder, (base.snap ?? SET) + 10, base.minds.get(trailer.id)),
            ],
          ]),
        }
      : base;
  // A blocker goes at the kicker's foot from the snap, to be on it as it is kicked.
  const blocker = first.kind === 'blocked' ? byId.get(first.who[0] ?? '') : undefined;
  if (blocker && kickTick !== undefined) {
    const at = bodiesAt(s, plan, kickTick);
    const ball = plan.ball(kickTick, (id) => at.get(id)?.at);
    const on: Point = [ball.x + 1.2, ball.y];
    const before = plan.minds.get(blocker.id);
    const snap = plan.snap ?? SET;
    plan = {
      ...plan,
      minds: new Map([
        ...plan.minds,
        [
          blocker.id,
          (t, me, all) =>
            t < snap
              ? (before?.(t, me, all) ?? null)
              : t < kickTick - BLOCK_REACH
                ? { to: on, face: 'W' }
                : { act: { state: 'batDown', since: kickTick - BLOCK_REACH }, to: on, face: 'W' },
        ],
      ]),
    };
  }
  for (let n = 0; next && n < MOST; n++) {
    const tick = waitTick(s, plan, next);
    if (tick === null) return null;
    next = { ...next, tick };
    const bodies = bodiesAt(s, plan, next.tick);
    const where: Where = (id) => bodies.get(id)?.at;
    const ball = plan.ball(next.tick, where);
    const stretch: Stretch | null =
      next.mode === 'loose'
        ? looseStretch(s, next, bodies, [ball.x, ball.y])
        : next.mode === 'pitch'
          ? pitchStretch(s, next, bodies)
          : heldStretch(s, next, bodies);
    if (!stretch) return null;
    plan = join(plan, stretch.plan, next.tick, next.keep);
    next = stretch.next;
  }
  return next ? null : plan;
};

/** The record's whistle, where it timed the down. */
const recordOf = (s: Setting): number | null => {
  const d = s.down;
  if (d.length === null || d.filled.includes('length')) return null;
  return SET + Math.round(d.length * HZ);
};

/** Where a down ended by a man falling on the ball ends: the fumble's spot, or else the
 * spot of the beat before it (the hit), as the record has them. */
const fallenSpot = (s: Setting, fumble: Beat): number | null => {
  const seq = sequenceOf(s.down);
  const i = seq.indexOf(fumble);
  return fumble.at?.x ?? seq[i - 1]?.at?.x ?? null;
};

/** The goal line a side runs for. */
const goalOf = (s: Setting, side: Side): number =>
  side === 'offense' ? 100 - s.yardline : -s.yardline;

const other = (side: Side): Side => (side === 'offense' ? 'defense' : 'offense');

/** The men nearest a point, of a side. */
const nearestOf = (men: readonly Player[], bodies: Map<string, Body>, p: Point): Player =>
  men.reduce((a, b) => (dist(bodies.get(b.id)!.at, p) < dist(bodies.get(a.id)!.at, p) ? b : a));

/** Inside the field, by a yard. */
const inField = (s: Setting, p: Point): Point => {
  const lo = sideline(s.hash, -1) + 1;
  const hi = sideline(s.hash, 1) - 1;
  return [p[0], Math.max(lo, Math.min(hi, p[1]))];
};

/** A ball lying, flying or held. */
const flying = (kind: FlightKind, a: Point, b: Point, tick: number, speed?: number): BallPose => {
  const f = flightAt(kind, a, b, 1, tick, speed);
  return {
    x: f.x,
    y: f.y,
    height: f.height,
    holder: null,
    flight: { kind, tick, facing: facingOf(b[0] - a[0], b[1] - a[1]) },
  };
};
const lying = (p: Point): BallPose => ({ x: p[0], y: p[1], height: 0, holder: null, flight: null });
const heldBy = (id: string, where: Where): BallPose => {
  const at = where(id) ?? [0, 0];
  return { x: at[0], y: at[1], height: 0, holder: id, flight: null };
};

/** The ball loose from `from`: bouncing to a spot, and recovered there or rolling out. */
const looseStretch = (
  s: Setting,
  at: Next,
  bodies: Map<string, Body>,
  from: Point,
): Stretch | null => {
  const { rng, men } = s;
  const start = at.tick;
  const maker = at.beats[0]!;
  const rec = maker.kind === 'fumble' ? maker : at.beats[1]?.kind === 'fumble' ? at.beats[1] : null;
  const after = at.beats.slice(rec === maker ? 1 : rec ? 2 : 1);
  const final = after.length === 0;
  const out = rec?.how === 'outOfBounds';
  const gets: Side = rec?.how === 'lost' ? other(at.lostBy) : at.lostBy;
  const byId = new Map(men.map((m) => [m.id, m]));

  // Who gets it: the man the record names, or the nearest of the side that does.
  // (A muff with no recovery told: the man who muffed it falls on it.)
  const named = byId.get((rec ? rec.who[0] : maker.who[0]) ?? '');
  const side = men.filter((m) => m.team === gets);
  const getter = out ? null : (named ?? (side.length ? nearestOf(side, bodies, from) : null));
  // It squirts his way, a few yards at most.
  const his = getter ? bodies.get(getter.id)!.at : from;
  const way = sub(his, from);
  const toward = (most: number): Point => {
    const d = Math.hypot(way[0], way[1]);
    return d < 0.01 ? from : add(from, scale(way, Math.min(most, d * 0.5) / d));
  };

  // Where it goes: out where the record has it, the record's last spot if it ends here, a
  // few yards off otherwise (back off a block, on downfield off an onside kick).
  const x = rec?.at?.x ?? null;
  const kickoff = s.down.concept === 'kickoff' && maker.kind === 'fumble' && at.holder === null;
  let to: Point;
  if (out) {
    const toX = x ?? from[0] + rng.range(-3, 3);
    const endLine = toX > goalOf(s, 'offense') + 10 || toX < goalOf(s, 'defense') - 10;
    const side: -1 | 1 = from[1] + s.hash < 0 ? -1 : 1;
    to = endLine ? [toX, from[1]] : [toX, sideline(s.hash, side) + side * 1.5];
  } else if (kickoff) {
    const kick = s.down.beats.find((b) => b.kind === 'kickoff');
    to = inField(s, [kick?.at?.x ?? 11, from[1] + rng.range(-8, 8)]);
  } else {
    const spot = final && rec ? fallenSpot(s, rec) : x;
    const lean = toward(SQUIRT);
    const back = maker.kind === 'blocked' ? -rng.range(4, 9) : lean[0] - from[0];
    const toX = spot !== null ? spot + rng.range(-0.5, 0.5) : from[0] + back;
    to = inField(s, [toX, lean[1] + rng.range(-1, 1)]);
  }
  const kind: FlightKind = kickoff ? 'onside' : 'loose';
  // A ball that ends the down rolls at whatever pace (within reason) fits the record.
  const record = recordOf(s);
  const rolls = (speed: number) => flightTicks(kind, from, to, 1, speed);
  const want =
    record === null || !(final || out)
      ? null
      : (out ? record - DOWN_TO_WHISTLE : record - PILE_TO_WHISTLE - 2) - start;
  // Off a block it comes hard.
  const own = maker.kind === 'blocked' ? ROLL[2] : ROLL[0];
  const ticks =
    want === null ? rolls(own) : Math.max(rolls(ROLL[2]), Math.min(rolls(ROLL[1]), want));
  const speed = Math.max(0.1, dist(from, to)) / (Math.max(1, ticks) / HZ);
  const lands = start + ticks;
  const events: StripEvent[] = [
    { tick: start, kind: maker.kind, text: maker.kind === 'fumble' ? 'fumble' : maker.kind },
  ];

  const reach = (m: Player) => {
    const { top, accel } = speedOf(m);
    return start + runTicks(dist(bodies.get(m.id)!.at, to), top, accel);
  };
  const got = getter ? Math.max(lands + 2, reach(getter) + RECOVER_SPARE) : lands;
  const whistle = out
    ? Math.max(lands + DOWN_TO_WHISTLE, record !== null ? record - SHORT : 0)
    : Math.max(got + PILE_TO_WHISTLE, record !== null && final ? record - SHORT : 0);
  const ball = (t: number, where: Where): BallPose => {
    if (t < lands) return flying(kind, from, to, t - start, speed);
    if (!getter || t < got) return lying(to);
    return heldBy(getter.id, where);
  };
  if (out) events.push({ tick: lands, kind: 'outOfBounds', text: 'out of bounds' });
  else events.push({ tick: got - 1, kind: 'recovered', text: 'recovered' });

  const minds = new Map<string, KindMind>();
  const ballNow = (t: number, all: ReadonlyMap<string, Body>): Point => {
    const b = ball(t, (id) => all.get(id)?.at);
    return [b.x, b.y];
  };
  for (const m of men) {
    if (m === getter) {
      minds.set(m.id, (t, me, all) => {
        if (!final) {
          const late = runTicks(dist(me.at, to), speedOf(m).top, speedOf(m).accel) > got - t;
          return late ? { to, face: ballNow(t, all) } : { to, by: got, face: ballNow(t, all) };
        }
        if (t >= whistle + 76) return null;
        if (t >= whistle + 20) return { act: { state: 'getUp', since: whistle + 20 } };
        if (t >= got + 22) return { act: { state: 'down', since: got + 22 } };
        // He lands on it, not past it.
        if (t >= got - 8) return { act: { state: 'diveTackle', since: got - 8 }, to, accel: HIT };
        return { to, face: ballNow(t, all) };
      });
      continue;
    }
    // The rest go for it: to it, then around it, the nearest diving in; a man the record has
    // make a tackle, close enough to be in on it.
    const off: Point = [rng.range(-1, 1), rng.range(-1, 1)];
    const wide = rng.range(1.2, 3.2);
    const ring = tacklersOf(s.down).has(m.id) ? Math.min(wide, NAMED_RING) : wide;
    minds.set(m.id, (t, me, all) => {
      if (t >= whistle) return null;
      const b = ballNow(t, all);
      const away = sub(me.at, b);
      const d = Math.hypot(away[0], away[1]) || 1;
      if (out && t >= lands) return { to: me.at, face: b };
      if (final && t >= got && d < 2.5)
        return { act: { state: 'drive', since: got }, to: add(b, off), face: b };
      return { to: add(b, scale(away, ring / d)), face: b };
    });
  }
  const plan: Plan = {
    snap: null,
    whistle,
    minds,
    ball,
    dead: to,
    events,
  };
  if (!getter || final) return { plan, next: null };
  return {
    plan,
    next: {
      tick: after[0]!.kind === 'lateral' ? got + HOLD_BEFORE_PITCH : got,
      mode: after[0]!.kind === 'lateral' ? 'pitch' : 'held',
      beats: after,
      holder: getter.id,
      lostBy: getter.team,
      keep: new Set(),
    },
  };
};

/** A man trailing the carrier, back and inside of him, from `from` (before it, `before`). */
const trailing =
  (s: Setting, m: Player, holder: string, from: number, before: KindMind | undefined): KindMind =>
  (t, me, all) => {
    if (t < from) return before?.(t, me, all) ?? null;
    const h = all.get(holder)!.at;
    const back = m.team === 'offense' ? -3 : 3;
    const inside = h[1] + s.hash < 0 ? 3 : -3;
    return { to: add(h, [back, inside]), pace: 8, face: h };
  };

/** A man running with it to the next beat. */
const heldStretch = (s: Setting, at: Next, bodies: Map<string, Body>): Stretch | null => {
  const { rng, men, hash } = s;
  const start = at.tick;
  const h = men.find((m) => m.id === at.holder);
  if (!h) return null;
  const b = at.beats[0]!;
  const then = at.beats[1];
  if (b.kind === 'fumble')
    return looseStretch(s, { ...at, lostBy: h.team }, bodies, bodies.get(h.id)!.at);
  if (!ENDS.has(b.kind)) return null;
  const how: How = b.kind === 'tackle' ? 'tackle' : b.kind === 'outOfBounds' ? 'out' : 'score';
  const from = bodies.get(h.id)!.at;
  const ahead = h.team === 'offense' ? 1 : -1;
  const x = b.at?.x ?? (how === 'score' ? goalOf(s, h.team) : from[0] + ahead * rng.range(2, 6));
  const end = endAt(how, x, b.at?.lane, hash, from[1] + rng.range(-4, 4));
  const foes = men.filter((m) => m.team !== h.team);
  const named = foes.filter((m) => b.who.includes(m.id));
  const hit = then?.kind === 'fumble';
  const tacklers =
    how === 'score' || (hit && named.length === 0)
      ? []
      : named.length
        ? named
        : [nearestOf(foes, bodies, end)];
  const final = then === undefined;
  const record = recordOf(s);
  const f: Finish = finish({
    from,
    start,
    end,
    tacklers: tacklers.map((m) => bodies.get(m.id)!.at),
    record: final && record !== null ? record - DOWN_TO_WHISTLE : null,
    how,
    moving: bodies.get(h.id)!.v,
  });
  const pitchTo = then?.kind === 'lateral' ? men.find((m) => m.id === then.who[0]) : undefined;
  const pitchAt = Math.max(start + 6, f.meet - PITCH_BEFORE);
  const minds = new Map<string, KindMind>();
  const holderAt = (all: ReadonlyMap<string, Body>) => all.get(h.id)!.at;
  minds.set(h.id, (t, me) => carrierMind(f, add(f.end, f.toward))(t, me));
  for (const m of men) {
    if (m === h) continue;
    if (m === pitchTo) minds.set(m.id, trailing(s, m, h.id, start, undefined));
    else if (tacklers.includes(m))
      minds.set(m.id, (t, me, all) => tacklerMind(f, 8)(t, me, holderAt(all)));
    else if (m.team !== h.team)
      minds.set(m.id, (t, me, all) => pursuerMind(f, 7)(t, me, holderAt(all)));
    else minds.set(m.id, (t, me, all) => teammateMind(f)(t, me, holderAt(all)));
  }
  const carry: Carry = {
    holder: h.id,
    from: start,
    finish: f,
    tacklers: tacklers.map((m) => m.id),
  };
  const plan: Plan = {
    snap: null,
    whistle: f.whistle,
    minds,
    ball: (_t, where) => heldBy(h.id, where),
    dead: f.end,
    signal: final ? endSignal(f) : undefined,
    events: final ? endEvent(f) : [],
    carry,
  };
  if (final) return { plan, next: null };
  if (hit)
    return {
      plan,
      next: {
        tick: f.meet + HIT_TO_LOOSE,
        mode: 'loose',
        beats: at.beats.slice(1),
        holder: h.id,
        lostBy: h.team,
        keep: new Set([h.id, ...tacklers.map((m) => m.id)]),
        wait: { holder: h.id, by: tacklers.map((m) => m.id), ...hitWindow(f.meet + HIT_TO_LOOSE) },
      },
    };
  if (pitchTo)
    return {
      plan,
      next: {
        tick: pitchAt,
        mode: 'pitch',
        beats: at.beats.slice(1),
        holder: h.id,
        lostBy: h.team,
        keep: new Set(),
        wait: {
          holder: h.id,
          by: [pitchTo.id],
          near: PITCH_NEAR,
          from: start + 6,
          to: pitchAt,
          after: 0,
        },
      },
    };
  return null;
};

/** The ball pitched to the man the record names, where he is going. */
const pitchStretch = (s: Setting, at: Next, bodies: Map<string, Body>): Stretch | null => {
  const { men } = s;
  const start = at.tick;
  const b = at.beats[0]!;
  const p = men.find((m) => m.id === at.holder);
  const q = men.find((m) => m.id === b.who[0]);
  if (!p || !q || b.kind !== 'lateral') return null;
  const a = bodies.get(p.id)!.at;
  const them = bodies.get(q.id)!;
  const lead = dist(a, them.at) / 9;
  const to = add(them.at, scale(them.v, lead));
  const toss: FlightKind = dist(a, to) > PITCH_NEAR ? 'touch' : 'pitch';
  const arrive = start + Math.max(6, flightTicks(toss, a, to, 1));
  const minds = new Map<string, KindMind>();
  const pv = bodies.get(p.id)!.v;
  minds.set(p.id, (t) =>
    t < start + 14 ? { act: { state: 'handoff', since: start }, to: add(a, scale(pv, 0.2)) } : null,
  );
  minds.set(q.id, () => ({ to, by: arrive, face: a, through: true }));
  for (const m of men) {
    if (m === p || m === q) continue;
    minds.set(m.id, (_t, me, all) => {
      const ball = all.get(q.id)!.at;
      return m.team === q.team
        ? { to: lerp(me.at, ball, 0.2), pace: 5, face: ball }
        : { to: ball, pace: 7, face: ball };
    });
  }
  const plan: Plan = {
    snap: null,
    whistle: arrive + 600,
    minds,
    ball: (t, where) => (t < arrive ? flying(toss, a, to, t - start) : heldBy(q.id, where)),
    dead: to,
    events: [{ tick: start, kind: 'lateral', text: 'lateral' }],
  };
  const rest = at.beats.slice(1);
  if (rest.length === 0) return null;
  return {
    plan,
    next: {
      tick: arrive,
      mode: rest[0]!.kind === 'lateral' ? 'pitch' : 'held',
      beats: rest,
      holder: q.id,
      lostBy: q.team,
      keep: new Set(),
    },
  };
};
