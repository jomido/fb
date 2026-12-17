/**
 * A down the field cannot draw yet (a muff, a lateral...): the players of the last down it
 * drew, back where they were set, celebrating in place while the ball is live. It stands
 * out on purpose: the field is marking a play, not showing it.
 *
 * The strip keeps the drawn one's timing: SET ticks before the snap (everyone set, as he
 * was), then `live` seconds of celebrating, then set again. So a strip tick reads as for
 * any down (live/state.ts downTick).
 */

import { frameAt } from '../players/motion';
import { BUILDS, STATES } from '../players/poses';
import { SET } from './choreo';
import { type ActionStrip, HZ, type Pose, type Track } from './strip';

/** Ticks after the whistle the players stand set, so the held end is the formation. */
const REST = 30;
/** Each player starts his loop this many ticks after the one before: not in unison. */
const STAGGER = 5;

/** The celebration of `live` seconds, from a drawn down's strip. Pure. */
export const celebration = (drawn: ActionStrip, live: number): ActionStrip => {
  const whistle = SET + Math.max(1, Math.round(live * HZ));
  const ticks = whistle + REST;
  const tracks = drawn.tracks.map((track, n): Track => {
    if (track.actor.kind === 'official') {
      const stand = track.poses[0]!;
      return { ...track, poses: Array.from({ length: ticks }, () => stand) } as Track;
    }
    const set = track.poses[0] as Pose; // a player's
    const durations = STATES.celebrate.frames(BUILDS[track.actor.build]).map((f) => f.ticks);
    const poses = Array.from({ length: ticks }, (_, t): Pose => {
      if (t < SET || t >= whistle) return set;
      return { ...set, state: 'celebrate', frame: frameAt(durations, t - SET + n * STAGGER, true) };
    });
    return { actor: track.actor, poses };
  });
  const at = drawn.ball[0]!;
  const ball = { x: at.x, y: at.y, height: 0, holder: null, flight: null };
  return {
    ticks,
    snap: SET,
    whistle,
    tracks,
    ball: Array.from({ length: ticks }, () => ball),
    flags: [],
    feats: [],
    failures: [],
    events: [],
  };
};
