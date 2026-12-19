/**
 * TOO SOON: a man of the other side who comes onto the man with the ball before the plan
 * sends anyone at him is stopped by something that happens as he gets there, chosen then
 * (seeded by the down, the man and the tick):
 *
 * - **A block** first: a mate of the carrier's near enough takes him on.
 * - Else **a failure** of his (a dive at air, a bad angle, a slip), or **a feat** of the
 *   carrier's (a juke, a stiff arm, a broken tackle, a hurdle) with the foe's failure under
 *   it. Feats only where the carry goes on past him: nothing opens for a man the record
 *   stops there. The feat gets its star; the failure under it no arrow.
 *
 * A man stopped once keeps off the carrier for the rest of that carry, as does a man busy
 * at something of his own (a block, a rush move). Never touched: the men the plan sends at
 * the carrier, the men the record names (they have their parts), and anyone once the
 * carrier is about to be met. A failure on the carry that scores is the one that decided
 * the down: it is called out.
 *
 * Run once per simulation: `guard` makes fresh minds, and keeps what happened for the strip.
 */

import { createRng } from '../core/rng';
import { lengthOf } from './anim';
import { featLabel } from './feats';
import { HALF_WIDTH, add, clamp, dist, scale, sub } from './geometry';
import type { Player } from './men';
import { type Carry, type KindMind, type Plan, type Setting, carriesOf } from './script';
import type { Body, Intent } from './sim';
import { FAILURE_LABEL, type FailureSpan, type FeatSpan, HZ, type Point } from './strip';

/** Nearer than this to the carrier and closing, a foe is about to be on him, yards; or
 * closing fast enough to be on him within `SOON_TICKS`, from no farther than `SOON_FAR`. */
export const SOON = 2.2;
const SOON_TICKS = 24;
const SOON_FAR = 6;
/** A man stopped once stays this far off the carrier, yards. */
const KEEP = 2;
/** Ticks before the carrier is met that nobody is stopped: the tackle is under way. */
const CLEAR = 12;
/** A mate of the carrier's this near the foe blocks him, yards. */
const BLOCK_NEAR = 2.5;
/** Ticks a block holds him. */
const BLOCK = 40;
/** The carry goes on past him when it has this far still to go, yards, or this long, ticks. */
const LONG = 5;
const LONG_TICKS = 60;
/** The most feats a carrier makes in one carry: past that, his foes just fail. */
const MOST_FEATS = 2;
/** Ticks a man who fell lies before he gets up. */
const LIES = 24;

const len = (state: string) => lengthOf(state as never, 'normal');

type Kind =
  | 'block'
  | 'missedTackle'
  | 'badAngle'
  | 'slip'
  | 'juke'
  | 'stiffArm'
  | 'brokenTackle'
  | 'hurdle';

const FEATS: ReadonlySet<Kind> = new Set(['juke', 'stiffArm', 'brokenTackle', 'hurdle']);
/** Those that happen at him: chosen as he comes, played when he is on him. */
const AT_HIM: ReadonlySet<Kind> = new Set([...FEATS, 'missedTackle']);
/** As near as a foe gets before what happens at the carrier plays, yards. */
const CONTACT = 1.4;
/** Ticks a foe may take to get that near before it is let go. */
const CONTACT_WAIT = 45;

/** The foe's own failure under each feat. */
const UNDER: Partial<Record<Kind, FailureSpan['kind']>> = {
  juke: 'badAngle',
  stiffArm: 'armTackle',
  brokenTackle: 'armTackle',
  hurdle: 'missedTackle',
};

/** How often each comes, when it may: the everyday ones common, the rest rare. */
const WEIGHT: Readonly<Record<Exclude<Kind, 'block'>, number>> = {
  missedTackle: 3,
  badAngle: 3,
  slip: 1,
  juke: 3,
  stiffArm: 2,
  brokenTackle: 2,
  hurdle: 1,
};

/** One thing that happens: what, to whom, by whom, from when to when, and how it went. */
export type Encounter = {
  readonly kind: Kind;
  /** The foe stopped. */
  readonly foe: string;
  readonly carrier: string;
  /** The carrier's mate who blocks him. */
  readonly mate?: string;
  readonly from: number;
  readonly to: number;
  /** The carrier's part, if a feat: its ticks. */
  readonly feat?: number;
  /** Where the foe was and which way he came, when it started. */
  readonly at: Point;
  readonly way: Point;
  /** Where the carrier was and which way he went. */
  readonly him: Point;
  readonly going: Point;
  /** Which carry, by its place in the plan's. */
  readonly carry: number;
};

