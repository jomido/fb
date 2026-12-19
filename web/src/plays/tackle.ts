/**
 * THE END OF A CARRY: a man with the ball brought down at the record's spot by the men it
 * names, whatever came before (a run, a catch, a pick, a scramble, a sack); or run out of
 * bounds there, a man of the other side forcing him; or into the end zone, to celebrate.
 *
 * Timed backward from the spot and the record's whistle: he goes at his natural pace from
 * where he starts; he is met short of the spot no sooner than he and the tacklers can get
 * there, held up and driven onto it, and goes down when the record says the down ended. Any
 * time left over after the longest drive he spends getting there (weaving, slowed). The
 * tacklers go at him so as to meet him then, at full speed when they are behind; the rest of
 * his foes keep off him till contact, then join the pile.
 */

import type { Signal } from './crew';
import type { Beat, Down } from './down';
import { add, clamp, dist, laneRange, lerp, scale, sideline, sub } from './geometry';
import { sharp } from './script';
import type { Body, Intent } from './sim';
import { HZ, type Point, type StripEvent } from './strip';

/** A carrier's pace with the ball when nobody is on him, yards per second. */
export const RUN_PACE = 6.5;
/** A carrier's pace when nobody will stop him (he goes out of bounds or scores). */
export const BREAKAWAY = 8.3;
/** A carry longer than this, yards, is a breakaway: he runs at `BREAKAWAY` till he is met. */
export const LONG_CARRY = 15;
/** How fast a carrier gets up to speed, yards per second per second. */
export const CARRIER_ACCEL = 6;
/** The longest he is held up and driven before he goes down, ticks. */
export const DRIVE = 130;
/** A tackler's pace to the ball when the plan times him, yards per second. */
export const TACKLER_PACE = 6;
/** The share of his top speed a carrier nobody stops is planned at. */
const FREE_SLACK = 0.9;
/** Ticks from his going down to the whistle. */
export const DOWN_TO_WHISTLE = 18;
/** How hard the hit stops a carrier (and a man landing on him or on a loose ball), yards
 * per second per second. */
export const HIT = 30;
/** How near a tackler sets himself before he takes the carrier on, yards. */
const ANCHOR_NEAR = 1.6;
/** Farther than this from where he runs to, a tackler looks where he goes, yards. */
const LOOK_NEAR = 5;
/** Farther than this from the ball when the carrier goes down, a tackler is late, yards. */
const LATE_NEAR = 2.5;

/** Ticks to cover `d` yards from a standstill, speeding up at `accel` to `top`. */
export const runTicks = (d: number, top: number, accel: number): number => {
  const ramp = (top * top) / (2 * accel);
  const s = d <= ramp ? Math.sqrt((2 * d) / accel) : top / accel + (d - ramp) / top;
  return Math.round(s * HZ);
};

/** Yards covered in `s` seconds from a stand, speeding up at `accel` to `top`. */
export const runDistance = (s: number, top: number, accel: number): number => {
  const ramp = top / accel;
  return s <= ramp ? (accel * s * s) / 2 : (top * ramp) / 2 + top * (s - ramp);
};

/** Ticks to run a path of points from a standstill, slowing to a stand at each turn of more
 * than 60 degrees (`script.sharp`) and running on through the rest. */
export const pathTicks = (pts: readonly Point[], top: number, accel: number): number => {
  let ticks = 0;
  let stretch = 0;
  pts.slice(1).forEach((p, i) => {
    stretch += dist(pts[i]!, p);
    const next = pts[i + 2];
    if (next && sharp(pts[i]!, p, next)) {
      ticks += runTicks(stretch, top, accel);
      stretch = 0;
    }
  });
  return ticks + runTicks(stretch, top, accel);
};

export type Finish = {
  /** Where he is met, short of the spot along his way. */
  readonly contact: Point;
  readonly end: Point;
  /** The tick he is met. */
  readonly meet: number;
  /** The tick he goes down. */
  readonly downTick: number;
  readonly whistle: number;
  /** The way he is driven: the way he was going, unless pushed another. */
  readonly toward: Point;
  readonly how: How;
  /** Where he runs on to once the ball is dead out of bounds or in the end zone. */
  readonly beyond: Point;
};

/** How the carry ends: brought down, out of bounds, or in the end zone. */
export type How = 'tackle' | 'out' | 'score';
/** Ticks from his crossing the goal line, as planned, to the whistle: room for his being a
 * little late to it. */
const SCORE_TO_WHISTLE = 30;
/** Untimed, more ticks before an out of bounds whistle: room for his being late to the line. */
const OUT_SPARE = 15;
/** Ticks from scoring to his celebrating. */
const CELEBRATE_AFTER = 40;

