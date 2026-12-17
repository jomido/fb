/**
 * THE OPEN FIELD: everyone after the ball changes hands on a run or a catch, drawn again
 * together, tick by tick. The down is first drawn whole (choreo.ts); from the tick the
 * runner has it, each man who is not pinned is worked out here, all 22 at once, and drawn by
 * choreo's `simulate` from legs a tick long. Pure and deterministic.
 *
 * Pinned (kept as first drawn): the man with the ball, the passer, the record's tacklers,
 * anyone a feat names, anyone in a struggle on the line or on the ground, and the men a
 * hold-up draws in (`pins`, from the tick they go). Everyone else, a few ticks after he sees
 * who has it, does the first of these that applies:
 *   1. holds his block: an engaged pair moves as one, the stronger build driving, each
 *      facing the other, till the carrier is past them or down;
 *   2. a defender runs to the point on the carrier's way where he can meet him, at his own
 *      pace; one who would get to him first and has nobody on him keeps off (KEEP_OFF);
 *   3. a teammate takes the most dangerous defender he can reach before that man reaches
 *      the carrier, and meets him on his side of the carrier; with nobody to take, he goes
 *      after the nearest defender nobody has, at a jog;
 *   4. once the play is over, he eases to a stop round the ball.
 * Teammates and opponents keep apart, but for a blocker and his man. Speeds change no
 * faster than ACCEL.
 */

import type { Facing } from '../players/body';
import type { BuildName } from '../players/poses';
import type { Beat, PlayCall, Point } from './call';
import { seedOf } from './line';
import { type ActionStrip, HZ, type OfficialActor, type PlayerActor, type Pose } from './strip';

