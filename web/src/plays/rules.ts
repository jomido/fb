/**
 * THE RULES OF A STRIP THAT MAKES SENSE: what a watcher expects of a down, as
 * pure checks over a finished ActionStrip and the call it was drawn from.
 * Each rule returns who broke it and from when to when (ticks), so a test,
 * a sweep over a season or the lab can count and show them. The game never
 * runs them.
 *
 * The words the rules share:
 *   - the carrier: whoever has the ball and is running with it. Not a passer
 *     before he throws or scrambles, a kicker or holder, or a man who has the
 *     ball by a fair catch or a knee in the end zone; nobody after the play's
 *     end;
 *   - on his feet: not falling, down, getting up or diving;
 *   - in a block: a pose of the struggle (block, pass set, drive, anchor,
 *     rush move, grab);
 *   - in an event: a hit or a feat under way (tackling, off balance, shed,
 *     stiff arm, hurdle, a feat's or a failure's span, the man a feat is on);
 *   - free: on his feet, not in a block and not in an event;
 *   - speeds are over the last SMOOTH ticks, so a single tick's jitter (the
 *     struggle, spacing) does not count.
 *
 * Thresholds are first guesses, named so they can be tuned in the lab.
 */

import type { Facing } from '../players/body';
import type { Beat, PlayCall, Point } from './call';
import { SET, designedRun, speedOf } from './choreo';
import type { ActionStrip, Pose } from './strip';
import { HZ } from './strip';

export type RuleId =
  | 'R1'
  | 'R2'
  | 'R3'
  | 'R4'
  | 'R5'
  | 'R6'
  | 'R7'
  | 'R8'
  | 'R9'
  | 'R10'
  | 'R11'
  | 'R12'
  | 'R13'
  | 'R14'
  | 'R15'
  | 'R16'
  | 'R17';

/** One rule broken by `who` (a slot; a side for a rule about a whole unit) over ticks `from` to `to`. */
export type Broken = {
  readonly rule: RuleId;
  readonly who: string;
  readonly from: number;
  readonly to: number;
};

/** Each rule in a line. */
export const RULES: Readonly<Record<RuleId, string>> = {
  R1: 'nobody goes out of bounds unpressed',
  R2: 'a lateral escapes danger',
  R3: 'defenders go to the ball',
  R4: 'who reaches the carrier tries to bring him down',
  R5: 'blockers have a man',
  R6: 'a blocker whose man leaves finds work',
  R7: 'a carrier in the open runs',
  R8: "nobody's pace hangs on another's",
  R9: 'speed changes are human',
  R10: 'the tackler goes for the man',
  R11: 'everyone knows where the ball is',
  R12: 'teammates help',
  R13: 'a loose ball draws a crowd',
  R14: 'every fall has a cause',
  R15: 'not too much',
  R16: 'both sides play their call',
  R17: 'a carrier heads for the goal',
};

export const RULE_IDS = Object.keys(RULES) as RuleId[];

// ---- thresholds -----------------------------------------------------------------

/** Ticks a speed is measured over. */
export const SMOOTH = 6;
/** R1: a man pressing him out is this close, yards, in the last PRESS_TICKS before he is out. */
const PRESS_NEAR = 3;
const PRESS_TICKS = 30;
/** R2: danger is this close, yards, or closing to it within DANGER_TICKS. */
const DANGER_NEAR = 2.5;
const DANGER_TICKS = 30;
/** R3: moving away from the carrier faster than this, yd/s, for AWAY_TICKS. */
const AWAY_PACE = 1;
const AWAY_TICKS = 30;
/** R3: a man ahead of the carrier may give ground this long after he has the ball (a cushion). */
const CUSHION_TICKS = 60;
/** R4: this close to the carrier, yards, for REACH_TICKS, with nothing done about it. */
const REACH_NEAR = 1.5;
const REACH_TICKS = 18;
/** R5: a blocker's man is within this, yards; with nobody for LONE_TICKS it is broken. */
const BLOCK_NEAR = 2.5;
const LONE_TICKS = 30;
/** R6: after his block, this long with no new man and not moving with the play. */
const IDLE_BLOCKER_TICKS = 45;
/** R6: moving with the play is at least this fast toward the carrier or along his way, yd/s. */
const WITH_PLAY = 1;
/** R7: a carrier under this share of his top speed for SLOW_TICKS, nobody within OPEN_NEAR. */
const SLOW_SHARE = 0.6;
const SLOW_TICKS = 30;
const OPEN_NEAR = 4;
/** R8: the median free man under this, yd/s, for MEDIAN_TICKS while the carrier is in the open. */
const MEDIAN_PACE = 3;
const MEDIAN_TICKS = 60;
/** R9: a change of speed beyond this, yd/s², is not human. */
const MAX_ACCEL = 12;
/** R11: facing and moving away from the ball this long. */
const LOST_TICKS = 60;
/** R12: a run this long, yards, wants a teammate within HELP_NEAR making or seeking a block. */
const LONG_RUN = 15;
const HELP_NEAR = 8;
/** R12: making a block is a block pose, or this close to an opponent, yards. */
const CONTACT = 2;
/** R13: within this of a loose ball, yards, two from each side go for it. */
const LOOSE_NEAR = 8;
/** R14: a fall's cause is an opponent this close, yards, within CAUSE_TICKS of it. */
const CAUSE_NEAR = 2;
const CAUSE_TICKS = 10;
/** R15: at most this many failures on a down, this many called out. */
const MAX_FAILURES = 3;
const MAX_CALLED = 2;
/** R15: a failure may come this often on a down (by different men); any other, once. */
const TIMES: Readonly<Record<string, number>> = { missedTackle: 2 };
/**
 * R16: a deep defender is this far past the line, yards, at the throw (or 2 s in); a run is
 * judged by the shell where it lines up: the safeties DEEP_SET or deeper (HIGH_MEN).
 */