export type FinishInput = {
  /** Where he starts this carry, and when. */
  readonly from: Point;
  readonly start: number;
  readonly end: Point;
  /** Where each tackler is about when the carry starts. */
  readonly tacklers: readonly Point[];
  /** Each tackler's own top speed, if not `TACKLER_PACE`; he is about at it already. */
  readonly paces?: readonly number[];
  /** The tick he goes down by the record (its whistle less `DOWN_TO_WHISTLE`), if timed. */
  readonly record: number | null;
  /** The way he is driven, if not the way he goes (a sacker drives the passer back). */
  readonly pushed?: Point;
  /** How it ends: `end` is where he goes down, or where he crosses the line. */
  readonly how?: How;
  /** How he is moving when it starts, yards a second, if he is: running the other way, he
   * must stop and turn first; running his way, he is up to speed sooner. */
  readonly moving?: Point;
  /** His pace when nobody will stop him soon, if not `BREAKAWAY`: his own top speed. */
  readonly top?: number;
};

/** When and where the carry ends. */
export const finish = (f: FinishInput): Finish => {
  const way = sub(f.end, f.from);
  const len = Math.hypot(way[0], way[1]);
  const along = len > 0.01 ? scale(way, 1 / len) : ([1, 0] as Point);
  const toward = f.pushed ?? along;
  const how = f.how ?? 'tackle';
  const pace = how === 'tackle' && len <= LONG_CARRY ? RUN_PACE : (f.top ?? BREAKAWAY);
  // Running the other way, he stops (and gives back the ground he went) before he sets off;
  // running his way, he has a start on it.
  const ahead = (f.moving?.[0] ?? 0) * along[0] + (f.moving?.[1] ?? 0) * along[1];
  const back = Math.max(0, -ahead);
  const timed = (p: Point, pace: number) => {
    const going = Math.min(pace, Math.max(0, ahead));
    const turn = Math.round((back / CARRIER_ACCEL + back ** 2 / (2 * CARRIER_ACCEL) / pace) * HZ);
    const head = going ** 2 / (2 * CARRIER_ACCEL);
    return (
      f.start +
      turn +
      runTicks(dist(f.from, p) + head, pace, CARRIER_ACCEL) -
      Math.round((going / CARRIER_ACCEL) * HZ)
    );
  };
  const natural = (p: Point) => timed(p, pace);
  const reach = (p: Point) =>
    Math.max(
      f.start,
      ...f.tacklers.map(
        (at, i) => f.start + Math.round((dist(at, p) / (f.paces?.[i] ?? TACKLER_PACE)) * HZ),
      ),
    );
  if (how !== 'tackle') {
    // Nobody stops him: he gets there at his pace, or later as the record has it. Untimed, he
    // is planned a little under his top speed, so a man he slips on the way costs him nothing.
    const cross =
      f.record === null ? timed(f.end, pace * FREE_SLACK) : Math.max(natural(f.end), f.record);
    const spare = how === 'out' && f.record === null ? OUT_SPARE : 0;
    return ended(how, f.from, f.end, f.end, cross, cross, spare);
  }
  const first = Math.max(natural(f.end), reach(f.end));
  const record = f.record ?? first + 40;
  const spare = Math.max(0, record - first);
  const drive = Math.min(spare, DRIVE);
  // Met short of the spot (from the side he is driven), and driven onto it.
  const driven = drive > 10 ? Math.min(1.5, Math.max(0.3, f.pushed ? 1 : len)) : 0;
  const contact = add(f.end, scale(toward, -driven));
  const meet = Math.max(natural(contact), reach(contact), record - drive);
  const downTick = Math.max(meet + Math.min(drive, 8), record);
  return { ...ended(how, f.from, contact, f.end, meet, downTick), toward };
};

/**
 * A carry's end from its times: met (or crossing the line) at `meet`, down at `downTick`,
 * having come from `from`. Where he runs on to past the sideline or the goal line, and the
 * whistle after, `spare` ticks later still.
 */
export const ended = (
  how: How,
  from: Point,
  contact: Point,
  end: Point,
  meet: number,
  downTick: number,
  spare = 0,
): Finish => {
  const way = sub(end, from);
  const len = Math.hypot(way[0], way[1]);
  const along = len > 0.01 ? scale(way, 1 / len) : ([1, 0] as Point);
  const side: Point = [0, end[1] < 0 ? -1 : 1];
  const beyond =
    how === 'out'
      ? add(end, add(scale(along, 0.4), scale(side, 2.5)))
      : how === 'score'
        ? add(end, scale(along, 4))
        : end;
  const whistle = downTick + (how === 'score' ? SCORE_TO_WHISTLE : DOWN_TO_WHISTLE) + spare;
  return { contact, end, meet, downTick, whistle, toward: along, how, beyond };
};

