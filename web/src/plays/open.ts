/**
 * THE OPEN FIELD: everyone after the ball changes hands on a run or a catch, drawn again
 * together, tick by tick. The down is first drawn whole (choreo.ts); from the tick the
 * runner has it, each man who is not pinned is worked out here, all 22 at once, and drawn by
 * choreo's `simulate` from legs a tick long. Pure and deterministic.
 *
 * Pinned (kept as first drawn): the man with the ball, the passer, the record's tacklers,
 * anyone a feat names, anyone in a struggle on the line or on the ground, and the men a
 * hold-up draws in (`pins`, from the tick they go). A blocking pose with nobody in reach pins
 * nobody. A man let go of on the line while a blocker is still on him is not let go: the two
 * come free together and the bout carries on, held while the play is there (unless the
 * carrier is going through it: that stays as drawn). Everyone else, a few ticks after he sees
 * who has it, does the first of these that applies:
 *   1. holds his block: an engaged pair moves as one, the stronger build driving (never back
 *      into the carrier as he goes by), each facing the other, till the carrier is past them
 *      or down (a block taken in the open also lets go after its own seeded while);
 *   2. a defender runs to the point on the carrier's way where he can meet him, at his own
 *      pace; one who would get to him first and has nobody on him, from in front or the
 *      side, goes in and fails, a failure on the strip (two at once at most, three a down,
 *      as R15 allows): a missed tackle (a dive past him to a clear spot, down, up and after
 *      him again), an arm tackle (he takes hold, is dragged as the carrier twists out of it,
 *      and slides off to the ground) or, from the side, a bad angle (he goes for where the
 *      carrier is, gets there behind him, runs on, plants and turns). One there too late for
 *      that joins the tackle (`joinHit`: he takes hold beside the record's tackler and goes
 *      down with him, no label). The last resort, for one within LAST_NEAR of him with none of
 *      that: the carrier jukes him (a feat: he cuts away, the man bites and dives past) or the
 *      man slips (a failure: his feet go out, down, up), whichever is seeded first and fits;
 *      else he keeps off (KEEP_OFF), and one who comes from behind him runs out of steam
 *      (STEAM);
 *   3. a teammate free before his drawn block goes to his own man; else he takes the most
 *      dangerous defender he can reach before that man reaches the carrier, and meets him on
 *      his side of the carrier; with nobody to take, he goes after the nearest defender
 *      nobody has and nobody is blocking, at a jog, or with nobody at all on ahead of the
 *      carrier;
 *   4. once the play is over, he eases to a stop round the ball, walking out to his place
 *      if he is in among the pile.
 * Teammates and opponents keep apart, but for a blocker and his man. Speeds change no
 * faster than ACCEL.
 */

import type { Facing } from '../players/body';
import { turnBy } from '../players/motion';
import type { BuildName, StateName } from '../players/poses';
import type { Beat, PlayCall, Point } from './call';
import { featLabel } from './feats';
import { seedOf } from './line';
import {
  type ActionStrip,
  FAILURE_LABEL,
  type FailureSpan,
  type FeatSpan,
  HZ,
  type OfficialActor,
  type PlayerActor,
  type Pose,
  type Track,
} from './strip';

/** What the open field borrows from choreo.ts (passed in: choreo draws it). */
export type OpenKit = {
  readonly set: number;
  readonly simulate: (plan: OpenPlan, ticks: number) => Pose<string>[];
  readonly speedOf: (pos: string) => number;
  readonly durationOf: (state: StateName, build: BuildName) => number;
  /** The index of a state's frame `tick` ticks into it. */
  readonly frameOf: (state: StateName, build: BuildName, tick: number) => number;
};

type At = (t: number) => Point | null;

/** A choreo.ts Plan, as the open field makes one: a leg a tick, the acts, the ball to watch. */
export type OpenPlan = {
  readonly actor: PlayerActor | OfficialActor;
  readonly start: Point;
  readonly facing: Facing;
  readonly legs: {
    end: number;
    to?: Point;
    ball?: boolean;
    face?: Facing | 'travel' | { toward: At };
  }[];
  readonly acts: { from: number; to: number; state: string; since?: number }[];
  readonly deps: Set<string>;
  watch?: At;
};

/** Ticks after the runner has it before a man sees it, at least, and the spread among them. */
const REACT = 6;
const REACT_SPREAD = 12;
/** The fastest a speed changes, yd/s a second (rules.ts R9 breaks past 12). */
const ACCEL = 10;
/** A defender goes after the carrier at this share of his top speed. */
const PURSUE = 0.95;
/** A blocker goes to his man at this share; with nobody to take, he jogs at this one. */
const BLOCK_PACE = 0.9;
const JOG = 0.55;
/** With nobody left to block, he goes on this far ahead of the carrier, yards. */
const WITH = 5;
/** A defender who is not the tackler keeps this far from the carrier, yards, unblocked. */
const KEEP_OFF = 3.2;
/** A chaser from behind who would catch him too soon tires: no faster than this share of him. */
const STEAM = 0.9;
/** A trailer inside KEEP_OFF backs off the carrier this fast for each yard inside, yd/s. */
const BACK_OFF = 4;
/** ...but never faster than this, yd/s: easing off him, not running away (rules.ts R3). */
const BACK_OFF_MOST = 0.9;
/** ...trailing him at this angle off straight behind, radians, if he would get there this soon. */
const TRAIL_ANGLE = 0.6;
const SOON = 45;
/**
 * A defender there too soon, from in front or to the side, with this many ticks to spare
 * before the hit, goes in to fail (a charge that has not got there in SOON ticks is given
 * up). A missed tackle: he leaves his feet DIVE_LEAD ticks out (as near as DIVE_NEAR yards),
 * past the carrier's side by MISS_WIDE yards, and lies there DOWN_FOR ticks before he gets up.
 */
const MISS_SPARE = 30;
/** ...the second at least this many ticks after the first. */
const MISS_APART = 30;
const DIVE_LEAD = 8;
const DIVE_NEAR = 2.2;
const MISS_WIDE = 0.9;
const DOWN_FOR = 18;
/** The slide of a dive, ticks: from where he leaves his feet to where he lands. */
const SLIDE = 14;
/** Nobody else this near where he lands, yards. */
const CLEAR_LANDING = 1.5;
/**
 * An arm tackle: he takes hold this near the carrier, yards, ARM_ON off him; is dragged
 * ARM_HOLD ticks (the carrier twisting out of it SHED ticks), and falls ARM_FALLS behind.
 */
const ARM_NEAR = 1.1;
const ARM_ON = 0.8;
const ARM_HOLD = 18;
const SHED = 24;
const ARM_FALLS = 0.8;
/** A carrier running with it: an arm tackle may take hold of him (and he twists out of it). */
const RUNNING: ReadonlySet<string> = new Set(['carry', 'cut']);
/** A bad angle: he goes for a spot this far behind the carrier, yards, and runs on OVERRUN ticks. */
const ANGLE_BEHIND = 1.5;
const OVERRUN = 10;
/** The failures a defender there too soon may have, and how often each may come on a down. */
const KINDS: readonly FailureSpan['kind'][] = ['missedTackle', 'armTackle', 'badAngle'];
/** At most this many go in to fail at once. */
const CHARGING_MAX = 2;
/**
 * A defender there with too little time to fail (MISS_SPARE) joins the tackle: he takes hold
 * JOIN_ON off the carrier on his own side as he goes down, JOIN_LEAD ticks into his tackle,
 * and goes down with him (no label). At most JOIN_MAX a down; JOIN_APART yards apart.
 */
const JOIN_ON = 0.9;
const JOIN_LEAD = 8;
const JOIN_MAX = 2;
const JOIN_APART = 1.1;
const TIMES: Readonly<Partial<Record<FailureSpan['kind'], number>>> = { missedTackle: 2 };
/** At most this many failures on a down (rules.ts R15). */
const FAILURES = 3;
/**
 * The last resort: a defender this near the carrier, yards, with nothing else to explain it,
 * has something happen now (rules.ts R4 asks for it inside 1.5). A slip: he skids on
 * SLIP_SKID ticks of his pace and goes down. A juke (a feat, JUKES_MAX a down): the carrier
 * cuts away, and he bites and dives JUKE_WIDE yards to his own side of the carrier's way.
 */
