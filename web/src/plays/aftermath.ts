/**
 * After the play: what the field shows between a down's end and the next snap. The strip
 * plays out (its tackle, its getting up), then the players walk off: the offense to a
 * huddle a few yards behind the new spot, the defense to the spot's other side, where
 * each mills about (a step here, a turn there) until the next down cuts in. The ball is
 * spotted on the ground; nobody carries it, so nothing glows. The officials stand.
 *
 * The new spot is where the ball ended. It is a stand-in for the next line of scrimmage
 * (a penalty or a change of possession can move it), and the next down's cut covers the
 * difference. Pure, and the same every time for a strip: jitter comes from each player's
 * id, never Math.random.
 */

import type { Point } from './call';
import { type Leg, type Plan, simulate } from './choreo';
import { type ActionStrip, HZ, type Pose, type Track } from './strip';

/** How long the walk-off runs past the strip, seconds; past it everyone holds. */
export const AFTERMATH_SECONDS = 60;
/** A stroll, yards a second (choreo draws `walk` under 3). */
const STROLL = 1.6;
/** The offense's huddle: this far behind the spot, this wide. */
const HUDDLE_BACK = 7;
const HUDDLE_RADIUS = 1.3;
/** The defense gathers this far past the spot, each in his own lane this wide, across. */
const DEFENSE_PAST = [3, 8] as const;
const DEFENSE_LANE = 2.4;
/** Between a defender's steps while milling, seconds; how far a step goes, yards. */
const MILL_EVERY = [2, 5] as const;
const MILL_STEP = 0.7;
/** Players set off over this long, not all at once, seconds. */
const STAGGER = 1.5;
/** Yards from the middle of the field the huddle may sit (between the hashes, about). */
const HUDDLE_LANE = 9;

/** A repeatable 0..1 sequence for one player. */
const jitter = (id: string): (() => number) => {
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
};

const between = (r: number, [lo, hi]: readonly [number, number]): number => lo + r * (hi - lo);
const dist = (a: Point, b: Point): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
const ticksTo = (a: Point, b: Point): number => Math.max(1, Math.ceil((dist(a, b) / STROLL) * HZ));

/**
 * The strip with the walk-off after it. `hash` is the call's hash (yards of y from the
 * field's middle line), so the huddle keeps between the hashes. Pure.
 */
export const aftermath = (strip: ActionStrip, hash: number): ActionStrip => {
  const from = strip.ticks;
  const ticks = Math.round(AFTERMATH_SECONDS * HZ);
  const end = strip.ball[from - 1]!;
  const spot: Point = [end.x, end.y];
  const middle = Math.max(-HUDDLE_LANE, Math.min(HUDDLE_LANE, end.y + hash)) - hash;
  const huddle: Point = [end.x - HUDDLE_BACK, middle];

  // The offense takes the places round the huddle nearest to where each one stands.
  const offense = strip.tracks.filter(
    (t) => t.actor.kind === 'player' && t.actor.team === 'offense',
  );
  const around = offense
    .map((t) => {
      const p = t.poses[from - 1]!;
      return { id: t.actor.id, angle: Math.atan2(p.y - huddle[1], p.x - huddle[0]) };
    })
    .sort((a, b) => a.angle - b.angle);
  const place = new Map<string, Point>(
    around.map(({ id }, i) => {
      const a = (i / around.length) * Math.PI * 2 + (around[0]?.angle ?? 0);
      return [
        id,
        [huddle[0] + Math.cos(a) * HUDDLE_RADIUS, huddle[1] + Math.sin(a) * HUDDLE_RADIUS],
      ];
    }),
  );

  // The defense keeps its order across the field, one man to a lane, centred on the spot.
  const defense = strip.tracks
    .filter((t) => t.actor.kind === 'player' && t.actor.team === 'defense')
    .map((t) => ({ id: t.actor.id, y: t.poses[from - 1]!.y }))
    .sort((a, b) => a.y - b.y);
  const lane = new Map(
    defense.map(({ id }, i) => [id, spot[1] + (i - (defense.length - 1) / 2) * DEFENSE_LANE]),
  );

  const walked = (track: Track): Track => {
    const last = track.poses[from - 1]!;
    const at: Point = [last.x, last.y];
    if (track.actor.kind === 'official')
      return { ...track, poses: Array.from({ length: ticks }, () => last) } as Track;
    const r = jitter(track.actor.id);
    const setOff = Math.round(r() * STAGGER * HZ);
    const legs: Leg[] = [{ end: setOff }];
    const acts: Plan['acts'] = [];
    if (track.actor.team === 'offense') {
      const to = place.get(track.actor.id)!;
      const there = setOff + ticksTo(at, to);
      legs.push({ end: there, to }, { end: ticks, face: { toward: () => huddle } });
      acts.push({ from: there, to: ticks, state: 'huddle' });
    } else {
      const home: Point = [spot[0] + between(r(), DEFENSE_PAST), lane.get(track.actor.id)!];
      let to = home;
      let t = setOff + ticksTo(at, to);
      legs.push({ end: t, to });
      // Milling round his place: a pause, a step, a pause... each one facing the ball.
      for (;;) {
        const wait = Math.round(between(r(), MILL_EVERY) * HZ);
        const next: Point = [
          home[0] + (r() - 0.5) * MILL_STEP * 2,
          home[1] + (r() - 0.5) * MILL_STEP * 2,
        ];
        const step = ticksTo(to, next);
        if (t + wait + step > ticks) break;
        legs.push(
          { end: t + wait, face: { toward: () => spot } },
          { end: t + wait + step, to: next },
        );
        t += wait + step;
        to = next;
      }
      legs.push({ end: ticks, face: { toward: () => spot } });
    }
    const plan: Plan = {
      actor: track.actor,
      start: at,
      facing: last.facing,
      legs,
      acts,
      deps: new Set(),
    };
    return { actor: track.actor, poses: simulate(plan, ticks) as Pose[] };
  };

  const ball = { x: spot[0], y: spot[1], height: 0, holder: null, flight: null };
  return {
    ...strip,
    ticks: from + ticks,
    tracks: strip.tracks.map((t) => {
      const after = walked(t);
      return { actor: t.actor, poses: [...t.poses, ...after.poses] } as Track;
    }),
    ball: [...strip.ball, ...Array.from({ length: ticks }, () => ball)],
  };
};
