/**
 * THE CHOREOGRAPHER: a complete PlayCall (call.ts) to an ActionStrip
 * (strip.ts). Pure and deterministic: the same call always makes the same
 * strip.
 *
 * Every actor gets a plan in two layers:
 *   - legs move it: arrive at a point exactly at a tick (constant speed), or
 *     follow a moving target (another actor, the ball) at a speed, stopping
 *     short of it;
 *   - acts animate it: an explicit state over a span of ticks, timed so the
 *     drawing and the beat agree (the ball leaves the throwing hand on the
 *     frame the pose lets go of it: `ballMoment`).
 * Without an act, the state comes from the motion, as in the playground:
 * idle, walk, or the gait for facing against travel (run, carry,
 * backpedal, shuffle), and a sharp turn at speed is a cut (motion.ts).
 *
 * The beats are the outcome, so plans are pinned to them: the carrier runs
 * through `via` and is at the tackle spot on the tackle's tick; the target
 * is at the catch point when the ball arrives; the tackler's hit frame
 * lands on that tick. Everyone else does their assignment until the ball
 * changes hands, then pursues (or escorts) whoever has it; on a run or a
 * catch, the open field (open.ts) then draws again everyone not pinned to
 * the outcome, all together: blocks taken and held, defenders after him.
 *
 * Simulated per 60 Hz tick in dependency order: players (a cover man after
 * his receiver, pursuers after the carrier), then the ball (from who holds
 * it and the flights), then the officials (who follow the ball).
 */

import type { Facing } from '../players/body';
import { FLIGHTS, type FlightKind, flightAt, flightTicks } from '../players/ball';
import {
  type Heading,
  facingOf,
  frameAt,
  gaitFor,
  sharpTurn,
  stepHeading,
  strideFrame,
  strideOf,
  turnBy,
} from '../players/motion';
import {
  OFFICIAL_BUILD,
  OFFICIAL_STATES,
  type Official,
  type OfficialStateName,
} from '../players/officials';
import { BUILDS, type BuildName, HOLD_PLACE, STATES, type StateName } from '../players/poses';
import type { Hand } from '../players/sprite';
import {
  type Alignment,
  type Beat,
  type Burst,
  type Fake,
  type PlayCall,
  type Point,
  beatOf,
  problems,
} from './call';
import { type Bout, type Nudge, wrestle } from './line';
import {
  type ActionStrip,
  type BallPose,
  FAILURE_LABEL,
  type FailureSpan,
  type FeatSpan,
  type FlagThrow,
  HZ,
  type OfficialActor,
  type PlayerActor,
  type Pose,
  type StripEvent,
  type Track,
} from './strip';
import { type ChainKit, chainOn } from './chain';
import { type OpenKit, type OpenMemo, openField, opening } from './open';
import { separate } from './crowd';
import { KICK_SPOT, KICKER_BACK, PUNTER_AT, PUNT_SPOT, TEE } from './formations';
import { featLabel } from './feats';

/** Art px per yard, for stride timing. */
const PX = 16;
/** Ticks the players are set before the snap. */
export const SET = 45;
/** Ticks drawn after the whistle. */
export const AFTER = 150;
/** Between two engaged players' centres, yards: pads meet, arms overlap. */
const GAP = 1.4;
/** A blocked tackler is let go this long before the tackle at least, ticks (complete.py). */
const TACKLE_LEAD = 30;
/** ...and in time to get there at this share of his top speed (complete.py TACKLE_PACE). */
const TACKLE_PACE = 0.9;
/** Half the field's width, yards. */
const HALF_WIDTH = 160 / 6;
/** A zone defender leans toward the receiver nearest his spot, but strays no further than this. */
const ZONE_LEASH = 5;
/**
 * A zone this deep (yards) is a deep zone: its man comes up no more than DEEP_GIVE toward a
 * receiver; an underneath zone's man goes no deeper than UNDER_MAX after one.
 */
const DEEP_ZONE = 12;
/** On a fake a zone linebacker steps this far downhill, till this many ticks after it. */
const BITE_STEP = 1.2;
const BITE = 10;
/** A rusher let by on a screen gets this near the passer as the ball goes, yards. */
const SCREENED_NEAR = 2.5;
/**
 * A scramble sooner than this (seconds) after he has the snap (gathered, if he bobbled it),
 * with no throw, is a designed QB run.
 */
export const DESIGNED_RUN = 1;

/** A designed QB run: a quick scramble with no throw (completion's `running` agrees). */
export const designedRun = (beats: readonly Beat[]): boolean => {
  const scramble = beats.find((b) => b.kind === 'scramble');
  const bobble = beats.find((b) => b.kind === 'bobble');
  const has = bobble?.kind === 'bobble' ? bobble.gathered : 0;
  return (
    scramble !== undefined &&
    scramble.t < has + DESIGNED_RUN &&
    !beats.some((b) => b.kind === 'throw')
  );
};
/** A counter's first step, away from the hole, takes this many ticks. */
const JAB = 15;
const DEEP_GIVE = 2;
const UNDER_MAX = 10.5;
/** An underneath zone man held at UNDER_MAX stands this far beside a receiver going past, yards. */
const UNDER_SIDE = 1.5;
/** A spare zone defender on a receiver already marked keeps this far off him, yards. */
const BRACKET = 3;
/** A zone defender who makes the tackle strays less: his tackle was timed from the spot. */
const TACKLER_LEASH = 2;
/**
 * A zone defender held at his leash, or with no receiver to lean toward, keeps his feet
 * moving: a read step side to side, this far either way (yards), once every `SHUFFLE_TICKS`.
 */
const SHUFFLE = 0.35;
const SHUFFLE_TICKS = 120;
const shuffle = (p: Point, t: number): Point => [
  p[0],
  p[1] + SHUFFLE * Math.sin((2 * Math.PI * t) / SHUFFLE_TICKS),
];

/** Top speeds by position, yards per second. */
const SPEED: Readonly<Record<string, number>> = {
  T: 5.5, G: 5.5, C: 5.5, DT: 6, DE: 6.5, NT: 6,
  QB: 7, TE: 7.5, FB: 7, LB: 7.5,
  RB: 8.5, WR: 8.5, CB: 8.5, S: 8,
}; // prettier-ignore
/** A position's top speed, yd/s: a man's own, when his call has none. */
export const speedOf = (pos: string): number => SPEED[pos] ?? 7;

// ---- vectors ----------------------------------------------------------------

const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1]];
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const scale = (a: Point, k: number): Point => [a[0] * k, a[1] * k];
const dist = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lerp = (a: Point, b: Point, s: number): Point => [
  a[0] + (b[0] - a[0]) * s,
  a[1] + (b[1] - a[1]) * s,
];
const unit = (v: Point): Point => {
  const n = Math.hypot(v[0], v[1]);
  return n === 0 ? [1, 0] : [v[0] / n, v[1] / n];
};
const sign = (v: number): 1 | -1 => (v < 0 ? -1 : 1);

// ---- the drawings' timing -----------------------------------------------------

const framesOf = (state: StateName, build: BuildName) => STATES[state].frames(BUILDS[build]);

/** How long a state's frames run, in ticks. */
export const durationOf = (state: StateName, build: BuildName): number =>
  framesOf(state, build).reduce((a, f) => a + f.ticks, 0);

/**
 * Ticks into a state when the ball first shows in the hands (`appears`), or
 * when it first goes after showing (the release).
 */
export const ballMoment = (state: StateName, build: BuildName, appears: boolean): number => {
  let t = 0;
  let seen = false;
  for (const f of framesOf(state, build)) {
    const has = f.figure.ball !== undefined;
    if (appears && has) return t;
    if (!appears && seen && !has) return t;
    seen ||= has;
    t += f.ticks;
  }
  throw new Error(`${state} never ${appears ? 'takes' : 'lets go of'} the ball`);
};

/** The index of a state's frame running `tick` ticks into it. */
const frameOf = (state: StateName, build: BuildName, tick: number): number =>
  frameAt(
    framesOf(state, build).map((f) => f.ticks),
    tick,
    false,
  );

/**
 * The tackle's acts: he hits at `hit` (the end of the wrap's first frame); held up, he keeps
 * hold (its second frame) until the carrier goes down at `down`, then drives through (its last).
 */
const tackleActs = (build: BuildName, hit: number, down: number): Act[] => {
  const frames = framesOf('tackle', build);
  const c = frames[0]!.ticks;
  const wrapped = hit + frames[1]!.ticks;
  const last = frames.length - 1;
  const drive = Math.max(wrapped, down + frames[1]!.ticks);
  return [
    { from: hit - c, to: wrapped, state: 'tackle', since: hit - c },
    ...(drive > wrapped
      ? [{ from: wrapped, to: drive, state: 'tackle', frame: last - 1 } satisfies Act]
      : []),
    { from: drive, to: drive + frames[last]!.ticks, state: 'tackle', frame: last },
  ];
};

/**
 * Where the record's tackler number `k` (0 the first) meets the carrier at `at`: the first
 * from in front and his own side, the rest from beside him.
 */
const hitPoint = (k: number, aligned: Point, at: Point): Point => {
  const angle: Point =
    k === 0 ? [0.8, 0.6 * sign(aligned[1] - at[1])] : [0.4, -0.9 * sign(aligned[1] - at[1])];
  return add(at, scale(unit(angle), k === 0 ? 0.7 : 0.9));
};

/** Ticks after the hit before the rest go to a man held up (they see it). */
const GATHER_REACT = 8;
/** At most this many more defenders get to him in time and wrap him up too... */
const GATHER_WRAP = 2;
/** ...and this many more, too late for that, dive onto the pile before the whistle... */
const PILE_ON = 2;
/** ...from this far off the spot, yards, the dive taking this many ticks to land. */
const PILE_LAUNCH = 2;
const PILE_DIVE = 16;
/** ...and this many of each side, the nearest, come round it. */
const GATHER_RING = 4;
/** They stand this far off the pile, yards, a ring a step further out for every third man. */
const RING_NEAR = 2;
const RING_STEP = 0.6;
/** Two men round a pile stand this far apart at least, yards (as an arc at their distance). */
const SPREAD = 1.2;
/** He wraps on this far from the carrier, from his own side, yards. */
const WRAP_ON = 0.9;
/** A defender being blocked this near him as he is met may shed it to wrap him up, yards. */
const SHED_NEAR = 3;
const BLOCKED: ReadonlySet<string> = new Set(['block', 'drive', 'anchor']);
/** Whether a man posed `p` sheds his block to wrap up a carrier met at `spot`. */
const sheds = (p: Pose<string>, spot: Point): boolean =>
  BLOCKED.has(p.state) && Math.hypot(p.x - spot[0], p.y - spot[1]) < SHED_NEAR;
/** Poses of a man not free to go to it: blocking or being blocked, or on the ground. */
const NOT_FREE: ReadonlySet<string> = new Set([
  'block',
  'passSet',
  'drive',
  'anchor',
  'rushMove',
  'shed',
  'heldUp',
  'offBalance',
  'grab',
  'tackle',
  'tackled',
  'slip',
  'down',
  'diveTackle',
  'getUp',
  'diveBat',
  'diveCatch',
  'diveOver',
  'downBall',
]);

/**
 * One man a hold-up draws in: where he starts (`from`, at the tick he goes), whether he
 * wraps the carrier, where he gets to and when.
 */
type Goer = {
  readonly wrap: boolean;
  readonly from: Point;
  readonly at: Point;
  readonly arrive: number;
  /** Late for the wrap, he piles on: he dives from here at `arrive` onto `at`. */
  readonly pile?: Point;
  /** Where he was each tick up to going, as first drawn. */
  readonly path: readonly Point[];
};
type Gather = ReadonlyMap<string, Goer>;

/**
 * Who goes to a carrier held up, read from the down as first drawn: the free men near
 * enough, nearest first. A few defenders who can get there before he goes down wrap him up
 * too and go down in the pile; the nearest of each side who can get there before the
 * whistle come round it, clear of the tacklers and of men still busy nearby; a few who are
 * too late to wrap him but get there before the whistle dive onto the pile. A defender
 * blocked right beside him as he is met may shed it to wrap him up, never to stand round.
 */
const gathering = (call: PlayCall, strip: ActionStrip): Gather => {
  const out = new Map<string, Goer>();
  const end = call.beats.find((b) => b.kind === 'tackle');
  if (end?.kind !== 'tackle' || end.contact == null || call.chain?.length) return out;
  const go = tickOf(end.contact) + GATHER_REACT;
  const down = tickOf(end.t);
  const spot = end.down ?? end.at;
  const carrier = strip.ball[tickOf(end.contact)]?.holder;
  const players = [...call.offense.players, ...call.defense.players];
  const carrierTeam = strip.tracks.find((t) => t.actor.id === carrier)?.actor;
  if (!carrier || carrierTeam?.kind !== 'player') return out;
  const near = strip.tracks
    .flatMap((t) => {
      const id = t.actor.id;
      const p = t.poses[go];
      if (t.actor.kind !== 'player' || id === carrier || end.by.includes(id)) return [];
      const mine = t.actor.team === carrierTeam.team;
      if (!p) return [];
      const shed = !mine && sheds(p, spot);
      if (NOT_FREE.has(p.state) && !shed) return [];
      const a = players.find((x) => x.slot === id)!;
      const from: Point = [p.x, p.y];
      const off = sub(from, spot);
      const d = Math.hypot(off[0], off[1]);
      const way: Point = d > 0.1 ? scale(off, 1 / d) : [1, 0];
      const path = t.poses.slice(0, go + 1).map((q): Point => [q.x, q.y]);
      return [{ id, mine, shed, from, d, way, path, top: a.speed ?? speedOf(a.pos) }];
    })
    .sort((x, y) => x.d - y.d);
  // Round him, each from his own side but never where another is: angles kept apart.
  const taken: { a: number; r: number }[] = [];
  // The record's tacklers, where they hit him.
  end.by.forEach((by, k) => {
    const aligned = players.find((x) => x.slot === by)?.at;
    if (!aligned) return;
    const p = hitPoint(k, aligned, k === 0 ? end.at : spot);
    taken.push({ a: Math.atan2(p[1] - spot[1], p[0] - spot[0]), r: dist(p, spot) });
  });
  for (const by of end.by) {
    const p = strip.tracks.find((t) => t.actor.id === by)?.poses[down];
    if (p)
      taken.push({
        a: Math.atan2(p.y - spot[1], p.x - spot[0]),
        r: Math.hypot(p.x - spot[0], p.y - spot[1]),
      });
  }
  taken.push({ a: Math.atan2(-0.6, -1), r: 0 }); // the carrier's own way in, roughly
  // Men not coming (busy as it goes: a block, the ground) where they are as he goes down:
  // nobody stands round the pile on them.
  const busy: { a: number; r: number }[] = [];
  for (const t of strip.tracks) {
    const id = t.actor.id;
    if (t.actor.kind !== 'player' || id === carrier || end.by.includes(id)) continue;
    const [p, q] = [t.poses[go], t.poses[down]];
    if (!p || !q || !NOT_FREE.has(p.state)) continue;
    if (t.actor.team !== carrierTeam.team && sheds(p, spot)) continue; // may shed it to wrap
    const r = Math.hypot(q.x - spot[0], q.y - spot[1]);
    if (r < RING_NEAR + 2 * RING_STEP + 1)
      busy.push({ a: Math.atan2(q.y - spot[1], q.x - spot[0]), r });
  }
  const spread = (way: Point, r: number): Point | null => {
    const base = Math.atan2(way[1], way[0]);
    const apart = (a: number) =>
      [...taken, ...(r >= RING_NEAR ? busy : [])].every((t) => {
        const d = Math.abs(Math.atan2(Math.sin(a - t.a), Math.cos(a - t.a)));
        return Math.abs(t.r - r) > 0.9 || d >= SPREAD / Math.max(1, r);
      });
    for (let k = 0; k < 12; k++) {
      const a = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.35;
      if (apart(a)) {
        taken.push({ a, r });
        return [Math.cos(a), Math.sin(a)];
      }
    }
    return null; // no room round him
  };
  let wraps = 0;
  let piles = 0;
  const rings = { mine: 0, theirs: 0 };
  const held = strip.tracks.find((t) => t.actor.id === carrier)!.poses;
  /** The first tick he can be on the carrier at `off` from him, as the carrier is driven. */
  const onHim = (from: Point, top: number, off: Point): number | null => {
    for (let t = go + 4; t <= down - 6; t++) {
      const c = held[t]!;
      const d = Math.hypot(c.x + off[0] - from[0], c.y + off[1] - from[1]);
      if (d <= top * 0.9 * ((t - go) / HZ)) return t;
    }
    return null;
  };
  for (const m of near) {
    const wrapWay = !m.mine && wraps < GATHER_WRAP ? spread(m.way, WRAP_ON) : null;
    const wrapAt = wrapWay ? onHim(m.from, m.top, scale(wrapWay, WRAP_ON)) : null;
    if (wrapWay && wrapAt !== null) {
      wraps++;
      const at = add(spot, scale(wrapWay, WRAP_ON));
      out.set(m.id, { wrap: true, from: m.from, at, arrive: wrapAt, path: m.path });
      continue;
    }
    if (wrapWay) taken.pop(); // not there in time: his place round him is free again
    if (m.shed) continue; // he sheds his block only to take hold of him
    const pileWay = !m.mine && piles < PILE_ON ? spread(m.way, WRAP_ON + 0.3) : null;
    if (pileWay) {
      const launch = add(spot, scale(pileWay, PILE_LAUNCH));
      const arrive = go + Math.ceil((dist(m.from, launch) / (m.top * 0.9)) * HZ);
      if (arrive > down - 6 && arrive + PILE_DIVE <= strip.whistle - 2) {
        piles++;
        const at = add(spot, scale(pileWay, WRAP_ON + 0.3));
        out.set(m.id, { wrap: false, pile: launch, from: m.from, at, arrive, path: m.path });
        continue;
      }
      taken.pop();
    }
    const side = m.mine ? 'mine' : 'theirs';
    if (rings[side] >= GATHER_RING) continue;
    const r = RING_NEAR + (rings[side] % 3) * RING_STEP;
    const ringAt = Math.ceil((Math.max(0, m.d - r) / (m.top * 0.75)) * HZ);
    const ringWay = go + ringAt <= strip.whistle - 10 ? spread(m.way, r) : null;
    if (!ringWay) continue;
    rings[side]++;
    const at = add(spot, scale(ringWay, r));
    out.set(m.id, {
      wrap: false,
      from: m.from,
      at,
      arrive: go + Math.max(4, ringAt),
      path: m.path,
    });
  }
  return out;
};

/** The tackle's hit: the end of its first frame. */
const contactOf = (build: BuildName): number => framesOf('tackle', build)[0]!.ticks;

// ---- plans ------------------------------------------------------------------

export type At = (tick: number) => Point | null;

export type Face = Facing | 'travel' | { readonly toward: At };

export type Leg = {
  /** The tick this leg ends (it starts where the last one ended). */
  readonly end: number;
  /** Arrive here exactly at `end`. */
  readonly to?: Point;
  /** Or follow this, at `speed` yards a second, stopping `near` yards short. */
  /** Toward `at` (given where he is), at `speed`, stopping `near` it. */
  readonly follow?: {
    readonly at: (t: number, me: Point) => Point | null;
    readonly speed: number;
    readonly near: number;
  };
  readonly face?: Face;
  /** Carrying the ball (the run gait draws `carry`). */
  readonly ball?: boolean;
};

export type Act = {
  readonly from: number;
  readonly to: number;
  readonly state: string;
  /** The tick the state's own clock starts (default `from`). */
  readonly since?: number;
  /** Hold one frame. */
  readonly frame?: number;
  readonly hand?: Hand;
  /** Spin round, a facing every SPIN_STEP ticks from the way he is going: 1 or -1. */
  readonly spin?: 1 | -1;
};

/** A passer escaping runs out of the pocket at this pace, yd/s. */
const ROLL_PACE = 6;

/** A spin turns him a facing every this many ticks: a full turn in eight. */
const SPIN_STEP = 3;

export type Plan = {
  readonly actor: PlayerActor | OfficialActor;
  readonly start: Point;
  readonly facing: Facing;
  readonly legs: Leg[];
  readonly acts: Act[];
  readonly deps: Set<string>;
  /** Where he looks when he stands still and his leg says `travel`: the ball, for a defender. */
  watch?: At;
  /** The struggle on the line (line.ts): drawn offsets, facings and poses while engaged. */
  nudges?: ReadonlyMap<number, Nudge>;
};

/** The run's helpers a punt return borrows from planSnap (see there). */
type ReturnHelpers = {
  readonly legs: () => Leg[];
  readonly finish: (plan: Plan, build: BuildName) => void;
  readonly chaseThenHit: (plan: Plan, from: number, hit: Point, until: number) => void;
  readonly pursue: (plan: Plan, until: number, spread: number) => void;
  readonly escort: (plan: Plan, spread: number) => void;
  readonly headOff: (plan: Plan, spread: number) => void;
};

/** Legs through `points` to arrive at the last at `t1`, at one speed all the way. */
const along = (
  from: Point,
  points: readonly Point[],
  t0: number,
  t1: number,
  extra: Omit<Leg, 'end' | 'to'> = {},
): Leg[] => {
  const all = [from, ...points];
  const lengths = points.map((p, i) => dist(all[i]!, p));
  const total = lengths.reduce((a, b) => a + b, 0) || 1;
  let done = 0;
  return points.map((p, i) => {
    done += lengths[i]!;
    return { ...extra, to: p, end: Math.round(t0 + ((t1 - t0) * done) / total) };
  });
};

/** A way through `points` from `from`, cut `yards` short of its end, back along it. */
export const shortOf = (from: Point, points: readonly Point[], yards: number): Point[] => {
  const all = [from, ...points];
  let left = yards;
  for (let i = all.length - 1; i > 0; i--) {
    const [a, b] = [all[i - 1]!, all[i]!];
    const d = dist(a, b);
    if (left < d) return [...all.slice(1, i), lerp(b, a, left / d)];
    left -= d;
  }
  return points.length ? [from] : [];
};

/** A broken tackle's drag: he goes on this many yards a second (complete.py DRAG_PACE). */
const DRAG_PACE = 1.5;
/** A stumble he keeps his feet in: he goes on this many yards a second (complete.py STUMBLE_PACE). */
const STUMBLE_PACE = 2;
/** A juggled catch: he goes on this many yards a second (complete.py JUGGLE_PACE). */
const JUGGLE_PACE = 3;

/**
 * A run along `points` from `from`, `t0` to `t1`, at an even pace but for its stops (the
 * same as complete.py `run_clock`): `waits` (yards along, ticks standing there) and `drags`
 * (the tick it starts, ticks long, yards gone meanwhile).
 */
export const profiled = (
  from: Point,
  points: readonly Point[],
  t0: number,
  t1: number,
  waits: readonly { readonly at: number; readonly ticks: number }[],
  drags: readonly { readonly tick: number; readonly ticks: number; readonly yards: number }[],
  extra: Omit<Leg, 'end' | 'to'> = {},
): Leg[] => {
  const all = [from, ...points];
  const cum = [0];
  points.forEach((p, i) => cum.push(cum[i]! + dist(all[i]!, p)));
  const total = cum.at(-1)!;
  const busy = [...waits, ...drags].reduce((a, w) => a + w.ticks, 0);
  const slow = drags.reduce((a, w) => a + w.yards, 0);
  const pace = Math.max(1e-6, total - slow) / Math.max(1, t1 - t0 - busy);
  // Knots: (yards along, tick), in order.
  const knots: [number, number][] = [[0, t0]];
  let [d, t] = [0, t0];
  const ws = [...waits].sort((a, b) => a.at - b.at);
  const ds = [...drags].sort((a, b) => a.tick - b.tick);
  while (ws.length || ds.length) {
    const w = ws[0];
    const g = ds[0];
    const wAt = w ? t + (w.at - d) / pace : Infinity;
    if (w && (!g || wAt <= g.tick)) {
      ws.shift();
      [d, t] = [w.at, wAt];
      knots.push([d, t], [d, t + w.ticks]);
      t += w.ticks;
    } else if (g) {
      ds.shift();
      d += pace * Math.max(0, g.tick - t);
      t = Math.max(t, g.tick);
      knots.push([d, t], [d + g.yards, t + g.ticks]);
      [d, t] = [d + g.yards, t + g.ticks];
    }
  }
  knots.push([total, t1]);
  const pointAt = (at: number): Point => {
    const i = Math.max(0, cum.findIndex((c) => c >= at) - 1);
    const k = (at - cum[i]!) / Math.max(1e-9, cum[i + 1]! - cum[i]!);
    return lerp(all[i]!, all[Math.min(i + 1, all.length - 1)]!, Math.max(0, Math.min(1, k)));
  };
  const legs: Leg[] = [];
  let last = t0;
  for (let i = 1; i < knots.length; i++) {
    const [[da, ta], [db, tb]] = [knots[i - 1]!, knots[i]!];
    const inner = cum.filter((c) => c > da && c < db);
    for (const c of [...inner, db]) {
      const tick = Math.round(db > da ? ta + ((tb - ta) * (c - da)) / (db - da) : tb);
      if (tick <= last && c !== total) continue;
      legs.push({ ...extra, to: pointAt(c), end: Math.max(tick, last) });
      last = Math.max(tick, last);
    }
  }
  return legs;
};

/** Where legs with spots (from `from` at `t0`) have a man at tick `t`; null past their end. */
export const spotAt = (from: Point, legs: readonly Leg[], t0: number, t: number): Point | null => {
  let [at, start] = [from, t0];
  for (const l of legs) {
    if (!l.to) return null;
    if (t <= l.end) return lerp(at, l.to, Math.min(1, (t - start) / Math.max(1, l.end - start)));
    [at, start] = [l.to, l.end];
  }
  return null;
};

/** His legs cut at `from` (as `stopAt` cuts them). */
const legsTo = (plan: Plan, from: number): Leg[] => {
  const keep = plan.legs.filter((l) => l.end <= from);
  const on = plan.legs.find((l) => l.end > from);
  if (on) {
    const t0 = keep.at(-1)?.end ?? 0;
    const anchor = keep.findLast((l) => l.to || l.follow);
    const at0 = anchor ? anchor.to : plan.start;
    const to = on.to && at0 ? lerp(at0, on.to, (from - t0) / Math.max(1, on.end - t0)) : null;
    keep.push(
      to ? { ...on, end: from, to } : on.to ? { end: from, face: on.face } : { ...on, end: from },
    );
  }
  return keep;
};

/** Where his job has him at `t`, if his legs say (not while he follows someone). */
const spotOf = (plan: Plan, t: number): Point | null => {
  const legs = legsTo(plan, t);
  const last = legs.findLast((l) => l.to || l.follow);
  return last ? (last.to ?? null) : plan.start;
};

/**
 * His job up to `from`, then nothing: the leg he is on ends where he is. A leg to a spot
 * stops part way along it (from the last spot before it, past any wait; after a follower's,
 * which is unknown, he waits there); a leg that follows someone just stops. Acts end there.
 */
const stopAt = (plan: Plan, from: number): void => {
  plan.legs.splice(0, plan.legs.length, ...legsTo(plan, from));
  const acts = plan.acts
    .filter((x) => x.from < from)
    .map((x) => ({ ...x, to: Math.min(x.to, from) }));
  plan.acts.splice(0, plan.acts.length, ...acts);
};

