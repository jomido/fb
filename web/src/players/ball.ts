/**
 * THE BALL IN FLIGHT (and the penalty flag), its own object: a ground
 * position and a height, pure functions of the launch and the tick.
 *
 * - Path: the ground point moves in a straight line at the kind's speed;
 *   the height runs from release to arrival height plus a parabola with the
 *   kind's apex (a loose ball bounces: hops, each half as high).
 * - Pure overhead, so height never moves the ball on screen. It shows two
 *   ways: the cast shadow, offset ceil(height / 8) px down-right with no
 *   cap (the named exception in pixel-art.md 12: the cap is for things on
 *   the ground, and an arc needs the room), and a larger drawing above
 *   BIG_ABOVE yards (a drawing, never a scale).
 * - Drawn like a player: shapes to an unlit mask facing E and NE, turned to
 *   the direction of travel, then lit (body.ts, light.ts). A spiral lies
 *   along its path; a kick tumbles end over end (long, shorter, end-on).
 */

import { type Facing, orient, rasterise } from './body';
import type { Shape } from './body';
import { officialKit } from './kit';
import { type Lit, type Toned, paintTones, toneMask } from './light';

export type Spin = 'spiral' | 'tumble' | 'flutter';

export type FlightKind =
  | 'bullet'
  | 'touch'
  | 'lob'
  | 'snap'
  | 'longSnap'
  | 'pitch'
  | 'punt'
  | 'fieldGoal'
  | 'shortKick'
  | 'carom'
  | 'bounce'
  | 'kickoff'
  | 'skyKick'
  | 'onside'
  | 'blocked'
  | 'loose'
  | 'flag';

type Flight = {
  readonly title: string;
  /** Peak above the straight line from release to arrival, yards. */
  readonly apex: number;
  /** Over the ground, yards per second. */
  readonly speed: number;
  readonly spin: Spin;
  /** Heights at release and arrival, yards. */
  readonly from: number;
  readonly to: number;
  /** Bounces (a loose ball): the path is this many hops, each half as high. */
  readonly hops?: number;
};

export const FLIGHTS: Readonly<Record<FlightKind, Flight>> = {
  bullet: { title: 'bullet pass', apex: 1.2, speed: 24, spin: 'spiral', from: 2, to: 1.5 },
  touch: { title: 'touch pass', apex: 4, speed: 19, spin: 'spiral', from: 2, to: 1.5 },
  lob: { title: 'deep lob', apex: 11, speed: 16, spin: 'spiral', from: 2, to: 1.5 },
  snap: { title: 'shotgun snap', apex: 0.5, speed: 14, spin: 'spiral', from: 0.3, to: 1.3 },
  longSnap: { title: 'long snap', apex: 0.6, speed: 20, spin: 'spiral', from: 0.3, to: 1.3 },
  pitch: { title: 'pitch', apex: 1, speed: 9, spin: 'tumble', from: 1.2, to: 1.2 },
  punt: { title: 'punt', apex: 16, speed: 13, spin: 'spiral', from: 0.8, to: 1.5 },
  fieldGoal: { title: 'field goal', apex: 9, speed: 19, spin: 'tumble', from: 0, to: 3.5 },
  shortKick: { title: 'kick falling short', apex: 11, speed: 19, spin: 'tumble', from: 0, to: 0 },
  carom: {
    title: 'kick coming down past or off the posts',
    apex: 0.6,
    speed: 7,
    spin: 'tumble',
    from: 3.5,
    to: 0,
    hops: 3,
  },
  bounce: {
    title: 'punt bouncing on',
    apex: 1.2,
    speed: 7,
    spin: 'tumble',
    from: 1.5,
    to: 0,
    hops: 3,
  },
  kickoff: { title: 'kickoff', apex: 20, speed: 18, spin: 'tumble', from: 0, to: 1.5 },
  // Kicked high and short of the goal line, to come down with the coverage near.
  skyKick: { title: 'sky kick', apex: 26, speed: 15, spin: 'tumble', from: 0, to: 1.5 },
  // Driven into the turf off the tee: a big hop, then rolling (complete.py ONSIDE_SPEED).
  onside: { title: 'onside kick', apex: 4, speed: 11, spin: 'tumble', from: 0, to: 0, hops: 3 },
  // Low off the foot into a rusher's hands (complete.py BLOCKED_SPEED).
  blocked: { title: 'kick blocked', apex: 0.4, speed: 19, spin: 'tumble', from: 0.3, to: 2.2 },
  loose: { title: 'loose ball', apex: 0.8, speed: 6, spin: 'tumble', from: 0.5, to: 0, hops: 3 },
  flag: { title: 'penalty flag', apex: 2, speed: 10, spin: 'flutter', from: 2, to: 0 },
};