/** The carrier from the start of the carry: to the contact, held up, down, up again. */
export const carrierMind =
  (f: Finish, face: Point) =>
  (t: number, me: Body): Intent | null => {
    if (f.how !== 'tackle' && t >= f.meet) {
      if (f.how === 'out') return t < f.whistle + 30 ? { to: f.beyond, pace: 4 } : null;
      const party = f.meet + CELEBRATE_AFTER;
      if (t < party) return { to: f.beyond, pace: 5, carry: true };
      return t < f.whistle + 110 ? { act: { state: 'celebrate', since: party } } : null;
    }
    if (t >= f.downTick + 36 && t < f.whistle + 20)
      return { act: { state: 'down', since: f.downTick + 36 } };
    if (t >= f.whistle + 20 && t < f.whistle + 76)
      return { act: { state: 'getUp', since: f.whistle + 20 } };
    if (t >= f.whistle + 76) return null;
    if (t >= f.downTick) return { act: { state: 'tackled', since: f.downTick }, to: me.at };
    if (t >= f.meet)
      return {
        to: f.end,
        by: f.downTick,
        act: { state: 'heldUp', since: f.meet },
        face,
        accel: HIT,
      };
    // Coming too fast to pull up there (a catch met where it is made), the hit stops him.
    const speed = Math.hypot(me.v[0], me.v[1]);
    const stops =
      f.how === 'tackle' && speed ** 2 / (2 * CARRIER_ACCEL) > dist(me.at, f.contact) + 0.5;
    // Out of bounds or in: he runs through the line, not up to it.
    return {
      to: f.contact,
      by: f.meet,
      carry: true,
      through: f.how !== 'tackle',
      accel: stops ? HIT : undefined,
    };
  };

/** A tackler from when he goes for the carrier: at him to meet him, the hit, the pile. */
export const tacklerMind =
  (f: Finish, top: number) =>
  (t: number, me: Body, ball: Point): Intent | null => {
    if (f.how === 'out') {
      // He forces him out: alongside him, inside, as he crosses.
      const inside: Point = add(f.end, [0, f.end[1] < 0 ? 0.9 : -0.9]);
      if (t >= f.whistle) return null;
      if (t >= f.meet - 6 && t < f.meet + 14)
        return { act: { state: 'drive', since: f.meet - 6 }, to: inside, face: ball };
      if (t >= f.meet) return { to: me.at, face: ball };
      const late = (dist(me.at, inside) / top) * HZ > f.meet - t - 6;
      return late ? { to: inside, face: ball } : { to: inside, by: f.meet, face: ball };
    }
    if (f.how === 'score') return pursuerMind(f, top)(t, me, ball);
    const front = add(ball, scale(f.toward, 0.8));
    // Late to him: he gets there, rather than tackle the air.
    const behind = t >= f.downTick && dist(me.at, ball) > LATE_NEAR;
    if (t >= f.whistle) {
      if (t < f.whistle + 40 && !behind) return { act: { state: 'down', since: f.downTick + 30 } };
      return behind && t < f.whistle + 40 ? { to: front, face: ball } : null;
    }
    if (behind) return { to: front, face: dist(me.at, front) > LOOK_NEAR ? undefined : ball };
    // On him, the hit stops him as hard as it stops the carrier: no running on through.
    if (t >= f.downTick)
      return {
        act: { state: 'tackle', since: f.downTick - 8 },
        to: add(ball, scale(f.toward, 0.6)),
        accel: HIT,
      };
    if (t >= f.meet - 4 && dist(me.at, ball) < ANCHOR_NEAR)
      return { act: { state: 'anchor', since: f.meet }, to: front, face: ball, accel: HIT };
    if (t >= f.meet - 4) return { to: front, face: ball };
    const spot = add(f.contact, scale(f.toward, 0.8));
    // Behind: flat out. Else timed to meet him. Far off, he looks where he runs.
    const late = (dist(me.at, spot) / top) * HZ > f.meet - t - 6;
    const face = dist(me.at, spot) > LOOK_NEAR ? undefined : ball;
    return late ? { to: spot, face } : { to: spot, by: f.meet, face };
  };