const DEEP = 12;
const DEEP_SET = 10;
/** R16: the shell is not judged with less room than this behind its deep line, yards. */
const GOAL_ROOM = 4;
const END_ZONE = 10;
/** R16: a man defender is this far from his man (or further than he started, plus SLACK) too long. */
const MAN_FAR = 5;
const MAN_SLACK = 1;
const MAN_TICKS = 30;
/**
 * R17: astray is moving at least ASTRAY_PACE, yd/s, with his pace toward the goal under
 * ASTRAY_SHARE of it (over 45 degrees off, or back), for ASTRAY_TICKS.
 */
const ASTRAY_PACE = 1;
const ASTRAY_SHARE = Math.SQRT1_2;
const ASTRAY_TICKS = 30;
/** R17: a defender reaches him when this close, yards. */
const CUT_OFF = 1;

// ---- poses ------------------------------------------------------------------------

const set = (...s: string[]): ReadonlySet<string> => new Set(s);
/** Off his feet: falling, down, getting up, diving. */
const FALL = set(
  'tackled',
  'slip',
  'down',
  'getUp',
  'diveTackle',
  'diveCatch',
  'diveBat',
  'diveOver',
);
/** The struggle: a blocking pose, either side's. */
const BOUT = set('block', 'passSet', 'drive', 'anchor', 'rushMove', 'grab');
/** A hit or a move under way. */
const EVENT = set(
  'tackle',
  'heldUp',
  'offBalance',
  'stumble',
  'juggle',
  'shed',
  'stiffArm',
  'hurdle',
);
/** A carrier in these is running (or should be): R7 judges him only then. */
const CARRYING = set('carry', 'run', 'idle', 'walk', 'cut', 'backpedal', 'shuffle');
/** R17 judges him in these: running, or still making the catch on the move. */
const HEADING = set(...CARRYING, 'catch');
/** Dives: a fall of his own making. */
const DIVE = set('diveTackle', 'diveCatch', 'diveBat', 'diveOver');

/**
 * Each coverage's shell at the snap: safeties 10 yd or deeper (two high, one, none). A
 * coverage not here is not judged.
 */
const HIGH_MEN: Readonly<Record<string, number>> = {
  'cover 0': 0,
  'cover 1': 1,
  'cover 2': 2,
  '2 man': 2,
  'cover 3': 1,
  'cover 4': 2,
  'cover 6': 2,
  'cover 9': 1,
};
/** Deep defenders each coverage shows at the throw; a coverage not here is not judged. */
const DEEP_MEN: Readonly<Record<string, number>> = {
  'cover 0': 0,
  'cover 1': 1,
  'cover 2': 2,
  '2 man': 2,
  'cover 3': 3,
  'cover 4': 4,
  'cover 6': 3,
  'cover 9': 3,
};

const FACING_VECTOR: Readonly<Record<Facing, Point>> = {
  E: [1, 0],
  NE: [Math.SQRT1_2, -Math.SQRT1_2],
  N: [0, -1],
  NW: [-Math.SQRT1_2, -Math.SQRT1_2],
  W: [-1, 0],
  SW: [-Math.SQRT1_2, Math.SQRT1_2],
  S: [0, 1],
  SE: [Math.SQRT1_2, Math.SQRT1_2],
};

// ---- the view: what every rule reads -----------------------------------------------

type Man = {
  readonly id: string;
  readonly team: 'offense' | 'defense';
  readonly top: number;
  readonly poses: readonly Pose<string>[];
  /** Ticks he is in a feat's span, or the man it is on. */
  readonly feat: Uint8Array;
};

