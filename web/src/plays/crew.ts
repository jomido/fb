/**
 * THE OFFICIALS: seven, in their places at the set (the referee behind the quarterback, the
 * umpire behind the linebackers, a judge on each sideline at the line, three deep), each
 * watching the ball. After the snap the wing judges keep level with it along their
 * sidelines; after the whistle everyone walks in toward where it died. One throws the flag
 * for each foul (the one nearest the man, from where he stands then); the referee signals
 * what the down was (a touchdown, a safety, an incompletion), or the judge on that sideline
 * stops the clock when the ball goes out of bounds.
 */

import type { Facing } from '../players/body';
import { type Official, OFFICIALS, type OfficialStateName } from '../players/officials';
import { add, dist, scale, sideline, sub } from './geometry';
import type { Act, Agent, Body } from './sim';
import type { OfficialActor, Point } from './strip';

/** Ticks into the flag throw that the flag leaves the hand (players/officials.ts). */
export const FLAG_RELEASE = 24;

const SKIN: Readonly<Record<Official, number>> = { R: 1, U: 3, DJ: 0, LJ: 2, SJ: 1, FJ: 2, BJ: 0 };

type Role = 'back' | 'wing' | 'deep';

export type Post = {
  readonly id: Official;
  readonly at: Point;
  readonly facing: Facing;
  readonly role: Role;
};

/** Where each official stands at the set. */
export const posts = (hash: number, yardline: number): Post[] => {
  const deep = Math.min(20, 100 - yardline + 8);
  const [top, bottom] = [sideline(hash, -1), sideline(hash, 1)];
  const at: Record<Official, [Point, Facing, Role]> = {
    R: [[-12, 4], 'E', 'back'],
    U: [[7.5, 0.5], 'W', 'back'],
    DJ: [[0, bottom + 1], 'N', 'wing'],
    LJ: [[0, top - 1], 'S', 'wing'],
    SJ: [[deep - 2, top + 0.5], 'W', 'deep'],
    FJ: [[deep - 2, bottom - 0.5], 'W', 'deep'],
    BJ: [[deep + 4, 1], 'W', 'deep'],
  };
  return OFFICIALS.map((id) => ({ id, at: at[id][0], facing: at[id][1], role: at[id][2] }));
};

export type Signal = {
  readonly state: OfficialStateName;
  readonly from: number;
  readonly to: number;
  /** Who gives it, if not the referee. */
  readonly by?: Official;
};

export type CrewPlan = {
  readonly hash: number;
  readonly yardline: number;
  /** The ball at a tick, given where everyone is. */
  readonly ball: (t: number, all: ReadonlyMap<string, Body>) => Point;
  readonly snap: number | null;
  readonly whistle: number;
  /** Where the ball died. */
  readonly dead: Point;
  /** Who throws a flag and when it leaves his hand. */
  readonly flags: readonly { readonly by: Official; readonly tick: number }[];
  /** The referee's signal, if any. */
  readonly signal?: Signal;
};

/** The official nearest a point at the set. */
export const nearest = (hash: number, yardline: number, at: Point): Official =>
  posts(hash, yardline).reduce((a, b) => (dist(b.at, at) < dist(a.at, at) ? b : a)).id;

export const crew = (plan: CrewPlan): Agent[] =>
  posts(plan.hash, plan.yardline).map((post) => {
    const actor: OfficialActor = { kind: 'official', id: post.id, skin: SKIN[post.id] };
    const throws = plan.flags.filter((f) => f.by === post.id);
    const inward: Point =
      post.role === 'wing'
        ? [plan.dead[0], post.at[1]]
        : add(plan.dead, scale(sub(post.at, plan.dead), 5 / Math.max(5, dist(post.at, plan.dead))));
    const mind = (t: number, me: Body, all: ReadonlyMap<string, Body>) => {
      const flag = throws.find((f) => t >= f.tick - FLAG_RELEASE && t < f.tick + 16);
      const act: Act | null = flag
        ? { state: 'throwFlag', since: flag.tick - FLAG_RELEASE }
        : plan.signal &&
            post.id === (plan.signal.by ?? 'R') &&
            t >= plan.signal.from &&
            t < plan.signal.to
          ? { state: plan.signal.state, since: plan.signal.from }
          : null;
      const ball = plan.ball(t, all);
      if (act) return { act, face: ball };
      if (t >= plan.whistle + 20) return { to: inward, pace: 2.5, face: plan.dead };
      if (plan.snap !== null && t >= plan.snap && post.role === 'wing')
        return { to: [ball[0], post.at[1]] as Point, pace: 6, face: ball };
      return { to: me.at, face: t < (plan.snap ?? plan.whistle) ? post.facing : ball };
    };
    return { actor, start: post.at, facing: post.facing, mind, top: 6.5, accel: 4 };
  });