const unit = (p: Point): Point => {
  const d = Math.hypot(p[0], p[1]);
  return d > 1e-6 ? scale(p, 1 / d) : [1, 0];
};

/** A seed of its own for each man at each tick, so a choice never depends on another's. */
const seedFor = (seed: number, id: string, t: number): number => {
  let h = seed ^ 2166136261;
  for (const c of `${id}/${t}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
};

/** How long an encounter of `kind` takes the foe out, ticks; and the carrier's part. */
export const spanOf = (kind: Kind): { foe: number; feat?: number } => {
  switch (kind) {
    case 'block':
      return { foe: BLOCK };
    case 'missedTackle':
    case 'hurdle':
      return {
        foe: len('diveTackle') + LIES + len('getUp'),
        feat: kind === 'hurdle' ? len('hurdle') + 6 : undefined,
      };
    case 'badAngle':
      return { foe: 24 + len('cut') + 10 };
    case 'slip':
      return { foe: len('slip') + LIES + len('getUp') };
    case 'juke':
      return { foe: 30, feat: len('cut') + 10 };
    case 'stiffArm':
      return { foe: 34, feat: 24 };
    case 'brokenTackle':
      return { foe: 10 + len('tackled') + LIES + len('getUp'), feat: len('shed') + 6 };
  }
};

/**
 * What happens when a foe comes onto the carrier: a block if a mate is near, else a pick
 * weighted from what fits: feats only on a carry that goes on, a hurdle only at a man in
 * front of him, none while the carrier is still at his last.
 */
export const chooseKind = (
  r: () => number,
  mate: boolean,
  goesOn: boolean,
  inFront: boolean,
  carrierFree: boolean,
): Kind => {
  if (mate) return 'block';
  const kinds = (Object.keys(WEIGHT) as Exclude<Kind, 'block'>[]).filter((k) =>
    FEATS.has(k) ? goesOn && carrierFree && (k !== 'hurdle' || inFront) : true,
  );
  const total = kinds.reduce((n, k) => n + WEIGHT[k], 0);
  let x = r() * total;
  for (const k of kinds) if ((x -= WEIGHT[k]) < 0) return k;
  return kinds.at(-1)!;
};

/** Across the carrier's way, toward the side the foe came from. */
const aside = (e: Encounter): Point => {
  const across: Point = [-e.going[1], e.going[0]];
  const side = across[0] * (e.at[0] - e.him[0]) + across[1] * (e.at[1] - e.him[1]);
  return side < 0 ? scale(across, -1) : across;
};

/** States a man on the ground plays: he lies where he fell. */
const GROUND: ReadonlySet<string> = new Set(['diveTackle', 'down', 'getUp', 'tackled']);

/** The foe in an encounter, tick by tick; off the carrier, but where he meets him on purpose. */
const foeIntent = (e: Encounter, t: number, me: Body, all: ReadonlyMap<string, Body>): Intent => {
  const want = foeWants(e, t, me, all);
  const ball = all.get(e.carrier)?.at ?? e.him;
  const off = sub(me.at, ball);
  if (e.kind === 'brokenTackle' || e.kind === 'hurdle' || GROUND.has(want.act?.state ?? ''))
    return want;
  if (Math.hypot(off[0], off[1]) >= KEEP) return want;
  return { ...want, to: add(ball, scale(unit(off), KEEP)), by: undefined };
};

const foeWants = (e: Encounter, t: number, me: Body, all: ReadonlyMap<string, Body>): Intent => {
  const k = t - e.from;
  const ball = all.get(e.carrier)?.at ?? e.him;
  const fall = (start: number): Intent => {
    const up = start + LIES;
    if (t < up) return { act: { state: 'down', since: start }, to: me.at };
    return { act: { state: 'getUp', since: up }, to: me.at };
  };
  switch (e.kind) {
    case 'block': {
      // Driven off the carrier's line, to the side he came from.
      const mate = all.get(e.mate!)?.at ?? me.at;
      return {
        act: { state: 'block', since: e.from },
        to: add(e.at, scale(aside(e), 2)),
        pace: 2.5,
        accel: 20,
        face: mate,
      };
    }
    case 'missedTackle':
    case 'hurdle': {
      const dive = len('diveTackle');
      // At where the carrier was, low: he is past (or over) by the time he lands.
      const aim = add(e.him, scale(e.going, e.kind === 'hurdle' ? 0.6 : -1));
      if (k < dive)
        return { act: { state: 'diveTackle', since: e.from }, to: aim, pace: 6, accel: 20 };
      return fall(e.from + dive);
    }
    case 'badAngle': {
      // Too shallow: on across behind him, then turning back.
      if (k < 24)
        return { to: add(ball, add(scale(e.going, -2.5), scale(e.way, 3))), through: true };
      return { act: { state: 'cut', since: e.from + 24 }, to: me.at, face: ball };
    }
    case 'slip': {
      const slip = len('slip');
      if (k < slip)
        return {
          act: { state: 'slip', since: e.from },
          to: add(e.at, scale(e.way, 0.6)),
          accel: 15,
        };
      return fall(e.from + slip);
    }
    case 'juke':
      // Bites the wrong way.
      return {
        act: { state: 'offBalance', since: e.from },
        to: add(e.at, scale(aside(e), 1.2)),
        accel: 25,
        face: ball,
      };
    case 'stiffArm':
      return {
        act: { state: 'offBalance', since: e.from + 6 },
        to: add(e.at, scale(unit(sub(e.at, e.him)), 1.6)),
        accel: 30,
        face: ball,
      };
    case 'brokenTackle': {
      if (k < 10) return { act: { state: 'tackle', since: e.from }, to: ball, face: ball };
      const fell = e.from + 10;
      if (t < fell + len('tackled'))
        return { act: { state: 'tackled', since: fell }, to: me.at, accel: 20 };
      return fall(fell + len('tackled'));
    }
  }
};

/** The carrier's part in a feat, over what he means to do: he goes on as he was going. */
const featAct = (e: Encounter): Intent['act'] => {
  switch (e.kind) {
    case 'juke':
      return { state: 'cut', since: e.from };
    case 'stiffArm':
      return { state: 'stiffArm', since: e.from };
    case 'brokenTackle':
      return { state: 'shed', since: e.from + 4 };
    case 'hurdle':
      return { state: 'hurdle', since: e.from + 4 };
    default:
      return null;
  }
};

/** Nearer than this in front of him, a carrier steers round a man, yards. */
const DODGE = 4;
/** A man this near his line across is on it, yards. */
const LINE = 1.3;
/** The most he bends his way, across for each yard on. */
const BEND_MOST = 1;
/** Yards inside a sideline that a man going round another keeps. */
const IN_BOUNDS = 0.5;

/**
 * A carrier's way round the men in front of him that nobody sends at him: he bends his run
 * away from each nearer than `DODGE` ahead, the more the nearer, and goes on as he meant
 * (never onto the sideline, the down's `hash` placing it, unless he is going out there).
 */
export const sidestep = (
  mine: Intent,
  t: number,
  me: Body,
  foes: readonly Point[],
  hash = 0,
): Intent => {
  const to = mine.to!;
  const ahead = sub(to, me.at);
  const far = Math.hypot(ahead[0], ahead[1]);
  if (far < 0.5) return mine;
  const dir = scale(ahead, 1 / far);
  const across: Point = [-dir[1], dir[0]];
  let bend = 0;
  for (const f of foes) {
    const off = sub(f, me.at);
    const d = Math.hypot(off[0], off[1]);
    const along = off[0] * dir[0] + off[1] * dir[1];
    const side = off[0] * across[0] + off[1] * across[1];
    // Only men in front of him and on his line.
    if (d >= DODGE || along <= 0 || Math.abs(side) >= LINE) continue;
    const k = ((LINE - Math.abs(side)) / LINE) * ((DODGE - d) / DODGE);
    bend -= (side < 0 ? -1 : 1) * k;
  }
  // Near where he means to be, he goes straight to it.
  bend *= Math.min(1, Math.max(0, (far - 0.5) / 3));
  if (bend === 0) return mine;
  const way = unit(add(dir, scale(across, Math.max(-BEND_MOST, Math.min(BEND_MOST, bend * 2)))));
  // Round a man, never onto the sideline, unless he is going out there anyway.
  const bent = add(me.at, scale(way, Math.min(far, 3)));
  const edge = Math.max(HALF_WIDTH - IN_BOUNDS, Math.abs(to[1] + hash));
  const kept: Point = [bent[0], clamp(bent[1] + hash, [-edge, edge]) - hash];
  // As fast along his way as he meant: what his appointment asks, if he has one.
  const meant =
    mine.by !== undefined ? (far / Math.max(1, mine.by - t)) * HZ : (mine.pace ?? undefined);
  const cos = way[0] * dir[0] + way[1] * dir[1];
  return {
    ...mine,
    to: kept,
    by: undefined,
    pace: meant === undefined ? undefined : meant / cos,
    // Bent short of where he means to be, he runs on through it.
    through: far > 3 || mine.through,
  };
};

export type Guarded = {
  readonly minds: ReadonlyMap<string, KindMind>;
  /** What happened, once the simulation has run. */
  readonly happened: () => readonly Encounter[];
};

/** Fresh minds for one simulation of `plan`: each foe kept from the carrier till his time. */
export const guard = (s: Setting, plan: Plan): Guarded => {
  const carries = carriesOf(plan);
  const minds = new Map<string, KindMind>();
  if (carries.length === 0) return { minds: plan.minds, happened: () => [] };
  const byId = new Map(s.men.map((m) => [m.id, m]));
  const named = new Set(s.down.beats.flatMap((b) => b.who));
  const holders = new Set(carries.map((c) => c.holder));
  const happened: Encounter[] = [];
  const foeOf = new Map<string, Encounter>();
  const mateOf = new Map<string, Encounter>();
  const featOf = new Map<string, Encounter>();
  const spent = new Set<string>();
  const waiting = new Map<string, { kind: Kind; since: number; carry: number }>();

  // The carry under way at a tick, while its man has the ball and is not yet about to be met.
  let seen = -1;
  let now: { carry: Carry; i: number } | null = null;
  const carryAt = (t: number, all: ReadonlyMap<string, Body>) => {
    if (t === seen) return now;
    seen = t;
    now = null;
    // One nobody stops is guarded to the line.
    const i = carries.findIndex(
      (c) => t >= c.from && t < c.finish.meet - (c.finish.how === 'tackle' ? CLEAR : 0),
    );
    if (i >= 0) {
      const c = carries[i]!;
      if (plan.ball(t, (id) => all.get(id)?.at).holder === c.holder) now = { carry: c, i };
    }
    return now;
  };
  const active = (m: Map<string, Encounter>, id: string, t: number) => {
    const e = m.get(id);
    return e && t < e.to ? e : undefined;
  };

  const start = (
    t: number,
    foe: Player,
    me: Body,
    him: Body,
    c: Carry,
    i: number,
    all: ReadonlyMap<string, Body>,
    chosen?: Kind,
  ): Encounter | null => {
    const r = createRng(seedFor(s.seed, foe.id, t));
    const mate = s.men.find(
      (m) =>
        m.team !== foe.team &&
        m.id !== c.holder &&
        !holders.has(m.id) &&
        !named.has(m.id) &&
        !active(mateOf, m.id, t) &&
        dist(all.get(m.id)!.at, me.at) < BLOCK_NEAR,
    );
    const going = unit(him.v);
    const way = unit(sub(him.at, me.at));
    const goesOn =
      c.finish.how !== 'tackle' ||
      dist(him.at, c.finish.contact) > LONG ||
      c.finish.meet - t > LONG_TICKS;
    const inFront = way[0] * going[0] + way[1] * going[1] < -0.3;
    const made = happened.filter(
      (h) => h.carry === i && h.carrier === c.holder && h.feat !== undefined,
    ).length;
    const free = !active(featOf, c.holder, t) && made < MOST_FEATS;
    // Chosen as he comes: what happens at the carrier waits till he is on him.
    const picked = chosen ?? chooseKind(r.next, mate !== undefined, goesOn, inFront, free);
    const kind = FEATS.has(picked) && !free ? 'missedTackle' : picked;
    if (AT_HIM.has(kind) && dist(me.at, him.at) > CONTACT) {
      waiting.set(foe.id, { kind, since: t, carry: i });
      return null;
    }
    waiting.delete(foe.id);
    const span = spanOf(kind);
    const e: Encounter = {
      kind,
      foe: foe.id,
      carrier: c.holder,
      mate: kind === 'block' ? mate!.id : undefined,
      from: t,
      to: t + span.foe,
      feat: span.feat,
      at: me.at,
      way,
      him: him.at,
      going,
      carry: i,
    };
    happened.push(e);
    foeOf.set(foe.id, e);
    if (e.mate) mateOf.set(e.mate, e);
    if (span.feat) featOf.set(c.holder, { ...e, to: t + span.feat });
    spent.add(`${i}/${foe.id}`);
    return e;
  };

  for (const m of s.men) {
    const own = plan.minds.get(m.id);
    minds.set(m.id, (t, me, all) => {
      const mine = own?.(t, me, all) ?? null;
      const asFoe = active(foeOf, m.id, t);
      if (asFoe) return foeIntent(asFoe, t, me, all);
      const asMate = active(mateOf, m.id, t);
      if (asMate) {
        const them = all.get(asMate.foe)!.at;
        if (dist(them, me.at) > 1.1) return { to: them, pace: 6, face: them };
        return { act: { state: 'block', since: asMate.from }, to: them, pace: 1.2, face: them };
      }
      const feat = active(featOf, m.id, t);
      if (feat) return { ...(mine ?? { to: me.at }), act: featAct(feat) };
      const c = carryAt(t, all);
      if (c && m.id === c.carry.holder && mine?.to) {
        const tacklers = c.carry.tacklers;
        const near = s.men
          .filter((f) => f.team !== m.team && !tacklers.includes(f.id))
          .map((f) => all.get(f.id)!.at);
        return sidestep(mine, t, me, near, s.down.hash ?? 0);
      }
      if (!c || m.team === byId.get(c.carry.holder)?.team) return mine as Intent;
      if (c.carry.tacklers.includes(m.id)) return mine as Intent;
      const him = all.get(c.carry.holder)!;
      const off = sub(me.at, him.at);
      const d = Math.hypot(off[0], off[1]);
      // How fast the gap closes, yards per second.
      const closing = ((him.v[0] - me.v[0]) * off[0] + (him.v[1] - me.v[1]) * off[1]) / (d || 1);
      const wait = waiting.get(m.id);
      if (wait) {
        if (wait.carry !== c.i || t - wait.since > CONTACT_WAIT) {
          waiting.delete(m.id);
          spent.add(`${c.i}/${m.id}`);
        } else {
          const e = start(t, m, me, him, c.carry, c.i, all, wait.kind);
          return e ? foeIntent(e, t, me, all) : (mine as Intent);
        }
      }
      const quiet = spent.has(`${c.i}/${m.id}`) || named.has(m.id) || mine?.act;
      if (quiet) {
        if (d >= KEEP || !mine) return mine as Intent;
        return { ...mine, to: add(him.at, scale(unit(off), KEEP)) };
      }
      const soon = closing > 0 && (d < SOON || (d < SOON_FAR && (d / closing) * HZ < SOON_TICKS));
      if (!soon) return mine as Intent;
      const e = start(t, m, me, him, c.carry, c.i, all);
      return e ? foeIntent(e, t, me, all) : (mine as Intent);
    });
  }
  return { minds, happened: () => happened };
};

/** The strip's feats and failures from what happened: on a carry that scores, the last
 * failure that was no feat's is called out. */
export const marksOf = (
  happened: readonly Encounter[],
  carries: readonly Carry[],
): { feats: FeatSpan[]; failures: FailureSpan[] } => {
  const feats: FeatSpan[] = [];
  const failures: FailureSpan[] = [];
  const last = carries.length - 1;
  const scored = carries[last]?.finish.how === 'score';
  const decider = scored
    ? happened.findLast((e) => e.carry === last && e.kind !== 'block' && !FEATS.has(e.kind))
    : undefined;
  for (const e of happened) {
    if (e.kind === 'block') continue;
    if (FEATS.has(e.kind)) {
      const kind = e.kind as FeatSpan['kind'];
      feats.push({
        kind,
        label: featLabel(kind, false),
        by: e.carrier,
        from: e.from,
        to: e.from + (e.feat ?? 0),
      });
    }
    const failure = UNDER[e.kind] ?? (e.kind as FailureSpan['kind']);
    failures.push({
      kind: failure,
      label: FAILURE_LABEL[failure],
      by: e.foe,
      from: e.from,
      to: e.to,
      called: e === decider,
    });
  }
  return { feats, failures };
};