type View = {
  readonly strip: ActionStrip;
  readonly call: PlayCall;
  readonly snap: number;
  readonly whistle: number;
  readonly men: readonly Man[];
  readonly byId: ReadonlyMap<string, Man>;
  /** The carrier on each tick (null: none). */
  readonly carrier: readonly (Man | null)[];
  /** The tick the carrier on each tick got the ball. */
  readonly since: readonly number[];
  /** Every beat, the chain's after the call's. */
  readonly beats: readonly Beat[];
};

const tickOf = (seconds: number): number => SET + Math.round(seconds * HZ);

const at = (m: Man, t: number): Pose<string> => m.poses[t]!;
const dist = (a: Pose<string>, b: Pose<string>): number => Math.hypot(a.x - b.x, a.y - b.y);
const between = (a: Man, b: Man, t: number): number => dist(at(a, t), at(b, t));

/** His velocity over the last SMOOTH ticks, yd/s. */
const velocity = (m: Man, t: number): Point => {
  const [a, b] = [at(m, Math.max(0, t - SMOOTH)), at(m, t)];
  const k = HZ / Math.max(1, Math.min(SMOOTH, t));
  return [(b.x - a.x) * k, (b.y - a.y) * k];
};
const speed = (m: Man, t: number): number => Math.hypot(...velocity(m, t));

/** How fast the gap between two men grows over the last SMOOTH ticks, yd/s (negative: closing). */
const opening = (a: Man, b: Man, t: number): number => {
  const s = Math.max(0, t - SMOOTH);
  return ((between(a, b, t) - between(a, b, s)) * HZ) / Math.max(1, t - s);
};

/** How fast he moves himself away from another man, yd/s (negative: toward him). */
const awayFrom = (m: Man, from: Man, t: number): number => {
  const [p, q] = [at(m, t), at(from, t)];
  const d = Math.hypot(p.x - q.x, p.y - q.y);
  if (d < 1e-6) return 0;
  const [vx, vy] = velocity(m, t);
  return (vx * (p.x - q.x) + vy * (p.y - q.y)) / d;
};

const onFeet = (m: Man, t: number): boolean => !FALL.has(at(m, t).state);
const blocking = (m: Man, t: number): boolean => BOUT.has(at(m, t).state);
const inEvent = (m: Man, t: number): boolean => EVENT.has(at(m, t).state) || m.feat[t] === 1;
const free = (m: Man, t: number): boolean => onFeet(m, t) && !blocking(m, t) && !inEvent(m, t);
const opponents = (v: View, m: Man): Man[] => v.men.filter((o) => o.team !== m.team);
/** The way a man's team attacks: +x for the offense. */
const way = (m: Man): 1 | -1 => (m.team === 'offense' ? 1 : -1);

/** Ticks after a beat whose feat names a man as its `on` he is still in it. */
const ON_BEFORE = 20;
const ON_AFTER = 30;

const views = new WeakMap<ActionStrip, View>();

const viewOf = (strip: ActionStrip, call: PlayCall): View | null => {
  if (strip.snap === null) return null;
  const cached = views.get(strip);
  if (cached) return cached;
  const align = new Map([...call.offense.players, ...call.defense.players].map((p) => [p.slot, p]));
  const men: Man[] = [];
  for (const track of strip.tracks) {
    if (track.actor.kind !== 'player') continue;
    const a = align.get(track.actor.id);
    const feat = new Uint8Array(strip.ticks);
    for (const f of [...strip.feats, ...strip.failures])
      if (f.by === track.actor.id) feat.fill(1, Math.max(0, f.from), Math.max(0, f.to + 1));
    for (const f of call.feats ?? [])
      if ('on' in f && f.on === track.actor.id && 't' in f) {
        const t = tickOf(f.t);
        feat.fill(1, Math.max(0, t - ON_BEFORE), Math.max(0, t + ON_AFTER));
      }
    men.push({
      id: track.actor.id,
      team: track.actor.team,
      top: a?.speed ?? speedOf(a?.pos ?? track.actor.pos),
      poses: track.poses,
      feat,
    });
  }
  const byId = new Map(men.map((m) => [m.id, m]));
  const beats = [...call.beats, ...(call.chain ?? [])];
  const kinds = new Set(beats.map((b) => b.kind));
  const scramble = beats.find((b) => b.kind === 'scramble');
  // A passer is a runner from his scramble, or from the snap when he neither throws, hands off,
  // is sacked nor takes a knee or spikes it (a sneak, a keeper).
  const passerRuns = (t: number): boolean =>
    scramble
      ? t >= tickOf(scramble.t)
      : !['throw', 'handoff', 'sack', 'kneel', 'spike'].some((k) => kinds.has(k as Beat['kind']));
  const still = new Set(
    beats.flatMap((b) =>
      b.kind === 'fairCatch' || (b.kind === 'dead' && b.by) ? [b.by as string] : [],
    ),
  );
  // Nobody carries it after the play's last end: a tackle, out of bounds, a touchdown, or a
  // loose ball fallen on (and not run back).
  const ends = beats.flatMap((b) =>
    b.kind === 'tackle' || b.kind === 'outOfBounds' || b.kind === 'touchdown' || b.kind === 'fumble'
      ? [tickOf(b.t)]
      : [],
  );
  const over = ends.length > 0 ? Math.max(...ends) : strip.whistle;
  const carrier: (Man | null)[] = [];
  const since: number[] = [];
  for (let t = 0; t < strip.ticks; t++) {
    const id = strip.ball[t]?.holder ?? null;
    const job = id ? call.assignments[id]?.kind : undefined;
    const m = id ? (byId.get(id) ?? null) : null;
    const runs =
      m !== null &&
      t >= strip.snap &&
      t < Math.min(over, strip.whistle) &&
      job !== 'kick' &&
      job !== 'hold' &&
      !still.has(m.id) &&
      (job !== 'qb' || passerRuns(t));
    carrier.push(runs ? m : null);
    since.push(runs && carrier[t - 1] === m ? since[t - 1]! : t);
  }
  const v: View = {
    strip,
    call,
    snap: strip.snap,
    whistle: strip.whistle,
    men,
    byId,
    carrier,
    since,
    beats,
  };
  views.set(strip, v);
  return v;
};

