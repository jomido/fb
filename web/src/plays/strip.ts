/**
 * THE ACTION STRIP: one down, baked. Every actor's pose on every 60 Hz tick
 * from the set to the end, the ball on every tick, the flags thrown and the
 * moments that matter. Made once per play by the choreographer
 * (docs/choreographer.md);
 * drawing a down is reading it (`sample`), so scrubbing, replaying and
 * pausing are free, and nothing at draw time can change what happens.
 *
 * Positions are yards in the down's frame (down.ts: x downfield from the line of
 * scrimmage, y across from the ball, + to the offense's right). A pose is a sprite key
 * (players/sprite.ts) plus where: state and frame, facing and hand. The ball
 * is either held (the holder's sprite draws it), in flight (drawn as its own
 * object: players/ball.ts), or lying on the ground.
 */

import type { Facing } from '../players/body';
import type { FlightKind } from '../players/ball';
import type { Official, OfficialStateName } from '../players/officials';
import type { BuildName, StateName } from '../players/poses';
import type { Hand } from '../players/sprite';

export const HZ = 60;
/** Ticks the players are set before the snap. */
export const SET = 45;

export type Pose<S extends string = StateName> = {
  readonly x: number;
  readonly y: number;
  readonly facing: Facing;
  readonly state: S;
  readonly frame: number;
  readonly hand: Hand;
};

export type PlayerActor = {
  readonly kind: 'player';
  readonly id: string;
  readonly team: 'offense' | 'defense';
  readonly pos: string;
  readonly build: BuildName;
  readonly skin: number;
};

export type OfficialActor = {
  readonly kind: 'official';
  readonly id: Official;
  readonly skin: number;
};

export type Track =
  | { readonly actor: PlayerActor; readonly poses: readonly Pose[] }
  | { readonly actor: OfficialActor; readonly poses: readonly Pose<OfficialStateName>[] };

export type BallPose = {
  readonly x: number;
  readonly y: number;
  /** Yards above the ground. */
  readonly height: number;
  /** Who holds it (their sprite draws it), or null. */
  readonly holder: string | null;
  /** In the air: the kind, ticks into the flight, and which way it travels. */
  readonly flight: {
    readonly kind: FlightKind;
    readonly tick: number;
    readonly facing: Facing;
  } | null;
};

/** A spot on the field: yards downfield from the line of scrimmage, and across from the ball. */
export type Point = readonly [x: number, y: number];

/**
 * A feat of heroism, by what it is: a burst (a breakaway, a chase-down), a knockdown (a
 * pancake, a sack, a hit on the passer), a way past a man (a stiff arm, a spin, a juke, a
 * hurdle, a broken tackle), a moment at the ball (a leaping, diving or one-handed catch, a
 * toe tap, a breakup, a pick, an escape, a dive over the line), a lead block, a reach.
 */
export type FeatKind =
  | 'burst'
  | 'pancake'
  | 'sack'
  | 'hit'
  | 'stiffArm'
  | 'spin'
  | 'juke'
  | 'hurdle'
  | 'brokenTackle'
  | 'leapingCatch'
  | 'divingCatch'
  | 'oneHandedCatch'
  | 'toeTap'
  | 'breakup'
  | 'divingBreakup'
  | 'pick'
  | 'leapingPick'
  | 'escape'
  | 'dive'
  | 'leadBlock'
  | 'reach';

/** A penalty flag thrown at `tick` from `from` to `to`. */
export type FlagThrow = {
  readonly by: string;
  readonly from: Point;
  readonly to: Point;
  readonly tick: number;
};

/** A feat of heroism under way from `from` to `to` (ticks; one tick for a knockdown). */
export type FeatSpan = {
  readonly kind: FeatKind;
  /** Its name over the star when it ends (plays/feats.ts `featLabel`). */
  readonly label: string;
  readonly by: string;
  readonly from: number;
  readonly to: number;
};

/**
 * A failure under way from `from` to `to` (ticks): the opposite of a feat, no star. Only the
 * one that decided the down is `called` out, with its name (the down arrow); the rest happen
 * with no label.
 */
export type FailureSpan = {
  readonly kind: 'missedTackle' | 'armTackle' | 'badAngle' | 'slip' | 'stumble' | 'juggle';
  readonly label: string;
  readonly by: string;
  readonly from: number;
  readonly to: number;
  readonly called: boolean;
};

