/**
 * What every kind of down shares: the setting (the down, its men, where they stand, the
 * seed) and the plan a kind makes of it (when the snap and the whistle come, what each man
 * means to do, who has the ball). `choreograph.ts` runs a plan through the simulation.
 */

import type { Rng } from '../core/rng';
import type { Down } from './down';
import type { Spot } from './lineup';
import type { Player } from './men';
import type { Signal } from './crew';
import type { Body, Intent } from './sim';
import type { Finish } from './tackle';
import type { BallPose, FeatSpan, Point, StripEvent } from './strip';

export type Setting = {
  readonly down: Down;
  readonly men: readonly Player[];
  readonly spots: ReadonlyMap<string, Spot>;
  readonly rng: Rng;
  /** The down's seed: for choices that must not hang on the order of others. */
  readonly seed: number;
  /** The man under center or in the shotgun, if any. */
  readonly qb: Player | undefined;
  readonly center: Player;
  readonly hash: number;
  readonly yardline: number;
};

/** A man's mind for a kind of down: null when he has nothing of his own to do (he holds
 * his place before the whistle, and eases off after it). */
export type KindMind = (t: number, me: Body, all: ReadonlyMap<string, Body>) => Intent | null;

/** Where each man is at a tick, during the simulation or after it. */
export type Where = (id: string) => Point | undefined;

export type Plan = {
  readonly snap: number | null;
  readonly whistle: number;
  readonly minds: ReadonlyMap<string, KindMind>;
  /** The ball at a tick, given where the men are then. */
  readonly ball: (t: number, where: Where) => BallPose;
  /** Where the ball died: the officials come in to it. */
  readonly dead: Point;
  readonly signal?: Signal;
  readonly events?: readonly StripEvent[];
  /** The feats the record names (a sack, a pick, a breakup), each with its star. */
  readonly feats?: readonly FeatSpan[];
  /** The last carry: who has the ball, from when, and how he is stopped. */
  readonly carry?: Carry;
  /** Every carry, in order, when there is more than the last (a loose down's). */
  readonly carries?: readonly Carry[];
};

export type Carry = {
  readonly holder: string;
  readonly from: number;
  readonly finish: Finish;
  /** The men sent at him: the rest of the other side keep off him till he is met. */
  readonly tacklers: readonly string[];
};

/** A plan's carries, in order. */
export const carriesOf = (plan: Plan): readonly Carry[] =>
  plan.carries ?? (plan.carry ? [plan.carry] : []);

/** A man's stance at the set, held still (the center's on its first frame). */
export const stance = (spot: Spot): Intent => ({
  act: { state: spot.stance, since: 0, frame: spot.stance === 'snap' ? 0 : undefined },
});

/** Ticks into the center's snap drawing that the ball goes back (players/poses.ts `snap`). */
export const SNAP_BACK = 30;

/**
 * What a man does at the set: his stance until the snap, the center's snap through it.
 * Null once he is past it.
 */
export const atSet = (s: Setting, m: Player, t: number, snap: number | null): Intent | null => {
  const spot = s.spots.get(m.id)!;
  if (m === s.center && snap !== null && t >= snap - SNAP_BACK && t < snap + 26)
    return { act: { state: 'snap', since: snap - SNAP_BACK } };
  if (snap === null || t < snap) return stance(spot);
  return null;
};

/** The ball held by whoever `holder` names at a tick, where he is. */
export const held = (holder: string, where: Where): BallPose => {
  const at = where(holder) ?? [0, 0];
  return { x: at[0], y: at[1], height: 0, holder, flight: null };
};

/**
 * Following appointments: be at each point by its tick, in order, at the pace that gets him
 * there (at most `top`); `at`, where he is, for a sharp turn at the first. Null once the
 * last is kept.
 */
export type Leg = { readonly to: Point; readonly by: number };

/** A turn of more than 60 degrees at `b`, from `a` to `c` (none where two are one point). */
export const sharp = (a: Point, b: Point, c: Point): boolean => {
  const u = [b[0] - a[0], b[1] - a[1]];
  const v = [c[0] - b[0], c[1] - b[1]];
  const lu = Math.hypot(u[0]!, u[1]!);
  const lv = Math.hypot(v[0]!, v[1]!);
  if (lu < 0.01 || lv < 0.01) return false;
  return (u[0]! * v[0]! + u[1]! * v[1]!) / (lu * lv) < 0.5;
};

export const keep = (legs: readonly Leg[], t: number, top: number, at?: Point): Intent | null => {
  const leg = legs.find((l) => l.by > t);
  if (!leg) return null;
  const i = legs.indexOf(leg);
  const from = i > 0 ? legs[i - 1]! : null;
  // A leg to the same place as the last is a wait there.
  if (from && from.to[0] === leg.to[0] && from.to[1] === leg.to[1]) return { to: leg.to, pace: 0 };
  // He runs on through a point on his way, unless he turns sharply there (and slows to).
  const next = legs[i + 1];
  const here = from?.to ?? at ?? null;
  const on = next !== undefined && (next.to[0] !== leg.to[0] || next.to[1] !== leg.to[1]);
  const through = on && (here === null || !sharp(here, leg.to, next.to));
  return { to: leg.to, pace: top, by: leg.by, through };
};
