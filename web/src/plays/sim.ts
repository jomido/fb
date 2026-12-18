/**
 * THE SIMULATION: every man on the field, tick by tick, one model for all of them. Each
 * tick a man's mind says what he wants (a place to get to and how fast, where to look, or
 * an act to play: a stance, a block, a kneel), seeing where everyone is; his body gets
 * there as a person does: speeding up and slowing down at most `accel`, turning a facing at
 * a time (players/motion.ts), his stride by the ground he covers. Pure: the same minds make
 * the same tracks.
 */

import type { Facing } from '../players/body';
import {
  facingOf,
  frameAt,
  gaitFor,
  type Heading,
  stepHeading,
  strideFrame,
  strideOf,
} from '../players/motion';
import { OFFICIAL_STATES, type OfficialStateName } from '../players/officials';
import { STATES, type StateName } from '../players/poses';
import type { Hand } from '../players/sprite';
import { durations, officialDurations } from './anim';
import { dist, scale, sub } from './geometry';
import {
  HZ,
  type OfficialActor,
  type PlayerActor,
  type Point,
  type Pose,
  type Track,
} from './strip';

/** A drawing played from tick `since` (its first frame then), or held on `frame`. */
export type Act = {
  readonly state: string;
  readonly since: number;
  readonly frame?: number;
  readonly hand?: Hand;
};

/** What a man wants this tick. With an act he stands and plays it (moving only by `to`). */
export type Intent = {
  readonly to?: Point | null;
  /** Yards per second he means to go there at, at most his top speed. */
  readonly pace?: number;
  /** The tick he means to be there by: his pace is what gets him there (at most his top). */
  readonly by?: number;
  /** He goes on past `to` (a point on his way), so does not slow to stop there. */
  readonly through?: boolean;
  /** He runs with the ball tucked (a carrier's run). */
  readonly carry?: boolean;
  /** Most change of speed this tick, if not his own `accel`: a hit stops a man harder than
   * his legs could, yards per second per second. */
  readonly accel?: number;
  /** A facing, or a point to look at; else he faces where he goes. */
  readonly face?: Facing | Point | null;
  readonly act?: Act | null;
};

export type Body = { readonly at: Point; readonly v: Point; readonly facing: Facing };

export type Mind = (t: number, me: Body, all: ReadonlyMap<string, Body>) => Intent;

export type Agent = {
  readonly actor: PlayerActor | OfficialActor;
  readonly start: Point;
  readonly facing: Facing;
  readonly mind: Mind;
  /** Top speed, yards per second. */
  readonly top: number;
  /** Most change of speed, yards per second per second. */
  readonly accel: number;
};

/** Art px per yard that strides are measured in (motion.ts STRIDE_PX). */
const PX = 16;
/** Below this a man is standing; below WALK he walks. Yards per second. */
const STILL = 0.3;
const WALK = 2.5;

const towards = (from: Point, to: Point, fallback: Facing): Facing =>
  dist(from, to) > 0.3 ? facingOf(to[0] - from[0], to[1] - from[1]) : fallback;

type Running = {
  agent: Agent;
  body: Body;
  head: Heading;
  travelled: number;
  still: number;
  poses: Pose<string>[];
};

const step = (r: Running, t: number, all: ReadonlyMap<string, Body>): Body => {
  const { agent, body } = r;
  const want = agent.mind(t, body, all);
  const official = agent.actor.kind === 'official';
  // Moving: toward the place at the pace wanted, slowing to arrive, by at most `accel`.
  let desired: Point = [0, 0];
  if (want.to) {
    const gap = sub(want.to, body.at);
    const d = Math.hypot(gap[0], gap[1]);
    let speed = Math.min(want.pace ?? agent.top, agent.top);
    if (want.by !== undefined)
      speed = Math.min(agent.top, d / Math.max(1 / HZ, (want.by - t) / HZ));
    if (!want.through) speed = Math.min(speed, Math.sqrt(2 * agent.accel * d));
    if (d > 0.02) desired = scale(gap, speed / d);
  }
  const dv = sub(desired, body.v);
  const most = (want.accel ?? agent.accel) / HZ;
  const k = Math.min(1, most / (Math.hypot(dv[0], dv[1]) || 1));
  const v: Point = [body.v[0] + dv[0] * k, body.v[1] + dv[1] * k];
  const at: Point = [body.at[0] + v[0] / HZ, body.at[1] + v[1] / HZ];
  const speed = Math.hypot(v[0], v[1]);
  r.travelled += (speed / HZ) * PX;

  // Facing.
  let target = r.head.facing;
  const face = want.face;
  if (typeof face === 'string') target = face;
  else if (face) target = towards(at, face, target);
  else if (speed > STILL) target = facingOf(v[0], v[1]);
  r.head = stepHeading(r.head, target);

  // The drawing.
  const loopOf = (state: string): boolean =>
    official ? OFFICIAL_STATES[state as OfficialStateName].loop : STATES[state as StateName].loop;
  const lengths = (state: string): readonly number[] =>
    official
      ? officialDurations(state as OfficialStateName)
      : durations(state as StateName, (agent.actor as PlayerActor).build);
  let state: string;
  let frame: number;
  let hand: Hand = 'right';
  if (want.act) {
    state = want.act.state;
    frame = want.act.frame ?? frameAt(lengths(state), t - want.act.since, loopOf(state));
    hand = want.act.hand ?? 'right';
    r.still = 0;
  } else if (speed < STILL) {
    state = 'idle';
    frame = frameAt(lengths('idle'), r.still++, true);
  } else {
    r.still = 0;
    if (speed < WALK) state = 'walk';
    else {
      const gait = gaitFor(r.head.facing, v[0], v[1]);
      state = official && gait.state === 'shuffle' ? 'run' : gait.state;
      if (state === 'run' && want.carry) state = 'carry';
      hand = gait.hand;
    }
    const isStride = official || (STATES[state as StateName].stride ?? false);
    frame = isStride
      ? strideFrame(r.travelled, lengths(state).length, strideOf(state))
      : frameAt(lengths(state), t, true);
  }
  r.poses.push({ x: at[0], y: at[1], facing: r.head.facing, state, frame, hand });
  return { at, v, facing: r.head.facing };
};

/** Every agent's track over `ticks`, all moving together. */
export const simulate = (agents: readonly Agent[], ticks: number): Track[] => {
  const running: Running[] = agents.map((agent) => ({
    agent,
    body: { at: agent.start, v: [0, 0], facing: agent.facing },
    head: { facing: agent.facing, hold: 0 },
    travelled: 0,
    still: 0,
    poses: [],
  }));
  for (let t = 0; t < ticks; t++) {
    const all = new Map(running.map((r) => [r.agent.actor.id, r.body]));
    const next = running.map((r) => step(r, t, all));
    running.forEach((r, i) => (r.body = next[i]!));
  }
  return running.map(({ agent, poses }) => ({ actor: agent.actor, poses }) as Track);
};