/** Each stretch of `ticks` where `bad` holds for at least `min` in a row, as broken. */
const stretches = (
  rule: RuleId,
  who: string,
  from: number,
  to: number,
  min: number,
  bad: (t: number) => boolean,
): Broken[] => {
  const out: Broken[] = [];
  let start = -1;
  for (let t = from; t <= to; t++) {
    const b = t < to && bad(t);
    if (b && start < 0) start = t;
    if (!b && start >= 0) {
      if (t - start >= min) out.push({ rule, who, from: start, to: t - 1 });
      start = -1;
    }
  }
  return out;
};

// ---- the rules ----------------------------------------------------------------------

type Rule = (strip: ActionStrip, call: PlayCall) => Broken[];
const rule =
  (f: (v: View) => Broken[]): Rule =>
  (strip, call) => {
    const v = viewOf(strip, call);
    return v ? f(v) : [];
  };

/** R1: a man run out of bounds had someone on him in the last moment. */
export const r1: Rule = rule((v) =>
  v.beats.flatMap((b) => {
    if (b.kind !== 'outOfBounds') return [];
    const t = tickOf(b.t);
    const holder = v.strip.ball[t - 1]?.holder;
    const c = holder ? v.byId.get(holder) : undefined;
    if (!c) return [];
    const from = Math.max(v.snap, t - PRESS_TICKS);
    const pressed = opponents(v, c).some((o) => {
      for (let i = from; i < t; i++)
        if (onFeet(o, i) && !blocking(o, i) && between(o, c, i) < PRESS_NEAR) return true;
      return false;
    });
    return pressed ? [] : [{ rule: 'R1' as const, who: c.id, from, to: t }];
  }),
);

/** R2: a pitch goes because someone is on the man, or about to be. */
export const r2: Rule = rule((v) =>
  v.beats.flatMap((b) => {
    if (b.kind !== 'lateral') return [];
    const t = tickOf(b.t);
    const c = v.byId.get(b.by);
    if (!c) return [];
    const danger = opponents(v, c).some((o) => {
      if (!free(o, t) && !inEvent(o, t)) return false;
      const d = between(o, c, t);
      if (d < DANGER_NEAR) return true;
      const rate = -opening(o, c, t);
      return rate > 0 && ((d - DANGER_NEAR) / rate) * HZ <= DANGER_TICKS;
    });
    return danger ? [] : [{ rule: 'R2' as const, who: c.id, from: t, to: t }];
  }),
);

/** R3: a free defender does not run from the carrier (a man ahead may give ground at first). */
export const r3: Rule = rule((v) =>
  v.men.flatMap((m) =>
    stretches('R3', m.id, v.snap, v.whistle, AWAY_TICKS, (t) => {
      const c = v.carrier[t];
      if (!c || c.team === m.team || c !== v.carrier[t - SMOOTH] || !free(m, t)) return false;
      if (awayFrom(m, c, t) <= AWAY_PACE) return false;
      const ahead = (at(m, t).x - at(c, t).x) * way(c) > 0;
      return !(ahead && t - v.since[t]! < CUSHION_TICKS);
    }),
  ),
);