/** A stiff arm: the carrier's arm goes out this many ticks before he meets the man. */
const STIFF_REACH = 10;
/** He leaves his job this many ticks before that to meet the carrier. */
const STIFF_GO = 50;
/** A diving breakup leaves his feet this many ticks before the ball: crouch, then swat. */
const DIVE_BAT = 14;
/** A hurdle: the man dives this many ticks before the carrier reaches him (flat by then)... */
const HURDLE_DIVE = 16;
/** ...and the carrier takes off this many before, to be at the top of it over him. */
const HURDLE_LEAD = 10;
/** A broken tackle: he hangs on, dragged, this many ticks after they meet. */
const SHED_DRAG = 14;
/** A lead block in space: each runs there at this share of his top speed, at most... */
const LEAD_PACE = 0.8;
/** ...or, from following someone, he goes this many ticks before, flat out. */
const LEAD_LATE = 90;
/** ...and he drives the man off the carrier's way for this many, and down. */
const LEAD_DRIVE = 24;
/** Ticks after the whistle a man tackled (or sacked) lies there; the man who brought him
 * down goes down with him and is up TACKLER_UP sooner. */
const PILE_UP = 75;
const TACKLER_UP = 15;
/** On a throw, this many defenders break on the ball; the rest drift at DRIFT of top speed. */
const ON_THE_BALL = 3;
/** On a run, a receiver stalks a man in coverage no further than this from him, yards. */
const STALK_REACH = 14;
/**
 * A tackler coming in a long way keeps this far off the carrier, yards, closing to the spot
 * where he meets him over SHADOW_CLOSE ticks at his own pace, then in for the hit over SHADOW_IN.
 */
const SHADOW_OFF = 4;
const SHADOW_CLOSE = 30;
const SHADOW_IN = 16;
/** A tackler with no more than this share of his top speed to spare goes straight to the hit. */
const TIGHT = 0.9;
/** The record's tackler in a zone, cast on a catch, is this far short of meeting him, yards, */
const CAST_OFF = 3;
/** this many ticks before he does. */
const CAST_LEAD = 24;
const DRIFT = 0.45;
/** Yards a back keeps off the passer's spot, working open or breaking across to a catch. */
const BACK_CLEAR = 1.5;
/** A reach over the goal line: the carrier lunges this many ticks before the touchdown. */
const REACH_LEAD = 10;
/** A shoestring tackle: he leaves his feet this many ticks before the tackle (crouch, flight). */
const SHOESTRING_DIVE = 16;
/** A goal-line diver leaves his feet this many ticks before the touchdown (`diveOver`). */
const DIVE_LEAD = 18;
/** The slowest pace a carrier sets for those going with him or after him, yards a second. */
const FOLLOW_MIN = 3;
/** A chaser who is not the tackler falls this much further behind the carrier each second. */
const FALL_AWAY = 0.8;

/** A chaser the return passes within this many yards of dives at the returner, and misses. */
const MISS_NEAR = 2.5;
/** ...once the return is this many yards from where it was picked up (and clear of the hit). */
const MISS_OUT = 3;
/** His dive: this many ticks in, and as many down before he gets there. */
const MISS_LUNGE = 12;
/** Ticks he lies after missing, before he gets up. */
const MISS_DOWN = 30;
/** A man running a fumble back takes it in no sooner than lets him run it at this share of
 * his top speed (complete.py CARRY). */
const RETURN_PACE = 0.9;
/** A chaser who may not tackle runs at this share of the carrier's pace, by his slot. */
const CHASE_SHARE: readonly [number, number] = [0.8, 0.95];
/** A man's share of the carrier's pace when chasing (CHASE_SHARE), fixed by his slot. */
const shareOf = (slot: string): number => {
  let h = 17;
  for (const ch of slot) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return CHASE_SHARE[0] + ((h % 101) / 100) * (CHASE_SHARE[1] - CHASE_SHARE[0]);
};
/** A chase-down tackler trails the carrier by this, yards, until his burst (complete.py). */
const CHASE_TRAIL = 2;
/** How much quicker than the rest of his run a man is in a burst (a feat). */
export const BURST_GAIN = 1.5;
/** A burst never goes past this, yd/s (the strip's rule is under 10.5). */
export const BURST_MAX = 10;

/**
 * Along a path from `t0` to `t1`, as `along`, but with a burst from `b0` to `b1` (ticks):
 * BURST_GAIN times as quick in it as out of it (less if that would pass BURST_MAX), the rest
 * of the run slower to keep the same end. A burst outside the run, or one there is no time
 * to make quicker, leaves it even.
 */
export const paced = (
  from: Point,
  points: readonly Point[],
  t0: number,
  t1: number,
  [b0, b1]: readonly [number, number],
  extra: Omit<Leg, 'end' | 'to'> = {},
): Leg[] => {
  const all = [from, ...points];
  const cum = [0];
  points.forEach((p, i) => cum.push(cum[i]! + dist(all[i]!, p)));
  const total = cum.at(-1)!;
  const [s0, s1] = [Math.max(t0, Math.min(t1, b0)), Math.max(t0, Math.min(t1, b1))];
  const [span, w] = [t1 - t0, s1 - s0];
  if (total <= 0 || w <= 0 || w >= span) return along(from, points, t0, t1, extra);
  // Yards a tick, out of the burst and in it.
  let base = total / (span - w + BURST_GAIN * w);
  let fast = base * BURST_GAIN;
  const cap = BURST_MAX / HZ;
  if (fast > cap) {
    fast = Math.max(cap, total / span);
    base = (total - fast * w) / (span - w);
  }
  if (base <= 0) return along(from, points, t0, t1, extra);
  const [d0, d1] = [base * (s0 - t0), base * (s0 - t0) + fast * w];
  const tickAt = (d: number): number =>
    d <= d0 ? t0 + d / base : d <= d1 ? s0 + (d - d0) / fast : s1 + (d - d1) / base;
  const pointAt = (d: number): Point => {
    const i = Math.max(0, cum.findIndex((c) => c >= d) - 1);
    const k = (d - cum[i]!) / Math.max(1e-9, cum[i + 1]! - cum[i]!);
    return lerp(all[i]!, all[i + 1]!, Math.max(0, Math.min(1, k)));
  };
  const stops = [
    ...points.map((p, i) => ({ d: cum[i + 1]!, p })),
    ...[d0, d1].filter((d) => d > 0 && d < total).map((d) => ({ d, p: pointAt(d) })),
  ].sort((a, b) => a.d - b.d);
  return stops.map(({ d, p }, i) => ({
    ...extra,
    to: p,
    end: i === stops.length - 1 ? t1 : Math.round(tickAt(d)),
  }));
};

// ---- simulation ---------------------------------------------------------------

const officialFrames = (state: OfficialStateName) => OFFICIAL_STATES[state].frames(OFFICIAL_BUILD);

/** A plan's poses, tick by tick, from its legs and acts (also plays/aftermath.ts). */
export const simulate = (plan: Plan, ticks: number): Pose<string>[] => {
  const official = plan.actor.kind === 'official';
  const build: BuildName = plan.actor.kind === 'player' ? plan.actor.build : 'normal';
  const info = (
    state: string,
  ): { durations: number[]; loop: boolean; stride: boolean; frames: number } => {
    const s: { loop: boolean; stride?: boolean } = official
      ? OFFICIAL_STATES[state as OfficialStateName]
      : STATES[state as StateName];
    const frames = official
      ? officialFrames(state as OfficialStateName)
      : framesOf(state as StateName, build);
    return {
      durations: frames.map((f) => f.ticks),
      loop: s.loop,
      stride: s.stride === true,
      frames: frames.length,
    };
  };
  const poses: Pose<string>[] = [];
  let pos = plan.start;
  let head: Heading = { facing: plan.facing, hold: 0 };
  let travelled = 0;
  let still = 0;
  let leg = 0;
  let legStart = 0;
  let legFrom = pos;
  let cut: { start: number; until: number; hand: Hand } | null = null;
  for (let t = 0; t < ticks; t++) {
    const before = pos;
    while (leg < plan.legs.length - 1 && t >= plan.legs[leg]!.end) {
      pos = plan.legs[leg]!.to ?? pos;
      legFrom = pos;
      legStart = plan.legs[leg]!.end;
      leg++;
    }
    const l = plan.legs[leg];
    const prev = before;
    if (l?.to) {
      const span = Math.max(1, l.end - legStart);
      pos = lerp(legFrom, l.to, Math.min(1, (t - legStart) / span));
    } else if (l?.follow) {
      // Not on the leg's first tick: arriving at the last leg's end was this tick's step.
      const target = t > legStart ? l.follow.at(t, pos) : null;
      if (target) {
        const d = dist(pos, target);
        const step = Math.min(l.follow.speed / HZ, Math.max(0, d - l.follow.near));
        if (step > 0) pos = add(pos, scale(unit(sub(target, pos)), step));
      }
    }
    const v = sub(pos, prev);
    const speed = Math.hypot(v[0], v[1]) * HZ;
    travelled += Math.hypot(v[0], v[1]) * PX;
    const face = l?.face ?? 'travel';
    let want = head.facing;
    if (typeof face === 'string' && face !== 'travel') want = face;
    else if (face === 'travel') {
      const w = speed > 0.2 ? null : plan.watch?.(t);
      if (speed > 0.2) want = facingOf(v[0], v[1]);
      else if (w && dist(w, pos) > 0.3) want = facingOf(w[0] - pos[0], w[1] - pos[1]);
    } else {
      const p = face.toward(t);
      if (p && dist(p, pos) > 0.3) want = facingOf(p[0] - pos[0], p[1] - pos[1]);
    }
    const nudge = plan.nudges?.get(t);
    if (nudge) want = nudge.facing;
    const act = plan.acts.findLast((a) => t >= a.from && t < a.to);
    let state: string;
    let frame: number;
    let hand: Hand = 'right';
    if (cut && t >= cut.until) {
      head = { facing: turnBy(head.facing, cut.hand === 'left' ? 2 : -2), hold: 0 };
      cut = null;
    }
    if (act) {
      cut = null;
      head = stepHeading(head, want);
      state = act.state;
      let since = act.since ?? act.from;
      if (act.spin)
        head = { facing: turnBy(want, act.spin * Math.floor((t - since) / SPIN_STEP)), hold: 0 };
      if (nudge && state === 'block') [state, since] = [nudge.state, nudge.since];
      const s = info(state);
      frame =
        act.frame ??
        (s.stride
          ? strideFrame(travelled, s.frames, strideOf(state))
          : frameAt(s.durations, t - since, s.loop));
      hand = act.hand ?? 'right';
      still = 0;
    } else {
      if (!cut && !official && speed > 5) {
        const side = sharpTurn(head.facing, want);
        if (side) cut = { start: t, until: t + durationOf('cut', build), hand: side };
      }
      if (cut) {
        state = 'cut';
        frame = frameAt(info('cut').durations, t - cut.start, false);
        hand = cut.hand;
      } else {
        head = stepHeading(head, want);
        if (speed < 0.3) {
          state = 'idle';
          frame = frameAt(info('idle').durations, still++, true);
        } else {
          still = 0;
          if (speed < 3) state = 'walk';
          else {
            const gait = gaitFor(head.facing, v[0], v[1]);
            state = gait.state === 'run' && l?.ball ? 'carry' : gait.state;
            if (official && state === 'shuffle') state = 'run';
            hand = gait.hand;
          }
          const s = info(state);
          frame = s.stride
            ? strideFrame(travelled, s.frames, strideOf(state))
            : frameAt(s.durations, t, s.loop);
        }
      }
    }
    const drawn = nudge ? add(pos, nudge.offset) : pos;
    poses.push({ x: drawn[0], y: drawn[1], facing: head.facing, state, frame, hand });
  }
  return poses;
};

// ---- the play's timeline ------------------------------------------------------

const ENDS = [
  'tackle',
  'outOfBounds',
  'touchdown',
  'incomplete',
  'sack',
  'kneel',
  'spike',
  'attempt',
  'fairCatch',
  'muff',
  'blocked',
  'dead',
] as const;
type EndBeat = Extract<Beat, { kind: (typeof ENDS)[number] }>;

/** Ticks from a kick reaching the posts to the whistle (complete.py WHISTLE_AFTER_KICK). */
const KICK_AFTER = 40;
/** The share of his top speed the lateral's man runs to it at (complete.py LATERAL_PACE). */
const LATERAL_PACE = 0.85;
/** Ticks into the kick when the foot meets the ball: the swing's frame (poses.ts `kick`). */
const KICK_CONTACT = 14;
/** The kicker sets off on his approach this long before the kick, ticks. */
const KICK_APPROACH = 44;
/** On the kick, the line holds on this long after the ball is away, ticks. */
const KICK_HOLD = 20;
/** Then each man walks on up his lane watching it, yd/s. */
const KICK_DRIFT = 1.2;

/** Ticks from a fumble fallen on (or out) to the whistle (complete.py `length`). */
const FUMBLE_AFTER = 12;
/** He goes after a loose ball at this share of his top speed at most: room to be moved. */
const FUMBLE_TOP = 0.85;
/** He falls on a loose ball from this many ticks out: the dive's crouch and flight. */
const FUMBLE_DIVE = 16;
/** ...covering this much ground in it, yards. */
const FUMBLE_REACH = 1.2;
/** His dive passes this far from the man going down, yards, or he comes in from the side. */
const FUMBLE_CLEAR = 1.6;
/** The man going for a loose ball is pinned (crowd.ts) from this long before his dive, ticks. */
const FUMBLE_SETTLE = 14;
/** A moment this long after the whistle or more was set by it (`whistle + 20`), ticks. */
const WHISTLE_SET = 18;
/** The rest go for a loose ball this many ticks after it comes out (and a few more). */
const FUMBLE_REACT = 8;
/** Round a loose ball the rest keep this far off it, clear of the man diving on it, yards. */
const PILE_RING = 2.5;
/** Round a loose ball each closes in this far by the whistle, yards... */
const PILE_CLOSE = 0.9;
/** ...and works round it this fast, radians a second. */
const PILE_TURN = 0.3;
/** States of a man on the ground, who stays there when the ball comes out. */
const LYING: ReadonlySet<string> = new Set([
  'tackled',
  'slip',
  'down',
  'diveTackle',
  'getUp',
  'diveBat',
  'diveCatch',
  'diveOver',
  'downBall',
]);
/** A lineman going after it comes out of his struggle over this many ticks. */
const FUMBLE_EASE = 12;

/** Ticks from a fair catch to the whistle (complete.py WHISTLE_AFTER_FAIR). */
const FAIR_AFTER = 12;
/** Ticks from a punt dying to the whistle (complete.py WHISTLE_AFTER, dead). */
const DEAD_AFTER = 10;
/** The returner waves for a fair catch from this long before it comes down, ticks. */
const FAIR_WAVE = 70;
/** Coverage after a punt closes in to these distances from where it dies, yards. */
const COVER_RING = [2, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5, 9.5];

/** Ticks a beaten man takes to slip half past the blocker who grabs him (holding). */
const SLIP = 30;

/** The tick of a time in seconds after the snap. */
const tickOf = (seconds: number): number => SET + Math.round(seconds * HZ);

/**
 * The stumbles a call's carriers keep their feet in (a chain's, who goes down, is chain.ts's),
 * and juggled catches: each slows him, and decides the down.
 */
const staggers = (
  call: PlayCall,
): { kind: 'stumble' | 'juggle'; by: string; from: number; to: number; yards: number }[] =>
  (call.failures ?? []).flatMap((f) =>
    f.end != null
      ? [
          {
            kind: f.kind,
            by: f.by,
            from: tickOf(f.t),
            to: tickOf(f.end),
            yards: (f.end - f.t) * (f.kind === 'juggle' ? JUGGLE_PACE : STUMBLE_PACE),
          },
        ]
      : [],
  );

/** The down drawn: to its end, then on through its chain, if it has one (chain.ts). */
export const choreograph = (call: PlayCall): ActionStrip => {
  const wrong = problems(call);
  if (wrong.length > 0) throw new Error(`${call.id}: ${wrong.join('; ')}`);
  const kit: OpenKit = {
    set: SET,
    simulate: simulate as OpenKit['simulate'],
    speedOf,
    durationOf,
    frameOf,
  };
  const memo: OpenMemo = {};
  const opens = (strip: ActionStrip, pins?: ReadonlyMap<string, number>): ActionStrip =>
    openField(call, strip, kit, pins, memo);
  const drawn = drawDown(call, new Map(), false, memo);
  const first = opens(drawn);
  // A carrier held up draws the rest to him: drawn again, those who go sent there.
  const gather = gathering(call, first);
  const strip = gather.size
    ? opens(drawDown(call, gather, opening(call, first, SET) !== null), goTicks(call, gather))
    : first;
  return call.chain?.length
    ? chainOn(call, strip, {
        set: SET,
        after: AFTER,
        simulate: simulate as ChainKit['simulate'],
        durationOf,
        ballMoment,
        speedOf,
      })
    : strip;
};

/** When each man a hold-up draws in goes to it: kept as drawn from then (open.ts `pins`). */
const goTicks = (call: PlayCall, gather: Gather): Map<string, number> => {
  const end = call.beats.find((b) => b.kind === 'tackle');
  if (end?.kind !== 'tackle') return new Map();
  const go = tickOf(end.contact ?? end.t) + GATHER_REACT;
  return new Map([...gather.keys()].map((id) => [id, go]));
};

/**
 * The down drawn whole. `gather`: those a hold-up draws in. `opened`: the open field draws
 * them up to when they go (open.ts), so each is where it put him then, exactly.
 */
/**
 * `out.stalks`, if given, is filled with the receivers who stalk a man on a run, and whom
 * (the open field keeps each on his man).
 */