/** What the open field borrows from choreo.ts (passed in: choreo draws it). */
export type OpenKit = {
  readonly set: number;
  readonly simulate: (plan: OpenPlan, ticks: number) => Pose<string>[];
  readonly speedOf: (pos: string) => number;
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
/** A defender who is not the tackler keeps this far from the carrier, yards, unblocked. */
const KEEP_OFF = 3.2;
/** ...trailing him at this angle off straight behind, radians, if he would get there this soon. */
const TRAIL_ANGLE = 0.6;
const SOON = 45;
/** Between a blocker and his man, yards (choreo.ts GAP); they engage this much further out. */
const GAP = 1.4;
const ENGAGE = 0.35;
/** An engaged pair turns toward the carrier this fast at most, radians a tick. */
const PAIR_TURN = 0.04;
/** The stronger side of a pair drives the other this fast, yd/s. */
const DRIVE = 0.8;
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
/** After the play, round the ball at least this far, yards, a step further for every fifth. */
const RING = 4;
const RING_STEP = 1.5;
/** The fastest anyone moves, yd/s. */
const TOP = 10;
const STRENGTH: Readonly<Record<BuildName, number>> = { heavy: 1, normal: 0.75, light: 0.5 };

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
 * The down's runner and when he has it, if the open field draws it: a run or a catch ended
 * by a tackle, out of bounds or a touchdown, the ball never loose, pitched or picked off.
 */
export const opening = (
  call: PlayCall,
  strip: ActionStrip,
  set: number,
): { carrier: string; from: number; end: EndBeat } | null => {
  const kinds = new Set(call.beats.map((b) => b.kind));
  if (call.chain?.length) return null;
  for (const k of ['fumble', 'interception', 'lateral', 'scramble', 'punt', 'kickoff', 'muff'])
    if (kinds.has(k as Beat['kind'])) return null;
  if (!kinds.has('handoff') && !kinds.has('catch')) return null;
  const end = call.beats.find(
    (b): b is EndBeat => b.kind === 'tackle' || b.kind === 'outOfBounds' || b.kind === 'touchdown',
  );
  if (!end) return null;
  const endTick = set + Math.round(end.t * HZ);
  const carrier = strip.ball[endTick - 1]?.holder;
  if (!carrier || call.assignments[carrier]?.kind === 'qb') return null;
  let from = endTick - 1;
  while (from > 0 && strip.ball[from - 1]?.holder === carrier) from--;
  return { carrier, from, end };
};

/**
 * The down `strip` (drawn whole) drawn again from the runner having it, everyone not pinned
 * worked out together. `pins`: men kept as drawn from a tick on (those going to a pile).
 */
export const openField = (
  call: PlayCall,
  strip: ActionStrip,
  kit: OpenKit,
  pins: ReadonlyMap<string, number> = new Map(),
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
  /** Free from this tick: once he sees it and is out of what he was doing as drawn. */
  const loose = new Map(
    ids.map((id) => {
      const poses = tracks.get(id)!.poses;
      let t = sees.get(id)!;
      while (t < ticks && PINNED.has(poses[t]!.state)) t++;
      return [id, t];
    }),
  );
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
  const pos = new Map<string, Point[]>();
  const vel = new Map<string, Point>();
  for (const id of ids) {
    pos.set(
      id,
      Array.from({ length: ticks }, (_, t) => drawn(id, t)),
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
  const acts = new Map<string, { from: number; to: number; state: string }[]>();
  const faces = new Map<string, Map<number, string>>();
  const act = (id: string, t: number, state: string): void => {
    const list = acts.get(id) ?? [];
    const last = list.at(-1);
    if (last && last.state === state && last.to === t) last.to = t + 1;
    else list.push({ from: t, to: t + 1, state });
    acts.set(id, list);
  };
  /** Defenders trailing the carrier: there first, with nothing to stop them yet. */
  const trails = new Set<string>();
  const meets = new Map<string, { t: number; m: { at: Point; tick: number } }>();
  /** A blocker and a man he has let go of: he never takes him again. */
  const parted = new Set<string>();
  const ringOf = new Map(ids.map((id, i) => [id, RING + (i % 5) * RING_STEP]));
  const firstFree = new Map<string, number>();

  for (let t = had + 1; t < ticks; t++) {
    const live = t < endTick;
    const want = new Map<string, Point>();
    const moving = new Set<string>();
    const c = him(t);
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
      if (!isFree.has(b) || !isFree.has(m) || blockedBy.has(m) || !live) going.delete(b);

    // ---- who goes to whom: the most dangerous first ----
    const defenders = freeNow.filter((id) => teamOf(id) !== teamOf(carrier));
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
      let aim: Point;
      let pace: number;
      let look: string | null = null;
      let trail: Point | null = null;
      if (!live) {
        // Over: round the ball, easing to a stop.
        const spot = him(endTick);
        const r = ringOf.get(id)!;
        aim = dist(here, spot) > r ? add(spot, scale(unit(sub(here, spot)), r)) : here;
        pace = Math.max(0, Math.min(top * JOG, 6 - ((t - endTick) / HZ) * 3));
      } else if (teamOf(id) !== teamOf(carrier)) {
        const m = danger.get(id)!;
        aim = m.at;
        pace = top * PURSUE;
        // Unblocked and there before the tackle, with nothing yet to explain it: he takes the
        // angle behind him and trails, at about his pace, KEEP_OFF back.
        const there =
          (m.tick < hitTick - IN_TIME && m.tick - t < SOON) || dist(here, c) < KEEP_OFF + 1;
        if (trails.has(id) || (there && t < hitTick)) {
          trails.add(id);
          const way = unit(sub(him(t + 15), him(t - 15)));
          const side = seedOf(`${call.id}|${id}|side`) % 2 ? 1 : -1;
          const back = rotate(scale(way, -KEEP_OFF), side * TRAIL_ANGLE);
          aim = add(c, back);
          // With him, closing on the spot behind him as far off it as he is: never past it.
          const with_ = add(scale(sub(him(t + 1), c), HZ), scale(sub(aim, here), 2));
          trail = len(with_) > top * PURSUE ? scale(unit(with_), top * PURSUE) : with_;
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
          // Nobody to take: after the nearest man nobody has, at a jog, never on the carrier.
          const left = defenders
            .filter(
              (d) =>
                !blockedBy.has(d) && !parted.has(`${id}|${d}`) && ![...going.values()].includes(d),
            )
            .sort((a, b) => dist(here, at(a, t - 1)) - dist(here, at(b, t - 1)))[0];
          aim = left ? add(at(left, t - 1), scale(unit(sub(c, at(left, t - 1))), GAP)) : here;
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
      if (man && live && dist(want.get(id)!, at(man, t - 1)) <= GAP + ENGAGE) {
        const mp = at(man, t - 1);
        const axis = unit(sub(want.get(id)!, mp));
        const sb = STRENGTH[alignOf(id).build];
        const sm = STRENGTH[alignOf(man).build];
        const roll = (seedOf(`${call.id}|${id}|${man}`) % 1000) / 1000;
        const lean = (roll - 0.5) * 0.4;
        pairs.set(id, {
          man,
          c: scale(add(want.get(id)!, mp), 0.5),
          axis,
          from: t,
          until: t + Math.round((HOLD[0] + (HOLD[1] - HOLD[0]) * roll) * HZ),
          drives: Math.sign(sb - sm + lean),
        });
        blockedBy.set(man, id);
        going.delete(id);
      }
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
      const c2 = add(p.c, scale(axis, (-p.drives * DRIVE) / HZ));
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
    for (let pass = 0; pass < 2; pass++)
      for (const a of moving) {
        const paired = pairs.has(a) || blockedBy.has(a);
        const mate = partner(a);
        for (const o of ids) {
          if (o === a || mate === o) continue;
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
          const share = moving.has(o) && !pairs.has(o) && !blockedBy.has(o) ? 0.5 : 1;
          if (paired) shove(a, scale(u, (room - d) * share));
          else want.set(a, add(pa, scale(u, (room - d) * share)));
          if (share < 1) want.set(o, sub(po, scale(u, (room - d) * share)));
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
  const out = strip.tracks.map((track) => {
    const id = track.actor.id;
    if (track.actor.kind !== 'player' || !firstFree.has(id)) return track;
    const path = pos.get(id)!;
    const t0 = firstFree.get(id)! - 1;
    const s = track.poses[t0]!;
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
      if (t <= t0) return p;
      const exact = dist([p.x, p.y], path[t]!) < 1e-6;
      return pinnedAt(id, t) && exact ? p : sim[t]!;
    });
    return { ...track, poses } as typeof track;
  });
  return { ...strip, tracks: out };
};