/** R4: a free defender on the carrier does something about it. */
export const r4: Rule = rule((v) =>
  v.men.flatMap((m) =>
    stretches('R4', m.id, v.snap, v.whistle, REACH_TICKS, (t) => {
      const c = v.carrier[t];
      return (
        !!c &&
        c.team !== m.team &&
        onFeet(c, t) &&
        !inEvent(c, t) &&
        free(m, t) &&
        between(m, c, t) < REACH_NEAR
      );
    }),
  ),
);

/** R5: a man in a blocking pose has someone to block. */
export const r5: Rule = rule((v) =>
  v.men.flatMap((m) => {
    const them = opponents(v, m);
    return stretches(
      'R5',
      m.id,
      v.snap,
      v.whistle,
      LONE_TICKS,
      (t) => blocking(m, t) && !them.some((o) => between(m, o, t) < BLOCK_NEAR),
    );
  }),
);

/** R6: a blocker let go, while a teammate carries it, finds a man or goes with the play. */
export const r6: Rule = rule((v) =>
  v.men.flatMap((m) => {
    const them = opponents(v, m);
    let blocked = false;
    return stretches('R6', m.id, v.snap, v.whistle, IDLE_BLOCKER_TICKS, (t) => {
      if (blocking(m, t)) blocked = true;
      const c = v.carrier[t];
      if (!blocked || !c || c === m || c.team !== m.team || !free(m, t)) return false;
      if (them.some((o) => between(m, o, t) < BLOCK_NEAR)) return false;
      const vel = velocity(m, t);
      const cv = velocity(c, t);
      const along =
        Math.hypot(...cv) > 0.5 ? (vel[0] * cv[0] + vel[1] * cv[1]) / Math.hypot(...cv) : 0;
      return -awayFrom(m, c, t) < WITH_PLAY && along < WITH_PLAY;
    });
  }),
);

/**
 * A back's wait for his hole (the handoff's `wait`): from SMOOTH ticks before he first stands
 * after the handoff to SMOOTH after the wait, the slowing into it and out of it included.
 */
const waitAtHole = (v: View): { id: string; from: number; to: number } | null => {
  const hand = v.beats.find((b) => b.kind === 'handoff');
  if (hand?.kind !== 'handoff' || !hand.wait) return null;
  const m = v.byId.get(hand.to);
  if (!m) return null;
  for (let t = tickOf(hand.t); t < v.whistle; t++)
    if (at(m, t).state === 'idle')
      return { id: m.id, from: t - SMOOTH, to: t + Math.round(hand.wait * HZ) + SMOOTH };
  return null;
};

/** R7: a carrier in the open, once under way, runs. */
export const r7: Rule = rule((v) => {
  const out: Broken[] = [];
  const going = new Set<string>();
  const waiting = waitAtHole(v);
  for (const b of stretches('R7', '', v.snap, v.whistle, SLOW_TICKS, (t) => {
    const c = v.carrier[t];
    if (!c || !CARRYING.has(at(c, t).state) || inEvent(c, t)) return false;
    if (waiting && c.id === waiting.id && t >= waiting.from && t <= waiting.to) return false;
    if (v.since[t] === t) going.delete(c.id);
    const slow = speed(c, t) < SLOW_SHARE * c.top;
    if (!slow) going.add(c.id);
    if (!going.has(c.id) || !slow) return false;
    return !opponents(v, c).some((o) => onFeet(o, t) && between(o, c, t) < OPEN_NEAR);
  }))
    out.push({ ...b, who: v.carrier[b.from]!.id });
  return out;
});

/** Whether the carrier is in the open on a tick: on his feet, nobody within OPEN_NEAR. */
const inOpen = (v: View, t: number): boolean => {
  const c = v.carrier[t];
  return (
    !!c &&
    onFeet(c, t) &&
    !inEvent(c, t) &&
    !opponents(v, c).some((o) => onFeet(o, t) && between(o, c, t) < OPEN_NEAR)
  );
};

/** R8: while the carrier is in the open, the rest are not slowed to a walk. */
export const r8: Rule = rule((v) =>
  stretches('R8', '', v.snap, v.whistle, MEDIAN_TICKS, (t) => {
    if (!inOpen(v, t)) return false;
    const c = v.carrier[t]!;
    const speeds = v.men
      .filter((m) => m !== c && free(m, t))
      .map((m) => speed(m, t))
      .sort((a, b) => a - b);
    return speeds.length > 0 && speeds[Math.floor(speeds.length / 2)]! < MEDIAN_PACE;
  }).map((b) => ({ ...b, who: v.carrier[b.from]!.id })),
);