const drawDown = (
  call: PlayCall,
  gather: Gather,
  opened = false,
  out: { stalks?: ReadonlyMap<string, string> } = {},
): ActionStrip => {
  const players = [...call.offense.players, ...call.defense.players];
  const burstOf = (id: string): Burst | undefined =>
    (call.feats ?? []).find((f): f is Burst => f.kind === 'burst' && f.by === id);
  const team = (slot: string): 'offense' | 'defense' =>
    call.offense.players.some((p) => p.slot === slot) ? 'offense' : 'defense';
  const alignOf = (slot: string): Alignment => players.find((p) => p.slot === slot)!;
  /** A man's top speed: his own, from the call, or his position's. */
  const topOf = (slot: string): number => {
    const a = alignOf(slot);
    return a.speed ?? speedOf(a.pos);
  };
  const qb = call.offense.players.find((p) => call.assignments[p.slot]?.kind === 'qb');
  const center = call.offense.players.find((p) => p.slot === 'C') ?? call.offense.players[0]!;

  const handoff = beatOf(call, 'handoff');
  const pass = beatOf(call, 'throw');
  const caught = beatOf(call, 'catch');
  const picked = beatOf(call, 'interception');
  const missed = beatOf(call, 'incomplete');
  const scramble = beatOf(call, 'scramble');
  const sack = beatOf(call, 'sack');
  const pressure = beatOf(call, 'pressure');
  const kneel = beatOf(call, 'kneel');
  const spike = beatOf(call, 'spike');
  const foul = beatOf(call, 'foul');
  const deadFoul = foul?.dead ? foul : undefined;
  const end = call.beats.find((b): b is EndBeat => (ENDS as readonly string[]).includes(b.kind));
  const attempt = beatOf(call, 'attempt');
  // A fumble the offense keeps: the ball comes out on the hit (the end beat) and is fallen
  // on, or bounces out, at `fumble.t`.
  const fumble = beatOf(call, 'fumble');
  const fumbleTick = fumble ? tickOf(fumble.t) : null;
  /** An onside kick: loose off the tee (a kickoff, then the fumble, no end between). */
  const onside =
    fumble !== undefined &&
    call.beats.slice(0, call.beats.indexOf(fumble)).some((b) => b.kind === 'kickoff') &&
    !call.beats
      .slice(0, call.beats.indexOf(fumble))
      .some((b) => (ENDS as readonly string[]).includes(b.kind));
  /** A fumble run back: the end after it (the return's tackle, out of bounds or touchdown). */
  const runBack = fumble
    ? call.beats
        .slice(call.beats.indexOf(fumble))
        .find(
          (b): b is Extract<Beat, { kind: 'tackle' | 'outOfBounds' | 'touchdown' }> =>
            b.kind === 'tackle' || b.kind === 'outOfBounds' || b.kind === 'touchdown',
        )
    : undefined;
  const backTick = runBack ? tickOf(runBack.t) : null;
  /** When the man who falls on it has it: the fumble's tick, unless he is late (planSnap). */
  let fumbleHeld = fumbleTick;
  /** Aims the man who falls on it again from where he was drawn when he went (planFumble). */
  const recovery: { reaim: ((drawn: (id: string, t: number) => Point | null) => boolean) | null } =
    { reaim: null };
  /** When each man leaves what he was doing for the loose ball (his struggle ends there). */
  const fumbleLeaves = new Map<string, number>();
  /** Who chases a fumble run back, or runs with it: drawn after the man with it. */
  const fumbleChasers = new Set<string>();
  /** Whether a chaser has dived at the man running a fumble back already (and missed). */
  let dived = false;
  const holder = call.offense.players.find((p) => call.assignments[p.slot]?.kind === 'hold');

  const snap = deadFoul && deadFoul.t < 0 ? null : SET;
  const qbSet = call.qb?.set ?? qb?.at ?? [-1.2, 0];
  const shotgun = qb?.stance === 'shotgun';
  const snapFlight = shotgun && qb ? flightTicks('snap', [0, 0], qb.at, 1) : 0;
  const release = pass ? tickOf(pass.t) : null;
  /**
   * An escape (a feat): the rusher gets to the passer in the pocket before the rollout and
   * lunges; he cuts away from it and runs out to throw on the run.
   */
  const escapeTick = ((): number | null => {
    const out = call.qb?.out;
    const escapes = (call.feats ?? []).some((f) => f.kind === 'escape');
    if (!escapes || !out || !call.qb || !qb || !pressure || pressure.hit || release === null)
      return null;
    const wind = release - ballMoment('throw', qb.build, false);
    const run = Math.ceil((dist(qbSet, out) / ROLL_PACE) * HZ);
    return Math.max(tickOf(call.qb.t) + 12, wind - 6 - run);
  })();
  /** When the rusher reaches the passer: on the beat; a hit never before the throw is done. */
  const pressTick =
    !pressure || !qb
      ? null
      : escapeTick !== null
        ? escapeTick
        : pressure.hit && release !== null
          ? Math.max(
              tickOf(pressure.t),
              release - ballMoment('throw', qb.build, false) + durationOf('throw', qb.build),
            )
          : tickOf(pressure.t);
  /** Where he throws from: set in the pocket, or out of it (`Drop.out`). */
  const throwFrom: Point = call.qb?.out ?? qbSet;
  const passFrom: Point = add(throwFrom, [0.5, 0]);
  /** The pass's speed, yd/s: the call's, or its kind's. */
  const passPace = pass?.pace ?? (pass ? FLIGHTS[pass.flight].speed : 0);
  const arrive =
    pass && release !== null
      ? release + flightTicks(pass.flight, passFrom, pass.at, 1, passPace)
      : null;
  // A kick at the posts: the long snap to the holder's hands, the kick, the ball at the posts.
  const longSnapFrom: Point = add(center.at, [0.6, 0]);
  /** The long snap comes to the holder's hands, in front of him. */
  const holdHands: Point = holder ? add(holder.at, [0.4, 0]) : KICK_SPOT;

  /** A kick blocked: low off the foot into a free rusher's hands (at the posts, or a punt). */
  const blockedKick = beatOf(call, 'blocked');
  /** Where a kick at the posts goes: to the posts, or into the blocker's hands. */
  const kickAt: Point | null = attempt?.at ?? (blockedKick && holder ? blockedKick.at : null);
  const kickFlight: FlightKind = attempt
    ? attempt.result === 'short'
      ? 'shortKick'
      : 'fieldGoal'
    : 'blocked';
  const kickTick = attempt
    ? tickOf(attempt.t)
    : blockedKick && holder
      ? tickOf(blockedKick.t) - flightTicks('blocked', KICK_SPOT, blockedKick.at, 1)
      : null;
  const kickCaught =
    kickAt && snap !== null ? snap + flightTicks('snap', longSnapFrom, holdHands, 1) : null;
  const kickArrive =
    attempt && kickTick !== null
      ? kickTick + flightTicks(kickFlight, KICK_SPOT, attempt.at, 1)
      : null;
  /** Where the kicked ball is at a tick (on the hold before it goes). */
  const kickBall: At = (t) => {
    if (!kickAt || kickTick === null || t < kickTick) return KICK_SPOT;
    const f = flightAt(kickFlight, KICK_SPOT, kickAt, 1, t - kickTick);
    return [f.x, f.y];
  };
  // A punt: the long snap to the punter, the punt, the ball down the field to where it dies.
  // A kickoff: off the tee down the field. Either is the boot: where it goes from, how.
  const punted = beatOf(call, 'punt');
  const kickedOff = beatOf(call, 'kickoff');
  const boot = punted ?? kickedOff;
  const bootFrom: Point = punted ? PUNT_SPOT : TEE;
  const fair = beatOf(call, 'fairCatch');
  // A kickoff fair caught was kicked high, a sky kick (complete.py KICKOFF_SKY_SPEED).
  const bootFlight: FlightKind = punted
    ? blockedKick
      ? 'blocked'
      : 'punt'
    : onside
      ? 'onside'
      : fair
        ? 'skyKick'
        : 'kickoff';
  const fielded = beatOf(call, 'fielded');
  const dead = beatOf(call, 'dead');
  /** A kick off the returner's hands as it comes down, or a snap off the quarterback's: a
   * fumble follows, from there. */
  const muff = beatOf(call, 'muff');
  /** A snap off the quarterback's hands, gathered in again before he drops (not a fumble). */
  const bobble = beatOf(call, 'bobble');
  const punter = punted ? alignOf(punted.by) : undefined;
  const puntHands: Point = punter ? add(punter.at, [0.5, 0]) : PUNTER_AT;
  const puntCaught =
    punted && snap !== null ? snap + flightTicks('longSnap', longSnapFrom, puntHands, 1) : null;
  const bootTick = boot ? tickOf(boot.t) : null;
  /** When the boot comes down (complete.py caught_at). */
  const bootDown =
    boot && bootTick !== null ? bootTick + flightTicks(bootFlight, bootFrom, boot.at, 1) : null;
  /** Where a returned kick is after the catch: with the returner (planSnap sets it). */
  let returnAt: At | null = null;
  /**
   * Where the booted ball is at a tick: in flight, then bouncing on to where it dies, or
   * run back.
   */
  const bootBall: At = (t) => {
    if (!boot || bootTick === null || bootDown === null || t < bootTick) return bootFrom;
    if (fielded && returnAt && t >= bootDown) return returnAt(t);
    if (t < bootDown || !dead) {
      const f = flightAt(bootFlight, bootFrom, boot.at, 1, t - bootTick);
      return [f.x, f.y];
    }
    const f = flightAt('bounce', boot.at, dead.at, 1, t - bootDown);
    return [f.x, f.y];
  };

  /** A lateral: the first man pitches it back to another, who carries it on to the end. */
  const lateral = beatOf(call, 'lateral');
  const lateralTick = lateral ? tickOf(lateral.t) : null;
  /** When the lateral's man has it. */
  const lateralCatch =
    lateral && lateralTick !== null
      ? lateralTick + flightTicks('pitch', lateral.at, lateral.lands, 1)
      : null;
  // Who has the ball after the snap, and from when: the first man to run with it (the
  // opener)...
  const opener: { id: string; from: number; at: Point } | null =
    fielded && boot && bootDown !== null
      ? { id: fielded.by, from: bootDown, at: boot.at }
      : picked && arrive !== null
        ? { id: picked.by, from: arrive, at: pass!.at }
        : caught && arrive !== null
          ? { id: pass!.to, from: arrive, at: pass!.at }
          : handoff
            ? { id: handoff.to, from: tickOf(handoff.t), at: handoff.at }
            : scramble && qb
              ? { id: qb.slot, from: tickOf(scramble.t), at: qbSet }
              : null;
  // ...and the carrier at the end: the lateral's man, from when he has it.
  const carrier: { id: string; from: number; at: Point } | null =
    lateral && lateralCatch !== null
      ? { id: lateral.to, from: lateralCatch, at: lateral.lands }
      : opener;
  /** A snap off his hands: the run he never made is set up, then cut there. */
  const snapMuff = muff !== undefined && !boot;
  // A muff is when the boot comes down, as its flight has it.
  const endTick =
    muff && bootDown !== null
      ? bootDown
      : onside
        ? bootTick
        : end && 't' in end
          ? tickOf(end.t)
          : null;
  /** When the carrier is met: a tackle's first man takes hold (`contact`), else at the end. */
  const hitTick = end?.kind === 'tackle' && end.contact != null ? tickOf(end.contact) : endTick;
  /**
   * The carrier's way from when he has it to where he is met: the end's spot, or `after`
   * yards short of it (yards after contact: from there he drives the first man on to it).
   */
  const metWay: readonly Point[] =
    carrier && end && 'at' in end
      ? shortOf(
          carrier.at,
          [...('via' in end && end.via ? end.via : []), end.at],
          end.kind === 'tackle' && end.contact != null ? (end.after ?? 0) : 0,
        )
      : [];
  const metAt: Point | null = metWay.at(-1) ?? null;
  /** How a punt return ends. */
  const returnEnd = fielded ? end : undefined;
  const landTick =
    missed && arrive !== null ? arrive + flightTicks('loose', pass!.at, missed.lands, 1) : null;
  const spikeRelease = spike && qb ? tickOf(spike.t) + ballMoment('spike', qb.build, false) : null;
  const spikeLand: Point = add(qbSet, [2, 0.4]);
  // A fumble's loose ball is planned after the rest: the down is drawn to the whistle it
  // would have had, and what comes after that waits for the ball (planFumble).
  const plainWhistle = deadFoul
    ? tickOf(deadFoul.t) + 20
    : kickArrive !== null
      ? kickArrive + KICK_AFTER
      : fair && bootDown !== null
        ? bootDown + FAIR_AFTER
        : end?.kind === 'dead'
          ? endTick! + DEAD_AFTER
          : end?.kind === 'incomplete'
            ? landTick! + 10
            : end?.kind === 'spike'
              ? spikeRelease! + flightTicks('loose', add(qbSet, [0.6, 0]), spikeLand, 1) + 10
              : end?.kind === 'kneel'
                ? endTick! + 50
                : end?.kind === 'touchdown' || end?.kind === 'outOfBounds'
                  ? endTick! + 6
                  : end?.kind === 'tackle' && end.whistle != null
                    ? tickOf(end.whistle)
                    : endTick! + 12;
  let whistle = plainWhistle;
  /** The whistle on a fumble: once it is fallen on, or out, or the return ends. */
  const fumbleWhistle =
    runBack && backTick !== null
      ? backTick + (runBack.kind === 'tackle' ? 12 : 6)
      : fumbleTick !== null
        ? fumbleTick + FUMBLE_AFTER
        : null;
  const ticks = (fumbleWhistle ?? plainWhistle) + AFTER;
  /** Where the play ended: the dead-ball spot. */
  const deadSpot: Point = runBack
    ? runBack.at
    : fumble
      ? fumble.lands
      : end?.kind === 'attempt'
        ? [0, 0]
        : end?.kind === 'fairCatch' && boot
          ? boot.at
          : end && 'at' in end
            ? end.at
            : end?.kind === 'incomplete'
              ? [0, 0]
              : qbSet;

  const done = new Map<string, readonly Pose<string>[]>();
  const poseAt = (id: string, t: number): Pose<string> | null => {
    const p = done.get(id);
    return p ? p[Math.max(0, Math.min(p.length - 1, t))]! : null;
  };

  // ---- players ----
  const bouts: Bout[] = [];
  const plans: Plan[] = players.map((p) => ({
    actor: {
      kind: 'player',
      id: p.slot,
      team: team(p.slot),
      pos: p.pos,
      build: p.build,
      skin: p.skin,
    },
    start: p.at,
    facing: team(p.slot) === 'offense' ? 'E' : 'W',
    legs: [],
    acts: [],
    deps: new Set(),
  }));
  const planOf = (slot: string): Plan => plans.find((p) => p.actor.id === slot)!;
  const ref = (plan: Plan, id: string, lead = 0): At => {
    plan.deps.add(id);
    return (t) => {
      const p = poseAt(id, t + lead);
      return p ? [p.x, p.y] : null;
    };
  };

  // Pre-snap: everyone in their stance; the center over the ball.
  const setUntil = deadFoul ? tickOf(deadFoul.t) : (snap ?? SET);
  for (const plan of plans) {
    const a = alignOf(plan.actor.id);
    plan.legs.push({ end: setUntil, face: plan.facing });
    if (a.slot === center.slot) plan.acts.push({ from: 0, to: setUntil, state: 'snap', frame: 0 });
    else plan.acts.push({ from: 0, to: setUntil, state: a.stance });
  }

  /** A dead-ball foul: the fouler moves early, everyone else holds, and all stand up at the whistle. */
  const planFoul = (f: NonNullable<typeof deadFoul>): void => {
    const fouler = planOf(f.by);
    const a = alignOf(f.by);
    const lunge: Point = add(a.at, [team(a.slot) === 'offense' ? 0.6 : -0.6, 0]);
    fouler.legs.push({ end: setUntil + 14, to: lunge, face: fouler.facing });
    fouler.acts.push({ from: setUntil, to: setUntil + 14, state: 'stance2' });
    for (const plan of plans) {
      if (plan !== fouler) {
        const hold =
          plan.actor.id === center.slot
            ? { state: 'snap', frame: 0 }
            : { state: alignOf(plan.actor.id).stance };
        plan.acts.push({ from: setUntil, to: whistle, ...hold });
      }
      plan.legs.push({ end: ticks, face: plan.facing });
    }
  };

  /** Everything from the snap to the end, for a play that was snapped. */
  function planSnap(): void {
    const s = SET;
    const throwing = pass !== undefined;
    // A designed QB run is a quick scramble with no drop: everyone plays it as a run.
    const running = handoff !== undefined || snapMuff || designedRun(call.beats);
    const possession = opener?.from ?? endTick ?? whistle; // the first man to have it

    // Who blocks whom, both ways round.
    const blockerOf = new Map<string, string>();
    for (const [slot, a] of Object.entries(call.assignments))
      if ((a.kind === 'block' || a.kind === 'protect') && a.on) blockerOf.set(a.on, slot);

    const carrierPlan = carrier ? planOf(carrier.id) : null;

    /** Where and when a blocker meets his man (both sides read this), and how the pair drifts. */
    const engagement = (
      slot: string,
    ): { tick: number; until: number; oSpot: Point; dSpot: Point; drift: Point } => {
      const job = call.assignments[slot]!;
      const a = alignOf(slot).at;
      const protect = job.kind === 'protect';
      const on = job.kind === 'block' || job.kind === 'protect' ? job.on : undefined;
      const d = on ? alignOf(on).at : null;
      const oSpot: Point = protect
        ? [a[0] - 1.2, d ? a[1] + (d[1] - a[1]) * 0.3 : a[1]]
        : d
          ? [(a[0] + d[0]) / 2 - GAP / 2, (a[1] + d[1]) / 2]
          : add(a, [0.6, 0]);
      const dSpot = add(oSpot, [GAP, 0]);
      // A puller goes round behind the line, through his pull point.
      const pull = job.kind === 'block' ? job.pull : null;
      const mine = pull ? dist(a, pull) + dist(pull, oSpot) : dist(a, oSpot);
      const travel = Math.max(mine, d ? dist(d, dSpot) : 0);
      const tick = s + Math.max(protect ? 24 : 14, Math.round((travel / 4.5) * HZ));
      const drift: Point =
        job.kind === 'block' ? (job.drive ?? (running ? [1, 0] : [0, 0])) : [-0.8, 0];
      return { tick, until: whistle + 20, oSpot, dSpot, drift };
    };

    const tacklers = end?.kind === 'tackle' ? end.by : [];
    const offenseCarries = carrier ? team(carrier.id) === 'offense' : false;

    // On a run, each receiver stalks a real man from the snap: whoever has him in man, else the
    // nearest man in coverage on his side within STALK_REACH. Never the record's tacklers, a
    // man someone already blocks, or anyone a feat names: they have their own parts.
    const stalks = new Map<string, string>();
    if (running) {
      const busy = new Set<string>([...tacklers, ...blockerOf.keys()]);
      for (const f of call.feats ?? []) {
        if ('by' in f && typeof f.by === 'string') busy.add(f.by);
        if ('on' in f && typeof f.on === 'string') busy.add(f.on);
      }
      const covering = call.defense.players.filter((d) => {
        const j = call.assignments[d.slot];
        return (j?.kind === 'zone' || j?.kind === 'man') && !busy.has(d.slot);
      });
      const receivers = call.offense.players
        .filter((r) => call.assignments[r.slot]?.kind === 'route' && r.slot !== carrier?.id)
        .sort((x, y) => Math.abs(y.at[1]) - Math.abs(x.at[1]));
      const taken = new Set<string>();
      for (const r of receivers) {
        const onHim = covering.find((d) => {
          const j = call.assignments[d.slot];
          return j?.kind === 'man' && j.on === r.slot && !taken.has(d.slot);
        });
        const near = covering
          .filter(
            (d) =>
              !taken.has(d.slot) &&
              dist(d.at, r.at) <= STALK_REACH &&
              (Math.sign(d.at[1]) === Math.sign(r.at[1]) || Math.abs(d.at[1] - r.at[1]) < 6),
          )
          .sort((x, y) => dist(x.at, r.at) - dist(y.at, r.at))[0];
        const man = onHim ?? near;
        if (man) {
          stalks.set(r.slot, man.slot);
          taken.add(man.slot);
        }
      }
    }

    /**
     * How the bout against `rusher` ends, from the beats: the sacker and a blocked tackler win
     * theirs (they had to get free); a block marked `pancake` wins for the blocker. When it tips
     * (`decide`), when they part (`release`), and which way the winner goes (`side`), with where
     * each is meanwhile on the plan (`oAt`, `dAt`) and at the parting (`oEnd`, `dEnd`).
     */
    /** Ticks for a freed tackler to get from `from` to the tackle, at TACKLE_PACE (complete.py). */
    const reachIn = (slot: string, from: Point): number =>
      end && 'at' in end ? Math.ceil((dist(from, end.at) / (topOf(slot) * TACKLE_PACE)) * HZ) : 0;
    const resultOf = (rusher: string) => {
      const blocker = blockerOf.get(rusher);
      if (!blocker) return null;
      const e = engagement(blocker);
      const job = call.assignments[blocker]!;
      const sacker = sack?.by === rusher;
      const presser = pressure?.by === rusher && pressTick !== null;
      const tackles = tacklers.includes(rusher) && offenseCarries && endTick !== null;
      // Holding: beaten, the blocker grabs his man at the foul and keeps him to the whistle.
      const grab =
        foul && !foul.dead && foul.foul.includes('holding') && foul.by === blocker
          ? tickOf(foul.t)
          : null;
      const held = grab !== null && !(sacker || tackles || presser) && grab < whistle - SLIP;
      const pancake = job.kind === 'block' && job.finish === 'pancake';
      const winner: 'blocker' | 'rusher' | null =
        sacker || tackles || presser ? 'rusher' : pancake && !held ? 'blocker' : null;
      let release = sacker
        ? tickOf(sack.t) - Math.max(45, reachIn(rusher, e.dSpot))
        : held
          ? grab!
          : presser
            ? pressTick! - 45
            : tackles
              ? Math.min(
                  (tacklers[0] === rusher ? hitTick! : endTick!) -
                    Math.max(TACKLE_LEAD, reachIn(rusher, e.dSpot)),
                  possession + 30,
                )
              : pancake
                ? Math.min(whistle, (running ? possession : e.tick) + 40)
                : offenseCarries
                  ? Math.min(whistle, possession + 50)
                  : picked
                    ? Math.min(whistle, possession + 10)
                    : whistle + 20;
      // A screen: he lets his man by at his release.
      const screened =
        job.kind === 'protect' && job.release != null && !(sacker || presser || held || tackles);
      if (screened && job.kind === 'protect') release = tickOf(job.release!);
      // A decided bout takes time to tip and part: never a winner gone in a tick.
      release = Math.max(e.tick + (winner ? 24 : 2), Math.min(release, e.until));
      const decide = winner ? Math.max(e.tick + 1, Math.min(release - 1, release - 36)) : release;
      const oAt = (t: number): Point =>
        lerp(
          e.oSpot,
          add(e.oSpot, e.drift),
          Math.max(0, Math.min(1, (t - e.tick) / Math.max(1, e.until - e.tick))),
        );
      const dAt = (t: number): Point => add(oAt(t), [GAP, 0]);
      const target: Point | null = sacker
        ? sack.at
        : presser
          ? qbSet
          : tackles && end && 'at' in end
            ? end.at
            : null;
      const o = oAt(decide);
      const side = sign(
        (target ? target[1] - o[1] : alignOf(rusher).at[1] - alignOf(blocker).at[1]) || 1,
      );
      const [oEnd, dEnd]: [Point, Point] =
        winner === 'rusher'
          ? [add(o, [-0.5, -0.5 * side]), add(o, [-0.3, 1.3 * side])]
          : winner === 'blocker'
            ? [add(o, [1, 0.3 * side]), add(dAt(decide), [1.3, 0.4 * side])]
            : [oAt(release), dAt(release)];
      // Held: the rusher half past him toward the ball, the blocker sat back on his jersey.
      const dHeld = add(oEnd, [-0.2, 1.1 * side]);
      const oHeld = add(oEnd, [-0.4, 0.2 * side]);
      return {
        e,
        blocker,
        winner,
        decide,
        release,
        side,
        oAt,
        dAt,
        oEnd,
        dEnd,
        held,
        oHeld,
        dHeld,
        screened,
      };
    };
    /** Inside the field, with room to spare: yards across, relative to the ball. */
    const inField = (y: number): number =>
      Math.max(
        -HALF_WIDTH + 1.5 - call.situation.hash,
        Math.min(HALF_WIDTH - 1.5 - call.situation.hash, y),
      );
    /**
     * A receiver past the end of his route, until `until`: he never stands. A step back toward
     * the quarterback, then across and back about three yards a second, eyes on the passer.
     */
    /** To `to` from `from`; across the passer's spot, round behind him (BACK_CLEAR off). */
    const behindPasser = (from: Point, to: Point): Point[] => {
      const d = sub(to, from);
      const n = Math.hypot(d[0], d[1]);
      if (n < 0.1) return [to];
      const k = Math.max(
        0,
        Math.min(1, ((qbSet[0] - from[0]) * d[0] + (qbSet[1] - from[1]) * d[1]) / (n * n)),
      );
      const near = add(from, scale(d, k));
      if (k <= 0 || k >= 1 || dist(near, qbSet) >= BACK_CLEAR) return [to];
      return [add(qbSet, [-BACK_CLEAR - 0.3, 0]), to];
    };
    const workOpen = (from: Point, t0: number, until: number, side?: number): Leg[] => {
      const legs: Leg[] = [];
      // Eyes on where the passer sets (not on him: he may follow this receiver later).
      const eyes: Face = { toward: () => qbSet };
      let at = from;
      let t = t0;
      // First toward the middle of the field, then back and forth; a back in the backfield
      // toward `side` (the catch), never back across the passer's line (BACK_CLEAR off it).
      const back = side !== undefined && from[0] < qbSet[0] + 3;
      let dir = back ? side : sign(-(from[1] + call.situation.hash) || 1);
      const clear = (y: number): number =>
        !back
          ? y
          : side > 0
            ? Math.max(y, qbSet[1] + BACK_CLEAR)
            : Math.min(y, qbSet[1] - BACK_CLEAR);
      for (let i = 0; t < until; i++) {
        const span = 50 + ((i * 7) % 20);
        const end = Math.min(until, t + span);
        const k = (end - t) / span;
        const deep = i === 0 ? 1.5 : 0.3;
        const next: Point = [
          Math.max(Math.min(from[0], 1), at[0] - deep * k),
          clear(inField(at[1] + dir * 3 * k)),
        ];
        legs.push({ end, to: next, face: eyes });
        at = next;
        t = end;
        dir = -dir as 1 | -1;
      }
      return legs;
    };
    /**
     * The passer in the pocket from `t0` to `t1`: feet alive, climbing and sliding a step at
     * a time, arriving at `to` exactly (where he throws, is sacked or takes off).
     */
    const pocket = (from: Point, to: Point, t0: number, t1: number): Leg[] => {
      const legs: Leg[] = [];
      const steps = Math.max(1, Math.floor((t1 - t0) / 45));
      for (let i = 1; i <= steps; i++) {
        const base = lerp(from, to, i / steps);
        const step: Point = i === steps ? to : add(base, [((i * 5) % 3) * 0.3, i % 2 ? 0.7 : -0.7]);
        legs.push({ end: Math.round(t0 + ((t1 - t0) * i) / steps), to: step, face: 'E' });
      }
      return legs;
    };
    /**
     * Going with the ball carrier, `ahead` yards in front of him (behind when negative, the
     * way he is going) and `side` yards across: a point that moves with him, so whoever keeps
     * to it moves whenever he does, and never stops short and stands.
     */
    /**
     * To the mesh by the fake's moment, reaching for it and never with it (the frames up to
     * where it would be his, held): the tick he is done and goes on.
     */
    const takeFake = (plan: Plan, build: BuildName, fake: Fake): number => {
      const f = tickOf(fake.t);
      const take = f - ballMoment('takeHandoff', build, true);
      const took = Math.max(f, take + durationOf('takeHandoff', build));
      plan.legs.push({ end: f, to: fake.at });
      plan.acts.push({ from: take, to: f, state: 'takeHandoff', since: take });
      const empty = frameOf('takeHandoff', build, f - take - 1);
      plan.acts.push({ from: f, to: took, state: 'takeHandoff', frame: empty });
      return took;
    };
    const convoy = (plan: Plan, ahead: number, side: number, speed: number): Leg | null => {
      if (!carrier) return null;
      const dir = team(carrier.id) === 'offense' ? 1 : -1;
      const at = ref(plan, carrier.id, 15);
      return {
        end: endTick ?? whistle,
        follow: {
          at: (t) => {
            const p = at(t);
            return p ? [p[0] + ahead * dir, inField(p[1] + side)] : null;
          },
          // Never quicker than the carrier: a teammate keeps his own share of his pace.
          speed: Math.min(speed, (carrierPace ?? speed) * shareOf(plan.actor.id)),
          near: 0.3,
        },
        face: 'travel',
      };
    };
    /** After an interception: the defense goes with the ball, ahead and around the carrier. */
    const escort = (plan: Plan, spread: number): void => {
      const top = topOf(plan.actor.id);
      const leg = convoy(plan, 5, (spread - 1.2) * 3, top * 0.9);
      if (leg) plan.legs.push(leg);
    };
    /**
     * Coming at a return from in front: to where he will be a little later (later the wider
     * `spread`), a step or two off his way, and from there after him once he is by.
     */
    const headOff = (plan: Plan, spread: number): void => {
      if (!carrier) return;
      const last = endTick ?? whistle;
      const meet = Math.min(last, carrier.from + 40 + spread * 25);
      runLegs ??= carrierLegs();
      const at = spotAt(carrier.at, runLegs, carrier.from, meet) ?? carrier.at;
      const spot: Point = [at[0], inField(at[1] + (spread % 2 ? 1 : -1) * (2.5 + spread))];
      plan.legs.push({
        end: meet,
        follow: { at: () => spot, speed: topOf(plan.actor.id), near: 0.3 },
        face: { toward: ref(plan, carrier.id) },
      });
      if (meet < last) pursue(plan, last, spread * 0.5);
    };
    /**
     * A tackler from tick `from` to the hit: with long to wait, he chases the carrier first,
     * then closes the last few yards to `hit` on the tackle's tick.
     */
    const chaseThenHit = (plan: Plan, from: number, hit: Point, until: number): void => {
      const top = topOf(plan.actor.id);
      const burst = burstOf(plan.actor.id);
      if (carrier && burst && tickOf(burst.start) > from) {
        // A chase-down: after a point CHASE_TRAIL behind him, then flat out to the tackle.
        const now = ref(plan, carrier.id);
        const before = ref(plan, carrier.id, -6);
        plan.legs.push({
          end: tickOf(burst.start),
          follow: {
            at: (t) => {
              const [p, q] = [now(t), before(t)];
              if (!p || !q) return p;
              const d = sub(p, q);
              return Math.hypot(d[0], d[1]) < 0.05 ? p : sub(p, scale(unit(d), CHASE_TRAIL));
            },
            speed: top,
            near: 0,
          },
          face: 'travel',
        });
      } else if (carrier && until - from > 90) {
        // At the carrier at first, then more and more at the spot where he meets him, kept
        // SHADOW_OFF off him, less and less, on his own side; then in for the hit, quick.
        const at = ref(plan, carrier.id, 15);
        const now = ref(plan, carrier.id);
        const close = until - SHADOW_IN;
        plan.legs.push({
          end: close,
          follow: {
            at: (t, me) => {
              // Pressed for time, straight there: no curve by way of the carrier.
              if (dist(me, hit) >= (top * TIGHT * (until - t)) / HZ) return hit;
              const p = at(t);
              const q = p ? lerp(p, hit, Math.min(1, (t - from) / (close - from))) : hit;
              const c = now(t);
              const keep = SHADOW_OFF * Math.min(1, Math.max(0, (close - t) / SHADOW_CLOSE));
              if (!c || dist(q, c) >= keep) return q;
              const off = dist(me, c) > 0.05 ? sub(me, c) : sub(q, c);
              const kept = add(c, scale(unit(off), keep));
              // Only while he can still be at the spot in time from there.
              return dist(kept, hit) <= (top * 0.8 * (until - t)) / HZ ? kept : q;
            },
            speed: top,
            near: 0.5,
          },
          face: 'travel',
        });
      }
      plan.legs.push({ end: until, to: hit, face: { toward: ref(plan, carrier!.id) } });
    };
    /**
     * Where a zone defender at `spot` wants to be: a step deeper than the receiver whose route
     * ends nearest the spot (a spare, already paired off, brackets him from his own side), but
     * never more than `ZONE_LEASH` from it; a deep zone's man keeps his depth, coming up no
     * more than DEEP_GIVE, and an underneath one stays under (UNDER_MAX).
     */
    const leaning = (plan: Plan, spot: Point, leash = ZONE_LEASH): At => {
      const mark = zoneMark(spot, plan.actor.id);
      if (!mark) return (t) => shuffle(spot, t);
      const rec = ref(plan, mark);
      // A spare brackets: he keeps BRACKET off the receiver, on the side his spot is from where
      // the route ends (fixed: as the receiver runs past the spot he stays on his side).
      const o = call.offense.players.find((p) => p.slot === mark)!;
      const j = call.assignments[mark];
      const end = j?.kind === 'route' ? add(o.at, j.path.at(-1) ?? [0, 0]) : o.at;
      const toSpot = sub(spot, end);
      const off = spares.has(plan.actor.id) && Math.hypot(toSpot[0], toSpot[1]) > 0.1;
      return (t) => {
        const r = rec(t);
        if (!r) return shuffle(spot, t);
        const at = off ? add(r, scale(unit(toSpot), BRACKET)) : add(r, [1.2, 0]);
        const lean = sub(at, spot);
        const cap = Math.max(0, UNDER_MAX - spot[0]);
        // Held under, he lets the receiver by to his side, never in his path (where the
        // crowd would shove him deep).
        const side = sign(spot[1] - r[1] || 1);
        const by = Math.abs(spot[1] + lean[1] - r[1]) < UNDER_SIDE;
        const want: Point =
          spot[0] >= DEEP_ZONE
            ? [Math.max(lean[0], -DEEP_GIVE), lean[1]]
            : lean[0] <= cap
              ? lean
              : [cap, by ? r[1] + side * UNDER_SIDE - spot[1] : lean[1]];
        const d = Math.hypot(want[0], want[1]);
        return d > leash ? shuffle(add(spot, scale(want, leash / d)), t) : add(spot, want);
      };
    };
    /**
     * The receiver each zone defender leans toward. Every receiver first gets the nearest
     * defender not yet taken (nearest pairs first), so none is left alone; then the spare
     * defenders take whoever is nearest their spots.
     */
    const spares = new Set<string>();
    const zoneMarks = (() => {
      const ends = call.offense.players.flatMap((o) => {
        const j = call.assignments[o.slot];
        return j?.kind === 'route'
          ? [{ slot: o.slot, end: add(o.at, j.path.at(-1) ?? [0, 0]) }]
          : [];
      });
      const spots = call.defense.players.flatMap((d) => {
        const j = call.assignments[d.slot];
        return j?.kind === 'zone' ? [{ slot: d.slot, spot: j.at }] : [];
      });
      const pairs = ends
        .flatMap((r) => spots.map((d) => ({ r: r.slot, d: d.slot, gap: dist(r.end, d.spot) })))
        .sort((a, b) => a.gap - b.gap);
      const out = new Map<string, string>();
      const covered = new Set<string>();
      for (const p of pairs)
        if (!out.has(p.d) && !covered.has(p.r)) {
          out.set(p.d, p.r);
          covered.add(p.r);
        }
      for (const p of pairs)
        if (!out.has(p.d)) {
          out.set(p.d, p.r);
          spares.add(p.d);
        }
      return out;
    })();
    /** The receiver a defender whose spot is `spot` leans toward (not a zone of his own: nearest). */
    const zoneMark = (spot: Point, slot?: string): string | undefined => {
      const marked = slot ? zoneMarks.get(slot) : undefined;
      if (marked) return marked;
      let best: string | undefined;
      let bestD = Infinity;
      for (const o of call.offense.players) {
        const j = call.assignments[o.slot];
        if (j?.kind !== 'route') continue;
        const d = dist(add(o.at, j.path.at(-1) ?? [0, 0]), spot);
        if (d < bestD) [best, bestD] = [o.slot, d];
      }
      return best;
    };
    /**
     * A pursuer who is not the tackler: after the carrier, then jockeying for an angle a few
     * yards off him (his side of the carrier, swinging), never parked beside him.
     */
    /** The carrier's average pace on his run, yd/s (null with no run). */
    const carrierPace = ((): number | null => {
      if (!carrier || !end || !('at' in end) || hitTick === null) return null;
      const pts = [carrier.at, ...metWay];
      const len = pts.slice(1).reduce((acc, p, i) => acc + dist(pts[i]!, p), 0);
      // Up to the hit: held up after it, he is going nowhere, but the rest still come.
      return Math.max(FOLLOW_MIN, (len / Math.max(1, hitTick - carrier.from)) * HZ);
    })();
    /**
     * A chaser who is not the record's tackler: he may not catch the carrier, so he runs at
     * no more than his own share (CHASE_SHARE, by his slot) of the carrier's pace, after a
     * point behind or beside him (never in front), `spread` further out the more there are.
     * Behind, he keeps his distance or falls away; coming from in front, he whiffs as the
     * carrier goes by, then trails.
     */
    const pursue = (plan: Plan, until: number, spread: number): void => {
      if (!carrier) return;
      const id = plan.actor.id;
      const top = topOf(id);
      const now = ref(plan, carrier.id);
      const before = ref(plan, carrier.id, -6);
      const r = 3 + spread;
      const from = plan.legs.at(-1)?.end ?? 0;
      const phase = (alignOf(id).at[1] * 7) % 6;
      const side = shareOf(id) > (CHASE_SHARE[0] + CHASE_SHARE[1]) / 2 ? 1 : -1;
      const at: At = (t) => {
        const [p, q] = [now(t), before(t)];
        if (!p) return null;
        const d = q ? sub(p, q) : ([0, 0] as Point);
        const back = Math.hypot(d[0], d[1]) < 0.05 ? Math.PI : Math.atan2(-d[1], -d[0]);
        // Behind him, swung out to one side and back again: never more than 70 degrees,
        // and further back as it goes on: he is losing ground.
        const a = back + side * (0.5 + 0.7 * Math.sin(t * 0.03 + phase));
        const off = r + (FALL_AWAY * Math.max(0, t - from)) / HZ;
        return [p[0] + off * Math.cos(a), inField(p[1] + off * Math.sin(a))];
      };
      plan.legs.push({
        end: until,
        follow: { at, speed: Math.min(top, (carrierPace ?? top) * shareOf(id)), near: 0.3 },
        face: 'travel',
      });
    };

    /**
     * Where the ball is, as a man watching it sees it, from its story (no one's simulated
     * poses, so it makes no dependency): the passer's spot, where a pass is going, the
     * carrier along his run.
     */
    let runLegs: Leg[] | null = null;
    const ballAt: At = (t) => {
      if (carrier && t >= carrier.from) {
        runLegs ??= carrierLegs();
        return spotAt(carrier.at, runLegs, carrier.from, t) ?? runLegs.at(-1)?.to ?? carrier.at;
      }
      if (pass && release !== null && t >= release) return pass.at;
      return call.qb && t >= tickOf(call.qb.t) ? throwFrom : qbSet;
    };

    // The carrier's run, after he has the ball.
    const carrierLegs = (): Leg[] => {
      if (!carrier || !end || !('at' in end) || endTick === null || hitTick === null) return [];
      const via = 'via' in end && end.via ? end.via : [];
      const burst = burstOf(carrier.id);
      // His time to spare, spent before the open field: waiting at the hole, dragging a man.
      const wait =
        handoff?.to === carrier.id && dist(handoff.at, carrier.at) < 0.01 ? handoff.wait : null;
      const waits = wait
        ? [{ at: dist(carrier.at, via[0] ?? end.at), ticks: Math.round(wait * HZ) }]
        : [];
      // ...and stumbling, off balance, or juggling the catch, slowed, for a chaser to close.
      const drags = [
        ...(call.feats ?? []).flatMap((f) =>
          f.kind === 'brokenTackle' && f.by === carrier.id && f.drag
            ? [{ tick: tickOf(f.t), ticks: Math.round(f.drag * HZ), yards: f.drag * DRAG_PACE }]
            : [],
        ),
        ...staggers(call)
          .filter((s) => s.by === carrier.id)
          .map((s) => ({ tick: s.from, ticks: s.to - s.from, yards: s.yards })),
      ];
      const run =
        waits.length || drags.length
          ? profiled(carrier.at, metWay, carrier.from, hitTick, waits, drags, { ball: true })
          : burst
            ? paced(
                carrier.at,
                metWay,
                carrier.from,
                hitTick,
                [tickOf(burst.start), tickOf(burst.end)],
                { ball: true },
              )
            : along(carrier.at, metWay, carrier.from, hitTick, { ball: true });
      // Met at his furthest point, or short of it: held up and driven till he goes down
      // (on to his furthest point, or back, if `down`).
      if (end.kind !== 'tackle' || hitTick >= endTick) return run;
      return [...run, { end: endTick, to: end.down ?? end.at, ball: true }];
    };
    const dives = (id: string): boolean =>
      (call.feats ?? []).some((f) => f.kind === 'dive' && f.by === id);
    const reaches = (id: string): boolean =>
      (call.feats ?? []).some((f) => f.kind === 'reach' && f.by === id);
    const finish = (plan: Plan, build: BuildName): void => {
      for (const s of staggers(call).filter((x) => x.by === plan.actor.id))
        plan.acts.push({ from: s.from, to: s.to, state: s.kind, since: s.from });
      if (!end || endTick === null || !('at' in end)) return;
      if (end.kind === 'tackle' && hitTick !== null && hitTick < endTick) {
        // Held up: on his feet, the ball covered, wrapped up and driven.
        plan.acts.push({ from: hitTick, to: endTick, state: 'heldUp' });
      }
      if (end.kind === 'tackle' || end.kind === 'sack') {
        plan.acts.push({
          from: endTick,
          to: endTick + durationOf('tackled', build),
          state: 'tackled',
        });
        plan.acts.push({
          from: endTick + durationOf('tackled', build),
          to: whistle + PILE_UP,
          state: 'down',
        });
        plan.acts.push({
          from: whistle + PILE_UP,
          to: whistle + PILE_UP + durationOf('getUp', build),
          state: 'getUp',
        });
        plan.legs.push({ end: ticks });
      } else if (end.kind === 'outOfBounds') {
        const prev = carrierLegs().at(-2)?.to ?? carrier?.at ?? end.at;
        plan.legs.push({
          end: endTick + 40,
          to: add(end.at, scale(unit(sub(end.at, prev)), 3)),
          ball: true,
        });
        plan.legs.push({ end: ticks });
      } else if (end.kind === 'touchdown' && dives(plan.actor.id)) {
        // Over the top: he leaves his feet DIVE_LEAD ticks out, lands across the line on
        // the touchdown, lies there with the ball held out, then gets up to celebrate.
        const flat = endTick + 24;
        const up = flat + 16 + durationOf('getUp', build);
        plan.acts.push(
          { from: endTick - DIVE_LEAD, to: flat, state: 'diveOver', since: endTick - DIVE_LEAD },
          { from: flat, to: flat + 16, state: 'down' },
          { from: flat + 16, to: up, state: 'getUp' },
          { from: up, to: ticks, state: 'celebrate' },
        );
        plan.legs.push({ end: ticks, ball: true });
      } else if (end.kind === 'touchdown' && reaches(plan.actor.id)) {
        // Met at the goal line: he lunges with the ball held out as he is hit, lands across
        // the line on the touchdown, lies there a moment, then gets up to celebrate.
        const lunge = endTick - REACH_LEAD;
        const flat = Math.max(endTick + 6, lunge + durationOf('diveOver', build));
        const up = flat + 20 + durationOf('getUp', build);
        plan.acts.push(
          { from: lunge, to: flat, state: 'diveOver', since: lunge },
          { from: flat, to: flat + 20, state: 'down' },
          { from: flat + 20, to: up, state: 'getUp' },
          { from: up, to: ticks, state: 'celebrate' },
        );
        plan.legs.push({ end: ticks, ball: true });
      } else if (end.kind === 'touchdown') {
        // On over the line the way he was going: a return or a pick six goes the other way.
        const way = carrier && team(carrier.id) === 'defense' ? -3 : 3;
        plan.legs.push({ end: endTick + 30, to: add(end.at, [way, 0]), ball: true });
        plan.legs.push({ end: ticks });
        plan.acts.push({ from: endTick + 30, to: ticks, state: 'celebrate' });
      }
    };

    /** Where a rusher meets the passer: at him for a hit, a step short for pressure. */
    const pressSpot = (side: number): Point =>
      escapeTick !== null
        ? add(qbSet, [0.6, 0.5 * side])
        : add(throwFrom, pressure?.hit ? [0.6, 0.5 * side] : [1.2, 0.7 * side]);
    /** A rusher at the passer: the hit (the tackle, into him), then after the play. */
    const onPasser = (plan: Plan, build: BuildName): void => {
      let k = pressTick!;
      if (escapeTick !== null) {
        // He lunges for the passer, who is gone: down where the passer stood, then up.
        const dive = k - 8;
        const flat = dive + durationOf('diveTackle', build);
        const lands = add(qbSet, [-0.6, 0]);
        plan.legs.push({
          end: dive + 16,
          follow: { at: () => lands, speed: topOf(plan.actor.id), near: 0 },
        });
        plan.acts.push(
          { from: dive, to: flat, state: 'diveTackle', since: dive },
          { from: flat, to: flat + 18, state: 'down' },
          { from: flat + 18, to: flat + 18 + durationOf('getUp', build), state: 'getUp' },
        );
        k = flat + 18 + durationOf('getUp', build);
        plan.legs.push({ end: k });
        afterPass(plan, k);
        return;
      }
      if (pressure?.hit) {
        const c = contactOf(build);
        plan.acts.push({
          from: k - c,
          to: k - c + durationOf('tackle', build),
          state: 'tackle',
          since: k - c,
        });
        k = k - c + durationOf('tackle', build);
        plan.legs.push({ end: k });
      }
      afterPass(plan, k);
    };
    /** Free of the pocket once the ball is out: after the carrier, or after the ball. */
    const afterPass = (plan: Plan, from: number): void => {
      if (from < whistle && offenseCarries) pursue(plan, endTick ?? whistle, (spread++ % 4) * 0.4);
      else if (from < whistle && picked) escort(plan, (spread++ % 4) * 0.8);
      else if (from < whistle && pass)
        plan.legs.push({
          end: whistle,
          follow: { at: () => pass.at, speed: 3, near: 8 },
          face: { toward: () => pass.at },
        });
      plan.legs.push({ end: ticks });
    };

    /**
     * The man with the ball runs it to the end; or, the first of a lateral, to where he
     * pitches it back, then on a few steps and with the play.
     */
    const carry = (plan: Plan, build: BuildName): void => {
      if (!lateral || lateralTick === null || !opener || plan.actor.id !== lateral.by) {
        plan.legs.push(...carrierLegs());
        finish(plan, build);
        return;
      }
      plan.legs.push(...along(opener.at, [lateral.at], opener.from, lateralTick, { ball: true }));
      const leave = lateralTick - ballMoment('handoff', build, false);
      plan.acts.push({
        from: leave,
        to: leave + durationOf('handoff', build),
        state: 'handoff',
        since: leave,
      });
      plan.legs.push({ end: lateralTick + 20, to: add(lateral.at, [1.5, 0]) });
      const lead = convoy(plan, 3, 3 * sign(lateral.at[1] - lateral.lands[1] || 1), 6);
      if (lead) plan.legs.push(lead);
      plan.legs.push({ end: ticks });
    };

    /**
     * The lateral's man, from `there`: with the first man once he has it, trailing him as the
     * pitch will find him (at `lands` as it goes; at his top speed, complete.py having timed
     * it at LATERAL_PACE). From `drift` (the end of a route) until the first man has it he
     * comes across toward that spot; else he waits there. Then he has it and runs it on.
     */
    const takeLateral = (plan: Plan, build: BuildName, there: Point, drift: number | null) => {
      if (!lateral || lateralCatch === null || lateralTick === null) return;
      const top = topOf(plan.actor.id);
      const off = sub(lateral.lands, lateral.at);
      const trail = (t: number): Point => {
        if (!opener || t >= lateralTick) return lateral.lands;
        if (t < opener.from) {
          if (drift === null) return there;
          const k = (t - drift) / Math.max(1, opener.from - drift);
          return lerp(there, add(opener.at, off), Math.max(0, Math.min(1, k)));
        }
        const k = (t - opener.from) / Math.max(1, lateralTick - opener.from);
        return add(lerp(opener.at, lateral.at, k), off);
      };
      plan.legs.push({ end: lateralCatch, follow: { at: trail, speed: top, near: 0 } });
      const reach = lateralCatch - ballMoment('catch', build, true);
      plan.acts.push({
        from: reach,
        to: reach + durationOf('catch', build),
        state: 'catch',
        since: reach,
      });
      plan.legs.push(...carrierLegs());
      finish(plan, build);
    };

    // A punt or a kickoff: its own story, a return drawn with the run's helpers.
    const ret = { legs: carrierLegs, finish, chaseThenHit, pursue, escort, headOff };
    if (punted && punter && bootTick !== null && puntCaught !== null && bootDown !== null) {
      returnAt = ballAt;
      planPunt(bootTick, puntCaught, bootDown, punter, punted.at, dead?.at ?? punted.at, ret);
      return;
    }
    if (kickedOff && bootTick !== null && bootDown !== null) {
      returnAt = ballAt;
      planKickoff(bootTick, bootDown, kickedOff.at, ret);
      return;
    }

    // ---- the quarterback ----
    if (qb) {
      const plan = planOf(qb.slot);
      const b = qb.build;
      const got = shotgun ? s + snapFlight : s;
      if (shotgun) plan.acts.push({ from: s, to: got, state: 'shotgun' });
      else plan.acts.push({ from: s, to: s + 8, state: 'takeSnap', frame: 0 });
      const took = shotgun ? got : s + 8;
      const gathered = bobble ? Math.max(took + 12, tickOf(bobble.gathered)) : null;
      if (bobble && gathered !== null) {
        // Off his hands as it reaches him: he steps to it and bends to gather it in.
        const to = sub(qb.at, bobble.at);
        const step = add(bobble.at, scale(unit(dist(to, [0, 0]) > 0 ? to : [-1, 0]), 0.6));
        plan.legs.push(
          { end: took + 4 },
          { end: gathered - 10, to: step, face: { toward: () => bobble.at } },
          { end: gathered, face: { toward: () => bobble.at } },
        );
        plan.acts.push({ from: gathered - 12, to: gathered, state: 'downBall' });
      }
      const after = gathered ?? took;
      if (snapMuff && endTick !== null) {
        // Where he took it, till it is off his hands (the loose ball takes him from there).
        plan.legs.push({ end: endTick });
      } else if (kneel) {
        const k = tickOf(kneel.t);
        plan.legs.push({ end: k });
        plan.acts.push({ from: after, to: k, state: 'takeSnap', since: s });
        plan.acts.push({ from: k, to: ticks, state: 'kneel', since: k });
        plan.legs.push({ end: ticks });
      } else if (spike) {
        const k = tickOf(spike.t);
        plan.legs.push({ end: k });
        plan.acts.push({ from: after, to: k, state: 'takeSnap', since: s });
        plan.acts.push({ from: k, to: k + durationOf('spike', b), state: 'spike', since: k });
        plan.legs.push({ end: ticks });
      } else if (handoff) {
        const h = tickOf(handoff.t);
        const leave = ballMoment('handoff', b, false);
        const side = sign(handoff.at[1] || 1);
        const stand: Point = add(handoff.at, [0.3, -0.9 * side]);
        plan.legs.push({ end: h - leave, to: stand, face: 'travel' });
        plan.acts.push({ from: after, to: h - leave, state: 'drop' });
        const back = lateral?.to === qb.slot;
        plan.legs.push({
          end: h - leave + durationOf('handoff', b),
          // (The back's lateral to him: he must not wait on the back, who waits on him.)
          face: back ? { toward: () => handoff.at } : { toward: ref(plan, handoff.to) },
        });
        plan.acts.push({
          from: h - leave,
          to: h - leave + durationOf('handoff', b),
          state: 'handoff',
        });
        if (back) {
          // A pitch back to him to come: he goes with the play, to take it.
          takeLateral(plan, b, stand, null);
        } else {
          // The fake: carry on back as if he still had it, then follow the play.
          plan.legs.push({ end: h + 60, to: add(stand, [-3.5, -1.5 * side]) });
          const trail = endTick !== null && endTick > h + 60 ? convoy(plan, -8, 0, 3.5) : null;
          if (trail) plan.legs.push(trail);
          plan.legs.push({ end: ticks });
        }
      } else if (throwing && release !== null) {
        const set = call.qb ? tickOf(call.qb.t) : after + 30;
        const wind = release - ballMoment('throw', b, false);
        const fake = call.qb?.fake;
        let dropFrom = after;
        if (fake) {
          // The fake: to the mesh as on a run, the ball held out to the back and kept.
          // (An RPO's quick ride starts the pose partway in, as soon as he has the snap.)
          const leave = ballMoment('handoff', b, false);
          const f = tickOf(fake.t) - leave;
          const start = Math.max(f, after);
          const side = sign(fake.at[1] || 1);
          const stand = add(fake.at, [0.3, -0.9 * side]);
          plan.legs.push({ end: Math.max(start, after + 4), to: stand, face: 'travel' });
          if (start > after) plan.acts.push({ from: after, to: start, state: 'drop' });
          dropFrom = Math.max(f + leave, tickOf(fake.kept));
          plan.legs.push({ end: dropFrom, face: { toward: ref(plan, fake.to) } });
          // Held out at its moment, kept: never the frames that give it up.
          plan.acts.push({ from: start, to: f + leave, state: 'handoff', since: f });
          const held = frameOf('handoff', b, leave - 1);
          plan.acts.push({ from: f + leave, to: dropFrom, state: 'handoff', frame: held });
        }
        plan.legs.push({ end: set, to: qbSet, face: 'E' });
        plan.acts.push({ from: dropFrom, to: set, state: 'drop' });
        const out = call.qb?.out;
        if (out && escapeTick !== null) {
          // Set, the rusher on him: he cuts away from the lunge and runs it out.
          const e = escapeTick;
          plan.legs.push({ end: e - 4, to: qbSet, face: 'E' });
          plan.acts.push({ from: set, to: e - 4, state: 'pocket' });
          plan.acts.push({
            from: e - 4,
            to: e - 4 + durationOf('cut', b),
            state: 'cut',
            since: e - 4,
            hand: out[1] > qbSet[1] ? 'right' : 'left',
          });
          plan.legs.push({ end: wind - 6, to: out, face: 'travel', ball: true });
          plan.acts.push({ from: e - 4 + durationOf('cut', b), to: wind, state: 'carry' });
          plan.legs.push({ end: wind, face: { toward: () => pass!.at } });
        } else if (out) {
          // Out of the pocket: he runs it out to the side, then squares up to throw.
          plan.legs.push({ end: wind - 6, to: out, face: 'travel', ball: true });
          plan.acts.push({ from: set, to: wind, state: 'carry' });
          plan.legs.push({ end: wind, face: { toward: () => pass!.at } });
        } else {
          plan.legs.push(...pocket(qbSet, qbSet, set, wind - 12));
          plan.legs.push({ end: wind, face: { toward: () => pass!.at } });
          plan.acts.push({ from: set, to: wind, state: 'pocket' });
        }
        const thrown = wind + durationOf('throw', b);
        plan.legs.push({ end: thrown, face: { toward: () => pass!.at } });
        // Hit as it goes: down, and up again while the play runs on.
        let upright = thrown;
        if (pressure?.hit && pressTick !== null) {
          const fall = pressTick + durationOf('tackled', b);
          const up = Math.max(fall + 30, Math.min(whistle + 50, pressTick + 120));
          upright = up + durationOf('getUp', b);
          plan.acts.push(
            { from: pressTick, to: fall, state: 'tackled' },
            { from: fall, to: up, state: 'down' },
            { from: up, to: upright, state: 'getUp' },
          );
          plan.legs.push({ end: upright });
        }
        // He watches it, then follows the play down the field, or drifts after the ball.
        const trail = caught && upright < (endTick ?? whistle) ? convoy(plan, -7, 0, 3.5) : null;
        if (trail) plan.legs.push(trail);
        else if (upright < whistle)
          plan.legs.push({
            end: whistle,
            follow: { at: () => pass!.at, speed: 2.5, near: 12 },
            face: { toward: () => pass!.at },
          });
        plan.legs.push({ end: ticks, face: { toward: () => pass!.at } });
        plan.acts.push({ from: wind, to: thrown, state: 'throw', since: wind });
      } else if (sack) {
        const set = call.qb ? tickOf(call.qb.t) : after + 30;
        const k = tickOf(sack.t);
        plan.legs.push({ end: set, to: qbSet, face: 'E' });
        plan.acts.push({ from: after, to: set, state: 'drop' });
        if (call.qb?.out) {
          // Flushed: he runs it out toward the sideline and is caught there.
          plan.legs.push({ end: k, to: sack.at, face: 'travel', ball: true });
          plan.acts.push({ from: set, to: k, state: 'carry' });
        } else {
          plan.legs.push(...pocket(qbSet, sack.at, set, k));
          plan.acts.push({ from: set, to: k, state: 'pocket' });
        }
        finish(plan, b);
      } else if (scramble && opener && running && !bobble) {
        // A designed run (a sneak, a keeper): no drop; he has it where he took it, and goes
        // (complete.py starts the run there).
        plan.legs.push({ end: opener.from, to: qbSet, face: 'E' });
        plan.acts.push({ from: after, to: opener.from, state: 'carry' });
        carry(plan, b);
      } else if (scramble && opener) {
        const set = call.qb ? tickOf(call.qb.t) : after + 30;
        plan.legs.push({ end: set, to: qbSet, face: 'E' });
        plan.acts.push({ from: after, to: set, state: 'drop' });
        plan.legs.push(...pocket(qbSet, qbSet, set, opener.from - 6));
        plan.legs.push({ end: opener.from, face: 'E' });
        plan.acts.push({ from: set, to: opener.from, state: 'pocket' });
        carry(plan, b);
      }
    }

    // ---- everyone else on offense ----
    for (const a of call.offense.players) {
      if (a.slot === qb?.slot) continue;
      const plan = planOf(a.slot);
      const job = call.assignments[a.slot]!;
      const top = topOf(a.slot);
      if (a.slot === center.slot)
        plan.acts.push({
          from: s,
          to: s + 6,
          state: 'snap',
          since: s - ballMoment('snap', a.build, false),
        });

      if (lateral && lateralCatch !== null && a.slot === lateral.to) {
        // The lateral's man: his route, if he has one, else set back as a protector would
        // till the first man has it; then with him (takeLateral).
        const route = job.kind === 'route' ? job.path.map((p) => add(a.at, p)) : [];
        const far = route.reduce((n, p, i) => n + dist(i ? route[i - 1]! : a.at, p), 0);
        const routeEnd = Math.min(
          s + 4 + Math.ceil((far / (top * LATERAL_PACE)) * HZ),
          opener ? opener.from : lateralCatch,
        );
        if (route.length) plan.legs.push(...along(a.at, route, s + 4, routeEnd));
        else if (opener) {
          plan.legs.push({ end: opener.from, to: add(a.at, [-1.2, 0]), face: 'E' });
          plan.acts.push({ from: s + 6, to: opener.from, state: 'passSet' });
        }
        const there = route.at(-1) ?? (opener ? add(a.at, [-1.2, 0]) : a.at);
        takeLateral(plan, a.build, there, route.length ? routeEnd : null);
        continue;
      }

      const fake = call.qb?.fake;
      if (fake && a.slot === fake.to && job.kind === 'route') {
        // The faker: to the mesh, takes the fake as if it were his, carries it on, then out.
        const took = takeFake(plan, a.build, fake);
        const route = job.path.map((p) => add(a.at, p));
        const length = route.reduce((n, p, i) => n + dist(i ? route[i - 1]! : fake.at, p), 0);
        const runEnd = took + Math.round((length / (top * 0.85)) * HZ);
        plan.legs.push(...along(fake.at, route, took, runEnd));
        plan.legs.push(...workOpen(route.at(-1) ?? fake.at, runEnd, Math.max(runEnd, whistle)));
        plan.legs.push({ end: ticks });
        continue;
      }

      if (handoff && a.slot === handoff.to) {
        // The back: to the mesh, take it, run.
        const take = tickOf(handoff.t) - ballMoment('takeHandoff', a.build, true);
        // A counter: a step away from the hole first.
        if (job.kind === 'mesh' && job.jab) plan.legs.push({ end: s + JAB, to: job.jab });
        if (handoff.out) {
          // Time to spare: he fakes going out, and comes back for it.
          plan.legs.push(...along(a.at, [handoff.out, handoff.at], s, tickOf(handoff.t)));
        } else plan.legs.push({ end: tickOf(handoff.t), to: handoff.at });
        plan.acts.push({
          from: take,
          to: take + durationOf('takeHandoff', a.build),
          state: 'takeHandoff',
          since: take,
        });
        carry(plan, a.build);
        continue;
      }

      if (pass && a.slot === pass.to) {
        // The target: his route, then to the ball as it arrives. Faked to (the only back on
        // play action), he takes the fake first and goes out from the mesh.
        const faked = call.qb?.fake?.to === a.slot ? call.qb.fake : null;
        const origin = faked ? faked.at : a.at;
        const go = faked ? takeFake(plan, a.build, faked) : s + 4;
        const route = job.kind === 'route' ? job.path.map((p) => add(a.at, p)) : [];
        const at = caught ? pass.at : add(pass.at, [-0.9, 0.7 * sign(a.at[1])]);
        // His route at speed; if the ball comes much later, he works open, then breaks to it.
        const pace = topOf(a.slot) * 0.85;
        const routeEnd = route.at(-1) ?? origin;
        const length = route.reduce(
          (acc, p, i) => acc + dist(i === 0 ? origin : route[i - 1]!, p),
          0,
        );
        const runEnd = go + Math.round((length / pace) * HZ);
        // Time for the break from where working open could take him (about three yards).
        const breakAt =
          arrive! - Math.max(20, Math.round(((dist(routeEnd, at) + 3.5) / pace) * HZ));
        if (breakAt > runEnd + 30) {
          if (route.length) plan.legs.push(...along(origin, route, go, runEnd));
          const open = workOpen(routeEnd, runEnd, breakAt, sign(at[1] - routeEnd[1] || 1));
          plan.legs.push(...open);
          const from = open.at(-1)?.to ?? routeEnd;
          plan.legs.push(...along(from, behindPasser(from, at), breakAt, arrive!));
        } else {
          // Round behind the passer only if he has the time for it (a quick throw: straight).
          const round = [...route, ...behindPasser(route.at(-1) ?? origin, at)];
          const far = round.reduce((n, p, i) => n + dist(i ? round[i - 1]! : origin, p), 0);
          const quick = far / ((arrive! - go) / HZ) > topOf(a.slot) * 0.95;
          plan.legs.push(...along(origin, quick ? [...route, at] : round, go, arrive!));
        }
        // The record's feat picks the catch: up over a man, laid out, one hand, or toes in.
        const how = (call.feats ?? []).find((f) => f.by === a.slot)?.kind;
        const pose =
          how === 'leapingCatch'
            ? 'jumpCatch'
            : how === 'divingCatch'
              ? 'diveCatch'
              : how === 'toeTap'
                ? 'toeTap'
                : how === 'oneHandedCatch'
                  ? 'oneHandCatch'
                  : 'catch';
        const reach = arrive! - ballMoment(caught ? pose : 'catch', a.build, true);
        if (caught) {
          plan.acts.push({
            from: reach,
            to: reach + durationOf(pose, a.build),
            state: pose,
            since: reach,
          });
          carry(plan, a.build);
          if (pose === 'diveCatch') {
            // He stays down where he caught it: no falling again at the whistle.
            const laid = reach + durationOf(pose, a.build);
            plan.acts.push(
              { from: reach, to: laid, state: pose, since: reach },
              { from: laid, to: whistle + 50, state: 'down' },
            );
          }
        } else {
          plan.acts.push({ from: reach, to: arrive! + 12, state: 'catch', frame: 0 });
          plan.legs.push({ end: arrive! + 40, to: add(at, [1.5, 0]) });
          plan.legs.push({ end: ticks });
        }
        continue;
      }

      if (job.kind === 'protect' && job.release != null && job.lead) {
        // A screen: he sets, lets his man by, then gets out in front of the catch to lead it.
        const e = engagement(a.slot);
        const r = job.on ? resultOf(job.on) : null;
        const go = r ? r.release : Math.max(e.tick, tickOf(job.release));
        const from = r ? r.oEnd : e.oSpot;
        plan.acts.push({ from: s + 6, to: go, state: 'passSet' });
        plan.legs.push({ end: e.tick, to: e.oSpot, face: 'E' });
        plan.legs.push({ end: go, to: from, face: 'E' });
        const there = go + Math.round((dist(from, job.lead) / (top * 0.9)) * HZ);
        plan.legs.push({ end: there, to: job.lead, face: 'travel' });
        const lead = offenseCarries ? convoy(plan, 2, 0, top) : null;
        if (lead) plan.legs.push(lead);
        plan.legs.push({ end: ticks });
        continue;
      }

      if (job.kind === 'block' || job.kind === 'protect') {
        const e = engagement(a.slot);
        const r = job.on ? resultOf(job.on) : null;
        if (job.kind === 'protect') plan.acts.push({ from: s + 6, to: e.tick, state: 'passSet' });
        if (job.kind === 'block' && job.pull) {
          // Pulling: round behind the line, then up through the hole to his man.
          const a0 = alignOf(a.slot).at;
          const far = dist(a0, job.pull) + dist(job.pull, e.oSpot);
          const via = s + Math.round((e.tick - s) * (dist(a0, job.pull) / Math.max(far, 0.1)));
          plan.legs.push({ end: Math.max(s + 1, via), to: job.pull, face: 'travel' });
        }
        plan.legs.push({ end: e.tick, to: e.oSpot, face: 'E' });
        if (r?.held) {
          plan.legs.push({ end: r.release, to: r.oEnd, face: 'E' });
          plan.acts.push({ from: e.tick, to: r.release, state: 'block' });
          const on: Face = { toward: () => r.dHeld };
          plan.legs.push({ end: r.release + SLIP, to: r.oHeld, face: on });
          plan.legs.push({ end: whistle + 20, face: on });
          plan.acts.push({ from: r.release, to: whistle + 20, state: 'grab' });
          plan.legs.push({ end: ticks });
          continue;
        }
        if (r?.winner) {
          // A decided bout: on the plan until it tips, then beaten (knocked aside) or driving through.
          plan.legs.push({ end: r.decide, to: r.oAt(r.decide), face: 'E' });
          plan.legs.push({ end: r.release, to: r.oEnd, face: 'E' });
          plan.acts.push({ from: e.tick, to: r.release, state: 'block' });
          if (r.winner === 'rusher')
            plan.acts.push({
              from: r.release,
              to: r.release + 30,
              state: 'offBalance',
              since: r.release,
            });
          if (offenseCarries && carrier && r.release + 30 < (endTick ?? whistle)) {
            // Then after the play, as linemen do.
            plan.legs.push({ end: r.release + 30, face: 'E' });
            const jog = convoy(plan, 1, a.at[1] * 0.6, 5.5);
            if (jog) plan.legs.push(jog);
          } else if (pass && r.release + 30 < whistle) {
            // Beaten on a pass: back to his feet, and after the ball.
            plan.legs.push({ end: r.release + 30, face: 'E' });
            plan.legs.push({
              end: whistle,
              follow: { at: () => pass.at, speed: 3, near: 8 },
              face: { toward: () => pass.at },
            });
          } else if (sack && r.release + 30 < whistle) {
            // Beaten on a sack: back to his feet, and after the passer.
            plan.legs.push({ end: r.release + 30, face: 'E' });
            plan.legs.push({
              end: whistle,
              follow: { at: () => sack.at, speed: 4, near: 3 },
              face: { toward: () => sack.at },
            });
          }
        } else {
          // On a run he blocks to the whistle; on a pass he is free once the play goes by.
          const until = running
            ? e.until
            : r
              ? r.release
              : offenseCarries
                ? possession + 50
                : e.until;
          plan.legs.push({ end: until, to: r ? r.oEnd : add(e.oSpot, e.drift), face: 'E' });
          plan.acts.push({
            from: e.tick,
            to: until,
            state: job.on || job.kind === 'block' ? 'block' : 'passSet',
          });
          // Free once the play has gone by: after it, a lineman's jog.
          const jog =
            offenseCarries && until < whistle ? convoy(plan, 1, a.at[1] * 0.6, 5.5) : null;
          if (jog) plan.legs.push(jog);
        }
        plan.legs.push({ end: ticks });
        continue;
      }

      if (job.kind === 'route') {
        const route = job.path.map((p) => add(a.at, p));
        const length = route.reduce(
          (acc, p, i) => acc + dist(i === 0 ? a.at : route[i - 1]!, p),
          0,
        );
        const runEnd = s + 4 + Math.round((length / (top * 0.85)) * HZ);
        // A run: he may stalk a man instead (once the defense is planned, below).
        if (stalks.has(a.slot)) continue;
        plan.legs.push(...along(a.at, route.length ? route : [a.at], s + 4, runEnd));
        if (running) {
          // A run: the receiver blocks where his route ends.
          plan.acts.push({ from: runEnd, to: whistle + 20, state: 'block' });
          plan.legs.push({ end: whistle + 20, face: 'E' });
        } else {
          // A pass (or a sack, or a scramble): he works open while the passer has the ball,
          // then goes with whoever has it, or toward where it went.
          const end = route.at(-1) ?? a.at;
          const ours = carrier && offenseCarries ? carrier : null;
          const live = ours?.from ?? release ?? endTick ?? whistle;
          plan.legs.push(...workOpen(end, runEnd, Math.max(runEnd, live)));
          const lead = ours ? convoy(plan, 3, 3 * sign(a.at[1]), 6) : null;
          if (lead) plan.legs.push(lead);
          if (!ours && pass)
            plan.legs.push({
              end: whistle,
              follow: { at: () => pass.at, speed: 3.5, near: 5 },
            });
        }
        plan.legs.push({ end: ticks });
        continue;
      }

      if (job.kind === 'stay' || job.kind === 'mesh' || job.kind === 'qb') {
        plan.legs.push({ end: ticks, face: 'E' });
        continue;
      }
    }

    // ---- the defense ----
    let spread = 0;
    // Who breaks on a thrown ball: the ON_THE_BALL defenders meant to be nearest where it
    // comes down (a zone's spot, a man's receiver's route end, else where he lined up).
    const meant = (slot: string, at: Point): Point => {
      const job = call.assignments[slot];
      if (job?.kind === 'zone') return job.at;
      if (job?.kind === 'man') {
        const o = call.offense.players.find((p) => p.slot === job.on);
        const r = call.assignments[job.on];
        if (o) return r?.kind === 'route' ? add(o.at, r.path.at(-1) ?? [0, 0]) : o.at;
      }
      return at;
    };
    const onTheBall = new Set(
      pass
        ? call.defense.players
            .map((d) => ({ slot: d.slot, far: dist(meant(d.slot, d.at), pass.at) }))
            .sort((x, y) => x.far - y.far)
            .slice(0, ON_THE_BALL)
            .map((d) => d.slot)
        : [],
    );
    for (const a of call.defense.players) {
      const plan = planOf(a.slot);
      plan.watch = ballAt;
      const job = call.assignments[a.slot]!;
      const top = topOf(a.slot);
      const react = running ? possession + 10 : (arrive ?? possession) + 6;
      const blocker = blockerOf.get(a.slot);
      const tackler = tacklers.indexOf(a.slot);

      // Up to the moment the ball is out: the assignment.
      const upTo =
        picked && a.slot === picked.by
          ? arrive!
          : sack && a.slot === sack.by
            ? tickOf(sack.t)
            : react;
      // His assignment lasts until the ball is thrown; then he breaks on it. The record's
      // tackler in a zone is cast instead: from the throw he goes to meet the catch
      // (complete.py times him so). Whoever has the target in man keeps to him: he is there.
      const onTarget = job.kind === 'man' && job.on === pass?.to;
      const casts = tackler >= 0 && job.kind === 'zone' && !!pass && !picked;
      const thrown =
        pass && release !== null && !running && (tackler < 0 || casts) && !onTarget
          ? release + 6
          : null;
      const jobEnd = thrown !== null && thrown < upTo ? thrown : upTo;
      if (sack && a.slot === sack.by && !blocker) {
        // An unblocked sacker: round the edge, to the QB on the sack's tick.
        const k = tickOf(sack.t);
        const edge: Point = add(a.at, [-1.5, 1.6 * sign(a.at[1])]);
        plan.legs.push(...along(a.at, [edge, add(sack.at, [0.6, 0.5 * sign(a.at[1])])], s + 2, k));
        const c = contactOf(a.build);
        plan.acts.push({
          from: k - c,
          to: k - c + durationOf('tackle', a.build),
          state: 'tackle',
          since: k - c,
        });
        plan.legs.push({ end: ticks });
        continue;
      }
      if (pressure && a.slot === pressure.by && !blocker) {
        // Unblocked: round the edge, to the passer as the ball goes.
        const edge: Point = add(a.at, [-1.5, 1.6 * sign(a.at[1])]);
        plan.legs.push(...along(a.at, [edge, pressSpot(sign(a.at[1]))], s + 2, pressTick!));
        onPasser(plan, a.build);
        continue;
      }
      if (picked && a.slot === picked.by) {
        plan.legs.push(...along(a.at, [pass!.at], s + 4, arrive!));
        // Up over the receiver for it, on a contested ball.
        const leaps = (call.feats ?? []).some((f) => f.kind === 'leapingPick' && f.by === a.slot);
        const pose = leaps ? 'jumpCatch' : 'catch';
        const reach = arrive! - ballMoment(pose, a.build, true);
        plan.acts.push({
          from: reach,
          to: reach + durationOf(pose, a.build),
          state: pose,
          since: reach,
        });
        plan.legs.push(...carrierLegs());
        finish(plan, a.build);
        continue;
      }
      if (missed?.defended === a.slot && pass && arrive !== null) {
        const bat = arrive - 14;
        // He shadows the target, a step deeper, until the throw; then breaks on the ball.
        const breaks = Math.min(release ?? arrive - 20, arrive - 20);
        const rec = ref(plan, pass.to);
        plan.legs.push({
          end: breaks,
          follow: {
            at: (t) => {
              const r = rec(t);
              return r ? add(r, [1.2, 0.6 * sign(a.at[1] - r[1])]) : null;
            },
            speed: top,
            near: 0,
          },
          face: 'travel',
        });
        const batAt = add(pass.at, [0.8, -0.6 * sign(a.at[1])]);
        plan.legs.push({ end: arrive, follow: { at: () => batAt, speed: top, near: 0 } });
        if ((call.feats ?? []).some((f) => f.kind === 'divingBreakup' && f.by === a.slot)) {
          // Laid out for it: off his feet a moment before, the hand there as it comes, and
          // down beyond, where he stays till the whistle.
          const leave = arrive - DIVE_BAT;
          const laid = leave + durationOf('diveBat', a.build);
          plan.legs.push({ end: arrive + 8, to: add(batAt, [-1.2, 0]) });
          plan.legs.push({ end: ticks });
          plan.acts.push(
            { from: leave, to: laid, state: 'diveBat', since: leave },
            { from: laid, to: whistle + 50, state: 'down' },
            { from: whistle + 50, to: whistle + 50 + durationOf('getUp', a.build), state: 'getUp' },
          );
          continue;
        }
        plan.acts.push({
          from: bat,
          to: bat + durationOf('batDown', a.build),
          state: 'batDown',
          since: bat,
        });
        plan.legs.push({ end: ticks });
        continue;
      }

      if (blocker && (job.kind === 'rush' || job.kind === 'read')) {
        const r = resultOf(a.slot)!;
        const e = r.e;
        const ba = alignOf(blocker);
        const engage = e.tick;
        const blockEnd = r.release;
        const shed = r.release;
        plan.legs.push({ end: engage, to: e.dSpot, face: 'W' });
        if (r.winner) plan.legs.push({ end: r.decide, to: r.dAt(r.decide), face: 'W' });
        plan.legs.push({ end: blockEnd, to: r.dEnd, face: 'W' });
        plan.acts.push({ from: engage, to: blockEnd, state: 'block' });
        const mid = lerp(e.oSpot, e.dSpot, 0.5);
        bouts.push({
          blocker: ba.slot,
          rusher: a.slot,
          builds: [ba.build, a.build],
          from: engage,
          to: blockEnd,
          centre: (t) =>
            add(
              mid,
              scale(
                e.drift,
                Math.max(0, Math.min(1, (t - engage) / Math.max(1, e.until - engage))),
              ),
            ),
          gap: GAP,
          pass: !running,
          ...(r.winner ? { winner: r.winner, decide: r.decide, side: r.side } : {}),
        });
        if (r.held) {
          // Held: half past his man and straining after the ball, to the whistle.
          const after: Face = { toward: () => (end && 'at' in end ? end.at : qbSet) };
          plan.legs.push({ end: blockEnd + SLIP, to: r.dHeld, face: after });
          plan.legs.push({ end: whistle + 20, face: after });
          plan.acts.push({ from: blockEnd, to: whistle + 20, state: 'drive' });
          plan.legs.push({ end: ticks });
          continue;
        }
        if (sack && a.slot === sack.by) {
          // The sacker, free of his man: to the QB on the sack's tick.
          const k = tickOf(sack.t);
          plan.legs.push({ end: k, to: add(sack.at, [0.6, 0.5 * r.side]), face: 'travel' });
          const c = contactOf(a.build);
          plan.acts.push({
            from: k - c,
            to: k - c + durationOf('tackle', a.build),
            state: 'tackle',
            since: k - c,
          });
          plan.legs.push({ end: ticks });
          continue;
        }
        if (pressure && a.slot === pressure.by) {
          // Free of his man: to the passer as the ball goes.
          plan.legs.push({ end: pressTick!, to: pressSpot(r.side), face: 'travel' });
          onPasser(plan, a.build);
          continue;
        }
        if (r.winner === 'blocker') {
          // Pancaked: driven back and put down.
          const fall = durationOf('tackled', a.build);
          plan.acts.push({
            from: blockEnd,
            to: blockEnd + fall,
            state: 'tackled',
            since: blockEnd,
          });
          plan.acts.push({ from: blockEnd + fall, to: whistle + 40, state: 'down' });
          plan.acts.push({
            from: whistle + 40,
            to: whistle + 40 + durationOf('getUp', a.build),
            state: 'getUp',
          });
          plan.legs.push({ end: ticks });
          continue;
        }
        if (r.screened && pass && qb) {
          // Let by on a screen: on at the passer till the ball is out, then after it.
          plan.legs.push({
            end: Math.max(shed + 1, tickOf(pass.t)),
            follow: { at: ref(plan, qb.slot), speed: topOf(a.slot) * 0.9, near: SCREENED_NEAR },
            face: 'travel',
          });
        }
        if (tackler < 0 && shed < whistle && offenseCarries) {
          pursue(plan, endTick ?? whistle, (spread++ % 4) * 0.4);
        } else if (tackler < 0 && shed < whistle && picked) escort(plan, (spread++ % 4) * 0.8);
        if (tackler < 0) {
          plan.legs.push({ end: ticks });
          continue;
        }
      } else if (
        job.kind === 'man' &&
        call.assignments[job.on]?.kind !== 'route' &&
        qb &&
        !running
      ) {
        // His man stays in to block: he drops into a short zone and leans toward a receiver.
        const spot: Point = [Math.max(5, a.at[0]), a.at[1] * 0.6];
        const qbAt = qb ? ref(plan, qb.slot) : () => null;
        plan.legs.push({
          end: jobEnd,
          follow: { at: leaning(plan, spot), speed: top * 0.8, near: 0 },
          face: { toward: qbAt },
        });
      } else if (job.kind === 'man') {
        const rec = ref(plan, job.on);
        const startCushion = Math.max(1, a.at[0] - alignOf(job.on).at[0]);
        plan.legs.push({
          end: jobEnd,
          follow: {
            at: (t) => {
              const r = rec(t);
              if (!r) return null;
              const k = Math.min(1, Math.max(0, (t - s) / 80));
              return [r[0] + startCushion * (1 - k) + 0.8 * k, r[1] + 0.6 * sign(a.at[1])];
            },
            speed: top,
            near: 0,
          },
          face: { toward: rec },
        });
      } else if (job.kind === 'zone') {
        const spot = job.at;
        const qbAt = qb ? ref(plan, qb.slot) : () => null;
        const face: Face = running ? 'travel' : { toward: qbAt };
        // On a fake a linebacker bites: a step downhill at the mesh, then he drops.
        const fake = call.qb?.fake;
        const bite = fake && a.pos === 'LB' ? Math.min(jobEnd, tickOf(fake.t) + BITE) : s;
        const from = bite > s ? add(a.at, [-BITE_STEP, 0]) : a.at;
        if (bite > s) plan.legs.push({ end: bite, to: from, face });
        const dropped = Math.min(
          jobEnd,
          bite + Math.round((dist(from, spot) / (top * 0.75)) * HZ) + 6,
        );
        plan.legs.push({
          end: dropped,
          follow: { at: () => spot, speed: top * 0.75, near: 0 },
          face,
        });
        // Then he leans toward the receiver nearest his zone, never far from it.
        plan.legs.push({
          end: jobEnd,
          // (The tackler stays nearer his spot: completion timed his tackle from there.)
          // On a run he reads it from his spot, feet moving, till it declares itself.
          follow: running
            ? { at: (t) => shuffle(spot, t), speed: top * 0.75, near: 0 }
            : {
                at: leaning(plan, spot, tackler >= 0 ? TACKLER_LEASH : ZONE_LEASH),
                speed: top * 0.85,
                near: 0,
              },
          face,
        });
      } else if (job.kind === 'read') {
        const step: Point = add(a.at, running ? [-0.8, 0] : [3, 0]);
        const qbAt = qb ? ref(plan, qb.slot) : () => null;
        // Cut short (the ball loose at the snap), as far as he gets.
        const stepEnd = Math.min(jobEnd, s + 40);
        const part = lerp(a.at, step, Math.max(0, Math.min(1, (stepEnd - s) / 40)));
        plan.legs.push({ end: stepEnd, to: part, face: { toward: qbAt } });
        plan.legs.push({ end: jobEnd, face: { toward: qbAt } });
      } else if (job.kind === 'rush') {
        if (running || !qb) plan.legs.push({ end: jobEnd, to: add(a.at, [-1.2, 0]), face: 'W' });
        else {
          // Unblocked: timed to get there as the ball leaves, not to wait beside the passer.
          const there = Math.max(
            1,
            (dist(a.at, throwFrom) - 1.8) / Math.max(0.5, (jobEnd - s) / HZ),
          );
          plan.legs.push({
            end: jobEnd,
            follow: {
              at: ref(plan, qb.slot),
              speed: Math.min(6.5, Math.max(2.5, there)),
              near: 1.8,
            },
            face: { toward: ref(plan, qb.slot) },
          });
        }
      } else {
        plan.legs.push({ end: jobEnd, face: 'W' });
      }

      if (casts && end?.kind === 'tackle' && endTick !== null) {
        // Cast: from the throw, to CAST_OFF short of where he meets the catch, there a beat
        // before he does; he comes the rest of the way at him (met soon, straight there).
        const met = tackler === 0 ? (hitTick ?? endTick) : endTick;
        const there = met - CAST_LEAD;
        const metHim = tackler === 0 ? (metAt ?? end.at) : end.at;
        if (there >= jobEnd + CAST_LEAD)
          plan.legs.push({
            end: there,
            to: add(metHim, scale(unit(sub(a.at, metHim)), CAST_OFF)),
            face: 'travel',
          });
      } else if (jobEnd < upTo && pass) {
        // The ball is thrown: the few meant to be nearest it break on it flat out; the rest
        // drift toward it, eyes on it.
        const breaks = onTheBall.has(a.slot);
        plan.legs.push({
          end: upTo,
          follow: {
            at: () => pass.at,
            speed: breaks ? top : top * DRIFT,
            near: breaks ? 2 + (spread % 3) * 0.8 : 6 + (spread % 3) * 1.5,
          },
          face: breaks ? 'travel' : { toward: ballAt },
        });
      }

      // After the ball is out.
      if (tackler >= 0 && end?.kind === 'tackle' && endTick !== null && carrierPlan) {
        // The first man takes hold as he is met; the rest join as he goes down.
        const met = tackler === 0 ? (hitTick ?? endTick) : endTick;
        // (The rest join him where he goes down: driven back, there.)
        const metHim = met < endTick ? (metAt ?? end.at) : (end.down ?? end.at);
        const hit = hitPoint(tackler, a.at, metHim);
        chaseThenHit(plan, plan.legs.at(-1)?.end ?? s, hit, met);
        if (met < endTick) {
          // Held on to him, driven with him.
          const off = sub(hit, metHim);
          plan.legs.push({ end: endTick, to: add(end.down ?? end.at, off) });
        }
        plan.acts.push(...tackleActs(a.build, met, endTick));
        plan.legs.push({ end: ticks });
      } else if (missed && pass && arrive !== null) {
        plan.legs.push({
          end: whistle,
          follow: { at: () => pass.at, speed: top, near: 2.5 + (spread++ % 3) * 0.7 },
        });
        plan.legs.push({ end: ticks });
      } else if (offenseCarries) {
        pursue(plan, endTick ?? whistle, (spread++ % 4) * 0.5);
        plan.legs.push({ end: ticks });
      } else if (picked && carrier) {
        escort(plan, (spread++ % 4) * 0.8);
        plan.legs.push({ end: ticks });
      } else {
        plan.legs.push({ end: ticks });
      }
    }

    // The receivers who stalk a man on a run: straight at him from the snap, blocking him from
    // his own side, unless the man's own part follows the receiver (a man in man coverage on
    // him): then where his route ends, as before.
    const follows = (from: string, to: string, seen = new Set<string>()): boolean =>
      from === to ||
      [...planOf(from).deps].some((d) => !seen.has(d) && (seen.add(d), follows(d, to, seen)));
    const stalking = new Map<string, string>();
    out.stalks = stalking;
    for (const [slot, stalked] of stalks) {
      const plan = planOf(slot);
      const a = alignOf(slot);
      const top = topOf(slot);
      const job = call.assignments[slot];
      if (follows(stalked, slot)) {
        const route = job?.kind === 'route' ? job.path.map((p) => add(a.at, p)) : [];
        const length = route.reduce(
          (acc, p, i) => acc + dist(i === 0 ? a.at : route[i - 1]!, p),
          0,
        );
        const runEnd = s + 4 + Math.round((length / (top * 0.85)) * HZ);
        plan.legs.push(...along(a.at, route.length ? route : [a.at], s + 4, runEnd));
        plan.acts.push({ from: runEnd, to: whistle + 20, state: 'block' });
        plan.legs.push({ end: whistle + 20, face: 'E' }, { end: ticks });
        continue;
      }
      stalking.set(slot, stalked);
      const theirs = ref(plan, stalked);
      const there = s + 4 + Math.round((dist(a.at, alignOf(stalked).at) / (top * 0.9)) * HZ);
      plan.legs.push({ end: s + 4, face: 'E' });
      plan.legs.push({
        end: whistle + 20,
        follow: {
          at: (t, me) => {
            const p = theirs(t);
            if (!p) return null;
            return add(p, scale(unit(add(unit(sub(me, p)), [-0.5, 0])), GAP));
          },
          speed: top * 0.9,
          near: 0.1,
        },
        face: { toward: theirs },
      });
      plan.acts.push({ from: there, to: whistle + 20, state: 'block' });
      plan.legs.push({ end: ticks });
    }

    // After an interception the offense chases the ball.
    if (picked && carrier) {
      for (const a of call.offense.players) {
        const plan = planOf(a.slot);
        // The target first finishes reaching for the ball; a passer who was hit, getting up.
        const up = plan.acts.find((x) => x.state === 'getUp')?.to ?? 0;
        const from = Math.max(a.slot === pass?.to ? carrier.from + 30 : carrier.from, up);
        // His job up to then (a blocker is still on his man).
        stopAt(plan, from);
        const tackler = tacklers.indexOf(a.slot);
        if (tackler >= 0 && end?.kind === 'tackle' && endTick !== null) {
          const met = tackler === 0 ? (hitTick ?? endTick) : endTick;
          const metHim = met < endTick ? (metAt ?? end.at) : end.at;
          const hit = add(metHim, scale(unit(sub(a.at, metHim)), 0.7));
          chaseThenHit(plan, plan.legs.at(-1)?.end ?? from, hit, met);
          if (met < endTick)
            plan.legs.push({ end: endTick, to: add(end.down ?? end.at, sub(hit, metHim)) });
          plan.acts.push(...tackleActs(a.build, met, endTick));
          plan.legs.push({ end: ticks });
          continue;
        }
        pursue(plan, endTick ?? whistle, (spread++ % 4) * 0.5);
        plan.legs.push({ end: ticks });
      }
    }

    /** His job until `want`, when he must go: a stretch to a spot is finished, not cut short. */
    const leaveJob = (plan: Plan, want: number): void => {
      const i = plan.legs.findIndex((l) => l.end > want);
      const leg = plan.legs[i];
      const go = leg?.to ? leg.end : want;
      if (leg)
        plan.legs.splice(i, plan.legs.length - i, ...(leg.to ? [leg] : [{ ...leg, end: go }]));
      const acts = plan.acts
        .filter((x) => x.from < go)
        .map((x) => ({ ...x, to: Math.min(x.to, go) }));
      plan.acts.splice(0, plan.acts.length, ...acts);
    };

    // A reach over the goal line (a feat): the man meets the carrier as he gets there and
    // hits him; the carrier stretches the ball over as he goes down.
    for (const f of call.feats ?? []) {
      if (f.kind !== 'reach' || !carrier || endTick === null || end?.kind !== 'touchdown') continue;
      const k = endTick;
      const meet = spotAt(carrier.at, carrierLegs(), carrier.from, k - REACH_LEAD) ?? end.at;
      const plan = planOf(f.on);
      const a = alignOf(f.on);
      // He goes once the carrier has it: at the carrier at first, then more and more at the
      // goal line where he meets him, never faster than he can (complete.py picks a man who
      // can be there by the lunge).
      const go = carrier.from + 6;
      leaveJob(plan, go);
      const from = Math.max(go, plan.legs.at(-1)?.end ?? go);
      const until = k - REACH_LEAD;
      const hit = add(meet, scale(unit(sub(a.at, meet)), 0.7));
      const lead = ref(plan, carrier.id, 15);
      plan.legs.push({
        end: until,
        follow: {
          at: (t) => {
            const p = lead(t);
            const w = Math.min(1, Math.max(0, (t - from) / Math.max(1, until - 20 - from)));
            return p ? lerp(p, hit, w) : hit;
          },
          speed: topOf(f.on),
          near: 0,
        },
        face: 'travel',
      });
      const c = contactOf(a.build);
      plan.acts.push({
        from: k - REACH_LEAD - c,
        to: k - REACH_LEAD - c + durationOf('tackle', a.build),
        state: 'tackle',
        since: k - REACH_LEAD - c,
      });
      plan.legs.push({ end: ticks });
    }

    // A lead block in space (a feat): a teammate out ahead meets the man coming to cut the
    // carrier off, short of his way, drives him off it and puts him on the ground.
    for (const f of call.feats ?? []) {
      if (f.kind !== 'leadBlock' || !carrier) continue;
      const k = tickOf(f.t);
      const later = spotAt(carrier.at, carrierLegs(), carrier.from, k + 30);
      if (!later || k <= carrier.from + 12) continue;
      // Away from the carrier's way: the way the block drives.
      const push = unit(sub(f.at, later));
      const [blocker, man] = [planOf(f.by), planOf(f.on)];
      const mBuild = alignOf(f.on).build;
      const driven = k + LEAD_DRIVE;
      const fall = driven - 10;
      const flat = fall + durationOf('tackled', mBuild);
      const upright = flat + 24 + durationOf('getUp', mBuild);
      const facing: Face = { toward: () => add(f.at, scale(push, 5)) };
      // Each keeps his job until he must go to get there: the latest he can, at most
      // LEAD_PACE of his top speed from where it has him; where a job has him following
      // someone is not known here, so then he keeps it till LEAD_LATE before. He runs
      // there flat out, never faster: if late, they meet a step from the spot.
      const goTo = (plan: Plan, slot: string, at: (t: number) => Point | null, face: Face) => {
        let go = carrier.from;
        const there = at(k) ?? f.at;
        for (let t = k - 20; t > carrier.from; t -= 6) {
          const here = spotOf(plan, t);
          if (!here) {
            go = Math.max(carrier.from, k - LEAD_LATE);
            break;
          }
          if ((dist(here, there) / (k - t)) * HZ <= topOf(slot) * LEAD_PACE) {
            go = t;
            break;
          }
        }
        stopAt(plan, go);
        plan.legs.push({ end: k, follow: { at, speed: topOf(slot), near: 0 }, face });
      };
      goTo(blocker, f.by, () => f.at, facing);
      const drivenTo = add(f.at, scale(push, 1.5));
      blocker.legs.push({
        end: driven,
        follow: { at: () => drivenTo, speed: 3, near: 0 },
        face: facing,
      });
      blocker.acts.push({ from: k, to: driven, state: 'drive' });
      const jog = convoy(blocker, 2, 2 * sign(f.at[1]), 5.5);
      if (jog && jog.end > driven + 20) blocker.legs.push({ end: driven + 20, face: 'E' }, jog);
      blocker.legs.push({ end: ticks });
      // He comes at the carrier and meets the blocker; then stays on him as he is driven.
      const onBlocker = ref(man, f.by);
      const facingHim = (t: number): Point | null => {
        const b = onBlocker(t);
        return b ? add(b, scale(push, GAP)) : null;
      };
      goTo(man, f.on, facingHim, { toward: ref(man, carrier.id) });
      man.legs.push(
        { end: driven, follow: { at: facingHim, speed: 4, near: 0 }, face: { toward: onBlocker } },
        { end: upright },
      );
      man.acts.push(
        { from: k, to: fall, state: 'block' },
        { from: fall, to: flat, state: 'tackled', since: fall },
        { from: flat, to: flat + 24, state: 'down' },
        { from: flat + 24, to: upright, state: 'getUp' },
      );
      if (upright < (endTick ?? whistle)) pursue(man, endTick ?? whistle, (spread++ % 4) * 0.5);
      man.legs.push({ end: ticks });
    }

    // A shoestring tackle (a feat): the chase-down ends with him laid out at the ankles.
    for (const f of call.feats ?? []) {
      if (f.kind !== 'burst' || !f.shoestring || end?.kind !== 'tackle' || endTick === null)
        continue;
      if (end.by[0] !== f.by) continue;
      const plan = planOf(f.by);
      const dive = endTick - SHOESTRING_DIVE;
      const laid = dive + durationOf('diveTackle', alignOf(f.by).build);
      plan.acts.push(
        { from: dive, to: laid, state: 'diveTackle', since: dive },
        { from: laid, to: whistle + 50, state: 'down' },
        {
          from: whistle + 50,
          to: whistle + 50 + durationOf('getUp', alignOf(f.by).build),
          state: 'getUp',
        },
      );
    }

    // Got by (a feat): the man meets the carrier on his way, misses him, goes down or
    // stumbles on past, gets up and chases on.
    for (const f of call.feats ?? []) {
      const got =
        f.kind === 'stiffArm' ||
        f.kind === 'spin' ||
        f.kind === 'juke' ||
        f.kind === 'hurdle' ||
        f.kind === 'brokenTackle';
      if (!got || !carrier) continue;
      const k = tickOf(f.t);
      const meet = spotAt(carrier.at, carrierLegs(), carrier.from, k);
      if (!meet || k - STIFF_REACH <= carrier.from) continue;
      const plan = planOf(f.on);
      leaveJob(plan, Math.max(carrier.from, k - STIFF_REACH - STIFF_GO));
      const top = topOf(f.on);
      const build = alignOf(f.on).build;
      const before = spotAt(carrier.at, carrierLegs(), carrier.from, k - 6) ?? carrier.at;
      const way = unit(sub(meet, before));
      // Which side of the carrier's way he comes from: the carrier goes the other.
      const from = alignOf(f.on).at;
      const left = way[0] * (from[1] - meet[1]) - way[1] * (from[0] - meet[0]) < 0 ? -1 : 1;
      const carrierPlan = planOf(carrier.id);
      // He squares up to the man he means to stop.
      const toward = ref(plan, carrier.id);
      if (f.kind === 'juke' || f.kind === 'hurdle') {
        const hurdle = f.kind === 'hurdle';
        // He leaves his feet: on a juke the carrier cuts away, and he bites on the fake to his
        // own side, down beside the carrier's way; on a hurdle he squares up on the way, just
        // ahead, goes low at the legs, and is flat on it, facing him, as the carrier goes over.
        const dive = hurdle ? k - HURDLE_DIVE : k - STIFF_REACH;
        const lands = hurdle
          ? add(meet, scale(way, 0.4))
          : add(meet, add(scale([-way[1], way[0]], left * 1.6), scale(way, -0.3)));
        const front = add(meet, scale(way, 1.8));
        const flat = dive + durationOf('diveTackle', build);
        const upright = flat + 18 + durationOf('getUp', build);
        plan.legs.push(
          hurdle
            ? { end: dive, follow: { at: () => front, speed: top, near: 0 }, face: { toward } }
            : { end: dive, follow: { at: () => meet, speed: top, near: 1.6 }, face: { toward } },
          {
            end: dive + 16,
            follow: { at: () => lands, speed: top, near: 0 },
            face: hurdle ? { toward } : 'travel',
          },
          { end: upright },
        );
        plan.acts.push(
          { from: dive, to: flat, state: 'diveTackle', since: dive },
          { from: flat, to: flat + 18, state: 'down' },
          { from: flat + 18, to: upright, state: 'getUp' },
        );
        if (upright < (endTick ?? whistle)) pursue(plan, endTick ?? whistle, (spread++ % 4) * 0.5);
        plan.legs.push({ end: ticks });
        if (hurdle) {
          const leap = k - HURDLE_LEAD;
          carrierPlan.acts.push({
            from: leap,
            to: leap + durationOf('hurdle', alignOf(carrier.id).build),
            state: 'hurdle',
            since: leap,
          });
          continue;
        }
        const cut = k - 6;
        carrierPlan.acts.push({
          from: cut,
          to: cut + durationOf('cut', alignOf(carrier.id).build),
          state: 'cut',
          since: cut,
          hand: left > 0 ? 'right' : 'left',
        });
        continue;
      }
      plan.legs.push(
        {
          end: k - STIFF_REACH,
          follow: { at: () => meet, speed: top, near: 0.8 },
          face: { toward },
        },
        { end: k, follow: { at: toward, speed: top, near: 0.9 }, face: { toward } },
      );
      if (f.kind === 'brokenTackle') {
        // He wraps him up and is dragged on a step or two, then slides off and goes down; the
        // carrier drives on through it.
        const off = k + Math.max(SHED_DRAG, Math.round((f.drag ?? 0) * HZ));
        const fall = off + durationOf('tackled', build);
        const up = fall + 20;
        const upright = up + durationOf('getUp', build);
        plan.legs.push(
          { end: off, follow: { at: toward, speed: top, near: 0.7 }, face: { toward } },
          { end: fall, to: spotAt(carrier.at, carrierLegs(), carrier.from, off) ?? meet },
          { end: upright },
        );
        plan.acts.push(
          { from: k - 8, to: off, state: 'tackle', since: k - 8 },
          { from: off, to: fall, state: 'tackled', since: off },
          { from: fall, to: up, state: 'down' },
          { from: up, to: upright, state: 'getUp' },
        );
        if (upright < (endTick ?? whistle)) pursue(plan, endTick ?? whistle, (spread++ % 4) * 0.5);
        plan.legs.push({ end: ticks });
        carrierPlan.acts.push({
          from: k - 2,
          to: k - 2 + durationOf('shed', alignOf(carrier.id).build),
          state: 'shed',
          since: k - 2,
        });
        continue;
      }
      if (f.kind === 'spin') {
        // He reaches for him, grabs air as the carrier spins out of it, and stumbles past.
        const lost = k + 24;
        const past = add(meet, scale(way, 1.5));
        plan.legs.push({ end: lost, follow: { at: () => past, speed: top * 0.6, near: 0 } });
        plan.acts.push(
          { from: k - 8, to: k + 4, state: 'tackle', since: k - 8 },
          { from: k + 4, to: lost, state: 'offBalance', since: k + 4 },
        );
        if (lost < (endTick ?? whistle)) pursue(plan, endTick ?? whistle, (spread++ % 4) * 0.5);
        plan.legs.push({ end: ticks });
        carrierPlan.acts.push({
          from: k - 12,
          to: k - 12 + 8 * SPIN_STEP,
          state: 'carry',
          since: k - 12,
          spin: left > 0 ? -1 : 1,
        });
        continue;
      }
      // Put off: he stumbles on past where the carrier was, and goes down.
      const fall = k + durationOf('tackled', build);
      const up = fall + 24;
      const upright = up + durationOf('getUp', build);
      plan.legs.push(
        { end: fall, to: add(meet, add(scale(way, 1.2), [0, 0.8])) },
        { end: upright },
      );
      plan.acts.push(
        { from: k, to: fall, state: 'tackled', since: k },
        { from: fall, to: up, state: 'down' },
        { from: up, to: upright, state: 'getUp' },
      );
      if (upright < (endTick ?? whistle)) pursue(plan, endTick ?? whistle, (spread++ % 4) * 0.5);
      plan.legs.push({ end: ticks });
      // The carrier's arm out as they meet.
      carrierPlan.acts.push({
        from: k - STIFF_REACH,
        to: k + 8,
        state: 'stiffArm',
        since: k - STIFF_REACH,
      });
    }
  }

  /**
   * A kick at the posts: the line holds up the rush, a man nobody blocks comes free off the
   * edge and leaps at it, the holder takes the snap and puts it down, the kicker steps in and
   * kicks; then everyone watches the ball.
   */
  const planKick = (kick: number): void => {
    const s = SET;
    const relax = kick + KICK_HOLD;
    const watch: Face = { toward: kickBall };
    /** Once it is away: a few steps on up his lane, watching the ball, then stand. */
    const drift = (plan: Plan, from: Point): void => {
      const ahead: Point = add(from, [10, 0]);
      plan.legs.push(
        { end: whistle, follow: { at: () => ahead, speed: KICK_DRIFT, near: 0 }, face: watch },
        { end: ticks, face: watch },
      );
    };
    const blocked = new Set<string>();
    for (const a of call.offense.players) {
      const job = call.assignments[a.slot]!;
      const plan = planOf(a.slot);
      if (a.slot === center.slot)
        plan.acts.push({
          from: s,
          to: s + 6,
          state: 'snap',
          since: s - ballMoment('snap', a.build, false),
        });
      if (job.kind === 'hold') {
        // Kneeling, hands out; the ball comes back, and he stands it on its tip for the kick.
        plan.legs.push({ end: ticks, face: 'E' });
        plan.acts.push(
          { from: s, to: kickCaught!, state: 'holdReady' },
          { from: kickCaught!, to: kickCaught! + HOLD_PLACE, state: 'hold', frame: 0 },
          { from: kickCaught! + HOLD_PLACE, to: kick, state: 'hold', frame: 1 },
          { from: kick, to: whistle, state: 'hold', frame: 2 },
          { from: whistle, to: whistle + durationOf('getUp', a.build), state: 'getUp' },
        );
        continue;
      }
      if (job.kind === 'kick') {
        // Two steps in at an angle, the plant, the swing through the ball, the follow-through.
        const plant: Point = add(KICK_SPOT, [-0.69, -0.06]);
        plan.legs.push(
          { end: kick - KICK_APPROACH, face: 'E' },
          { end: kick - KICK_CONTACT, to: add(plant, [-0.5, -0.25]), face: 'E' },
          { end: kick, to: plant, face: 'E' },
          { end: kick + durationOf('kick', a.build) - KICK_CONTACT, to: add(plant, [0.6, 0]) },
        );
        drift(plan, add(plant, [0.6, 0]));
        plan.acts.push({
          from: kick - KICK_CONTACT,
          to: kick - KICK_CONTACT + durationOf('kick', a.build),
          state: 'kick',
        });
        continue;
      }
      const on = job.kind === 'protect' ? job.on : null;
      if (on) {
        // Shoulder to shoulder: he sets, his man drives into him, and they hold to the kick.
        blocked.add(on);
        const d = alignOf(on);
        const oSpot: Point = add(a.at, [-0.3, (d.at[1] - a.at[1]) * 0.3]);
        const dSpot = add(oSpot, [GAP, 0]);
        const travel = Math.max(dist(a.at, oSpot), dist(d.at, dSpot));
        const meet = s + Math.max(12, Math.round((travel / 4.5) * HZ));
        plan.legs.push({ end: meet, to: oSpot, face: 'E' }, { end: relax, face: 'E' });
        plan.acts.push({ from: meet, to: relax, state: 'block' });
        const rush = planOf(on);
        rush.legs.push({ end: meet, to: dSpot, face: 'W' }, { end: relax, face: 'W' });
        rush.acts.push({ from: meet, to: relax, state: 'drive' });
        const mid = lerp(oSpot, dSpot, 0.5);
        bouts.push({
          blocker: a.slot,
          rusher: on,
          builds: [a.build, d.build],
          from: meet,
          to: relax,
          centre: () => mid,
          gap: GAP,
          pass: true,
        });
        drift(rush, dSpot);
        drift(plan, oSpot);
      } else {
        const set = add(a.at, [-0.4, 0]);
        plan.legs.push({ end: s + 12, to: set, face: 'E' }, { end: relax });
        plan.acts.push({ from: s + 6, to: relax, state: 'block' });
        drift(plan, set);
      }
    }
    for (const d of call.defense.players) {
      const job = call.assignments[d.slot]!;
      const plan = planOf(d.slot);
      if (job.kind !== 'rush' || blocked.has(d.slot)) {
        if (!blocked.has(d.slot)) plan.legs.push({ end: ticks, face: watch });
        continue;
      }
      // Free: off the edge at the kick, as far as he can get, and up with his arms as it goes.
      const go = s + 6;
      const leap = kick - 6;
      const want: Point = add(KICK_SPOT, [2.2, sign(d.at[1]) * 1.2]);
      const most = (topOf(d.slot) * 0.95 * (leap - go)) / HZ;
      const to = dist(d.at, want) <= most ? want : add(d.at, scale(unit(sub(want, d.at)), most));
      plan.legs.push({ end: go }, { end: leap, to, face: { toward: () => KICK_SPOT } });
      drift(plan, to);
      plan.acts.push({ from: leap, to: leap + durationOf('batDown', d.build), state: 'batDown' });
    }
  };

  /**
   * A punt nobody returns: the line holds up the rush and then covers, the gunners are away
   * at the snap with two on each, the punter takes the long snap, steps up and punts; the
   * returner waves for a fair catch and makes it, or gets away from a ball he lets go, and
   * the man nearest downs it where it stops; or he catches it and runs it back (`ret`, the
   * run's helpers from planSnap), the coverage closing on him and the return team with him.
   */
  /**
   * A kick run back: after the catch `down`, a tackler of the coverage hits the returner and
   * the rest pursue, or come at him from in front (`meet`: they are still on their way down)
   * (`close`); the return team goes with him (`withHim`).
   */
  const afterCatch = (
    ret: ReturnHelpers,
    down: number,
    meet = false,
  ): { close: (plan: Plan, a: Alignment) => void; withHim: (plan: Plan) => void } => {
    let spread = 0;
    return {
      close: (plan, a) => {
        if (returnEnd?.kind === 'tackle' && endTick !== null && returnEnd.by.includes(a.slot)) {
          const c = contactOf(a.build);
          const hit = add(returnEnd.at, scale(unit(sub(a.at, returnEnd.at)), 0.7));
          ret.chaseThenHit(plan, down, hit, endTick);
          plan.acts.push({
            from: endTick - c,
            to: endTick - c + durationOf('tackle', a.build),
            state: 'tackle',
            since: endTick - c,
          });
        } else if (meet) ret.headOff(plan, spread++ % 4);
        else ret.pursue(plan, endTick ?? whistle, (spread++ % 4) * 0.5);
        plan.legs.push({ end: ticks });
      },
      withHim: (plan) => {
        ret.escort(plan, (spread++ % 4) * 0.8);
        plan.legs.push({ end: ticks });
      },
    };
  };
  /** A spot kept inside the sidelines, with room for a body. */
  const inBounds = ([x, y]: Point): Point => {
    const [edge, hash] = [HALF_WIDTH - 0.7, call.situation.hash];
    return [x, Math.max(-edge - hash, Math.min(edge - hash, y))];
  };

  /**
   * A kickoff: the kicker's run up from before the snap and the kick off the tee; the line
   * moves up in stride and runs its lanes down the field, toward where it comes down; the
   * return team turns and drops back to wall; the returner goes under it and waves for a fair
   * catch, catches it in the end zone and takes a knee, watches it go through or out, or
   * catches it and runs it back (`ret`), the coverage closing on him and the return team
   * with him.
   */
  const planKickoff = (kick: number, down: number, lands: Point, ret: ReturnHelpers): void => {
    const watch: Face = { toward: bootBall };
    const stop = fielded ? down : whistle;
    const { close, withHim } = afterCatch(ret, down, true);
    const toGoal = 100 - call.situation.yardline;
    // Short of a ball nobody runs back, the coverage pulls up round where it comes down.
    // On a ball to be caught (run back or fair caught), flat out at where it comes down.
    const atIt = fielded !== undefined || fair !== undefined;
    const pull = atIt ? lands : ([Math.min(lands[0], toGoal) - 10, lands[1]] as Point);
    let ring = 0;
    for (const a of call.offense.players) {
      const plan = planOf(a.slot);
      // Up and away before the snap: no stance to hold.
      plan.legs.length = 0;
      plan.acts.length = 0;
      const top = topOf(a.slot);
      if (call.assignments[a.slot]?.kind === 'kick') {
        // His run up, the plant, the swing through the ball; then he hangs back, the safety.
        const plant: Point = add(TEE, [-0.69, -0.06]);
        plan.legs.push(
          { end: 4, face: 'E' },
          { end: kick - KICK_CONTACT, to: add(plant, [-0.5, -0.25]), face: 'E' },
          { end: kick, to: plant, face: 'E' },
          { end: kick + durationOf('kick', a.build) - KICK_CONTACT, to: add(plant, [0.6, 0]) },
        );
        plan.acts.push({
          from: kick - KICK_CONTACT,
          to: kick - KICK_CONTACT + durationOf('kick', a.build),
          state: 'kick',
        });
        const back: Point = inBounds([Math.max(5, pull[0] - 25), pull[1] * 0.5]);
        plan.legs.push({
          end: stop,
          follow: { at: (t) => shuffle(back, t), speed: top * 0.7, near: 0 },
          face: watch,
        });
        if (fielded) close(plan, a);
        else plan.legs.push({ end: ticks, face: watch });
        continue;
      }
      // In stride with the kicker, a yard short of the ball as it goes; then down his lane.
      const i = ring++;
      const r = COVER_RING[Math.min(i, COVER_RING.length - 1)]! + (atIt ? 0 : 2);
      const lane = a.at[1] * 0.45 + pull[1] * 0.55;
      const place = inBounds([pull[0] - r, lane + (lane > pull[1] ? r : -r) * 0.5]);
      plan.legs.push(
        { end: kick - 18, face: 'E' },
        { end: kick, to: [-0.2, a.at[1]], face: 'E' },
        {
          end: stop,
          follow: { at: (t) => shuffle(place, t), speed: top * (atIt ? 1 : 0.85), near: 0 },
          face: { toward: (t) => (t < down ? place : bootBall(t)) },
        },
      );
      if (fielded) close(plan, a);
      else plan.legs.push({ end: ticks, face: watch });
    }
    for (const d of call.defense.players) {
      const plan = planOf(d.slot);
      const b = d.build;
      if (call.assignments[d.slot]?.kind === 'return') {
        const catchAt = down - ballMoment('catch', b, true);
        const under: At = (t) => shuffle(add(lands, [2.5, 0]), t);
        const kneels = dead?.how === 'touchback' && dead.by === d.slot;
        if (fair || fielded || kneels) {
          // Under it, and the catch: in no hurry, but up in time for a short one.
          const room = Math.max(1, catchAt - 30 - (kick + 10)) / HZ;
          const pace = Math.min(topOf(d.slot), Math.max(3, (1.15 * dist(d.at, lands)) / room));
          plan.legs.push(
            { end: kick + 10, face: watch },
            { end: catchAt - 30, follow: { at: under, speed: pace, near: 0 }, face: watch },
            { end: catchAt, to: lands, face: watch },
            { end: down, face: watch },
          );
          // Down on a knee with it the moment it is his (complete.py KNEEL_SETTLE).
          const held = kneels ? Math.min(catchAt + durationOf('catch', b), down + 6) : null;
          plan.acts.push({
            from: catchAt,
            to: held ?? catchAt + durationOf('catch', b),
            state: 'catch',
          });
          if (held !== null) plan.acts.push({ from: held, to: whistle + 40, state: 'kneel' });
        }
        if (fielded) {
          plan.legs.push(...ret.legs());
          ret.finish(plan, b);
        } else if (fair) {
          plan.legs.push({ end: ticks, face: watch });
          plan.acts.push(
            { from: catchAt - FAIR_WAVE, to: catchAt - 6, state: 'fairCatch' },
            {
              from: catchAt + durationOf('catch', b),
              to: whistle + 30,
              state: 'takeSnap',
              frame: 2,
            },
          );
        } else if (kneels) {
          plan.legs.push({ end: ticks, face: 'W' });
        } else {
          // Through the end zone or out of bounds: he lets it go, and watches.
          const clear: Point = add(lands, [-3, (d.at[1] >= lands[1] ? 1 : -1) * 3]);
          plan.legs.push(
            { end: kick + 10, face: watch },
            { end: down - 50, follow: { at: under, speed: 3, near: 0 }, face: watch },
            {
              end: down - 10,
              follow: { at: () => inBounds(clear), speed: topOf(d.slot) * 0.8, near: 0.3 },
              face: watch,
            },
            { end: stop, follow: { at: bootBall, speed: 2, near: 6 }, face: watch },
            { end: ticks, face: watch },
          );
        }
        continue;
      }
      // Turned and back to wall for him: the front furthest, the up backs just ahead of him.
      const depth = d.slot.startsWith('F') ? 30 : d.slot.startsWith('M') ? 18 : 7;
      const wall = inBounds([
        Math.max(d.at[0], lands[0] - depth),
        d.slot.startsWith('U') ? d.at[1] : d.at[1] * 0.6 + lands[1] * 0.4,
      ]);
      plan.legs.push(
        { end: kick + 6, face: 'W' },
        {
          end: stop,
          follow: { at: (t) => shuffle(wall, t), speed: topOf(d.slot) * 0.8, near: 0 },
          face: watch,
        },
      );
      if (fielded) withHim(plan);
      else plan.legs.push({ end: ticks, face: watch });
    }
  };

  const planPunt = (
    kick: number,
    caught: number,
    down: number,
    p: Alignment,
    lands: Point,
    end: Point,
    ret: ReturnHelpers,
  ): void => {
    const s = SET;
    const relax = kick + 10;
    const watch: Face = { toward: bootBall };
    // Run back, everyone's story turns at the catch; else it goes on to the whistle.
    const stop = fielded ? down : whistle;
    const { close, withHim } = afterCatch(ret, down);
    const inField = inBounds;
    /** Coverage: down the field to his place round where it dies, watching it. */
    let ring = 0;
    const cover = (plan: Plan, a: Alignment, from: number, top: number, pace: number): void => {
      const i = ring++;
      const r = COVER_RING[Math.min(i, COVER_RING.length - 1)]!;
      const angle = ((i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 9;
      const place = inField(add(end, [-r * Math.cos(angle), r * Math.sin(angle)]));
      plan.legs.push(
        { end: from },
        // There early, he keeps his feet alive on the spot (a read step, as a zone defender).
        {
          end: stop,
          // Flat out to meet a return; a ball let go or fair caught, at his pace.
          follow: { at: (t) => shuffle(place, t), speed: top * (fielded ? 1 : pace), near: 0 },
          face: { toward: (t) => (t < down ? place : bootBall(t)) },
        },
      );
      if (fielded) close(plan, a);
      else plan.legs.push({ end: ticks, face: watch });
    };
    // The punter: the snap, two steps up with it, the punt; then he watches it.
    {
      const plan = planOf(p.slot);
      const go = kick - ballMoment('punt', p.build, false);
      const foot: Point = add(PUNT_SPOT, [-0.72, 0]);
      // A bobble: off his hands as it reaches him; he steps to it, bends and has it again.
      const gathered = bobble && bobble.by === p.slot ? tickOf(bobble.gathered) : null;
      if (bobble && gathered !== null) {
        const to = sub(p.at, bobble.at);
        const step = add(bobble.at, scale(unit(dist(to, [0, 0]) > 0 ? to : [-1, 0]), 0.6));
        plan.legs.push(
          { end: caught + 4, face: 'E' },
          { end: gathered - 10, to: step, face: { toward: () => bobble.at } },
          { end: gathered, face: { toward: () => bobble.at } },
        );
        plan.acts.push({ from: gathered - 12, to: gathered, state: 'downBall' });
      }
      plan.legs.push(
        ...(gathered === null ? [{ end: caught + 4, face: 'E' as const }] : []),
        { end: go, to: add(foot, [-0.5, 0]), face: 'E' },
        { end: kick, to: foot, face: 'E' },
        { end: go + durationOf('punt', p.build), to: add(foot, [0.5, 0]), face: 'E' },
        { end: stop, follow: { at: bootBall, speed: 2, near: 30 }, face: watch },
      );
      // On a return he is the last man back.
      if (fielded) close(plan, p);
      else plan.legs.push({ end: ticks, face: watch });
      plan.acts.push(
        { from: s, to: caught, state: 'shotgun' },
        { from: gathered ?? caught, to: go, state: 'drop' },
        { from: go, to: go + durationOf('punt', p.build), state: 'punt' },
      );
    }
    const blocked = new Set<string>();
    for (const a of call.offense.players) {
      if (a.slot === p.slot) continue;
      const job = call.assignments[a.slot]!;
      const plan = planOf(a.slot);
      const top = topOf(a.slot);
      if (a.slot === center.slot)
        plan.acts.push({
          from: s,
          to: s + 6,
          state: 'snap',
          since: s - ballMoment('snap', a.build, false),
        });
      if (job.kind === 'cover') {
        // A gunner: away at the snap, flat out; the one nearest a ball let go downs it.
        if (dead?.by === a.slot) {
          const deadTick = tickOf(dead.t);
          const over: Point = add(end, [-0.6, 0]);
          plan.legs.push(
            { end: s + 4 },
            { end: deadTick - 4, to: over },
            { end: ticks, face: { toward: () => end } },
          );
          plan.acts.push({ from: deadTick - 4, to: whistle + 30, state: 'downBall' });
        } else cover(plan, a, s + 4, top, 0.95);
        continue;
      }
      const on = job.kind === 'protect' ? job.on : null;
      let set: Point = add(a.at, [-0.4, 0]);
      if (on) {
        blocked.add(on);
        const d = alignOf(on);
        set = add(a.at, [-0.3, (d.at[1] - a.at[1]) * 0.3]);
        const dSpot = add(set, [GAP, 0]);
        const travel = Math.max(dist(a.at, set), dist(d.at, dSpot));
        const meet = s + Math.max(12, Math.round((travel / 4.5) * HZ));
        plan.legs.push({ end: meet, to: set, face: 'E' }, { end: relax, face: 'E' });
        plan.acts.push({ from: meet, to: relax, state: 'block' });
        const rush = planOf(on);
        rush.legs.push({ end: meet, to: dSpot, face: 'W' }, { end: relax, face: 'W' });
        rush.acts.push({ from: meet, to: relax, state: 'drive' });
        const mid = lerp(set, dSpot, 0.5);
        bouts.push({
          blocker: a.slot,
          rusher: on,
          builds: [a.build, d.build],
          from: meet,
          to: relax,
          centre: () => mid,
          gap: GAP,
          pass: true,
        });
        // Then back up the field to wall off a return that never comes.
        const wall: Point = [end[0] - 14, end[1] + (d.at[1] - end[1]) * 0.4];
        rush.legs.push({
          end: stop,
          follow: { at: () => wall, speed: 4, near: 0 },
          face: 'travel',
        });
        if (fielded) withHim(rush);
        else rush.legs.push({ end: ticks, face: watch });
      } else {
        plan.legs.push({ end: s + 12, to: set, face: 'E' }, { end: relax });
        plan.acts.push({ from: s + 6, to: relax, state: 'block' });
      }
      cover(plan, a, relax, top, a.pos === 'C' ? 0.75 : 0.85);
    }
    for (const d of call.defense.players) {
      const job = call.assignments[d.slot]!;
      const plan = planOf(d.slot);
      if (blocked.has(d.slot)) continue;
      if (job.kind === 'man') {
        // The vise: on the gunner's hip all the way down.
        const gunner = ref(plan, job.on);
        const side = sign(d.at[1] - alignOf(job.on).at[1]);
        const hip: At = (t) => {
          const g = gunner(t);
          return g ? inField(add(g, [0.6, side * 1.1])) : null;
        };
        plan.legs.push(
          { end: s + 2 },
          { end: stop, follow: { at: hip, speed: topOf(d.slot), near: 0 }, face: 'travel' },
        );
        if (fielded) withHim(plan);
        else plan.legs.push({ end: ticks, face: watch });
        continue;
      }
      if (job.kind === 'return') {
        const b = d.build;
        if (fielded) {
          // Under it, the catch, and away up the field with it.
          const catchAt = down - ballMoment('catch', b, true);
          const under: At = (t) => shuffle(add(lands, [2.5, 0]), t);
          plan.legs.push(
            { end: s + 20, face: watch },
            { end: catchAt - 30, follow: { at: under, speed: 2, near: 0 }, face: watch },
            { end: catchAt, to: lands, face: watch },
            { end: down, face: watch },
            ...ret.legs(),
          );
          plan.acts.push({ from: catchAt, to: catchAt + durationOf('catch', b), state: 'catch' });
          ret.finish(plan, b);
        } else if (fair || muff) {
          // Under it, the wave, the catch; muffed, it is off his hands as he goes to catch it
          // (and the loose ball is planned after, planFumble).
          const catchAt = down - ballMoment('catch', b, true);
          const under: At = (t) => shuffle(add(lands, [2.5, 0]), t);
          plan.legs.push(
            { end: s + 20, face: watch },
            { end: catchAt - 30, follow: { at: under, speed: 2, near: 0 }, face: watch },
            { end: catchAt, to: lands, face: watch },
            { end: ticks, face: watch },
          );
          if (muff) plan.acts.push({ from: catchAt, to: down + 4, state: 'catch' });
          else
            plan.acts.push(
              { from: catchAt - FAIR_WAVE, to: catchAt - 6, state: 'fairCatch' },
              { from: catchAt, to: catchAt + durationOf('catch', b), state: 'catch' },
              {
                from: catchAt + durationOf('catch', b),
                to: whistle + 30,
                state: 'takeSnap',
                frame: 2,
              },
            );
        } else if (blockedKick) {
          // Blocked at the line: he comes up, watching it.
          plan.legs.push(
            { end: s + 20, face: watch },
            { end: whistle, follow: { at: () => blockedKick.at, speed: 3, near: 8 }, face: watch },
            { end: ticks, face: watch },
          );
        } else {
          // He lets it go: off to the side of where it comes down, out of its way.
          const clear: Point = add(lands, [3, (d.at[1] >= lands[1] ? 1 : -1) * 3]);
          const under: At = (t) => shuffle(add(lands, [2.5, 0]), t);
          plan.legs.push(
            { end: s + 20, face: watch },
            { end: down - 50, follow: { at: under, speed: 2, near: 0 }, face: watch },
            { end: down - 10, to: clear, face: watch },
            { end: stop, follow: { at: () => add(end, [6, 0]), speed: 2, near: 0 }, face: watch },
            { end: ticks, face: watch },
          );
        }
        continue;
      }
      // A rusher nobody blocks: at the punter, and up with his arms as it goes.
      const go = s + 6;
      const leap = kick - 6;
      const want: Point = add(PUNT_SPOT, [2.2, sign(d.at[1]) * 1.2]);
      const most = (topOf(d.slot) * 0.95 * (leap - go)) / HZ;
      const to = dist(d.at, want) <= most ? want : add(d.at, scale(unit(sub(want, d.at)), most));
      plan.legs.push({ end: go }, { end: leap, to, face: { toward: () => PUNT_SPOT } });
      if (fielded) {
        plan.legs.push({ end: down, face: watch });
        withHim(plan);
      } else plan.legs.push({ end: ticks, face: watch });
      plan.acts.push({ from: leap, to: leap + durationOf('batDown', d.build), state: 'batDown' });
    }
  };

  /**
   * He leaves what he was doing at `go`: a leg he is partway along ends there, where he has
   * got to (or, where that cannot be known, runs out), and what he was doing stops. When he
   * is free to go.
   */
  const leaveAt = (plan: Plan, want: number): number => {
    const i = plan.legs.findIndex((l) => l.end > want);
    const leg = plan.legs[i];
    let go = want;
    if (leg) {
      const start = plan.legs[i - 1]?.end ?? 0;
      // From where the legs before left him (a leg that stands keeps him where he was).
      const from = plan.legs.slice(0, i).findLast((l) => l.to)?.to ?? plan.start;
      const part = leg.to
        ? {
            ...leg,
            end: want,
            to: lerp(from, leg.to, (want - start) / Math.max(1, leg.end - start)),
          }
        : { ...leg, end: want };
      go = part.end;
      plan.legs.splice(i, plan.legs.length - i, part);
    }
    const acts = plan.acts
      .filter((x) => x.from < go)
      .map((x) => ({ ...x, to: Math.min(x.to, go) }));
    plan.acts.splice(0, plan.acts.length, ...acts);
    fumbleLeaves.set(plan.actor.id, go);
    return go;
  };

  /**
   * A fumble kept: the man who falls on it leaves what he was doing when it comes out, gets
   * to it and dives on it (the carrier, down, lunges after it from where he lies); everyone
   * else on his feet goes for it too, and is too late.
   */
  /**
   * On a fumble run back (or on, by his own side): the other side chases the man with it (the
   * record's tacklers bring him down where it ends), and his own runs with him, ahead and
   * either side.
   */
  const chaseBack = (
    plan: Plan,
    slot: string,
    i: number,
    go: number,
    by: string,
    back: NonNullable<typeof runBack>,
    until: number,
    ring: At,
  ): void => {
    const top = topOf(slot);
    // Not a dependency (he may follow this man before it came out): drawn again after him.
    fumbleChasers.add(slot);
    const later =
      (lead: number): At =>
      (t) => {
        const p = poseAt(by, t + lead);
        return p ? [p.x, p.y] : null;
      };
    const him = later(0);
    const build = alignOf(slot).build;
    const tackler = back.kind === 'tackle' ? back.by.indexOf(slot) : -1;
    if (tackler >= 0) {
      // After him, taking an angle (a carrier may outrun him from behind): from him at
      // first, by the tackle to his side of where the record has him down.
      const c = contactOf(build);
      const side = tackler % 2 ? -1 : 1;
      const at = add(back.at, scale(unit([-0.6, side * 0.8]), tackler === 0 ? 0.7 : 0.9));
      const angle: At = (t) => {
        const p = him(t);
        const w = Math.min(1, Math.max(0, (t - go) / Math.max(1, until - go)));
        return p ? add(p, scale(sub(at, p), w)) : at;
      };
      plan.legs.push(
        { end: until, follow: { at: angle, speed: top, near: 0 }, face: { toward: him } },
        { end: ticks },
      );
      plan.acts.push({
        from: until - c,
        to: until - c + durationOf('tackle', build),
        state: 'tackle',
        since: until - c,
      });
      return;
    }
    if (team(slot) !== team(by)) {
      // The other side goes for the ball (round it, as at a pile) till he has it, then
      // chases him, and falls behind: never as quick as he goes.
      const held = Math.max(go, fumbleHeld ?? go);
      if (held > go)
        plan.legs.push({ end: held, follow: { at: ring, speed: top * 0.85, near: 0 } });
      // One man the return comes past, once it is out of the pile, dives at him and misses,
      // then gets up and chases.
      const from = ring(held);
      const hitAt: Point = end && 'at' in end ? end.at : (fumble?.lands ?? back.at);
      const runs = fumble ? along(fumble.lands, [...(back.via ?? []), back.at], held, until) : [];
      let [miss, missAt]: [number, Point | null] = [held, null];
      for (
        let t = held + 2 * MISS_LUNGE;
        !dived && from && fumble && t < until - MISS_LUNGE;
        t += 2
      ) {
        const p = spotAt(fumble.lands, runs, held, t);
        if (!p || dist(p, fumble.lands) < MISS_OUT || dist(p, hitAt) < 2 * FUMBLE_CLEAR) continue;
        if (dist(p, from) < MISS_NEAR && (!missAt || dist(p, from) < dist(missAt, from)))
          [miss, missAt] = [t, p];
      }
      if (missAt) {
        dived = true;
        const lunge = miss - MISS_LUNGE;
        const up = miss + MISS_DOWN;
        plan.legs.push(
          { end: miss + MISS_LUNGE, follow: { at: him, speed: top, near: 0 }, face: 'travel' },
          { end: up + durationOf('getUp', build) },
        );
        plan.acts.push(
          { from: lunge, to: miss + MISS_LUNGE, state: 'diveTackle', since: lunge },
          { from: miss + MISS_LUNGE, to: up, state: 'down' },
          { from: up, to: up + durationOf('getUp', build), state: 'getUp' },
        );
      }
      // His mark trails the man with the ball the way he is going, so one he runs at
      // turns and comes round behind him, not alongside.
      const gap = 3.5 + (i % 4) * 0.8;
      const behind: At = (t) => {
        const [now, was] = [him(t), him(t - 6)];
        if (!now) return null;
        const way = was && dist(now, was) > 0.05 ? unit(sub(now, was)) : null;
        return way ? sub(now, scale(way, gap)) : now;
      };
      const pace =
        fumbleHeld !== null && fumble
          ? (dist(fumble.lands, back.at) / Math.max(1, until - fumbleHeld)) * HZ
          : top;
      plan.legs.push(
        {
          end: whistle,
          follow: {
            at: behind,
            speed: Math.min(top * FUMBLE_TOP, pace) * shareOf(slot),
            near: 0.5,
          },
          face: 'travel',
        },
        { end: ticks },
      );
      return;
    }
    // His side goes with him: ahead (the way his side goes) and either side.
    const lead = later(15);
    const ahead = team(by) === 'offense' ? 1 : -1;
    const off: Point = [ahead * (3 + (i % 3) * 2), ((i % 5) - 2) * 2.4];
    plan.legs.push(
      {
        end: whistle,
        follow: {
          at: (t) => {
            const p = lead(t);
            return p ? inBounds(add(p, off)) : null;
          },
          speed: top * FUMBLE_TOP,
          near: 0.5,
        },
        face: 'travel',
      },
      { end: ticks },
    );
  };

  const planFumble = (f: NonNullable<typeof fumble>, hit: number, fTick: number): void => {
    const hitAt: Point = onside ? TEE : end && 'at' in end ? end.at : f.lands;
    const looseFlight: FlightKind = onside ? 'onside' : 'loose';
    const carrierId = end?.kind === 'sack' ? qb?.slot : carrier?.id;
    if (f.by) {
      const plan = planOf(f.by);
      const build = alignOf(f.by).build;
      const self = f.by === carrierId;
      const go = leaveAt(plan, self ? Math.max(hit, fTick - FUMBLE_DIVE) : hit);
      const kept = plan.legs.length;
      /** When the ball is still: it comes out the tick after the hit and bounces there. */
      const still = hit + 1 + flightTicks(looseFlight, hitAt, f.lands, 1);
      const acts = plan.acts.length;
      const top = topOf(f.by) * FUMBLE_TOP;
      /** His run in and dive, from where he is when he goes (a guess, then drawn: below). */
      const aim = (from: Point): void => {
        plan.legs.splice(kept);
        plan.acts.splice(acts);
        // He dives in from his own side, or round it if the man going down is in the way.
        const way = unit(sub(f.lands, from));
        const clear = (o: Point): number => {
          const [d, u] = [sub(f.lands, o), sub(hitAt, o)];
          const k = (u[0] * d[0] + u[1] * d[1]) / Math.max(1e-6, d[0] ** 2 + d[1] ** 2);
          return dist(hitAt, add(o, scale(d, Math.max(0, Math.min(1, k)))));
        };
        const sides = [way, [-way[1], way[0]] as Point, [way[1], -way[0]] as Point].map((w) =>
          sub(f.lands, scale(w, FUMBLE_REACH)),
        );
        const off =
          self || dist(from, f.lands) <= FUMBLE_REACH
            ? from
            : (sides.find((o) => clear(o) >= FUMBLE_CLEAR) ??
              sides.reduce((a, b) => (clear(b) > clear(a) ? b : a)));
        // Late (his job held him), he gets there flat out: the ball waits for him. Early, he
        // falls on it once it is still, and lies on it to the whistle; the carrier, down,
        // lunges at the record's time.
        const run = (pace: number): number => (self ? 0 : Math.ceil((dist(from, off) / pace) * HZ));
        const easy = go + run(top);
        // Early to a ball he runs back, he comes on to it no sooner than lets him run it back
        // at a carrier's pace (and never later than the record has it).
        const back = runBack ? [...(runBack.via ?? []), runBack.at] : [];
        const runs = back.reduce((n, p, i) => n + dist(i ? back[i - 1]! : f.lands, p), 0);
        const paced =
          runBack && backTick !== null
            ? Math.min(
                fTick,
                backTick - Math.ceil((runs / (topOf(plan.actor.id) * RETURN_PACE)) * HZ),
              ) - FUMBLE_DIVE
            : 0;
        const leaps = self
          ? Math.max(go, fTick - FUMBLE_DIVE)
          : easy <= fTick - FUMBLE_DIVE
            ? Math.max(easy, still - FUMBLE_DIVE, paced)
            : go + run(topOf(plan.actor.id));
        if (leaps > go) plan.legs.push({ end: leaps, to: off });
        fumbleHeld = leaps + FUMBLE_DIVE;
        plan.legs.push({ end: fumbleHeld, to: f.lands });
        if (runBack && backTick !== null) {
          // Scooped up on the run, and back the other way to where the record ends it.
          const via = runBack.via ?? [];
          const until = Math.max(backTick, fumbleHeld + 12);
          plan.legs.push(
            ...along(f.lands, [...via, runBack.at], fumbleHeld, until, { ball: true }),
          );
          if (runBack.kind === 'tackle') {
            plan.legs.push({ end: ticks });
            const fall = until + durationOf('tackled', build);
            plan.acts.push(
              { from: until, to: fall, state: 'tackled' },
              { from: fall, to: whistle + 50, state: 'down' },
              { from: whistle + 50, to: whistle + 50 + durationOf('getUp', build), state: 'getUp' },
            );
          } else {
            // On over the line, or out of bounds, the way he was going.
            const last = via.at(-1) ?? f.lands;
            const on = add(runBack.at, scale(unit(sub(runBack.at, last)), 3));
            plan.legs.push({ end: until + 30, to: on, ball: true }, { end: ticks });
            if (runBack.kind === 'touchdown')
              plan.acts.push({ from: until + 30, to: ticks, state: 'celebrate' });
          }
          return;
        }
        plan.legs.push({ end: ticks });
        plan.acts.push(
          { from: leaps, to: fumbleHeld + 20, state: 'diveTackle', since: leaps },
          { from: fumbleHeld + 20, to: whistle + 50, state: 'down' },
          { from: whistle + 50, to: whistle + 50 + durationOf('getUp', build), state: 'getUp' },
        );
      };
      aim(plan.legs.findLast((l) => l.to)?.to ?? alignOf(f.by).at);
      recovery.reaim = (drawn) => {
        const p = drawn(f.by!, go);
        if (!p) return false;
        aim(p);
        return true;
      };
    }
    /**
     * The i'th man's spot round the ball from `go`: on the side he comes from (where he is
     * as he goes, else `from`), spread
     * within 60 degrees of it by a golden angle, closing in by `until`, working round the
     * pile, clear of the men down where he was hit (further round, never through the pile).
     */
    const round = (
      i: number,
      go: number,
      until: number,
      from: Point,
    ): ((t: number, me?: Point) => Point) => {
      // His side: where he is as he goes, once known (`from` is the plan's guess).
      let side: number | null = null;
      return (t, me) => {
        side ??= Math.atan2((me ?? from)[1] - f.lands[1], (me ?? from)[0] - f.lands[0]);
        const r = PILE_RING + (i % 3) * 0.9;
        const turn = (i % 2 ? 1 : -1) * PILE_TURN;
        const k = Math.max(0, Math.min(1, (t - go) / Math.max(1, until - go)));
        const rr = Math.max(PILE_RING, r - PILE_CLOSE * k);
        const a = side + (((i * 2.4) % Math.PI) - Math.PI / 2) + (turn * (t - go)) / HZ;
        const spot = (b: number): Point => add(f.lands, [rr * Math.cos(b), rr * Math.sin(b)]);
        const away = sign(
          Math.sin(a - Math.atan2(hitAt[1] - f.lands[1], hitAt[0] - f.lands[0])) || 1,
        );
        for (let n = 0; n < 4; n++) {
          const at = spot(a + away * n * 0.6);
          if (dist(at, hitAt) >= FUMBLE_CLEAR) return at;
        }
        return sub(scale(f.lands, 2), spot(a));
      };
    };
    /** Where his plan has him as he goes (a guess, as the recoverer's aim). */
    const came = (plan: Plan): Point => plan.legs.findLast((l) => l.to)?.to ?? plan.start;
    players.forEach((p, i) => {
      if (p.slot === f.by || (p.slot === carrierId && !runBack)) return;
      const plan = planOf(p.slot);
      let want = hit + FUMBLE_REACT + (i % 4) * 3;
      // A tackler on his feet goes once he has made it; a kicker, once he has kicked it.
      const making = plan.acts.findLast((a) => a.from <= want && a.to > want);
      if (making?.state === 'tackle' || making?.state === 'kick') want = making.to;
      const busy = (t: number) =>
        plan.acts.find(
          (a) => a.from <= t && a.to > t && (LYING.has(a.state) || a.state === 'getUp'),
        );
      if (runBack) {
        // One down gets up and goes after the return.
        for (let a = busy(want); a; a = busy(want)) want = a.to;
      } else if (plan.acts.some((a) => a.from <= want && a.to > want && LYING.has(a.state))) return;
      const go = leaveAt(plan, want);
      if (go >= whistle) return;
      if (runBack && backTick !== null && f.by) {
        chaseBack(
          plan,
          p.slot,
          i,
          go,
          f.by,
          runBack,
          backTick,
          round(i, go, fumbleHeld ?? backTick, came(plan)),
        );
        return;
      }
      plan.legs.push(
        {
          end: whistle,
          follow: { at: round(i, go, whistle, came(plan)), speed: topOf(p.slot) * 0.85, near: 0 },
        },
        { end: ticks },
      );
    });
  };

  if (deadFoul) planFoul(deadFoul);
  else if (kickTick !== null && holder) planKick(kickTick);
  else planSnap();
  if (fumble && fumbleTick !== null && endTick !== null && !deadFoul) {
    // The whistle waits for the loose ball, and all that follows it (getting up) with it.
    whistle = fumbleWhistle!;
    // What was set by the whistle (`whistle + 20`, + 50...) moves; what was set by the hit
    // (a man laid out by his dive) stays.
    const late = whistle - plainWhistle;
    const after = plainWhistle + WHISTLE_SET;
    for (const plan of plans) {
      plan.legs.forEach((l, i) => {
        if (l.end >= after && l.end < ticks) plan.legs[i] = { ...l, end: l.end + late };
      });
      plan.acts.forEach((a, i) => {
        if (a.to >= after)
          plan.acts[i] = {
            ...a,
            ...(a.from >= after
              ? { from: a.from + late, to: a.to + late, since: (a.since ?? a.from) + late }
              : { to: a.to + late }),
          };
      });
    }
    planFumble(fumble, endTick, fumbleTick);
  }

  // A carrier held up: the rest come to him (`gathering`), from where they were as he was
  // met. Those who wrap him up go down in the pile; the rest stand round it.
  for (const [id, g] of gather) {
    if (end?.kind !== 'tackle' || endTick === null) break;
    const plan = planOf(id);
    const go = tickOf(end.contact ?? end.t) + GATHER_REACT;
    const spot = end.down ?? end.at;
    // His way up to then, as first drawn: what he was doing, cut off there; a run to a spot
    // not yet reached goes where it had got to (never a jump: at most his top speed).
    const top = topOf(id);
    const i = plan.legs.findIndex((l) => l.end > go);
    const leg = plan.legs[i];
    // Drawn again after the open field: where the open field had him, tick by tick, so he
    // goes on from where he was, not from where his first plan had got to.
    if (opened)
      plan.legs.splice(
        0,
        plan.legs.length,
        ...g.path.slice(1).map((to, t) => ({ end: t + 1, to })),
      );
    else {
      const cut: Leg = leg?.to
        ? { end: go, follow: { at: () => g.from, speed: top, near: 0 } }
        : { ...leg, end: go };
      plan.legs.splice(i < 0 ? plan.legs.length : i, plan.legs.length, cut);
    }
    const acts = plan.acts
      .filter((a) => a.from < go)
      .map((a) => ({ ...a, to: Math.min(a.to, go) }));
    plan.acts.splice(0, plan.acts.length, ...acts);
    if (plan.nudges) plan.nudges = new Map([...plan.nudges].filter(([t]) => t < go));
    const look: Face = { toward: () => spot };
    const pace = Math.min(top, (dist(g.from, g.at) / Math.max(1, g.arrive - go)) * HZ * 1.15);
    // A man wrapping on comes to the carrier, where he is as he is driven, and stays on him.
    const him = carrier ? ref(plan, carrier.id) : () => null;
    const off = sub(g.at, spot);
    const onHim: At = (t) => {
      const c = him(t);
      return c ? add(c, off) : g.at;
    };
    if (g.pile) {
      // Late, he dives onto the pile and lies in it till it gets up.
      const b = alignOf(id).build;
      plan.legs.push(
        { end: g.arrive, follow: { at: () => g.pile!, speed: top * 0.9, near: 0 }, face: look },
        { end: g.arrive + PILE_DIVE, to: g.at, face: look },
        { end: ticks },
      );
      const flat = g.arrive + durationOf('diveTackle', b);
      const up = Math.max(flat + 12, whistle + PILE_UP - TACKLER_UP);
      plan.acts.push(
        { from: g.arrive, to: flat, state: 'diveTackle', since: g.arrive },
        { from: flat, to: up, state: 'down' },
        { from: up, to: up + durationOf('getUp', b), state: 'getUp' },
      );
      continue;
    }
    plan.legs.push({
      end: g.arrive,
      follow: g.wrap
        ? { at: onHim, speed: top * 0.9, near: 0 } // as `gathering` timed him
        : { at: () => g.at, speed: Math.max(pace, 2), near: 0 },
      face: g.wrap ? { toward: (t) => him(t) ?? spot } : 'travel',
    });
    if (g.wrap)
      plan.legs.push({
        end: endTick,
        follow: { at: onHim, speed: top, near: 0 },
        face: { toward: (t) => him(t) ?? spot },
      });
    if (g.wrap) {
      const b = alignOf(id).build;
      const wrap = tackleActs(b, g.arrive, endTick);
      const fall = wrap.at(-1)!.to;
      const up = Math.max(fall + durationOf('tackled', b) + 12, whistle + PILE_UP - TACKLER_UP);
      plan.acts.push(
        ...wrap,
        { from: fall, to: fall + durationOf('tackled', b), state: 'tackled', since: fall },
        { from: fall + durationOf('tackled', b), to: up, state: 'down' },
        { from: up, to: up + durationOf('getUp', b), state: 'getUp' },
      );
      plan.legs.push({ end: ticks });
    } else plan.legs.push({ end: ticks, face: look });
  }

  // The tackle (or the sack): the man who made it goes down with him, and is up first.
  // (One already down from a feat, a shoestring tackle, stays as he is; a chain draws its
  // own hits, chain.ts.)
  const hitBy = end?.kind === 'tackle' ? end.by[0] : end?.kind === 'sack' ? end.by : undefined;
  if (hitBy && endTick !== null && !call.chain?.length) {
    const plan = planOf(hitBy);
    // His last tackle act, as the carrier goes down (held up, the first began at the hit).
    const hit = plan.acts.findLast((a) => a.state === 'tackle' && Math.abs(a.to - endTick) < 40);
    const laid = plan.acts.some(
      (a) => (a.state === 'down' || a.state === 'diveTackle') && a.from >= (hit?.from ?? 0),
    );
    if (hit && !laid) {
      const b = alignOf(hitBy).build;
      const fall = hit.to;
      const up = Math.max(fall + durationOf('tackled', b) + 12, whistle + PILE_UP - TACKLER_UP);
      const acts = plan.acts
        .filter((a) => a.from < fall)
        .map((a) => ({ ...a, to: Math.min(a.to, fall) }));
      acts.push(
        { from: fall, to: fall + durationOf('tackled', b), state: 'tackled', since: fall },
        { from: fall + durationOf('tackled', b), to: up, state: 'down' },
        { from: up, to: up + durationOf('getUp', b), state: 'getUp' },
      );
      plan.acts.splice(0, plan.acts.length, ...acts);
      // Where he is when he goes down: a stretch to a spot is finished, not cut short.
      const i = plan.legs.findIndex((l) => l.end > fall);
      const leg = plan.legs[i];
      if (leg) plan.legs.splice(i, plan.legs.length - i, leg.to ? leg : { ...leg, end: fall });
      plan.legs.push({ end: ticks });
    }
  }

  // The struggle on the line, then simulate in dependency order.
  for (const [slot, nudges] of wrestle(bouts, call.id)) planOf(slot).nudges = nudges;
  // Whoever left a struggle on the line for the loose ball comes out of it over a few ticks.
  for (const [slot, until] of fumbleLeaves) {
    const plan = planOf(slot);
    const last = plan.nudges?.get(until - 1);
    if (!plan.nudges) continue;
    const kept: [number, Nudge][] = [...plan.nudges].filter(([t]) => t < until);
    for (let k = 0; last && k < FUMBLE_EASE; k++)
      kept.push([until + k, { ...last, offset: scale(last.offset, 1 - (k + 1) / FUMBLE_EASE) }]);
    plan.nudges = new Map(kept);
  }

  const order: Plan[] = [];
  const state = new Map<string, 'busy' | 'done'>();
  const visit = (plan: Plan): void => {
    const id = plan.actor.id;
    if (state.get(id) === 'done') return;
    if (state.get(id) === 'busy') throw new Error(`${call.id}: ${id} depends on itself`);
    state.set(id, 'busy');
    for (const d of plan.deps) visit(planOf(d));
    state.set(id, 'done');
    order.push(plan);
  };
  plans.forEach(visit);
  for (const plan of order) done.set(plan.actor.id, simulate(plan, ticks));
  // His run to a loose ball, from where he really was: the same up to then, so only he moves;
  // then those who chase him with it, or run with him.
  if (
    fumble?.by &&
    recovery.reaim?.((id, t) => {
      const p = poseAt(id, t);
      return p ? [p.x, p.y] : null;
    })
  )
    done.set(fumble.by, simulate(planOf(fumble.by), ticks));
  for (const slot of fumbleChasers) done.set(slot, simulate(planOf(slot), ticks));

  // ---- the ball ----
  type Hold = { from: number } & (
    | { kind: 'held'; id: string }
    | { kind: 'air'; flight: FlightKind; a: Point; b: Point; speed?: number }
    | { kind: 'ground'; at: Point }
  );
  // On its tee for a kickoff; else in the center's hands.
  const holds: Hold[] = [
    kickedOff ? { from: 0, kind: 'ground', at: TEE } : { from: 0, kind: 'held', id: center.slot },
  ];
  const events: StripEvent[] = [];
  const say = (tick: number, kind: string, text: string): void => {
    events.push({ tick, kind, text });
  };
  if (snap !== null && kickAt && holder && kickCaught !== null && kickTick !== null) {
    say(snap, 'snap', 'snap');
    holds.push(
      { from: snap, kind: 'air', flight: 'snap', a: longSnapFrom, b: holdHands },
      { from: kickCaught, kind: 'held', id: holder.slot },
      { from: kickTick, kind: 'air', flight: kickFlight, a: KICK_SPOT, b: kickAt },
    );
    const kicker = call.offense.players.find((p) => call.assignments[p.slot]?.kind === 'kick');
    say(kickTick, 'kick', `kicked by ${attempt?.by ?? kicker?.slot ?? 'K'}`);
  }
  if (snap !== null && attempt && holder && kickTick !== null) {
    // Past the end line it comes down beyond the posts; off the post or the bar it drops back;
    // short, it bounces on.
    const at = attempt.at;
    const on: Point =
      attempt.result === 'good' || attempt.result === 'wide'
        ? add(at, scale(unit(sub(at, KICK_SPOT)), 2.5))
        : attempt.result === 'short'
          ? add(at, [2, 0])
          : add(at, [-2.5, 0.4 * sign(at[1] + call.situation.hash)]);
    const bounce: FlightKind = attempt.result === 'short' ? 'loose' : 'carom';
    holds.push(
      { from: kickArrive!, kind: 'air', flight: bounce, a: at, b: on },
      { from: kickArrive! + flightTicks(bounce, at, on, 1), kind: 'ground', at: on },
    );
    const words: Readonly<Record<string, string>> = {
      good: 'good',
      wide: 'no good: wide',
      upright: 'no good: off the upright',
      crossbar: 'no good: off the crossbar',
      short: 'no good: short',
    };
    say(kickArrive!, 'attempt', words[attempt.result] ?? attempt.result);
  }
  if (snap !== null && punted && punter && puntCaught !== null && bootTick !== null) {
    say(snap, 'snap', 'snap');
    holds.push(
      { from: snap, kind: 'air', flight: 'longSnap', a: longSnapFrom, b: puntHands },
      { from: puntCaught, kind: 'held', id: punter.slot },
    );
    if (bobble && bobble.by === punter.slot) {
      // Off his hands as it reaches him, to his feet, and in them again.
      const off = puntHands;
      holds.push(
        { from: puntCaught + 1, kind: 'air', flight: 'loose', a: off, b: bobble.at },
        {
          from: puntCaught + 1 + flightTicks('loose', off, bobble.at, 1),
          kind: 'ground',
          at: bobble.at,
        },
        { from: tickOf(bobble.gathered), kind: 'held', id: punter.slot },
      );
      say(puntCaught + 1, 'bobble', 'the snap bobbled');
    }
    holds.push({ from: bootTick, kind: 'air', flight: bootFlight, a: PUNT_SPOT, b: punted.at });
    say(bootTick, 'punt', `punted by ${punted.by}`);
  }
  if (kickedOff && bootTick !== null) {
    holds.push({ from: bootTick, kind: 'air', flight: bootFlight, a: TEE, b: kickedOff.at });
    say(bootTick, 'kickoff', `kicked off by ${kickedOff.by}`);
  }
  if (boot && bootDown !== null) {
    // Where the boot comes down: caught, or bouncing on to where it dies.
    if (fair) {
      holds.push({ from: bootDown, kind: 'held', id: fair.by });
      say(bootDown, 'fairCatch', `fair catch by ${fair.by}`);
    } else if (fielded) {
      holds.push({ from: bootDown, kind: 'held', id: fielded.by });
      say(bootDown, 'fielded', `fielded by ${fielded.by}`);
    } else if (dead && kickedOff && dead.by) {
      // Caught in the end zone, and downed there.
      holds.push({ from: bootDown, kind: 'held', id: dead.by });
      say(endTick!, 'dead', `touchback: downed by ${dead.by}`);
    } else if (dead) {
      holds.push(
        { from: bootDown, kind: 'air', flight: 'bounce', a: boot.at, b: dead.at },
        {
          from: bootDown + flightTicks('bounce', boot.at, dead.at, 1),
          kind: 'ground',
          at: dead.at,
        },
      );
      const words: Readonly<Record<string, string>> = {
        downed: `downed by ${dead.by ?? 'the coverage'}`,
        outOfBounds: 'out of bounds',
        touchback: 'touchback',
      };
      say(endTick!, 'dead', words[dead.how] ?? dead.how);
    }
  }
  if (snap !== null && qb) {
    say(snap, 'snap', 'snap');
    if (shotgun) {
      holds.push({
        from: snap,
        kind: 'air',
        flight: 'snap',
        a: add(center.at, [0.6, 0]),
        b: qb.at,
      });
      holds.push({ from: snap + snapFlight, kind: 'held', id: qb.slot });
    } else holds.push({ from: snap, kind: 'held', id: qb.slot });
    if (bobble) {
      // Off his hands as it reaches him, to his feet, and in them again.
      const took = shotgun ? snap + snapFlight : snap + 8;
      const off = add(qb.at, [0.4, 0]);
      holds.push(
        { from: took + 1, kind: 'air', flight: 'loose', a: off, b: bobble.at },
        { from: took + 1 + flightTicks('loose', off, bobble.at, 1), kind: 'ground', at: bobble.at },
        { from: Math.max(took + 12, tickOf(bobble.gathered)), kind: 'held', id: qb.slot },
      );
      say(took + 1, 'bobble', 'the snap bobbled');
    }
    if (handoff) {
      holds.push({ from: tickOf(handoff.t), kind: 'held', id: handoff.to });
      say(tickOf(handoff.t), 'handoff', `handoff to ${handoff.to}`);
    }
    if (pass && release !== null && arrive !== null) {
      holds.push({
        from: release,
        kind: 'air',
        flight: pass.flight,
        a: passFrom,
        b: pass.at,
        speed: passPace,
      });
      say(release, 'throw', `pass to ${pass.to}`);
      if (caught) {
        holds.push({ from: arrive, kind: 'held', id: pass.to });
        say(arrive, 'catch', `caught by ${pass.to}`);
      } else if (picked) {
        holds.push({ from: arrive, kind: 'held', id: picked.by });
        say(arrive, 'interception', `intercepted by ${picked.by}`);
      } else if (missed && landTick !== null) {
        holds.push({ from: arrive, kind: 'air', flight: 'loose', a: pass.at, b: missed.lands });
        holds.push({ from: landTick, kind: 'ground', at: missed.lands });
        say(
          arrive,
          'incomplete',
          missed.defended ? `broken up by ${missed.defended}` : 'incomplete',
        );
      }
    }
    if (scramble && opener) say(opener.from, 'scramble', 'scramble');
    if (lateral && lateralTick !== null && lateralCatch !== null) {
      holds.push(
        { from: lateralTick, kind: 'air', flight: 'pitch', a: lateral.at, b: lateral.lands },
        { from: lateralCatch, kind: 'held', id: lateral.to },
      );
      say(lateralTick, 'lateral', `lateral to ${lateral.to}`);
    }
    if (spike && spikeRelease !== null) {
      const from = add(qbSet, [0.6, 0]);
      holds.push({ from: spikeRelease, kind: 'air', flight: 'loose', a: from, b: spikeLand });
      holds.push({
        from: spikeRelease + flightTicks('loose', from, spikeLand, 1),
        kind: 'ground',
        at: spikeLand,
      });
      say(spikeRelease, 'spike', 'spiked');
    }
    if (kneel) say(tickOf(kneel.t), 'kneel', 'kneel');
    if (end?.kind === 'sack') say(endTick!, 'sack', `sacked by ${end.by}`);
    if (pressure && pressTick !== null)
      say(
        pressTick,
        'pressure',
        pressure.hit ? `the passer hit by ${pressure.by}` : `pressure from ${pressure.by}`,
      );
  }
  // How a run ends, from the snap or on a return.
  if (end?.kind === 'tackle') say(endTick!, 'tackle', `tackled by ${end.by.join(' and ')}`);
  if (end?.kind === 'outOfBounds' && !fumble) say(endTick!, 'outOfBounds', 'out of bounds');
  if (
    fumble &&
    fumbleTick !== null &&
    fumbleHeld !== null &&
    endTick !== null &&
    end &&
    'at' in end
  ) {
    // Loose from the hit, bouncing to where it is fallen on, or out of bounds.
    const from: Point = end.at;
    const lands = flightTicks('loose', from, fumble.lands, 1);
    // It comes out the tick after the hit: the carrier has it as he is hit.
    holds.push({ from: endTick + 1, kind: 'air', flight: 'loose', a: from, b: fumble.lands });
    holds.push({ from: endTick + 1 + lands, kind: 'ground', at: fumble.lands });
    say(
      endTick,
      'fumble',
      muff ? `muffed by ${muff.by}` : blockedKick ? `blocked by ${blockedKick.by}` : 'fumble',
    );
    if (fumble.by) {
      holds.push({ from: fumbleHeld, kind: 'held', id: fumble.by });
      say(fumbleHeld, 'recovered', `${runBack ? 'scooped up' : 'recovered'} by ${fumble.by}`);
    } else say(fumbleTick, 'outOfBounds', 'fumbled out of bounds');
    if (runBack && backTick !== null) {
      const words = {
        tackle: runBack.kind === 'tackle' ? `tackled by ${runBack.by.join(' and ')}` : '',
        outOfBounds: 'out of bounds',
        touchdown: 'touchdown',
      };
      say(backTick, runBack.kind, words[runBack.kind]);
    }
  }
  if (onside && fumble && kickedOff && bootDown !== null && fumbleHeld !== null) {
    // Along the ground to where it stops, and fallen on there.
    holds.push({ from: bootDown, kind: 'ground', at: kickedOff.at });
    if (fumble.by) {
      holds.push({ from: fumbleHeld, kind: 'held', id: fumble.by });
      say(fumbleHeld, 'recovered', `recovered by ${fumble.by}`);
    }
  }
  if (end?.kind === 'touchdown') say(endTick!, 'touchdown', 'touchdown');
  say(whistle, 'whistle', 'whistle');
  // Room: nobody shares a space (crowd.ts); the ball then goes where its holder was drawn.
  const pinned = new Map<string, number>();
  holds.forEach((h, i) => {
    // Pinned runs from the snap: never on a fumble fallen on at the end (he is on the ground).
    if (h.kind === 'held' && !(fumble?.by === h.id && h.from === fumbleHeld))
      pinned.set(h.id, Math.max(pinned.get(h.id) ?? 0, holds[i + 1]?.from ?? ticks));
  });
  // The first tackler is pinned; a second one makes room beside him.
  // ...until he leaves the pile for a loose ball.
  if (end?.kind === 'tackle' && end.by[0])
    pinned.set(end.by[0], fumbleLeaves.get(end.by[0]) ?? ticks);
  if (end?.kind === 'sack') pinned.set(end.by, fumbleLeaves.get(end.by) ?? ticks);
  if (end?.kind === 'dead' && end.by) pinned.set(end.by, ticks);
  const moved = separate(
    plans.map((plan) => ({
      team: (plan.actor as PlayerActor).team,
      poses: done.get(plan.actor.id)!,
      pinned: pinned.get(plan.actor.id) ?? 0,
      ...(fumble?.by === plan.actor.id && fumbleHeld !== null
        ? { pinnedFrom: fumbleHeld - FUMBLE_DIVE - FUMBLE_SETTLE }
        : runBack?.kind === 'tackle' && runBack.by[0] === plan.actor.id && backTick !== null
          ? { pinnedFrom: backTick - FUMBLE_SETTLE * 2 }
          : {}),
    })),
    ticks,
  );
  plans.forEach((plan, i) => done.set(plan.actor.id, moved[i]!));
  const ball: BallPose[] = [];
  for (let t = 0; t < ticks; t++) {
    const h = holds.findLast((x) => x.from <= t)!;
    if (h.kind === 'held') {
      const p = poseAt(h.id, t)!;
      ball.push({ x: p.x, y: p.y, height: 1, holder: h.id, flight: null });
    } else if (h.kind === 'air') {
      const f = flightAt(h.flight, h.a, h.b, 1, t - h.from, h.speed);
      ball.push({
        x: f.x,
        y: f.y,
        height: f.height,
        holder: null,
        flight: {
          kind: h.flight,
          tick: t - h.from,
          facing: facingOf(h.b[0] - h.a[0], h.b[1] - h.a[1]),
        },
      });
    } else ball.push({ x: h.at[0], y: h.at[1], height: 0, holder: null, flight: null });
  }

  // ---- the officials ----
  const sideTop = -HALF_WIDTH - call.situation.hash;
  const sideBottom = HALF_WIDTH - call.situation.hash;
  const deep = Math.min(20, 100 - call.situation.yardline + 8);
  const crew: {
    id: Official;
    at: Point;
    facing: Facing;
    skin: number;
    role: 'wing' | 'deep' | 'back' | 'post';
  }[] = [
    { id: 'R', at: [-11, 3], facing: 'E', skin: 1, role: 'back' },
    { id: 'U', at: [7.5, 0.5], facing: 'W', skin: 3, role: 'back' },
    { id: 'DJ', at: [0, sideBottom + 1], facing: 'N', skin: 0, role: 'wing' },
    { id: 'LJ', at: [0, sideTop - 1], facing: 'S', skin: 2, role: 'wing' },
    { id: 'SJ', at: [deep - 2, sideTop + 0.5], facing: 'W', skin: 1, role: 'deep' },
    { id: 'FJ', at: [deep - 2, sideBottom - 0.5], facing: 'W', skin: 2, role: 'deep' },
    { id: 'BJ', at: [deep + 4, 1], facing: 'W', skin: 0, role: 'deep' },
  ];
  if (attempt) {
    // A kick at the posts: two under them, one outside each upright; the rest stand and watch.
    const endLine = 100 - call.situation.yardline + 10;
    for (const o of crew) {
      if (o.id === 'BJ' || o.id === 'FJ') {
        o.at = [endLine + 1, -call.situation.hash + (o.id === 'BJ' ? -3.8 : 3.8)];
        o.facing = 'W';
        o.role = 'post';
      } else o.role = 'back';
    }
  }
  const returner = call.defense.players.find((p) => call.assignments[p.slot]?.kind === 'return');
  if (kickedOff && returner) {
    // A kickoff: the deep three back with the returner, the referee and the umpire behind the
    // kicker, out of the coverage's way.
    for (const o of crew) {
      if (o.id === 'BJ') o.at = [returner.at[0] + 5, returner.at[1] + 2];
      if (o.id === 'SJ') o.at = [returner.at[0] - 12, sideTop + 0.5];
      if (o.id === 'FJ') o.at = [returner.at[0] - 12, sideBottom - 0.5];
      if (o.id === 'R') o.at = [KICKER_BACK - 4, -3];
      if (o.id === 'U') o.at = [KICKER_BACK - 4, 3];
    }
  }
  if (punted && returner) {
    // A punt: the deep three back with the returner, the referee behind the punter.
    const back = Math.min(returner.at[0], 100 - call.situation.yardline + 8);
    for (const o of crew) {
      if (o.id === 'BJ') o.at = [back + 5, returner.at[1] + 2];
      if (o.id === 'SJ') o.at = [back - 4, sideTop + 0.5];
      if (o.id === 'FJ') o.at = [back - 4, sideBottom - 0.5];
      if (o.id === 'R') o.at = [PUNTER_AT[0] - 2.5, 3.5];
    }
  }
  const ballAt = (t: number): Point => {
    const b = ball[Math.max(0, Math.min(ball.length - 1, t))]!;
    return [b.x, b.y];
  };
  const flags: FlagThrow[] = [];
  const first = end && 'at' in end && end.kind !== 'sack' && end.at[0] >= call.situation.distance;
  const nearestWing = crew
    .filter((o) => o.role === 'wing')
    .sort((p, q) => Math.abs(p.at[1] - deadSpot[1]) - Math.abs(q.at[1] - deadSpot[1]))[0]!;
  const flagger = foul
    ? crew
        .slice()
        .sort((p, q) => dist(p.at, alignOf(foul.by).at) - dist(q.at, alignOf(foul.by).at))[0]!
    : null;
  const officialPlans: Plan[] = crew.map((o) => {
    const plan: Plan = {
      actor: { kind: 'official', id: o.id, skin: o.skin },
      start: o.at,
      facing: o.facing,
      legs: [],
      acts: [],
      deps: new Set(),
    };
    const go = snap ?? whistle;
    plan.legs.push({ end: go, face: o.facing });
    const watch = { toward: ballAt };
    if (snap !== null) {
      if (o.role === 'wing')
        plan.legs.push({
          end: whistle,
          follow: { at: (t) => [ballAt(t)[0], o.at[1]], speed: 6, near: 0.5 },
          face: watch,
        });
      else if (o.role === 'deep')
        plan.legs.push({
          end: whistle,
          follow: {
            at: (t) => [Math.max(o.at[0], ballAt(t)[0] + 7), o.at[1]],
            speed: 6.5,
            near: 0.5,
          },
          face: watch,
        });
      else plan.legs.push({ end: whistle, face: watch });
    }
    // After the whistle: in toward the spot, and the signals.
    const target: Point = attempt
      ? o.at
      : o.role === 'wing'
        ? [deadSpot[0], o.at[1]]
        : add(deadSpot, scale(unit(sub(o.at, deadSpot)), 5));
    plan.legs.push({
      end: whistle + 90,
      follow: { at: () => target, speed: 2.5, near: o.role === 'wing' ? 0.3 : 1 },
      face: { toward: () => deadSpot },
    });
    plan.legs.push({ end: ticks, face: { toward: () => deadSpot } });
    const signal = (state: OfficialStateName, from: number, to: number): void => {
      plan.acts.push({ from, to, state, since: from });
    };
    if (flagger === o && foul) {
      const at = tickOf(foul.t);
      signal('throwFlag', at, at + 40);
      flags.push({ by: o.id, from: o.at, to: alignOf(foul.by).at, tick: at + 10 });
    }
    if (o.id === 'R' && end?.kind === 'touchdown') signal('touchdown', whistle + 10, whistle + 100);
    if (o.id === 'R' && end?.kind === 'incomplete')
      signal('incomplete', whistle + 10, whistle + 70);
    if (o.role === 'post' && attempt && kickArrive !== null) {
      if (attempt.result === 'good') signal('touchdown', kickArrive + 6, whistle + 100);
      else signal('incomplete', kickArrive + 6, kickArrive + 66);
    }
    if (
      o === nearestWing &&
      end &&
      'at' in end &&
      end.kind !== 'touchdown' &&
      end.kind !== 'attempt' &&
      !boot
    )
      signal(first ? 'firstDown' : 'spot', whistle + 70, whistle + 120);
    return plan;
  });
  const officialTracks: Track[] = officialPlans.map((plan) => ({
    actor: plan.actor as OfficialActor,
    poses: simulate(plan, ticks) as Pose<OfficialStateName>[],
  }));
  if (foul) say(tickOf(foul.t), 'foul', `flag: ${foul.foul} on ${foul.by}`);
  // The flag flies from where the official is as it leaves his hand, to where the fouler is.
  const where = (id: string, tick: number): Point | null => {
    const poses = done.get(id) ?? officialTracks.find((t) => t.actor.id === id)?.poses;
    const p = poses?.[Math.max(0, Math.min(ticks - 1, tick))];
    return p ? [p.x, p.y] : null;
  };
  const thrown = flags.map((f) => ({
    ...f,
    from: where(f.by, f.tick) ?? f.from,
    to: (foul && where(foul.by, f.tick)) ?? f.to,
  }));

  return {
    ticks,
    snap,
    whistle,
    tracks: [
      ...plans.map((plan) => ({
        actor: plan.actor as PlayerActor,
        poses: done.get(plan.actor.id) as Pose[],
      })),
      ...officialTracks,
    ],
    ball,
    flags: thrown,
    feats: (call.feats ?? []).flatMap((f): FeatSpan[] => {
      if (f.kind === 'reach') {
        if (endTick === null) return [];
        const span = { from: endTick - REACH_LEAD, to: endTick + 6 };
        return [{ kind: f.kind, label: featLabel(f.kind, false), by: f.by, ...span }];
      }
      if (f.kind === 'dive') {
        if (endTick === null) return [];
        const span = { from: endTick - DIVE_LEAD + 6, to: endTick };
        return [{ kind: f.kind, label: featLabel(f.kind, false), by: f.by, ...span }];
      }
      if (f.kind === 'escape') {
        if (release === null) return [];
        const span = { from: release, to: release + 6 };
        return [{ kind: f.kind, label: featLabel(f.kind, false), by: f.by, ...span }];
      }
      if (
        f.kind === 'leapingCatch' ||
        f.kind === 'divingCatch' ||
        f.kind === 'toeTap' ||
        f.kind === 'oneHandedCatch' ||
        f.kind === 'breakup' ||
        f.kind === 'divingBreakup' ||
        f.kind === 'pick' ||
        f.kind === 'leapingPick'
      ) {
        if (arrive === null) return [];
        const span = { from: arrive, to: arrive + 6 };
        return [{ kind: f.kind, label: featLabel(f.kind, false), by: f.by, ...span }];
      }
      if ('on' in f && f.kind !== 'leadBlock') {
        const k = tickOf(f.t);
        const span = { from: k - STIFF_REACH, to: k };
        return [{ kind: f.kind, label: featLabel(f.kind, false), by: f.by, ...span }];
      }
      if (f.kind === 'burst') {
        const chase = call.beats.some((b) => b.kind === 'tackle' && b.by[0] === f.by);
        const span = { from: tickOf(f.start), to: tickOf(f.end) };
        const label = featLabel(f.kind, chase, chase && f.shoestring === true);
        return [{ kind: f.kind, label, by: f.by, ...span }];
      }
      // A knockdown or a lead block lands when his man is down: the one he blocks, or the
      // passer.
      const job = call.assignments[f.by];
      const man =
        f.kind === 'leadBlock'
          ? f.on
          : f.kind === 'pancake'
            ? job?.kind === 'block'
              ? job.on
              : null
            : Object.keys(call.assignments).find((s) => call.assignments[s]?.kind === 'qb');
      const poses = man ? done.get(man) : undefined;
      const at = poses?.findIndex((p, t) => t > SET && p.state === 'down') ?? -1;
      return at < 0
        ? []
        : [{ kind: f.kind, label: featLabel(f.kind, false), by: f.by, from: at, to: at }];
    }),
    // A stumble he keeps his feet in, or a juggled catch, decides the down: the chaser closes.
    failures: staggers(call).map((s): FailureSpan => ({
      kind: s.kind,
      label: FAILURE_LABEL[s.kind],
      by: s.by,
      from: s.from,
      to: s.to,
      called: true,
    })),
    events: events.sort((a, b) => a.tick - b.tick),
  };
};