const LAST_NEAR = 2;
/**
 * Out of bounds (rules.ts R1): a free defender presses him to the sideline. A man already
 * within 3 yards of him in the last PUSH_TICKS is the one; else the one with least to spare
 * who can be PRESS_OFF yards inside him PRESS_LEAD ticks before he goes out, at PRESS_PACE of
 * his top speed, without running from him to get there. He is sent once he must go (with
 * PRESS_SLACK ticks to spare at most), so he never waits for him there, and no sooner than
 * PRESS_WINDOW ticks before (till then he goes after him like the rest). He runs to the first
 * place inside him he can get to in time, and keeps with him there to the end.
 */
const PRESS_PACE = 0.9;
const PRESS_OFF = 2.7;
const PRESS_LEAD = 12;
const PRESS_SLACK = 15;
const PRESS_WINDOW = 240;
/** Within PUSH_NEAR yards of him and PUSH_TICKS of the sideline, he shoves him out, PUSH_ON off him. */
const PUSH_NEAR = 1.8;
const PUSH_TICKS = 45;
const PUSH_ON = 0.9;
const SLIP_SKID = 12;
const JUKES_MAX = 1;
const JUKE_WIDE = 1.8;
/**
 * ...or a spin (a feat, SPINS_MAX a down): the carrier spins out of his reach, a facing every
 * SPIN_STEP ticks, a full turn; the man grabs at air (REACH_FOR ticks) and stumbles past,
 * off balance, for OFF_FOR. Last of all, no label (STUMBLES_MAX a down, once a man): he
 * loses his footing and stumbles on, off balance, OFF_FOR ticks, slowing to STUMBLE_ON of his pace.
 */
const SPINS_MAX = 1;
const SPIN_STEP = 3;
const REACH_FOR = 12;
const OFF_FOR = 24;
const STUMBLES_MAX = 2;
const STUMBLE_ON = 0.4;
/** Between a blocker and his man, yards (choreo.ts GAP); they engage this much further out. */
const GAP = 1.4;
const ENGAGE = 0.35;
/** An engaged pair turns toward the carrier this fast at most, radians a tick. */
const PAIR_TURN = 0.04;
/** The stronger side of a pair drives the other this fast, yd/s. */
const DRIVE = 0.8;
/** ...but not toward the carrier while he is this near the pair, yards. */
const CLEAR = 3;
/** A block lets go once the carrier is this far off the pair, yards, and getting further... */
const AWAY = 7;
/** ...or after its own time, seconds, between these (seeded): the man gets off it. */
const HOLD = [1.5, 3.5] as const;
/** A defender leads the carrier by up to this, seconds, his way smoothed over SMOOTH ticks. */
const LEAD = 0.8;
const SMOOTH = 20;
/** Where each defender meets the carrier is worked out again every this many ticks. */
const MEET_EVERY = 3;
/** A blocker gets to his man this many ticks before that man could reach the carrier. */
const IN_TIME = 10;
/** A man looks this far ahead to go round someone, yards. */
const LOOK = 2;
/** Teammates keep this far apart, opponents (not engaged) this far, yards. */
const ROOM = 0.9;
const ROOM_THEM = 1.1;
/** Passes at most to make room, each tick: a man squeezed between two needs several. */
const PASSES = 4;
/** After the play, round the ball at least this far, yards, a step further for every fifth. */
const RING = 4;
const RING_STEP = 1.5;
/** A man still well inside his ring walks out to it at least this fast, yd/s. */
const WALK_OUT = 2;
/** The fastest anyone moves, yd/s. */
const TOP = 10;
const STRENGTH: Readonly<Record<BuildName, number>> = { heavy: 1, normal: 0.75, light: 0.5 };
/** A bout on the line carries on in the open if the two are this much past GAP apart, yards. */
const CARRY_NEAR = 1.2;
/** ...and the carrier is no nearer than this, yards. */
const CARRY_CLEAR = 2;
/** Blocking poses, as drawn on the line. */
const BOUT: ReadonlySet<string> = new Set(['block', 'passSet', 'drive', 'anchor']);
/** ...and a blocker losing his, still on his man: either may carry on in the open. */
const STRUGGLE: ReadonlySet<string> = new Set([...BOUT, 'offBalance']);

/** States a man is kept in as first drawn: a struggle, a hit, the ground. */
const PINNED: ReadonlySet<string> = new Set([
  'block',
  'passSet',
  'drive',
  'anchor',
  'rushMove',
  'offBalance',
  'grab',
  'shed',
  'stiffArm',
  'hurdle',
  'heldUp',
  'tackle',
  'diveTackle',
  'tackled',
  'slip',
  'down',
  'getUp',
  'diveBat',
  'diveCatch',
  'diveOver',
  'downBall',
  'catch',
  'jumpCatch',
  'oneHandCatch',
  'toeTap',
]);

const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1]];
const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1];
const scale = (a: Point, k: number): Point => [a[0] * k, a[1] * k];
const dist = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const len = (a: Point): number => Math.hypot(a[0], a[1]);
const unit = (v: Point): Point => {
  const d = len(v);
  return d < 1e-9 ? [1, 0] : [v[0] / d, v[1] / d];
};
const rotate = (v: Point, a: number): Point => [
  v[0] * Math.cos(a) - v[1] * Math.sin(a),
  v[0] * Math.sin(a) + v[1] * Math.cos(a),
];

type EndBeat = Extract<Beat, { kind: 'tackle' | 'outOfBounds' | 'touchdown' }>;

/**
 * The end of a down the open field draws, by its kind alone: a run or a catch ended by a
 * tackle, out of bounds or a touchdown, the ball never loose, pitched or picked off.
 */
const openEnd = (call: PlayCall): EndBeat | null => {
  const kinds = new Set(call.beats.map((b) => b.kind));
  if (call.chain?.length) return null;
  for (const k of ['fumble', 'interception', 'lateral', 'scramble', 'punt', 'kickoff', 'muff'])
    if (kinds.has(k as Beat['kind'])) return null;
  if (!kinds.has('handoff') && !kinds.has('catch')) return null;
  return (
    call.beats.find(
      (b): b is EndBeat =>
        b.kind === 'tackle' || b.kind === 'outOfBounds' || b.kind === 'touchdown',
    ) ?? null
  );
};

/** The down's runner and when he has it, if the open field draws it (`openEnd`). */
export const opening = (
  call: PlayCall,
  strip: ActionStrip,
  set: number,
): { carrier: string; from: number; end: EndBeat } | null => {
  const end = openEnd(call);
  if (!end) return null;
  const endTick = set + Math.round(end.t * HZ);
  const carrier = strip.ball[endTick - 1]?.holder;
  if (!carrier || call.assignments[carrier]?.kind === 'qb') return null;
  let from = endTick - 1;
  while (from > 0 && strip.ball[from - 1]?.holder === carrier) from--;
  return { carrier, from, end };
};

/**
 * Who comes free when, and which bouts carry on, as worked out the first time a down is
 * drawn. They read where everyone is as drawn, which a pile changes once men go to it, so a
 * down drawn again (`pins`) takes them from the first time: the same up to the pile.
 */
export type OpenMemo = {
  loose?: Map<string, number>;
  carried?: Map<string, string>;
  /** The first time's spots and tracks. */
  pos?: Map<string, Point[]>;
  /** Receivers who stalk a man on a run (choreo.ts), and whom: their own man here. */
  stalks?: ReadonlyMap<string, string>;
  tracks?: Map<string, Track>;
};

/**
 * The down `strip` (drawn whole) drawn again from the runner having it, everyone not pinned
 * worked out together. `pins`: men kept as drawn from a tick on (those going to a pile).
 * `memo`: shared by the drawings of one down (OpenMemo).
 */