/** A fall, a hit or a cut: speed may change as it likes. */
const jolted = (m: Man, t: number): boolean => {
  for (let i = Math.max(0, t - 2 * SMOOTH); i <= t; i++) {
    const s = at(m, i).state;
    if (FALL.has(s) || BOUT.has(s) || EVENT.has(s) || s === 'cut') return true;
  }
  return false;
};

/** R9: nobody speeds up or slows down faster than a man can. */
export const r9: Rule = rule((v) =>
  v.men.flatMap((m) =>
    stretches('R9', m.id, v.snap + SMOOTH, v.whistle, 1, (t) => {
      if (jolted(m, t)) return false;
      const change = Math.abs(speed(m, t) - speed(m, t - SMOOTH)) * (HZ / SMOOTH);
      return change > MAX_ACCEL;
    }),
  ),
);

/** R10: the man who makes the tackle is never running off ahead of the carrier. */
export const r10: Rule = rule((v) =>
  v.beats.flatMap((b) => {
    if (b.kind !== 'tackle') return [];
    const end = tickOf(b.t);
    const holder = v.strip.ball[end - 1]?.holder;
    const c = holder ? v.byId.get(holder) : undefined;
    if (!c || v.carrier[end - 1] !== c) return [];
    const from = v.since[end - 1]!;
    return b.by.flatMap((id) => {
      const m = v.byId.get(id);
      if (!m) return [];
      return stretches('R10', m.id, from + SMOOTH, end, AWAY_TICKS, (t) => {
        if (!free(m, t)) return false;
        const ahead = (at(m, t).x - at(c, t).x) * way(c) > 0;
        return ahead && awayFrom(m, c, t) > AWAY_PACE;
      });
    });
  }),
);

/** The ticks the ball is loose after a fumble: from leaving his hands to being had, or out. */
const looseSpans = (v: View): [number, number][] =>
  v.beats.flatMap((b): [number, number][] => {
    if (b.kind !== 'fumble') return [];
    const end = Math.min(tickOf(b.t), v.whistle);
    let start = end - 1;
    while (start > v.snap && v.strip.ball[start - 1]?.holder === null) start--;
    return start < end ? [[start, end]] : [];
  });

/** R11: a free man does not turn his back and run from the ball. */
export const r11: Rule = rule((v) => {
  const loose = looseSpans(v);
  return v.men.flatMap((m) =>
    stretches('R11', m.id, v.snap, v.whistle, LOST_TICKS, (t) => {
      const c = v.carrier[t];
      const isLoose = loose.some(([a, b]) => t >= a && t < b);
      if ((!c && !isLoose) || c === m || !free(m, t)) return false;
      const p = at(m, t);
      const ball = v.strip.ball[t]!;
      const to: Point = [ball.x - p.x, ball.y - p.y];
      const face = FACING_VECTOR[p.facing];
      const vel = velocity(m, t);
      if (face[0] * to[0] + face[1] * to[1] >= 0 || vel[0] * to[0] + vel[1] * to[1] >= 0)
        return false;
      if (Math.hypot(...vel) < WITH_PLAY) return false;
      // Leading the carrier: a teammate ahead of him, going his way.
      if (c && c.team === m.team && (p.x - at(c, t).x) * way(c) > 0 && vel[0] * way(c) > 0)
        return false;
      return true;
    }),
  );
});

/** R12: on a long run some teammate near him blocks, or goes looking for one. */
export const r12: Rule = rule((v) => {
  const out: Broken[] = [];
  for (let t = v.snap; t < v.whistle; t++) {
    const c = v.carrier[t];
    if (!c || v.carrier[t + 1] === c) continue;
    const from = v.since[t]!;
    if (dist(at(c, from), at(c, t)) < LONG_RUN) continue;
    const them = opponents(v, c);
    const helped = v.men.some((m) => {
      if (m === c || m.team !== c.team) return false;
      let near = false;
      for (let i = from; i <= t; i++) if (between(m, c, i) < HELP_NEAR) near = true;
      if (!near) return false;
      for (let i = from; i <= t; i++)
        if (blocking(m, i) || them.some((o) => onFeet(o, i) && between(m, o, i) < CONTACT))
          return true;
      return false;
    });
    if (!helped) out.push({ rule: 'R12', who: c.id, from, to: t });
  }
  return out;
});

/** R13: men of both sides near a loose ball go for it. */
export const r13: Rule = rule((v) =>
  looseSpans(v).flatMap(([a, b]) => {
    const ball = (t: number) => v.strip.ball[t]!;
    const gap = (m: Man, t: number) => Math.hypot(at(m, t).x - ball(t).x, at(m, t).y - ball(t).y);
    const last = Math.max(a, b - 1);
    return (['offense', 'defense'] as const).flatMap((team) => {
      const near = v.men.filter((m) => m.team === team && gap(m, a) < LOOSE_NEAR);
      const went = near.filter((m) => gap(m, last) < gap(m, a) - 1 || gap(m, last) < CONTACT);
      return went.length < Math.min(2, near.length)
        ? [{ rule: 'R13' as const, who: team, from: a, to: last }]
        : [];
    });
  }),
);