/** Above this height (yards) the ball is drawn large. */
export const BIG_ABOVE = 3;
/** Ticks per frame of a tumble or flutter. */
export const SPIN_TICKS = 4;

export type Point2 = readonly [x: number, y: number];

/** How long a flight takes, in 60 Hz ticks: at least one. `speed` (yd/s) is the kind's unless given. */
export const flightTicks = (
  kind: FlightKind,
  from: Point2,
  to: Point2,
  yard: number,
  speed: number = FLIGHTS[kind].speed,
): number =>
  Math.max(1, Math.round((Math.hypot(to[0] - from[0], to[1] - from[1]) / yard / speed) * 60));

/** Where the ball is `tick` ticks into a flight: ground point and height, in px at `yard` px per yard. */
export const flightAt = (
  kind: FlightKind,
  from: Point2,
  to: Point2,
  yard: number,
  tick: number,
  speed: number = FLIGHTS[kind].speed,
): { x: number; y: number; height: number; done: boolean } => {
  const f = FLIGHTS[kind];
  const total = flightTicks(kind, from, to, yard, speed);
  const s = Math.min(1, Math.max(0, tick / total));
  const hops = f.hops ?? 1;
  const k = Math.min(hops - 1, Math.floor(s * hops));
  const local = s * hops - k;
  const arc = 4 * f.apex * 0.5 ** k * local * (1 - local);
  const height = (f.from + (f.to - f.from) * s + arc) * yard;
  return {
    x: from[0] + (to[0] - from[0]) * s,
    y: from[1] + (to[1] - from[1]) * s,
    height,
    done: tick >= total,
  };
};

/** The shadow's offset for a height in px: ceil(h / 8), uncapped for the ball. */
export const ballShadow = (height: number): number => Math.ceil(Math.max(0, height) / 8);

/** Frames of each spin: a tumble shows the ball long, shorter, end-on, shorter. */
export const spinFrames = (spin: Spin): number => (spin === 'spiral' ? 1 : 4);

export type BallKey = {
  readonly object: 'ball' | 'flag';
  readonly spin: Spin;
  /** Direction of travel (or of the ball's long axis at rest). */
  readonly facing: Facing;
  readonly frame: number;
  readonly big: boolean;
  /** Shadow offset, px (`ballShadow`). */
  readonly shadow: number;
};

const ballShapes = (key: BallKey): Shape[] => {
  if (key.object === 'flag') {
    // A square of cloth, turning over as it flutters.
    const [rf, rs] = key.frame % 2 === 0 ? [1.5, 1.5] : [1.1, 1.6];
    return [{ kind: 'blob', m: 'flag', z: 1, at: [0, 0], rf, rs, power: 4 }];
  }
  const lengths = key.spin === 'spiral' ? [1] : [1, 0.75, 0.6, 0.75];
  const along = lengths[key.frame % lengths.length]!;
  const [rf, rs] = key.big ? [2.7, 1.8] : [2.1, 1.3];
  const shapes: Shape[] = [
    { kind: 'blob', m: 'ball', z: 1, at: [0, 0], rf: Math.max(rs, rf * along), rs },
  ];
  if (key.big && along === 1)
    shapes.push({ kind: 'limb', m: 'lace', z: 1, a: [-0.9, 0], b: [0.9, 0], r: 0.5 });
  return shapes;
};

export const ballTones = (key: BallKey): Toned => {
  const shapes = ballShapes(key);
  const [e, ne] = [rasterise(shapes, false), rasterise(shapes, true)];
  return toneMask(orient(e, ne, key.facing), key.shadow);
};

/** The ball's and flag's colours are the same in every kit. */
const KIT = officialKit(false, 0);

export const ballSprite = (key: BallKey): Lit => paintTones(ballTones(key), KIT);
