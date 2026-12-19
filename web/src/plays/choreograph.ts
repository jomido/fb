/**
 * THE CHOREOGRAPHER: a `Down` (down.ts, the record and its true fills) to an ActionStrip
 * (strip.ts), on the client, pure and seeded: the same down and seed make the same strip
 * for every watcher. What it is and how it works: docs/choreographer.md.
 *
 * Every down starts the same way: the men line up (lineup.ts) and hold the set for `SET`
 * ticks. Its kind makes a plan (script.ts): when the snap and the whistle come, what each
 * man means to do, who has the ball. Everyone then moves through one simulation (sim.ts),
 * the officials with them (crew.ts), who signal a safety when a carry of the offense's dies
 * in its own end zone; after the whistle the men ease off. A foul the record
 * does not place gets its flag after the whistle, at its man. Drawn so far: kneels, spikes
 * and fouls before the snap (snapped.ts); runs, handed off or kept (run.ts); dropbacks:
 * passes caught or picked off and run with, incompletions, sacks and scrambles (pass.ts);
 * kicks: field goals and tries, punts and kickoffs (kicks.ts); each carry ending in a
 * tackle, out of bounds or in the end zone (tackle.ts). A down that goes on past a break (a
 * fumble, a muff, a block, a lateral, a chain of them) is its base drawn so, then the rest
 * (loose.ts), fitted to the record's length by planning its base again shorter; one that
 * cannot be fitted to within `BEND` is not drawn yet. A wiped play is drawn as a plain run.
 * Any other down gives null, and the field draws nothing for it.
 */

import { createRng } from '../core/rng';
import type { Official } from '../players/officials';
import { crew, nearest } from './crew';
import type { Down } from './down';
import { add, dist } from './geometry';
import { lineup } from './lineup';
import { menOf, speedOf } from './men';
import { type KickKind, castKick, kickOf, planKick } from './kicks';
import { type Loose, castLoose, looseOf, planLoose } from './loose';
import { type Dropback, castDropback, dropbackOf, planDropback } from './pass';
import { castRun, planRun } from './run';
import { type Plan, type Setting, type Where, carriesOf, stance } from './script';
import { guard, marksOf } from './encounter';
import { type Agent, type Body, type Intent, simulate } from './sim';
import { planSnapped } from './snapped';
import {
  type ActionStrip,
  type FailureSpan,
  type FeatSpan,
  type FlagThrow,
  HZ,
  type Point,
  SET,
  type StripEvent,
} from './strip';
import { DOWN_TO_WHISTLE, safetySignal } from './tackle';