/** R14: nobody goes down without a hit, a dive or an event. */
export const r14: Rule = rule((v) =>
  v.men.flatMap((m) => {
    const them = opponents(v, m);
    const out: Broken[] = [];
    for (let t = v.snap + 1; t < v.whistle; t++) {
      const [was, is] = [at(m, t - 1).state, at(m, t).state];
      const falls =
        (is === 'tackled' || is === 'down' || is === 'tackle') &&
        !FALL.has(was) &&
        was !== 'tackle';
      if (!falls || DIVE.has(is)) continue;
      let caused = m.feat[t] === 1;
      for (
        let i = Math.max(0, t - CAUSE_TICKS);
        i <= t + CAUSE_TICKS && i < v.strip.ticks && !caused;
        i++
      )
        caused = them.some((o) => between(m, o, i) < CAUSE_NEAR);
      if (!caused) out.push({ rule: 'R14', who: m.id, from: t, to: t });
    }
    return out;
  }),
);

/** The failures on a strip, with whether each is called out. */
export const failuresOf = (
  strip: ActionStrip,
): { kind: string; by: string; from: number; called: boolean }[] =>
  strip.failures
    .map((f) => ({ kind: f.kind as string, by: f.by, from: f.from, called: f.called }))
    .sort((a, b) => a.from - b.from);

/**
 * R15: a few failures on a down at most, fewer called out, never the same one twice (up to
 * TIMES for some, by different men).
 */
export const r15: Rule = rule((v) => {
  const all = failuresOf(v.strip);
  const out: Broken[] = [];
  const span = { from: all[0]?.from ?? v.snap, to: all.at(-1)?.from ?? v.snap };
  if (all.length > MAX_FAILURES) out.push({ rule: 'R15', who: 'down', ...span });
  if (all.filter((f) => f.called).length > MAX_CALLED)
    out.push({ rule: 'R15', who: 'down', ...span });
  for (const [i, f] of all.entries()) {
    const before = all.slice(0, i).filter((g) => g.kind === f.kind);
    if (before.length >= (TIMES[f.kind] ?? 1) || before.some((g) => g.by === f.by))
      out.push({ rule: 'R15', who: f.by, from: f.from, to: f.from });
  }
  return out;
});

/**
 * R16: play action fakes the handoff; a coverage shows its deep men (not counting man
 * defenders, who go where their man goes, nor men the record names in the outcome, who go
 * where its ball takes them); a man defender stays on his man.
 */
export const r16: Rule = rule((v) => {
  const out: Broken[] = [];
  const { call } = v;
  const pass = v.beats.find((b) => b.kind === 'throw');
  const release = pass ? tickOf(pass.t) : null;
  if (call.concept === 'play action' && release !== null) {
    const qb = v.men.find((m) => call.assignments[m.id]?.kind === 'qb');
    let faked = false;
    for (let t = v.snap; qb && t < release; t++) if (at(qb, t).state === 'handoff') faked = true;
    if (qb && !faked) out.push({ rule: 'R16', who: qb.id, from: v.snap, to: release });
  }
  const deep = DEEP_MEN[call.defense.coverage];
  const high = HIGH_MEN[call.defense.coverage];
  const handoff = v.beats.find((b) => b.kind === 'handoff');
  // A designed QB run (choreo.ts) is judged as a run.
  const designed = designedRun(v.beats);
  const isPass =
    release !== null ||
    v.beats.some((b) => b.kind === 'sack' || (b.kind === 'scramble' && !designed));
  const shown = isPass ? deep : high;
  const far = isPass ? DEEP : DEEP_SET;
  // At the goal line there is no room behind for a shell to show.
  const room = 100 - call.situation.yardline + END_ZONE;
  if (shown !== undefined && (isPass || handoff || designed) && room >= far + GOAL_ROOM) {
    const t = isPass ? Math.min(release ?? Infinity, v.snap + 2 * HZ, v.whistle - 1) : v.snap;
    // A man the record names in the outcome plays the ball it gives him (a deep man making a
    // short tackle, an underneath one breaking up a long pass): not the shell, deep or not.
    const named = new Set(
      v.beats.flatMap((b) =>
        b.kind === 'tackle'
          ? b.by
          : b.kind === 'interception'
            ? [b.by]
            : b.kind === 'incomplete' && b.defended
              ? [b.defended]
              : [],
      ),
    );
    // A man defender trailing a deep route is not the shell.
    const n = v.men.filter(
      (m) =>
        m.team === 'defense' &&
        call.assignments[m.id]?.kind !== 'man' &&
        !named.has(m.id) &&
        at(m, t).x >= far,
    ).length;
    const spare = v.men.filter((m) => m.team === 'defense' && named.has(m.id)).length;
    if (n > shown || n < shown - spare) out.push({ rule: 'R16', who: 'defense', from: t, to: t });
  }
  if (release !== null)
    for (const m of v.men) {
      const job = call.assignments[m.id];
      const on = job?.kind === 'man' ? v.byId.get(job.on) : undefined;
      // A man who stays in to block frees his defender.
      if (!on || call.assignments[on.id]?.kind !== 'route') continue;
      const start = between(m, on, v.snap);
      out.push(
        ...stretches('R16', m.id, v.snap, release, MAN_TICKS, (t) => {
          const d = between(m, on, t);
          return free(m, t) && d > MAN_FAR && d > start + MAN_SLACK;
        }),
      );
    }
  return out;
});

