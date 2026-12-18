/**
 * THE END OF A CARRY: a man with the ball brought down at the record's spot by the men it
 * names, whatever came before (a run, a catch, a pick, a scramble, a sack).
 *
 * Timed backward from the spot and the record's whistle: he goes at his natural pace from
 * where he starts; he is met short of the spot no sooner than he and the tacklers can get
 * there, held up and driven onto it, and goes down when the record says the down ended. Any
 * time left over after the longest drive he spends getting there (weaving, slowed). The
 * tacklers go at him so as to meet him then, at full speed when they are behind; the rest of
 * his foes keep off him till contact, then join the pile.
 */

import { add, dist, scale, sub } from './geometry';
import type { Body, Intent } from './sim';
import { HZ, type Point } from './strip';

/** A carrier's pace with the ball when nobody is on him, yards per second. */
export const RUN_PACE = 6.5;
/** How fast a carrier gets up to speed, yards per second per second. */
export const CARRIER_ACCEL = 6;
/** The longest he is held up and driven before he goes down, ticks. */
export const DRIVE = 130;
/** A tackler's pace to the ball when the plan times him, yards per second. */
export const TACKLER_PACE = 6;
/** Ticks from his going down to the whistle. */
export const DOWN_TO_WHISTLE = 18;
/** How near a tackler sets himself before he takes the carrier on, yards. */
const ANCHOR_NEAR = 1.6;

/** Ticks to cover `d` yards from a standstill, speeding up at `accel` to `top`. */
export const runTicks = (d: number, top: number, accel: number): number => {
  const ramp = (top * top) / (2 * accel);
  const s = d <= ramp ? Math.sqrt((2 * d) / accel) : top / accel + (d - ramp) / top;
  return Math.round(s * HZ);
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
};

export type FinishInput = {
  /** Where he starts this carry, and when. */
  readonly from: Point;
  readonly start: number;
  readonly end: Point;
  /** Where each tackler is about when the carry starts. */
  readonly tacklers: readonly Point[];
  /** The tick he goes down by the record (its whistle less `DOWN_TO_WHISTLE`), if timed. */
  readonly record: number | null;
  /** The way he is driven, if not the way he goes (a sacker drives the passer back). */
  readonly pushed?: Point;
};

/** When and where the carry ends. */
export const finish = (f: FinishInput): Finish => {
  const way = sub(f.end, f.from);
  const len = Math.hypot(way[0], way[1]);
  const along = len > 0.01 ? scale(way, 1 / len) : ([1, 0] as Point);
  const toward = f.pushed ?? along;
  const natural = (p: Point) => f.start + runTicks(dist(f.from, p), RUN_PACE, CARRIER_ACCEL);
  const reach = (p: Point) =>
    Math.max(
      f.start,
      ...f.tacklers.map((at) => f.start + Math.round((dist(at, p) / TACKLER_PACE) * HZ)),
    );
  const first = Math.max(natural(f.end), reach(f.end));
  const record = f.record ?? first + 40;
  const spare = Math.max(0, record - first);
  const drive = Math.min(spare, DRIVE);
  // Met short of the spot (from the side he is driven), and driven onto it.
  const driven = drive > 10 ? Math.min(1.5, Math.max(0.3, f.pushed ? 1 : len)) : 0;
  const contact = add(f.end, scale(toward, -driven));
  const meet = Math.max(natural(contact), reach(contact), record - drive);
  const downTick = Math.max(meet + Math.min(drive, 8), record);
  return { contact, end: f.end, meet, downTick, whistle: downTick + DOWN_TO_WHISTLE, toward };
};

/** The carrier from the start of the carry: to the contact, held up, down, up again. */
export const carrierMind =
  (f: Finish, face: Point) =>
  (t: number, me: Body): Intent | null => {
    if (t >= f.downTick + 36 && t < f.whistle + 20)
      return { act: { state: 'down', since: f.downTick + 36 } };
    if (t >= f.whistle + 20 && t < f.whistle + 76)
      return { act: { state: 'getUp', since: f.whistle + 20 } };
    if (t >= f.whistle + 76) return null;
    if (t >= f.downTick) return { act: { state: 'tackled', since: f.downTick }, to: me.at };
    if (t >= f.meet)
      return { to: f.end, by: f.downTick, act: { state: 'heldUp', since: f.meet }, face };
    return { to: f.contact, by: f.meet, carry: true };
  };

/** A tackler from when he goes for the carrier: at him to meet him, the hit, the pile. */
export const tacklerMind =
  (f: Finish, top: number) =>
  (t: number, me: Body, ball: Point): Intent | null => {
    const front = add(ball, scale(f.toward, 0.8));
    if (t >= f.whistle) {
      if (t < f.whistle + 40) return { act: { state: 'down', since: f.downTick + 30 } };
      return null;
    }
    if (t >= f.downTick)
      return {
        act: { state: 'tackle', since: f.downTick - 8 },
        to: add(ball, scale(f.toward, 0.6)),
      };
    if (t >= f.meet - 4 && dist(me.at, ball) < ANCHOR_NEAR)
      return { act: { state: 'anchor', since: f.meet }, to: front, face: ball };
    if (t >= f.meet - 4) return { to: front, face: ball };
    const spot = add(f.contact, scale(f.toward, 0.8));
    // Behind: flat out. Else timed to meet him.
    const late = (dist(me.at, spot) / top) * HZ > f.meet - t - 6;
    return late ? { to: spot, face: ball } : { to: spot, by: f.meet, face: ball };
  };

/** One of the carrier's foes not in the tackle: to the ball, off him till contact, then on. */
export const pursuerMind =
  (f: Finish, pace: number) =>
  (t: number, me: Body, ball: Point): Intent | null => {
    if (t >= f.whistle) return null;
    const off = sub(me.at, ball);
    const d = Math.hypot(off[0], off[1]) || 1;
    if (t >= f.meet && d < 6)
      return {
        to: add(ball, scale(off, 1 / d)),
        act: d < 1.3 ? { state: 'drive', since: f.meet } : null,
        face: ball,
      };
    return { to: add(ball, scale(off, 3 / d)), pace, face: ball };
  };