/** One of the carrier's foes not in the tackle: to the ball, off him till contact, then on. */
export const pursuerMind =
  (f: Finish, pace: number) =>
  (t: number, me: Body, ball: Point): Intent | null => {
    if (t >= f.whistle) return null;
    // Too late: he pulls up.
    if (f.how !== 'tackle' && t >= f.meet) return { to: me.at, face: ball };
    const off = sub(me.at, ball);
    const d = Math.hypot(off[0], off[1]) || 1;
    if (f.how !== 'tackle') return { to: ball, pace, face: ball };
    if (t >= f.meet && d < 6)
      return {
        to: add(ball, scale(off, 1 / d)),
        act: d < 1.3 ? { state: 'drive', since: f.meet } : null,
        face: ball,
      };
    return { to: add(ball, scale(off, 3 / d)), pace, face: ball };
  };

/** How near the ball a man trailing it comes, yards. */
export const TRAIL_NEAR = 4;

/** A man going after the ball at `pace` to `TRAIL_NEAR` of it, then watching it. */
export const trail = (me: Point, ball: Point, pace: number): Intent => {
  const off = sub(me, ball);
  const d = Math.hypot(off[0], off[1]);
  if (d <= TRAIL_NEAR) return { to: me, face: ball };
  return { to: add(ball, scale(off, TRAIL_NEAR / d)), pace, face: ball };
};

/**
 * One of the carrier's own side: out ahead of him while he runs; after a score, to him. Too
 * far off to help, or once he is met, he stands and watches, or with a `trailing` pace goes
 * after the ball to the whistle.
 */
export const teammateMind =
  (f: Finish, trailing?: number) =>
  (t: number, me: Body, ball: Point): Intent | null => {
    if (f.how === 'score' && t >= f.meet + 20 && t < f.whistle + 110) {
      if (dist(me.at, ball) > 15) return { to: me.at, face: ball };
      if (dist(me.at, ball) < 1.6)
        return { act: { state: 'celebrate', since: f.meet + 20 }, face: ball };
      return { to: ball, pace: 6, face: ball };
    }
    if (t >= f.whistle) return null;
    const ahead = add(ball, scale(f.toward, 3));
    const running = t < f.meet && dist(me.at, ball) < 12;
    if (running) return { to: lerp(me.at, ahead, 0.5), pace: 5, face: ball };
    return trailing !== undefined ? trail(me.at, ball, trailing) : { to: me.at, face: ball };
  };

/** The beat that ends a carry, and how. */
export const endingOf = (down: Down): { readonly beat: Beat; readonly how: How } | null => {
  const beat = down.beats.find((b) => ['tackle', 'outOfBounds', 'touchdown'].includes(b.kind));
  if (!beat) return null;
  return {
    beat,
    how: beat.kind === 'tackle' ? 'tackle' : beat.kind === 'outOfBounds' ? 'out' : 'score',
  };
};

/**
 * Where a carry ends, `x` yards downfield: down within its lane (as near across as `prefer`
 * as the lane allows), on the sideline on its side (the nearer for one with no side), or
 * over the goal line.
 */
export const endAt = (
  how: How,
  x: number,
  lane: string | null | undefined,
  hash: number,
  prefer: number,
): Point => {
  if (how === 'out') {
    const side = lane === 'left' ? -1 : lane === 'right' ? 1 : prefer + hash < 0 ? -1 : 1;
    return [x, sideline(hash, side)];
  }
  return [x, clamp(prefer, laneRange(lane, hash))];
};

/** The moment the ball is dead, for the strip's events. */
export const endEvent = (f: Finish): StripEvent[] =>
  f.how === 'tackle'
    ? []
    : [
        {
          tick: f.meet,
          kind: f.how === 'out' ? 'outOfBounds' : 'touchdown',
          text: f.how === 'out' ? 'out of bounds' : 'touchdown',
        },
      ];

/** Ticks the judge on the sideline stops the clock for. */
const STOP_CLOCK = 72;

/** The signal at the end: the referee's arms up for a touchdown; out of bounds, the judge
 * on that sideline stops the clock. */
export const endSignal = (f: Finish): Signal | undefined =>
  f.how === 'score'
    ? { state: 'touchdown', from: f.whistle, to: f.whistle + 90 }
    : f.how === 'out'
      ? {
          state: 'timeOut',
          from: f.whistle,
          to: f.whistle + STOP_CLOCK,
          by: f.end[1] < 0 ? 'LJ' : 'DJ',
        }
      : undefined;

/**
 * A safety: the last carry is the offense's and dies in its own end zone (`yardline` from its
 * goal line), tackled or out of bounds. The referee's signal for it.
 */
export const safetySignal = (f: Finish, offense: boolean, yardline: number): Signal | undefined =>
  offense && f.how !== 'score' && f.end[0] <= -yardline
    ? { state: 'safety', from: f.whistle, to: f.whistle + 90 }
    : undefined;