/** Where the goal line he runs for is, x: the offense's at 100 from its own, the defense's at 0. */
const goalOf = (v: View, c: Man): number =>
  c.team === 'offense' ? 100 - v.call.situation.yardline : -v.call.situation.yardline;

/**
 * Whether a carrier running straight for the goal line at his top speed would cross it
 * before any defender on his feet, at his, could come within CUT_OFF of him on the way.
 */
const clearToGoal = (v: View, c: Man, t: number): boolean => {
  const p = at(c, t);
  const goal = goalOf(v, c);
  const room = (goal - p.x) * way(c);
  if (room <= 0) return false;
  const them = opponents(v, c).filter((o) => onFeet(o, t));
  for (let s = 0; ; s = Math.min(room, s + 1)) {
    const x = p.x + s * way(c);
    const his = s / c.top;
    for (const o of them) {
      const q = at(o, t);
      if (Math.max(0, Math.hypot(q.x - x, q.y - p.y) - CUT_OFF) / o.top <= his) return false;
    }
    if (s >= room) return true;
  }
};

/** R17: a carrier with a clear way to the goal goes for it, not across or back. */
export const r17: Rule = rule((v) => {
  const waiting = waitAtHole(v);
  return stretches('R17', '', v.snap, v.whistle, ASTRAY_TICKS, (t) => {
    const c = v.carrier[t];
    if (!c || c !== v.carrier[t - SMOOTH] || !HEADING.has(at(c, t).state) || inEvent(c, t))
      return false;
    if (waiting && c.id === waiting.id && t >= waiting.from && t <= waiting.to) return false;
    const [vx, vy] = velocity(c, t);
    const pace = Math.hypot(vx, vy);
    if (pace < ASTRAY_PACE || vx * way(c) >= ASTRAY_SHARE * pace) return false;
    return clearToGoal(v, c, t);
  }).map((b) => ({ ...b, who: v.carrier[b.from]!.id }));
});

export const CHECKS: Readonly<Record<RuleId, Rule>> = {
  R1: r1,
  R2: r2,
  R3: r3,
  R4: r4,
  R5: r5,
  R6: r6,
  R7: r7,
  R8: r8,
  R9: r9,
  R10: r10,
  R11: r11,
  R12: r12,
  R13: r13,
  R14: r14,
  R15: r15,
  R16: r16,
  R17: r17,
};

/** Every rule a strip breaks, in rule order. */
export const broken = (strip: ActionStrip, call: PlayCall): Broken[] =>
  RULE_IDS.flatMap((id) => CHECKS[id](strip, call));

/**
 * What kind of play a call is, for counting: the way the ball was last run with (a run, a
 * catch, a scramble, a pick, a kick return), else how it ended.
 */
export const playKind = (call: PlayCall): string => {
  const beats = [...call.beats, ...(call.chain ?? [])];
  const has = (k: Beat['kind']) => beats.some((b) => b.kind === k);
  if (call.chain?.length) return 'chain';
  if (has('fumble') && !has('kickoff')) return 'loose ball';
  if (has('foul') && beats.some((b) => b.kind === 'foul' && b.dead)) return 'dead-ball foul';
  if (has('fielded')) return 'kick return';
  if (has('interception')) return 'pick';
  if (has('scramble')) return 'scramble';
  if (has('catch')) return 'catch';
  if (has('handoff')) return 'run';
  if (has('sack')) return 'sack';
  if (has('incomplete')) return 'incomplete';
  if (has('kneel') || has('spike')) return 'kneel or spike';
  if (has('punt') || has('kickoff') || has('attempt') || has('blocked')) return 'kick';
  if (has('tackle') || has('outOfBounds') || has('touchdown')) return 'run';
  return 'other';
};