/** A down's seed: its game's ref and its id, so the same down in two games differs. */
export const seedOf = (game: string, down: Down): number => {
  let h = 2166136261;
  for (const c of `${game}/${down.id}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
};

export type Kind = 'kneel' | 'spike' | 'deadFoul' | 'run' | Dropback | KickKind | 'loose';

const isSnapped = (k: Kind): k is 'kneel' | 'spike' | 'deadFoul' =>
  k === 'kneel' || k === 'spike' || k === 'deadFoul';

const isKick = (k: Kind): k is KickKind => k === 'fieldGoal' || k === 'punt' || k === 'kickoff';

const KICKS = new Set(['punt', 'kickoff', 'field goal', 'extra point']);

/** The kind of down this is, of those drawn so far; null for any other. */
export const kindOf = (whole: Down): Kind | null => {
  const down = whole.wiped ? plainOf(whole, 0) : whole;
  const loose = looseOf(down);
  if (loose) return baseKindOf(loose.base) ? 'loose' : null;
  return baseKindOf(down);
};

/** The kind of a down with no break in it (a bobbled snap kept is no break). */
const baseKindOf = (whole: Down): Exclude<Kind, 'loose'> | null => {
  const down = { ...whole, beats: whole.beats.filter((b) => b.kind !== 'bobble') };
  if (down.wiped || down.chain.length > 0) return null;
  const main = down.beats.filter((b) => !(b.kind === 'foul' && b.dead !== true));
  const kinds = main.map((b) => b.kind).join(' ');
  if (KICKS.has(down.concept ?? '')) return kickOf(down, kinds);
  if (kinds === 'kneel') return 'kneel';
  if (kinds === 'spike') return 'spike';
  if (/^(handoff )?(tackle|outOfBounds|touchdown)$/.test(kinds)) return 'run';
  const dropback = dropbackOf(kinds);
  if (dropback) return dropback;
  if (main.length > 0 && main.every((b) => b.kind === 'foul' && b.dead === true)) return 'deadFoul';
  return null;
};

/** Ticks drawn after the whistle: the men easing off, the officials coming in. */
export const AFTER = 150;

const settingOf = (down: Down, seed: number): Setting => {
  const rng = createRng(seed);
  const men = menOf(down, rng);
  const spots = new Map(lineup(down, men).map((s) => [s.id, s]));
  const qb = men.find((m) => ['underCenter', 'shotgun'].includes(spots.get(m.id)!.stance));
  const center = men.find((m) => spots.get(m.id)!.stance === 'snap') ?? men[0]!;
  return {
    down,
    men,
    spots,
    rng,
    seed,
    qb,
    center,
    hash: down.hash ?? 0,
    yardline: down.yardline ?? 50,
  };
};

const strip = (
  ticks: number,
  snap: number | null,
  whistle: number,
  agents: readonly Agent[],
  ball: (t: number, where: Where) => ActionStrip['ball'][number],
  flags: (where: (id: string, t: number) => Point) => FlagThrow[],
  events: StripEvent[],
  marks: () => { feats: readonly FeatSpan[]; failures: readonly FailureSpan[] } = () => ({
    feats: [],
    failures: [],
  }),
): ActionStrip => {
  const tracks = simulate(agents, ticks);
  const { feats, failures } = marks();
  const byId = new Map(tracks.map((tr) => [tr.actor.id, tr.poses]));
  const at = (id: string, t: number): Point => {
    const p = byId.get(id)?.[Math.max(0, Math.min(ticks - 1, t))];
    return p ? [p.x, p.y] : [0, 0];
  };
  return {
    ticks,
    snap,
    whistle,
    tracks,
    ball: Array.from({ length: ticks }, (_, t) =>
      ball(t, (id) => (byId.has(id) ? at(id, t) : undefined)),
    ),
    flags: flags(at),
    feats,
    failures,
    events,
  };
};

/** A strip of just the set, for any down with a scrimmage lineup: for looking at lineups. */
export const setOnly = (down: Down, seed: number): ActionStrip => {
  const s = settingOf(down, seed);
  const agents: Agent[] = s.men.map((m) => {
    const spot = s.spots.get(m.id)!;
    return {
      actor: m,
      start: spot.at,
      facing: spot.facing,
      mind: () => stance(spot),
      ...speedOf(m),
    };
  });
  const officials = crew({
    hash: s.hash,
    yardline: s.yardline,
    ball: () => [0, 0],
    snap: null,
    whistle: SET * 4,
    dead: [0, 0],
    flags: [],
  });
  return strip(
    SET,
    null,
    SET - 1,
    [...agents, ...officials],
    (_, where) => {
      const at = where(s.center.id) ?? [0, 0];
      return { x: at[0], y: at[1], height: 0, holder: s.center.id, flight: null };
    },
    () => [],
    [],
  );
};

/**
 * A wiped play (the record says only that a foul took it away): drawn as a plain handoff
 * to a short gain, seeded, the flag at the man.
 */
const plainOf = (down: Down, seed: number): Down => {
  const lane = (['left', 'middle', 'right'] as const)[seed % 3]!;
  const beat = (kind: 'handoff' | 'tackle', x: number | null): Down['beats'][number] => ({
    kind,
    t: null,
    who: [],
    at: x === null ? null : { x, lane },
    foul: null,
    dead: null,
    result: null,
    how: null,
  });
  return {
    ...down,
    wiped: false,
    beats: [beat('handoff', null), beat('tackle', 1 + (seed % 4)), ...down.beats],
  };
};

/** How far past the record a loose down's first plan may run before its base is fitted. */
const FIT_OVER = 12;
/** The most times a loose down's base is fitted. */
const FITS = 3;

/**
 * The setting, cast for its kind, and the plan: the base's (`first`), then a loose down's
 * rest. A loose down's base is untimed, unless given a length to fit.
 */
const planned = (
  down: Down,
  loose: Loose | null,
  kind: Exclude<Kind, 'loose'>,
  seed: number,
  length: number | null,
): { readonly s: Setting; readonly first: Plan | null; readonly plan: Plan | null } => {
  const base: Down = !loose
    ? down
    : length === null
      ? loose.base
      : { ...loose.base, length, filled: loose.base.filled.filter((f) => f !== 'length') };
  const set = settingOf(base, seed);
  const cast =
    kind === 'run'
      ? castRun(set)
      : isSnapped(kind)
        ? set
        : isKick(kind)
          ? castKick(set, kind)
          : castDropback(set);
  const s = loose ? castLoose(cast, down, loose) : cast;
  const first: Plan | null =
    kind === 'run'
      ? planRun(s)
      : isSnapped(kind)
        ? planSnapped(s, kind)
        : isKick(kind)
          ? planKick(s, kind)
          : planDropback(s, kind);
  const plan = loose && first ? planLoose({ ...s, down }, first, loose) : first;
  return { s, first, plan };
};

/** The down's strip, or null when it is not drawn yet. */
export const choreograph = (whole: Down, seed: number): ActionStrip | null => {
  const down = whole.wiped ? plainOf(whole, seed) : whole;
  const loose = looseOf(down);
  const kind = baseKindOf(loose?.base ?? down);
  if (kind === null) return null;
  // A loose down's base is untimed, but for a kick's, timed as the whole down: where the
  // whole runs past the record, it goes again with its base that much shorter, till it
  // fits or can go no shorter (then it runs long). A base that breaks at its carry's meeting (a hit, a pitch)
  // is aimed at that meeting.
  const record = down.filled.includes('length') ? null : down.length;
  const kicked = loose?.at === 'catch' || loose?.at === 'kick';
  let length = loose && kicked ? record : null;
  let made = planned(down, loose, kind, seed, length);
  for (let n = 0; loose && record !== null && n < FITS; n++) {
    if (!made.first || !made.plan) break;
    const over = made.plan.whistle - (SET + Math.round(record * HZ));
    if (over <= FIT_OVER) break;
    const meet = made.first.carry?.finish.meet;
    const from =
      length !== null && kicked
        ? length
        : meet !== undefined && !kicked
          ? (meet + DOWN_TO_WHISTLE - SET) / HZ
          : (made.first.whistle - SET) / HZ;
    length = Math.max(0.5, from - over / HZ);
    made = planned(down, loose, kind, seed, length);
  }
  // One that cannot be fitted runs past the record: the story over the clock.
  const { s, plan } = made;
  if (!plan) return null;
  const { men, spots, rng, hash, yardline } = s;
  const { snap, whistle } = plan;

  // Fouls the record does not place before the snap: the man goes at the nearest of the
  // other side after the whistle, and draws the flag.
  const fouls = down.beats.filter((b) => b.kind === 'foul');
  const byId = new Map(men.map((m) => [m.id, m]));
  const offenders = fouls.map((f) => {
    const named = f.who.map((w) => byId.get(w)).find((m) => m !== undefined);
    if (named || f.dead) return named ?? null;
    const others = men.filter((m) => m !== s.qb);
    return others[rng.int(0, others.length - 1)]!;
  });
  const lateAt = whistle + 15;
  const late = fouls.some((f) => !f.dead);
  const targetOf = new Map<string, string>();
  fouls.forEach((f, i) => {
    const by = offenders[i];
    if (f.dead || !by) return;
    const mine = spots.get(by.id)!.at;
    const foe = men
      .filter((m) => m.team !== by.team)
      .reduce((a, b) =>
        dist(spots.get(b.id)!.at, mine) < dist(spots.get(a.id)!.at, mine) ? b : a,
      );
    targetOf.set(by.id, foe.id);
  });
  const ticks = whistle + AFTER + (late ? 60 : 0);

  const ballAt = (t: number, all: ReadonlyMap<string, Body>): Point => {
    const b = plan.ball(t, (id) => all.get(id)?.at);
    return [b.x, b.y];
  };
  const guarded = guard(s, plan);
  const agents: Agent[] = men.map((m) => {
    const spot = spots.get(m.id)!;
    const mind = guarded.minds.get(m.id);
    const ahead = m.team === 'offense' ? 1 : -1;
    const ease = rng.int(20, 60);
    const drift: Point = [-ahead * rng.range(1, 3), rng.range(-1, 1)];
    let rest: Point | null = null;
    const foe = targetOf.get(m.id);
    return {
      actor: m,
      start: spot.at,
      facing: spot.facing,
      ...speedOf(m),
      mind: (t: number, me: Body, all: ReadonlyMap<string, Body>): Intent => {
        if (foe && t >= lateAt && t < lateAt + 70) {
          const them = all.get(foe)!.at;
          if (dist(them, me.at) > 1) return { to: them, pace: 4.5 };
          return { act: { state: 'block', since: lateAt }, face: them };
        }
        const own = mind?.(t, me, all);
        if (own) return own;
        if (t < whistle) return { to: me.at, face: ballAt(t, all) };
        if (t < whistle + ease) return { to: me.at, face: ballAt(t, all) };
        rest ??= add(me.at, drift);
        return { to: rest, pace: 1.3, face: ballAt(t, all) };
      },
    };
  });

  // The officials: a flag for each foul, from the one nearest the man.
  const flagTicks = fouls.map((f, i) => (f.dead ? SET + 12 : lateAt + 25 + i * 10));
  const flaggers: Official[] = fouls.map((_, i) => {
    const by = offenders[i];
    return nearest(hash, yardline, by ? spots.get(by.id)!.at : plan.dead);
  });
  // A carry of the offense's that dies in its own end zone is a safety.
  const last = plan.carry;
  const safety =
    last && safetySignal(last.finish, byId.get(last.holder)?.team === 'offense', yardline);
  const officials = crew({
    hash,
    yardline,
    ball: ballAt,
    snap,
    whistle,
    dead: plan.dead,
    flags: flaggers.map((by, i) => ({ by, tick: flagTicks[i]! })),
    signal: safety ?? plan.signal,
  });
  const scatter: Point[] = fouls.map(() => [rng.range(-2, 2), rng.range(-2, 2)]);
  const events: StripEvent[] = [
    ...(snap === null ? [] : [{ tick: snap, kind: 'snap', text: 'snap' }]),
    ...(plan.events ?? []),
    ...(safety ? [{ tick: whistle, kind: 'safety', text: 'safety' }] : []),
    ...fouls.map((f, i) => ({
      tick: flagTicks[i]!,
      kind: 'foul',
      text: `flag: ${f.foul ?? 'foul'}`,
    })),
    { tick: whistle, kind: 'whistle', text: kind },
  ];
  return strip(
    ticks,
    snap,
    whistle,
    [...agents, ...officials],
    plan.ball,
    (at) =>
      fouls.map((_, i) => {
        const tick = flagTicks[i]!;
        const by = offenders[i];
        return {
          by: flaggers[i]!,
          from: at(flaggers[i]!, tick),
          to: by ? at(by.id, tick) : add(plan.dead, scatter[i]!),
          tick,
        };
      }),
    events,
    () => {
      const made = marksOf(guarded.happened(), carriesOf(plan));
      return { feats: [...(plan.feats ?? []), ...made.feats], failures: made.failures };
    },
  );
};