export const openField = (
  call: PlayCall,
  strip: ActionStrip,
  kit: OpenKit,
  pins: ReadonlyMap<string, number> = new Map(),
  memo: OpenMemo = {},
): ActionStrip => {
  const open = opening(call, strip, kit.set);
  if (!open) return strip;
  const { carrier, from: had, end } = open;
  const tickOf = (s: number): number => kit.set + Math.round(s * HZ);
  const endTick = tickOf(end.t);
  const hitTick = end.kind === 'tackle' ? tickOf(end.contact ?? end.t) : endTick;
  const ticks = strip.ticks;
  const players = [...call.offense.players, ...call.defense.players];
  const alignOf = (id: string) => players.find((p) => p.slot === id)!;
  const topOf = (id: string): number => {
    const a = alignOf(id);
    return Math.min(TOP, a.speed ?? kit.speedOf(a.pos));
  };
  const teams = new Map(players.map((p) => [p.slot, call.offense.players.includes(p)]));
  const teamOf = (id: string): 'offense' | 'defense' => (teams.get(id) ? 'offense' : 'defense');
  const tracks = new Map(strip.tracks.map((t) => [t.actor.id, t]));
  const drawn = (id: string, t: number): Point => {
    const p = tracks.get(id)!.poses[Math.min(t, ticks - 1)]!;
    return [p.x, p.y];
  };

  // ---- who is pinned, and when ----
  const named = new Set<string>([carrier]);
  for (const id of players.map((p) => p.slot))
    if (call.assignments[id]?.kind === 'qb') named.add(id);
  if (end.kind === 'tackle') end.by.forEach((id) => named.add(id));
  for (const f of call.feats ?? []) {
    if ('by' in f && typeof f.by === 'string') named.add(f.by);
    if ('on' in f && typeof f.on === 'string') named.add(f.on);
  }
  const ids = players.map((p) => p.slot);
  const sees = new Map(
    ids.map((id) => [id, had + REACT + (seedOf(`${call.id}|${id}|sees`) % (REACT_SPREAD + 1))]),
  );
  /** In a blocking pose as drawn at `t` with no opponent in reach: blocking nobody. */
  const alone = (id: string, t: number): boolean => {
    const p = tracks.get(id)!.poses[t]!;
    if (!BOUT.has(p.state)) return false;
    return ids.every((o) => {
      if (teamOf(o) === teamOf(id)) return true;
      const q = tracks.get(o)!.poses[t]!;
      return Math.hypot(p.x - q.x, p.y - q.y) > GAP + CARRY_NEAR;
    });
  };
  /**
   * Free from this tick: once he sees it and is out of what he was doing as drawn (a blocking
   * pose with nobody to block holds nobody: as drawn here, and as the open field moves them,
   * below).
   */
  const firstTime = !memo.loose;
  const loose = memo.loose
    ? new Map(memo.loose)
    : new Map(
        ids.map((id) => {
          const poses = tracks.get(id)!.poses;
          let t = sees.get(id)!;
          while (t < ticks && PINNED.has(poses[t]!.state) && !alone(id, t)) t++;
          return [id, t];
        }),
      );
  /**
   * Bouts that carry on: a man let go of as first drawn while a blocker is still on him (his
   * own, else the nearest in a blocking pose). The blocker is free from the same tick, and the
   * two go on as a pair. A blocker free before his drawn bout starts still goes to his man.
   */
  const carried = new Map<string, string>(memo.carried);
  const assigned = new Map<string, string>();
  for (const [b, job] of Object.entries(call.assignments)) {
    const man = (job.kind === 'block' || job.kind === 'protect') && job.on;
    if (man && !named.has(b) && !named.has(man) && loose.has(man)) assigned.set(b, man);
  }
  for (const [b, man] of memo.stalks ?? [])
    if (!named.has(b) && !named.has(man) && loose.has(man)) assigned.set(b, man);
  const mine = (id: string): boolean => teamOf(id) === teamOf(carrier);
  const byTick = ids.filter((id) => !mine(id) && !named.has(id) && loose.get(id)! < ticks);
  byTick.sort((a, b) => loose.get(a)! - loose.get(b)!);
  for (const man of firstTime ? byTick : []) {
    const t = loose.get(man)!;
    const mp = tracks.get(man)!.poses[t - 1]!;
    // Not one the carrier is going through: that stays as drawn.
    if (dist([mp.x, mp.y], drawn(carrier, t - 1)) < CARRY_CLEAR) continue;
    const reach = (b: string): number => {
      const bp = tracks.get(b)!.poses[t - 1]!;
      return STRUGGLE.has(bp.state) ? Math.hypot(bp.x - mp.x, bp.y - mp.y) : Infinity;
    };
    const near = ids
      .filter((b) => mine(b) && !named.has(b) && !carried.has(b) && reach(b) <= GAP + CARRY_NEAR)
      .sort(
        (a, b) =>
          (assigned.get(a) === man ? -1 : 0) - (assigned.get(b) === man ? -1 : 0) ||
          reach(a) - reach(b),
      );
    const b = near[0];
    if (!b) continue;
    loose.set(b, Math.min(loose.get(b)!, t));
    carried.set(b, man);
  }
  if (firstTime) memo.carried = new Map(carried);
  const pinnedAt = (id: string, t: number): boolean =>
    named.has(id) || t < loose.get(id)! || t >= (pins.get(id) ?? Infinity);
  const free = ids.filter((id) => !named.has(id));
  if (free.length === 0) return strip;

  // ---- the carrier's way, known whole: he is pinned ----
  const him = (t: number): Point => drawn(carrier, Math.max(had, Math.min(t, endTick)));
  /**
   * When a man at `p`, `pace` yd/s, can first meet the carrier from tick `t`, and where he
   * goes for it: the carrier a little ahead, on his way smoothed over his cuts (LEAD), not
   * the exact spot, so a weave does not send him past.
   */
  const meet = (p: Point, pace: number, t: number): { at: Point; tick: number } => {
    let tick = Infinity;
    for (let u = t; u <= endTick; u += 2)
      if (dist(p, him(u)) <= (pace * (u - t)) / HZ + 0.5) {
        tick = u;
        break;
      }
    const c = him(t);
    const v = scale(sub(him(t + SMOOTH), him(t - SMOOTH)), HZ / (2 * SMOOTH));
    const lead = Math.min(LEAD, dist(p, c) / Math.max(1, pace));
    return { at: add(c, scale(v, lead)), tick };
  };

  // ---- everyone's spot, tick by tick ----
  // Drawn again for a pile: each man who goes to it is where he was the first time till then.
  const before = (id: string, t: number): Point =>
    memo.pos && t < (pins.get(id) ?? -1) ? memo.pos.get(id)![t]! : drawn(id, t);
  const pos = new Map<string, Point[]>();
  const vel = new Map<string, Point>();
  for (const id of ids) {
    pos.set(
      id,
      Array.from({ length: ticks }, (_, t) => before(id, t)),
    );
    vel.set(id, [0, 0]);
  }
  const at = (id: string, t: number): Point => pos.get(id)![Math.max(0, Math.min(t, ticks - 1))]!;
  /** Engaged pairs: blocker to his man, the contact point and the axis (from man to blocker). */
  const pairs = new Map<
    string,
    { man: string; c: Point; axis: Point; from: number; until: number; drives: number }
  >();
  const blockedBy = new Map<string, string>();
  /** Who each blocker is going to (not yet engaged). */
  const going = new Map<string, string>();
  const acts = new Map<string, { from: number; to: number; state: string; since?: number }[]>();
  const faces = new Map<string, Map<number, string>>();
  const act = (id: string, t: number, state: string): void => {
    const list = acts.get(id) ?? [];
    const last = list.at(-1);
    if (last && last.state === state && last.to === t) last.to = t + 1;
    else list.push({ from: t, to: t + 1, state });
    acts.set(id, list);
  };
  /**
   * `b` takes hold of `man` at tick `t`: the two from here on move as one (the pairs, below),
   * for a seeded while, or (`held`, a bout carried on from the line) while the play is there.
   */
  const engage = (b: string, man: string, bp: Point, mp: Point, t: number, held = false): void => {
    const roll = (seedOf(`${call.id}|${b}|${man}`) % 1000) / 1000;
    const lean = (roll - 0.5) * 0.4;
    pairs.set(b, {
      man,
      c: scale(add(bp, mp), 0.5),
      axis: unit(sub(bp, mp)),
      from: t,
      until: held ? Infinity : t + Math.round((HOLD[0] + (HOLD[1] - HOLD[0]) * roll) * HZ),
      drives: Math.sign(STRENGTH[alignOf(b).build] - STRENGTH[alignOf(man).build] + lean),
    });
    blockedBy.set(man, b);
    going.delete(b);
  };
  /** Defenders trailing the carrier: there first, with nothing to stop them yet. */
  const trails = new Set<string>();
  /** Trailers who came from behind him: out of steam, slower than he is. */
  const spent = new Set<string>();
  /** A defender going in to fail: which failure, from when, from which side of the carrier. */
  const charging = new Map<string, { kind: FailureSpan['kind']; from: number; side: number }>();
  /**
   * A defender in his failure: where he is each tick (`at`), where he ends up (`lands`), and
   * the tick he is free again (`until`).
   */
  const scripted = new Map<string, { at: (t: number) => Point; lands: Point; until: number }>();
  const failures: FailureSpan[] = [];
  /** The carrier's feats here: jukes (the last resort). */
  const feats: FeatSpan[] = [];
  /** Ticks the carrier spends twisting out of an arm tackle (his `shed`). */
  const sheds: { from: number; to: number }[] = [];
  /** ...and cutting away on a juke, to which hand. */
  const cuts: { from: number; to: number; hand: 'right' | 'left' }[] = [];
  /** ...and spinning out of a man's reach, which way round. */
  const spins: { from: number; to: number; dir: number }[] = [];
  /** Those who lost their footing (the last resort, no label). */
  const stumbled = new Set<string>();
  const play = (id: string, list: { from: number; to: number; state: string; since?: number }[]) =>
    acts.set(id, [...(acts.get(id) ?? []), ...list]);
  const fail = (id: string, kind: FailureSpan['kind'], from: number, to: number): void => {
    charging.delete(id);
    failures.push({ kind, label: FAILURE_LABEL[kind], by: id, from, to, called: false });
  };
  /** Whether nobody but `id` is within CLEAR_LANDING of `p` at tick `u` (from tick `t`). */
  const clearAt = (id: string, p: Point, t: number, u: number): boolean =>
    ids.every((o) => {
      if (o === id) return true;
      const q =
        o === carrier
          ? him(u)
          : (scripted.get(o)?.lands ?? (pinnedAt(o, t) ? drawn(o, u) : at(o, t - 1)));
      return dist(q, p) > CLEAR_LANDING;
    });
  /** ...nor any man kept as drawn (pinned at `t`) from tick `u` to `v`, while he lies there. */
  const clearOf = (id: string, p: Point, t: number, u: number, v: number): boolean => {
    for (let w = u; w <= v; w += 3)
      for (const o of ids)
        if (o !== id && o !== carrier && pinnedAt(o, t) && dist(drawn(o, w), p) <= CLEAR_LANDING)
          return false;
    return true;
  };
  /** Eased from `a` to `b` over `n` ticks from tick `t0`. */
  const slide =
    (a: Point, b: Point, t0: number, n: number) =>
    (t: number): Point => {
      const k = Math.min(1, Math.max(0, (t - t0 + 1) / n));
      return add(a, scale(sub(b, a), 1 - (1 - k) * (1 - k)));
    };
  /** Getting up after `flat`, the tick he is down: down DOWN_FOR, then up. Returns when he is. */
  const lieThenUp = (id: string, flat: number): number => {
    const up = flat + DOWN_FOR + kit.durationOf('getUp', alignOf(id).build);
    play(id, [
      { from: flat, to: flat + DOWN_FOR, state: 'down' },
      { from: flat + DOWN_FOR, to: up, state: 'getUp' },
    ]);
    return up;
  };
  /**
   * A missed tackle: `id`, at `here`, leaves his feet at tick `t` and goes past the carrier,
   * at `c`, behind him and wide on his own side (the carrier is gone by the time he lands),
   * else on the other. False when both are taken (nobody lands on a man).
   */
  const dive = (id: string, here: Point, t: number, c: Point): boolean => {
    const flat = t + kit.durationOf('diveTackle', alignOf(id).build);
    const lies = flat + DOWN_FOR + kit.durationOf('getUp', alignOf(id).build);
    const way = unit(sub(him(t + 1), c));
    const across: Point = [-way[1], way[0]];
    const off = sub(here, c);
    const own = off[0] * across[0] + off[1] * across[1] >= 0 ? 1 : -1;
    const lands = [own, -own]
      .map((side) => add(add(c, scale(across, side * MISS_WIDE)), scale(unit(sub(c, here)), 0.6)))
      .find((p) => clearAt(id, p, t, t + SLIDE) && clearOf(id, p, t, t + SLIDE, lies));
    if (!lands) return false;
    play(id, [{ from: t, to: flat, state: 'diveTackle', since: t }]);
    const up = lieThenUp(id, flat);
    scripted.set(id, { at: slide(here, lands, t, SLIDE), lands, until: up });
    fail(id, 'missedTackle', t, up);
    return true;
  };
  /**
   * An arm tackle: `id`, at `here`, takes hold of the carrier, at `c`, at tick `t`, is dragged
   * ARM_HOLD ticks as he twists out of it, and slides off him to the ground. False when the
   * carrier is not running with it all that while, or where he would fall is taken.
   */
  const armTackle = (id: string, here: Point, t: number, c: Point): boolean => {
    // Only on a man running with it (not catching it, not already twisting out of one).
    const poses = tracks.get(carrier)!.poses;
    for (let u = t; u < t + SHED; u++)
      if (!RUNNING.has(poses[Math.min(u, ticks - 1)]!.state)) return false;
    const off = scale(unit(sub(here, c)), ARM_ON);
    const let_go = t + ARM_HOLD;
    const from = add(him(let_go), off);
    // Off to his own side, else behind the carrier: wherever nobody is.
    const back = unit(sub(him(let_go), him(let_go + 6)));
    const lands = [unit(off), back]
      .map((u) => add(from, scale(u, ARM_FALLS)))
      .find(
        (p) => clearAt(id, p, t, let_go + SLIDE) && dist(him(let_go + SLIDE), p) >= CLEAR_LANDING,
      );
    if (!lands) return false;
    const build = alignOf(id).build;
    const flat = let_go + kit.durationOf('tackled', build);
    play(id, [
      { from: t, to: let_go, state: 'tackle', since: t },
      { from: let_go, to: flat, state: 'tackled', since: let_go },
    ]);
    const up = lieThenUp(id, flat);
    const fall = slide(from, lands, let_go, SLIDE);
    scripted.set(id, { at: (u) => (u < let_go ? add(him(u), off) : fall(u)), lands, until: up });
    const face = faces.get(id) ?? new Map<number, string>();
    for (let u = t; u < let_go; u++) face.set(u, carrier);
    faces.set(id, face);
    sheds.push({ from: t, to: t + SHED });
    fail(id, 'armTackle', t, up);
    return true;
  };
  /**
   * A bad angle: `id`, at `here` going `v`, is past the carrier's back at tick `t`; he runs on
   * OVERRUN ticks, plants and turns (`cut`), slowing to a stop, then goes after him again.
   */
  const badAngle = (id: string, here: Point, t: number, v: Point): void => {
    const plant = t + OVERRUN;
    const n = kit.durationOf('cut', alignOf(id).build);
    const at = (u: number): Point => {
      const k = Math.max(0, u - t + 1);
      const run = Math.min(k, OVERRUN);
      const slow = Math.min(Math.max(0, k - OVERRUN), n);
      return add(here, scale(v, (run + slow - (slow * slow) / (2 * n)) / HZ));
    };
    play(id, [{ from: plant, to: plant + n, state: 'cut', since: plant }]);
    scripted.set(id, { at, lands: at(plant + n), until: plant + n });
    fail(id, 'badAngle', t, plant + n);
  };
  /**
   * A slip (the last resort): `id`, at `here` going `v`, loses his feet at tick `t`; he skids
   * on SLIP_SKID ticks of his pace, goes down and gets up. False where he would land is taken,
   * or the down has no room for it (rules.ts R15).
   */
  const slip = (id: string, here: Point, t: number, v: Point): boolean => {
    const all = [...strip.failures, ...failures];
    if (all.length + charging.size >= FAILURES || all.some((f) => f.kind === 'slip' || f.by === id))
      return false;
    const build = alignOf(id).build;
    const flat = t + kit.durationOf('slip', build);
    const lands = add(here, scale(v, SLIP_SKID / HZ));
    const lies = flat + DOWN_FOR + kit.durationOf('getUp', build);
    if (!clearAt(id, lands, t, t + SLIDE) || !clearOf(id, lands, t, t + SLIDE, lies)) return false;
    play(id, [{ from: t, to: flat, state: 'slip', since: t }]);
    const up = lieThenUp(id, flat);
    scripted.set(id, { at: slide(here, lands, t, SLIDE), lands, until: up });
    fail(id, 'slip', t, up);
    return true;
  };
  /**
   * A juke (the last resort, a feat): the carrier, at `c`, cuts away from `id`, at `here` and
   * not behind him, who bites and dives past to his own side of the carrier's way, down, then
   * up. False when the carrier is not running with it through the cut and the dive, or where
   * he lands is taken.
   */
  const juke = (id: string, here: Point, t: number, c: Point): boolean => {
    if (feats.length >= JUKES_MAX) return false;
    const n = kit.durationOf('cut', alignOf(carrier).build);
    const poses = tracks.get(carrier)!.poses;
    for (let u = t; u < t + Math.max(n, SLIDE); u++)
      if (!RUNNING.has(poses[Math.min(u, ticks - 1)]!.state)) return false;
    if (moving_(t, t + n)) return false;
    const way = unit(sub(him(t + 6), him(t - 6)));
    const across: Point = [-way[1], way[0]];
    const off = sub(here, c);
    if (off[0] * way[0] + off[1] * way[1] < -0.5 * len(off)) return false; // behind him
    const own = off[0] * across[0] + off[1] * across[1] >= 0 ? 1 : -1;
    const build = alignOf(id).build;
    const flat = t + kit.durationOf('diveTackle', build);
    const lies = flat + DOWN_FOR + kit.durationOf('getUp', build);
    const lands = add(him(t + SLIDE), scale(across, own * JUKE_WIDE));
    if (!clearAt(id, lands, t, t + SLIDE) || !clearOf(id, lands, t, t + SLIDE, lies)) return false;
    play(id, [{ from: t, to: flat, state: 'diveTackle', since: t }]);
    const up = lieThenUp(id, flat);
    scripted.set(id, { at: slide(here, lands, t, SLIDE), lands, until: up });
    // Away from him: his cut is to the other hand.
    cuts.push({ from: t, to: t + n, hand: own > 0 ? 'right' : 'left' });
    feats.push({ kind: 'juke', label: featLabel('juke', false), by: carrier, from: t, to: t + n });
    return true;
  };
  /** Room for `id` going from `a` at `t` to `b` at `u`: nobody where he passes, nor where he ends. */
  const roomFor = (id: string, a: Point, b: Point, t: number, u: number): boolean =>
    [0.5, 1].every((k) => {
      const p = add(a, scale(sub(b, a), k));
      const w = Math.round(t + (u - t) * k);
      return clearAt(id, p, t, w) && clearOf(id, p, t, w, u);
    });
  /** The carrier's own moves here so far, from `t` to `u`: none may overlap another. */
  const moving_ = (t: number, u: number): boolean =>
    [...sheds, ...cuts, ...spins].some((x) => x.to > t && x.from < u);
  /**
   * A spin (the last resort, a feat): the carrier, at `c`, spins out of the reach of `id`, at
   * `here`, who grabs at air and stumbles on past, off balance. False when the carrier is not
   * running with it all through the spin, or is already making a move.
   */
  const spin = (id: string, here: Point, t: number, c: Point): boolean => {
    const n = 8 * SPIN_STEP;
    if (feats.filter((f) => f.kind === 'spin').length >= SPINS_MAX || moving_(t, t + n))
      return false;
    const poses = tracks.get(carrier)!.poses;
    for (let u = t; u < t + n; u++)
      if (!RUNNING.has(poses[Math.min(u, ticks - 1)]!.state)) return false;
    const way = unit(sub(him(t + 6), him(t - 6)));
    const off = sub(here, c);
    const own = off[0] * -way[1] + off[1] * way[0] >= 0 ? 1 : -1;
    const lost = t + REACH_FOR + OFF_FOR;
    const past = add(c, scale(way, 1.5));
    if (!roomFor(id, here, past, t, lost)) return false;
    play(id, [
      { from: t, to: t + REACH_FOR, state: 'tackle', since: t },
      { from: t + REACH_FOR, to: lost, state: 'offBalance', since: t + REACH_FOR },
    ]);
    scripted.set(id, { at: slide(here, past, t, REACH_FOR + OFF_FOR), lands: past, until: lost });
    spins.push({ from: t, to: t + n, dir: own > 0 ? -1 : 1 });
    feats.push({ kind: 'spin', label: featLabel('spin', false), by: carrier, from: t, to: t + n });
    return true;
  };
  /**
   * Losing his footing (the last resort, no label): `id`, at `here` going `v`, stumbles on
   * off balance for OFF_FOR ticks, slowing to STUMBLE_ON of his pace, and keeps his feet.
   */
  const stumble = (id: string, here: Point, t: number, v: Point): boolean => {
    if (stumbled.size >= STUMBLES_MAX || stumbled.has(id)) return false;
    const on = add(here, scale(v, ((1 + STUMBLE_ON) / 2) * (OFF_FOR / HZ)));
    if (!roomFor(id, here, on, t, t + OFF_FOR)) return false;
    play(id, [{ from: t, to: t + OFF_FOR, state: 'offBalance', since: t }]);
    scripted.set(id, { at: slide(here, on, t, OFF_FOR), lands: on, until: t + OFF_FOR });
    stumbled.add(id);
    return true;
  };
  /** Where each man joining the tackle takes hold, off the carrier as he goes down. */
  const joins = new Map<string, Point>();
  /** The first tackler's spot off the carrier as he goes down (`joinHit` keeps clear of it). */
  const firstAt = (): Point | null => {
    const by = end.kind === 'tackle' ? end.by[0] : undefined;
    return by ? drawn(by, endTick) : null;
  };
  /**
   * `id`, at `here` at tick `t`, joins the tackle: to JOIN_ON off the carrier on his own side
   * by the hit, taking hold JOIN_LEAD ticks before it, then down with him and up. False when
   * he cannot get there in time at his top speed, or the place is taken.
   */
  const joinHit = (id: string, here: Point, t: number): boolean => {
    if (end.kind !== 'tackle' || end.contact != null || joins.size >= JOIN_MAX) return false;
    const c = him(hitTick);
    const off = scale(unit(sub(here, c)), JOIN_ON);
    const spot = add(c, off);
    const first = firstAt();
    if (first && dist(first, spot) < JOIN_APART) return false;
    if ([...joins.values()].some((p) => dist(p, spot) < JOIN_APART)) return false;
    if (dist(here, spot) > (topOf(id) * (hitTick - t)) / HZ) return false;
    joins.set(id, spot);
    const take = hitTick - JOIN_LEAD;
    const build = alignOf(id).build;
    const flat = hitTick + kit.durationOf('tackled', build);
    play(id, [
      { from: take, to: hitTick, state: 'tackle', since: take },
      { from: hitTick, to: flat, state: 'tackled', since: hitTick },
    ]);
    const up = lieThenUp(id, flat);
    const n = Math.max(1, hitTick - t);
    const at = (u: number): Point => {
      if (u >= hitTick) return spot;
      const k = Math.min(1, Math.max(0, (u - t + 1) / n));
      return add(here, scale(sub(add(him(u), off), here), k));
    };
    scripted.set(id, { at, lands: spot, until: up });
    const face = faces.get(id) ?? new Map<number, string>();
    for (let u = t; u < hitTick; u++) face.set(u, carrier);
    faces.set(id, face);
    return true;
  };
  const meets = new Map<string, { t: number; m: { at: Point; tick: number } }>();
  /** The man who presses him out of bounds, once chosen, and where he takes him to. */
  let presser: string | null = null;
  const inside = (t: number): Point => {
    const p = him(t);
    return add(p, [0, -Math.sign(him(endTick)[1] || 1) * PRESS_OFF]);
  };
  /** A blocker and a man he has let go of: he never takes him again. */
  const parted = new Set<string>();
  const ringOf = new Map(ids.map((id, i) => [id, RING + (i % 5) * RING_STEP]));
  const firstFree = new Map<string, number>();

  for (let t = had + 1; t < ticks; t++) {
    const live = t < endTick;
    const want = new Map<string, Point>();
    const moving = new Set<string>();
    const c = him(t);
    // Still posed blocking, with nobody in reach as the open field has them: free now.
    for (const id of free)
      if (t >= sees.get(id)! && t < loose.get(id)! && BOUT.has(tracks.get(id)!.poses[t]!.state)) {
        const p = at(id, t - 1);
        if (ids.every((o) => mine(o) === mine(id) || dist(p, at(o, t - 1)) > GAP + CARRY_NEAR))
          loose.set(id, t);
      }
    const freeNow = free.filter((id) => !pinnedAt(id, t));
    for (const id of freeNow) {
      if (!firstFree.has(id)) {
        firstFree.set(id, t);
        // From where he was drawn, at the speed he was drawn.
        const v = scale(sub(at(id, t - 1), at(id, t - 2)), HZ);
        vel.set(id, len(v) > topOf(id) ? scale(unit(v), topOf(id)) : v);
      }
    }
    const isFree = new Set(freeNow);
    // Free before his drawn bout: he still goes to his own man, if nobody has him.
    for (const id of freeNow)
      if (firstFree.get(id) === t && !carried.has(id) && live) {
        const man = assigned.get(id);
        if (man && isFree.has(man) && !blockedBy.has(man) && ![...going.values()].includes(man))
          going.set(id, man);
      }
    // A receiver stalking a man on a run goes to him once he is free, if nobody has him.
    for (const [id, man] of memo.stalks ?? [])
      if (
        live &&
        isFree.has(id) &&
        isFree.has(man) &&
        !named.has(man) &&
        !going.has(id) &&
        !pairs.has(id) &&
        !blockedBy.has(man) &&
        !parted.has(`${id}|${man}`) &&
        ![...going.values()].includes(man)
      )
        going.set(id, man);
    // A bout on the line carries on, from where the two of them are.
    for (const [b, man] of carried)
      if (
        t === loose.get(man) &&
        live &&
        isFree.has(b) &&
        isFree.has(man) &&
        !blockedBy.has(man) &&
        !pairs.has(b)
      )
        engage(b, man, at(b, t - 1), at(man, t - 1), t, true);
    // A pair whose man or blocker is pinned again, or the play over, lets go.
    for (const [b, p] of pairs) {
      const away = dist(c, p.c) > AWAY && dist(c, p.c) > dist(him(t - 6), p.c);
      if (!isFree.has(b) || !isFree.has(p.man) || t >= endTick + 6 || t >= p.until || away) {
        pairs.delete(b);
        blockedBy.delete(p.man);
        parted.add(`${b}|${p.man}`);
      }
    }
    for (const [b, m] of going)
      if (!isFree.has(b) || !isFree.has(m) || blockedBy.has(m) || scripted.has(m) || !live)
        going.delete(b);
    for (const [id] of charging) if (!isFree.has(id) || blockedBy.has(id)) charging.delete(id);
    // Out of bounds: the nearest free defender who can get there in time presses him out.
    if (
      end.kind === 'outOfBounds' &&
      live &&
      presser === null &&
      endTick - PRESS_LEAD - t <= PRESS_WINDOW
    ) {
      const due = endTick - PRESS_LEAD;
      const spot = inside(due);
      const can = freeNow
        .filter(
          (d) =>
            teamOf(d) !== teamOf(carrier) &&
            t >= sees.get(d)! &&
            !scripted.has(d) &&
            !blockedBy.has(d) &&
            !charging.has(d) &&
            // (Not one who would run from him to get there.)
            dot(sub(spot, at(d, t - 1)), sub(c, at(d, t - 1))) >= 0,
        )
        .map((d) => ({
          d,
          spare: due - t - (dist(at(d, t - 1), spot) / (topOf(d) * PRESS_PACE)) * HZ,
        }))
        .filter((x) => x.spare >= 0)
        .sort((a, b) => a.spare - b.spare);
      // The man on him already, near the end; else the one with least to spare, once he must go.
      const on = freeNow
        .filter(
          (d) =>
            teamOf(d) !== teamOf(carrier) &&
            !scripted.has(d) &&
            !blockedBy.has(d) &&
            dist(at(d, t - 1), c) < 3,
        )
        .sort((a, b) => dist(at(a, t - 1), c) - dist(at(b, t - 1), c));
      if (on.length) {
        if (endTick - t <= PUSH_TICKS) presser = on[0]!;
      } else if (can[0] && can[0].spare <= PRESS_SLACK) presser = can[0].d;
    }
    if (presser !== null && (!isFree.has(presser) || blockedBy.has(presser))) presser = null;

    // ---- who goes to whom: the most dangerous first ----
    const defenders = freeNow.filter((id) => teamOf(id) !== teamOf(carrier) && !scripted.has(id));
    const blockers = freeNow.filter((id) => teamOf(id) === teamOf(carrier));
    const danger = new Map(
      defenders.map((d) => {
        const kept = meets.get(d);
        if (kept && t - kept.t < MEET_EVERY) return [d, kept.m] as const;
        const m = meet(at(d, t - 1), topOf(d) * PURSUE, t);
        meets.set(d, { t, m });
        return [d, m] as const;
      }),
    );
    if (live) {
      const taken = new Set([...going.values(), ...blockedBy.keys()]);
      const idle = blockers.filter((b) => !pairs.has(b) && !going.has(b));
      const order = defenders
        .filter((d) => !taken.has(d) && danger.get(d)!.tick < Infinity)
        .sort((a, b) => danger.get(a)!.tick - danger.get(b)!.tick);
      for (const d of order) {
        const dp = at(d, t - 1);
        const dv = scale(unit(sub(danger.get(d)!.at, dp)), topOf(d) * PURSUE);
        let best: { b: string; w: number } | null = null;
        for (const b of idle) {
          if (going.has(b) || parted.has(`${b}|${d}`)) continue;
          const bp = at(b, t - 1);
          const pace = topOf(b) * BLOCK_PACE;
          for (let w = t; w < Math.min(danger.get(d)!.tick - IN_TIME, t + 240); w += 3) {
            const there = add(dp, scale(dv, (w - t) / HZ));
            if (dist(bp, there) <= (pace * (w - t)) / HZ + GAP) {
              if (!best || w < best.w) best = { b, w };
              break;
            }
          }
        }
        if (best) going.set(best.b, d);
      }
    }

    /**
     * His way bent round anyone in front of him (within LOOK yards, nearer his line than
     * ROOM_THEM): to the side that man is not on, more the nearer he is.
     */
    const avoid = (id: string, here: Point, v: Point, tick: number): Point => {
      const speed = len(v);
      if (speed < 0.1) return v;
      const u = scale(v, 1 / speed);
      let side = 0;
      for (const o of ids) {
        if (o === id || o === carrier || o === going.get(id)) continue;
        const off = sub(at(o, tick - 1), here);
        const ahead = off[0] * u[0] + off[1] * u[1];
        if (ahead <= 0 || ahead > LOOK) continue;
        const across = off[0] * -u[1] + off[1] * u[0];
        if (Math.abs(across) >= ROOM_THEM) continue;
        side += (across >= 0 ? -1 : 1) * (1 - ahead / LOOK);
      }
      if (side === 0) return v;
      const bent = add(u, scale([-u[1], u[0]], Math.max(-1.5, Math.min(1.5, side * 1.5))));
      return scale(unit(bent), speed);
    };

    // ---- each free man's step ----
    for (const id of freeNow) {
      const here = at(id, t - 1);
      const top = topOf(id);
      const pair = pairs.get(id);
      if (pair || blockedBy.has(id)) continue; // a pair moves as one, below
      const script = scripted.get(id);
      if (script) {
        // In his failure: as it has him, then after the carrier again.
        want.set(id, script.at(t));
        vel.set(id, [0, 0]);
        moving.add(id);
        if (t + 1 >= script.until) scripted.delete(id);
        continue;
      }
      let aim: Point;
      let pace: number;
      let look: string | null = null;
      let trail: Point | null = null;
      if (!live) {
        // Over: round the ball, easing to a stop.
        const spot = him(endTick);
        const r = ringOf.get(id)!;
        // Still well inside his ring (in among the pile's men), he walks on out to it.
        const inside = dist(here, spot) < r - 0.5;
        aim = dist(here, spot) > r || inside ? add(spot, scale(unit(sub(here, spot)), r)) : here;
        const easing = Math.max(0, Math.min(top * JOG, 6 - ((t - endTick) / HZ) * 3));
        pace = inside ? Math.max(easing, WALK_OUT) : easing;
      } else if (id === presser) {
        // Near him and the sideline: he shoves him out, alongside him until he is.
        if (dist(here, c) < PUSH_NEAR && endTick - t <= PUSH_TICKS) {
          const off = scale(unit(sub(here, c)), PUSH_ON);
          play(id, [{ from: t, to: endTick, state: 'tackle', since: t }]);
          const pushed = (u: number): Point => add(him(Math.min(u, endTick)), off);
          scripted.set(id, { at: pushed, lands: pushed(endTick), until: endTick });
          const face = faces.get(id) ?? new Map<number, string>();
          for (let u = t; u < endTick; u++) face.set(u, carrier);
          faces.set(id, face);
          want.set(id, pushed(t));
          vel.set(id, [0, 0]);
          moving.add(id);
          continue;
        }
        // To the first place inside him he can get to in time; then with him there.
        let u = t + 6;
        while (u < endTick && (dist(here, inside(u)) / (top * PRESS_PACE)) * HZ > u - t) u++;
        aim = inside(Math.min(u, endTick));
        pace = top;
      } else if (teamOf(id) !== teamOf(carrier)) {
        const m = danger.get(id)!;
        aim = m.at;
        pace = top * PURSUE;
        // Unblocked and there before the tackle, with nothing yet to explain it: from in
        // front or the side, with time to spare, he goes in and misses (once a down); else he
        // takes the angle behind him and trails, at about his pace, KEEP_OFF back.
        const there =
          (m.tick < hitTick - IN_TIME && m.tick - t < SOON) || dist(here, c) < KEEP_OFF + 1;
        const way = unit(sub(him(t + 15), him(t - 15)));
        const off = sub(here, c);
        const behind = off[0] * way[0] + off[1] * way[1] < -0.5 * len(off);
        const across = off[0] * -way[1] + off[1] * way[0];
        const fromSide = Math.abs(off[0] * way[0] + off[1] * way[1]) < 0.5 * len(off);
        if (
          there &&
          !behind &&
          !trails.has(id) &&
          !pins.has(id) &&
          !charging.has(id) &&
          charging.size < CHARGING_MAX &&
          hitTick - t > MISS_SPARE &&
          strip.failures.length + failures.length + charging.size < FAILURES &&
          !failures.some((f) => f.by === id || t - f.from < MISS_APART)
        ) {
          // Which, seeded, of those the down still has room for (rules.ts R15: TIMES).
          const kinds = KINDS.filter(
            (k) =>
              (k !== 'badAngle' || fromSide) &&
              failures.filter((f) => f.kind === k).length +
                [...charging.values()].filter((g) => g.kind === k).length <
                (TIMES[k] ?? 1),
          );
          const kind = kinds[seedOf(`${call.id}|${id}|fails`) % Math.max(1, kinds.length)];
          if (kind) charging.set(id, { kind, from: t, side: Math.sign(across) || 1 });
        }
        const goingIn = charging.get(id);
        const mayMiss = (): boolean =>
          failures.filter((f) => f.kind === 'missedTackle').length < (TIMES.missedTackle ?? 1);
        if (goingIn) {
          const v = vel.get(id)!;
          if (t >= hitTick - DIVE_LEAD || t - goingIn.from > SOON) {
            charging.delete(id);
            trails.add(id); // too late, or he cannot get there: he trails instead
          } else if (goingIn.kind === 'missedTackle') {
            // Flat out at where he will be; he leaves his feet as he gets near.
            const reach = Math.max(DIVE_NEAR, (len(v) * DIVE_LEAD) / HZ);
            if (dist(here, c) <= reach && dive(id, here, t, c)) {
              want.set(id, scripted.get(id)!.at(t));
              vel.set(id, [0, 0]);
              moving.add(id);
              continue;
            }
            aim = him(t + DIVE_LEAD);
          } else if (goingIn.kind === 'armTackle') {
            // Nowhere to fall off him, or not at him in half the time: he dives from where he
            // is instead, if the down has room for a miss.
            const near = dist(here, c) <= ARM_NEAR;
            const slow = t - goingIn.from > SOON / 2 && dist(here, c) <= DIVE_NEAR;
            if (
              (near && armTackle(id, here, t, c)) ||
              ((near || slow) && mayMiss() && dive(id, here, t, c))
            ) {
              want.set(id, scripted.get(id)!.at(t));
              vel.set(id, [0, 0]);
              moving.add(id);
              continue;
            }
            aim = him(t + DIVE_LEAD);
          } else {
            // Straight at where he is, not where he will be: he gets there behind him.
            if (Math.sign(across) !== goingIn.side && len(v) > 1) {
              badAngle(id, here, t, v);
              want.set(id, scripted.get(id)!.at(t));
              moving.add(id);
              continue;
            }
            aim = sub(c, scale(way, ANGLE_BEHIND));
            pace = top;
          }
        }
        // Too late to fail, he joins the tackle.
        if (
          !charging.has(id) &&
          (trails.has(id) || there) &&
          hitTick - t <= MISS_SPARE &&
          !pins.has(id) &&
          joinHit(id, here, t)
        ) {
          trails.delete(id);
          want.set(id, scripted.get(id)!.at(t));
          vel.set(id, [0, 0]);
          moving.add(id);
          continue;
        }
        // The last resort: on him with nothing yet to explain it, something happens now: the
        // carrier jukes him, or his feet go out from under him (which first, seeded).
        if (!charging.has(id) && t < hitTick && dist(here, c) < LAST_NEAR) {
          const v = vel.get(id)!;
          const jukeFirst = seedOf(`${call.id}|${id}|last`) % 2 === 0;
          const done =
            (jukeFirst
              ? juke(id, here, t, c) || slip(id, here, t, v)
              : slip(id, here, t, v) || juke(id, here, t, c)) ||
            spin(id, here, t, c) ||
            stumble(id, here, t, v);
          if (done) {
            trails.delete(id);
            want.set(id, scripted.get(id)!.at(t));
            vel.set(id, [0, 0]);
            moving.add(id);
            continue;
          }
        }
        if (!charging.has(id) && (trails.has(id) || (there && t < hitTick))) {
          // Coming from behind him: he runs out of steam (no label: it is no one's fault).
          if (!trails.has(id) && behind) spent.add(id);
          trails.add(id);
          const side = seedOf(`${call.id}|${id}|side`) % 2 ? 1 : -1;
          const back = rotate(scale(way, -KEEP_OFF), side * TRAIL_ANGLE);
          aim = add(c, back);
          // With him, closing on the spot behind him as far off it as he is: never past it.
          // Inside KEEP_OFF (a weave cut back at him), he backs off him first.
          const inside = Math.max(0, KEEP_OFF - dist(here, c));
          const with_ = add(
            add(scale(sub(him(t + 1), c), HZ), scale(sub(aim, here), 2)),
            scale(unit(sub(here, c)), Math.min(BACK_OFF_MOST, inside * BACK_OFF)),
          );
          // (Never so slow that he cannot give him room: only once he is KEEP_OFF away.)
          const most =
            spent.has(id) && dist(here, c) >= KEEP_OFF
              ? Math.min(top * PURSUE, len(scale(sub(him(t + 1), c), HZ)) * STEAM)
              : top * PURSUE;
          trail = len(with_) > most ? scale(unit(with_), most) : with_;
          if (t >= hitTick) trails.delete(id);
        }
      } else {
        const man = going.get(id);
        if (man) {
          const mp = at(man, t - 1);
          aim = add(mp, scale(unit(sub(c, mp)), GAP));
          pace = top * BLOCK_PACE;
          look = man;
        } else {
          // Nobody to take: after the nearest man nobody has (free or not, but not in a
          // struggle), at a jog, never on the carrier; with nobody at all, on with the play.
          const left = ids
            .filter(
              (d) =>
                !mine(d) &&
                !blockedBy.has(d) &&
                !parted.has(`${id}|${d}`) &&
                ![...going.values()].includes(d) &&
                !scripted.has(d) &&
                (isFree.has(d) || !STRUGGLE.has(tracks.get(d)!.poses[t - 1]!.state)),
            )
            .sort((a, b) => dist(here, at(a, t - 1)) - dist(here, at(b, t - 1)))[0];
          const ahead = add(c, scale(unit(sub(him(t + 30), c)), WITH));
          aim = left ? add(at(left, t - 1), scale(unit(sub(c, at(left, t - 1))), GAP)) : ahead;
          pace = top * JOG;
          if (dist(aim, c) < 2.5) aim = add(c, scale(unit(sub(here, c)), 2.5));
        }
      }
      // Steer: toward the aim, his speed changing no faster than ACCEL.
      const d = dist(here, aim);
      const wantV = avoid(
        id,
        here,
        trail ??
          (d < 0.05 ? ([0, 0] as Point) : scale(unit(sub(aim, here)), Math.min(pace, d * HZ))),
        t,
      );
      const v0 = vel.get(id)!;
      const dv = sub(wantV, v0);
      const v = len(dv) > ACCEL / HZ ? add(v0, scale(unit(dv), ACCEL / HZ)) : wantV;
      vel.set(id, v);
      want.set(id, add(here, scale(v, 1 / HZ)));
      moving.add(id);
      if (look) faces.set(id, (faces.get(id) ?? new Map()).set(t, look));
      // Engaged: close enough to his man, on his way.
      const man = going.get(id);
      if (man && live && dist(want.get(id)!, at(man, t - 1)) <= GAP + ENGAGE)
        engage(id, man, want.get(id)!, at(man, t - 1), t);
    }
    // ---- the pairs ----
    for (const [b, p] of pairs) {
      const mp = sub(p.c, scale(p.axis, GAP / 2));
      // The man works round toward the carrier; the blocker turns with him.
      const toward = unit(sub(c, mp));
      const turn = Math.atan2(
        p.axis[0] * toward[1] - p.axis[1] * toward[0],
        p.axis[0] * toward[0] + p.axis[1] * toward[1],
      );
      const axis = unit(rotate(p.axis, Math.max(-PAIR_TURN, Math.min(PAIR_TURN, turn))));
      // The stronger drives: the blocker his man back from the carrier, or the man him on.
      // Never driven back into the carrier as he goes by.
      const into = p.drives < 0 && dist(c, p.c) < CLEAR;
      const c2 = into ? p.c : add(p.c, scale(axis, (-p.drives * DRIVE) / HZ));
      p.axis = axis;
      p.c = c2;
      want.set(b, add(c2, scale(axis, GAP / 2)));
      want.set(p.man, sub(c2, scale(axis, GAP / 2)));
      for (const id of [b, p.man]) {
        const v = scale(sub(want.get(id)!, at(id, t - 1)), HZ);
        vel.set(id, len(v) > DRIVE * 2 ? scale(unit(v), DRIVE * 2) : v);
        moving.add(id);
      }
      const [bs, ms] =
        p.drives > 0
          ? ['drive', 'anchor']
          : p.drives < 0
            ? ['anchor', 'drive']
            : ['block', 'block'];
      act(b, t, bs);
      act(p.man, t, ms);
      faces.set(b, (faces.get(b) ?? new Map()).set(t, p.man));
      faces.set(p.man, (faces.get(p.man) ?? new Map()).set(t, b));
    }

    // ---- room: the free part from everyone; a pair keeps its own gap ----
    const partner = (id: string): string | undefined => pairs.get(id)?.man ?? blockedBy.get(id);
    const spot = (id: string): Point => want.get(id) ?? at(id, t);
    const cv = sub(him(t + 1), c);
    const perp: Point = len(cv) < 1e-6 ? [0, 1] : unit([-cv[1], cv[0]]);
    /** A pair crowding someone moves as one: both men, and its contact point. */
    const shove = (a: string, by: Point): void => {
      const mate = partner(a)!;
      want.set(a, add(spot(a), by));
      want.set(mate, add(spot(mate), by));
      const p = pairs.get(a) ?? pairs.get(mate)!;
      p.c = add(p.c, by);
    };
    // Who could crowd whom this tick (the passes move nobody far): found once.
    const near = new Map<string, string[]>();
    for (const a of moving) {
      if (scripted.has(a)) continue; // down where he lands: others keep off him
      const pa = spot(a);
      const mate = partner(a);
      const list = ids.filter((o) => {
        if (o === a || o === mate) return false;
        if (o === carrier && charging.has(a)) return false; // going in: he gets to him
        const po = spot(o);
        return Math.abs(pa[0] - po[0]) < ROOM_THEM + 1 && Math.abs(pa[1] - po[1]) < ROOM_THEM + 1;
      });
      if (list.length) near.set(a, list);
    }
    for (let pass = 0, pushed = true; pass < PASSES && pushed; pass++) {
      pushed = false;
      for (const [a, list] of near) {
        const paired = pairs.has(a) || blockedBy.has(a);
        for (const o of list) {
          const [pa, po] = [spot(a), spot(o)];
          if (Math.abs(pa[0] - po[0]) >= ROOM_THEM || Math.abs(pa[1] - po[1]) >= ROOM_THEM)
            continue;
          const room = teamOf(o) === teamOf(a) ? ROOM : ROOM_THEM;
          const d = dist(pa, po);
          if (d >= room) continue;
          // From the carrier only across his way: nobody is pushed along in front of him.
          const off = sub(pa, po);
          const across =
            o === carrier ? scale(perp, off[0] * perp[0] + off[1] * perp[1] >= 0 ? 1 : -1) : null;
          const u = across ?? (d < 1e-6 ? ([0, 1] as Point) : unit(off));
          const share =
            moving.has(o) && !pairs.has(o) && !blockedBy.has(o) && !scripted.has(o) ? 0.5 : 1;
          if (paired) shove(a, scale(u, (room - d) * share));
          else want.set(a, add(pa, scale(u, (room - d) * share)));
          if (share < 1) want.set(o, sub(po, scale(u, (room - d) * share)));
          pushed = true;
        }
      }
    }
    for (const id of moving) {
      const here = at(id, t - 1);
      let to = want.get(id)!;
      if (dist(here, to) > TOP / HZ) to = add(here, scale(unit(sub(to, here)), TOP / HZ));
      pos.get(id)![t] = to;
    }
    // A man pinned again picks up where he is drawn: a pinned span begins where he got to.
    for (const id of free)
      if (!moving.has(id) && firstFree.has(id) && t > firstFree.get(id)!) {
        const was = at(id, t - 1);
        const goes = drawn(id, t);
        if (dist(was, goes) > TOP / HZ)
          pos.get(id)![t] = add(was, scale(unit(sub(goes, was)), TOP / HZ));
      }
  }

  // ---- drawn: a leg a tick, then simulate; kept as drawn where pinned ----
  const ballAt: At = (t) => {
    const b = strip.ball[Math.min(t, ticks - 1)];
    return b ? [b.x, b.y] : null;
  };
  const first = memo.tracks;
  const out = strip.tracks.map((track) => {
    const id = track.actor.id;
    // Going to a pile: till he came free, as the first time (drawn again, he is not).
    const was = first && pins.has(id) ? first.get(id)! : track;
    if (track.actor.kind !== 'player' || !firstFree.has(id)) return track;
    const path = pos.get(id)!;
    const t0 = firstFree.get(id)! - 1;
    const s = was.poses[t0]!;
    const faced = faces.get(id) ?? new Map<number, string>();
    const plan: OpenPlan = {
      actor: track.actor,
      start: path[t0]!,
      facing: s.facing,
      legs: [{ end: t0, to: path[t0]! }],
      acts: acts.get(id) ?? [],
      deps: new Set(),
      watch: ballAt,
    };
    for (let t = t0 + 1; t < ticks; t++) {
      const other = faced.get(t);
      plan.legs.push({
        end: t,
        to: path[t]!,
        face: other ? { toward: (u) => pos.get(other)![Math.min(u, ticks - 1)]! } : 'travel',
      });
    }
    const sim = kit.simulate(plan, ticks);
    const poses = track.poses.map((p, t) => {
      if (t <= t0) return was.poses[t]!;
      const exact = dist([p.x, p.y], path[t]!) < 1e-6;
      return pinnedAt(id, t) && exact ? p : sim[t]!;
    });
    return { ...track, poses } as typeof track;
  });
  if (!memo.tracks) {
    memo.loose = new Map(loose);
    memo.pos = pos;
    memo.tracks = new Map(out.map((t) => [t.actor.id, t]));
  }
  // The carrier twists out of each arm tackle, and cuts away on a juke: his pose only, his
  // way is as drawn.
  const build = alignOf(carrier).build;
  const shedding = (track: Track): Track => {
    const poses = track.poses.map((p, t) => {
      if (!RUNNING.has(p.state)) return p;
      const s = sheds.find((x) => t >= x.from && t < x.to);
      if (s) return { ...p, state: 'shed' as const, frame: Math.floor((t - s.from) / 6) % 4 };
      const sp = spins.find((x) => t >= x.from && t < x.to);
      if (sp)
        return { ...p, facing: turnBy(p.facing, sp.dir * Math.floor((t - sp.from) / SPIN_STEP)) };
      const k = cuts.find((x) => t >= x.from && t < x.to);
      if (k)
        return {
          ...p,
          state: 'cut' as const,
          frame: kit.frameOf('cut', build, t - k.from),
          hand: k.hand,
        };
      return p;
    });
    return { ...track, poses } as Track;
  };
  const tracksOut =
    sheds.length || cuts.length || spins.length
      ? out.map((t) => (t.actor.id === carrier ? shedding(t) : t))
      : out;
  return {
    ...strip,
    tracks: tracksOut,
    feats: [...strip.feats, ...feats],
    failures: [...strip.failures, ...failures],
  };
};