/** Each failure's name, as it is called out. */
export const FAILURE_LABEL: Readonly<Record<FailureSpan['kind'], string>> = {
  missedTackle: 'MISSED TACKLE',
  armTackle: 'ARM TACKLE',
  badAngle: 'BAD ANGLE',
  slip: 'SLIP',
  stumble: 'STUMBLE',
  juggle: 'JUGGLE',
};

export type StripEvent = { readonly tick: number; readonly kind: string; readonly text: string };

export type ActionStrip = {
  readonly ticks: number;
  /** The snap's tick (players are set before it); null when a dead-ball foul stopped play first. */
  readonly snap: number | null;
  readonly whistle: number;
  readonly tracks: readonly Track[];
  readonly ball: readonly BallPose[];
  readonly flags: readonly FlagThrow[];
  readonly feats: readonly FeatSpan[];
  readonly failures: readonly FailureSpan[];
  readonly events: readonly StripEvent[];
};

const clampTick = (strip: ActionStrip, tick: number): number =>
  Math.max(0, Math.min(strip.ticks - 1, Math.floor(tick)));

/** Everything at one tick (clamped to the strip). */
export const sample = (
  strip: ActionStrip,
  tick: number,
): {
  tick: number;
  actors: { track: Track; pose: Pose<string> }[];
  ball: BallPose;
  flags: { flag: FlagThrow; ticks: number }[];
  events: StripEvent[];
} => {
  const t = clampTick(strip, tick);
  return {
    tick: t,
    actors: strip.tracks.map((track) => ({ track, pose: track.poses[t]! })),
    ball: strip.ball[t]!,
    flags: strip.flags.filter((f) => f.tick <= t).map((flag) => ({ flag, ticks: t - flag.tick })),
    events: strip.events.filter((e) => e.tick <= t),
  };
};

/** States that are doing something even standing still: blocking, tackling, falling, throwing... */
const BUSY = new Set([
  'block',
  'passSet',
  'drive',
  'tackle',
  'tackled',
  'slip',
  'down',
  'getUp',
  'catch',
  'throw',
  'offBalance',
  'stumble',
  'juggle',
  'grab',
  'snap',
  'kneel',
  'spike',
  'handoff',
  'takeHandoff',
  'batDown',
  'pocket',
  'shotgun',
  'takeSnap',
  'celebrate',
  'holdReady',
  'hold',
  'kick',
  'punt',
  'fairCatch',
  'downBall',
]);

/**
 * Each player's longest stretch standing idle (still, and not busy) while the ball is live,
 * in ticks: the story of every player goes on until the whistle, so this stays short.
 */
export const idleStretches = (strip: ActionStrip, until = strip.whistle): Map<string, number> => {
  const out = new Map<string, number>();
  if (strip.snap === null) return out;
  for (const t of strip.tracks) {
    if (t.actor.kind !== 'player') continue;
    let run = 0;
    let longest = 0;
    for (let i = strip.snap + 1; i < until; i++) {
      const [a, b] = [t.poses[i - 1]!, t.poses[i]!];
      const still = Math.hypot(b.x - a.x, b.y - a.y) * HZ < 0.3 && !BUSY.has(b.state);
      run = still ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
    out.set(t.actor.id, longest);
  }
  return out;
};

/** Poses of an exchange, where teammates touch: the snap and the handoff. */
const EXCHANGE: ReadonlySet<string> = new Set([
  'snap',
  'underCenter',
  'takeSnap',
  'handoff',
  'takeHandoff',
]);

/**
 * The longest each pair of teammates stays closer than `room` yards while the ball is live
 * (the choreographer keeps them apart), keyed `a/b`; an exchange (snap, handoff) is not crowding.
 */
export const crowding = (strip: ActionStrip, room: number): Map<string, number> => {
  const out = new Map<string, number>();
  if (strip.snap === null) return out;
  const players = strip.tracks.filter((t) => t.actor.kind === 'player');
  const teamOf = (t: Track): string => (t.actor.kind === 'player' ? t.actor.team : '');
  for (let i = 0; i < players.length; i++)
    for (let j = i + 1; j < players.length; j++) {
      const [a, b] = [players[i]!, players[j]!];
      if (teamOf(a) !== teamOf(b)) continue;
      let run = 0;
      let longest = 0;
      for (let t = strip.snap; t < strip.whistle; t++) {
        const [p, q] = [a.poses[t]!, b.poses[t]!];
        const close = Math.hypot(p.x - q.x, p.y - q.y) < room;
        run = close && !(EXCHANGE.has(p.state) || EXCHANGE.has(q.state)) ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
      if (longest > 0) out.set(`${a.actor.id}/${b.actor.id}`, longest);
    }
  return out;
};
