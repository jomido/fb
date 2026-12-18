/**
 * THE CHAIN: a down that goes on after its end (call.ts `chain`). The ball comes loose on
 * the hit, or the carrier pitches it, and whoever has it next runs on, maybe to more of the
 * same. The down up to its end is drawn as any other (choreo.ts); from the end on everyone
 * is drawn again here, from where he was then. The beats pin who is where and when: the man
 * with it, the man a pitch goes to, the man who falls on a loose ball, the man who makes a
 * hit. The rest chase the ball, or run with it, each at his own distance round it. A carrier
 * hit by nobody stumbles: a failure that decides the down, called out. Pure.
 *
 * Positions are worked out tick by tick for everyone at once (so teammates keep apart),
 * then drawn by choreo's `simulate` (states, frames, facings) from legs a tick long.
 */

import { type FlightKind, flightAt, flightTicks } from '../players/ball';
import { facingOf } from '../players/motion';
import { BUILDS, type BuildName, STATES, type StateName } from '../players/poses';
import type { Beat, PlayCall, Point } from './call';
import {
  type ActionStrip,
  type BallPose,
  FAILURE_LABEL,
  type FailureSpan,
  type FeatSpan,
  HZ,
  type OfficialActor,
  type PlayerActor,
  type Pose,
  type StripEvent,
  type Track,
} from './strip';

/** What the chain borrows from choreo.ts (passed in: choreo draws the chain). */
export type ChainKit = {
  readonly set: number;
  readonly after: number;
  readonly simulate: (plan: ChainPlan, ticks: number) => Pose<string>[];
  readonly durationOf: (state: StateName, build: BuildName) => number;
  readonly ballMoment: (state: StateName, build: BuildName, appears: boolean) => number;
  readonly speedOf: (pos: string) => number;
};

type Act = {
  readonly from: number;
  readonly to: number;
  readonly state: string;
  readonly since?: number;
};

/** A choreo.ts Plan, as the chain makes one: a leg a tick, the acts, the ball to watch. */
export type ChainPlan = {
  readonly actor: PlayerActor | OfficialActor;
  readonly start: Point;
  readonly facing: Pose['facing'];
  readonly legs: { end: number; to?: Point; ball?: boolean }[];
  readonly acts: Act[];
  readonly deps: Set<string>;
  watch?: (t: number) => Point | null;
};

/** Ticks from the chain's last beat to the whistle (complete.py `length`). */
export const CHAIN_AFTER: Readonly<Record<string, number>> = {
  fumble: 12,
  tackle: 12,
  outOfBounds: 6,
  touchdown: 6,
};
/** Ticks a man lies after he goes down, before he gets up. */
const LIE = 30;
/** He falls on a loose ball from this many ticks out (choreo.ts FUMBLE_DIVE). */
const DIVE = 16;
/** ...covering this much ground in it, yards. */
const REACH = 1.2;
/** A man heads for his next spot once it needs this share of his top speed. */
const APPROACH = 0.7;
/** Off the ball, he runs at this share of his top speed at most... */
const FREE_PACE = 0.8;
/** ...and changes his speed by no more than this a tick, yd/s. */
const EASE = 0.5;
/** The other side keeps this far from the man with it at least (contract.test: not glued). */
const CHASE_NEAR = 3.2;
/** Teammates keep this far apart (contract.test: not crowding). */
const ROOM = 0.9;
/** Off the ball each works round it, his spot this far ahead of him round it (radians)... */
const TURN = 0.3;
/** ...at this pace at least, yd/s: never standing. */
const WORK = 1.0;
/** The fastest anyone moves, yd/s (contract.test: under 10.5). */
const TOP = 10;

type Hold = { from: number } & (
  | { kind: 'held'; id: string }
  | { kind: 'air'; flight: FlightKind; a: Point; b: Point }
  | { kind: 'ground'; at: Point }
);

/** A stretch he must cover: from `a` at `from` to `b` at `to`, straight. */
type Run = { from: number; to: number; a: Point; b: Point; ball: boolean };

const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1]];
const scale = (a: Point, k: number): Point => [a[0] * k, a[1] * k];
const dist = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lerp = (a: Point, b: Point, s: number): Point => [
  a[0] + (b[0] - a[0]) * s,
  a[1] + (b[1] - a[1]) * s,
];
const unit = (v: Point): Point => {
  const d = Math.hypot(v[0], v[1]);
  return d < 1e-9 ? [1, 0] : [v[0] / d, v[1] / d];
};

/** States in which a man stays where he is (on the ground, or in a hit). */
const STILL: ReadonlySet<string> = new Set([
  'tackled',
  'slip',
  'down',
  'getUp',
  'tackle',
  'diveTackle',
]);

/** The beat a chain goes on from: the down's last tackle or sack. */
export const chainFrom = (call: PlayCall): Extract<Beat, { kind: 'tackle' | 'sack' }> | undefined =>
  call.beats.findLast(
    (b): b is Extract<Beat, { kind: 'tackle' | 'sack' }> =>
      b.kind === 'tackle' || b.kind === 'sack',
  );

/** The down `strip` (drawn to its end) drawn on through `call.chain`. */
export const chainOn = (call: PlayCall, strip: ActionStrip, kit: ChainKit): ActionStrip => {
  const chain = call.chain ?? [];
  const hit = chainFrom(call);
  if (!hit || chain.length === 0) return strip;
  const tickOf = (s: number): number => kit.set + Math.round(s * HZ);
  const players = [...call.offense.players, ...call.defense.players];
  const alignOf = (id: string) => players.find((p) => p.slot === id)!;
  const topOf = (id: string): number => {
    const a = alignOf(id);
    return Math.min(TOP, a.speed ?? kit.speedOf(a.pos));
  };
  const teamOf = (id: string): 'offense' | 'defense' =>
    call.offense.players.some((p) => p.slot === id) ? 'offense' : 'defense';
  const contact = (b: BuildName): number => STATES.tackle.frames(BUILDS[b])[0]!.ticks;
  const t0 = tickOf(hit.t);
  const first = strip.ball[t0]?.holder ?? (hit.kind === 'sack' ? 'QB' : null);
  if (!first) throw new Error(`${call.id}: nobody has the ball at the chain's start`);

  // ---- the whistle ----
  const last = chain.at(-1)!;
  const lastTick = tickOf((last as { t: number }).t);
  const whistle = lastTick + (CHAIN_AFTER[last.kind] ?? 12);
  const ticks = whistle + kit.after;

  // ---- the schedule: who must be where, when, and doing what ----
  const runs = new Map<string, Run[]>();
  const acts = new Map<string, Act[]>();
  const holds: Hold[] = [];
  const events: StripEvent[] = [];
  const feats: FeatSpan[] = [];
  const failures: FailureSpan[] = [];
  const say = (tick: number, kind: string, text: string): void => {
    events.push({ tick, kind, text });
  };
  const runOf = (id: string, r: Run): void => {
    runs.set(id, [...(runs.get(id) ?? []), r]);
  };
  const act = (id: string, a: Act): void => {
    acts.set(id, [...(acts.get(id) ?? []), a]);
  };
  /** He goes down at `at` (tick) and lies, then gets up. */
  const fall = (id: string, at: number, state: 'tackled' | 'diveTackle' | 'tackle', since = at) => {
    const b = alignOf(id).build;
    const down = since + kit.durationOf(state as StateName, b);
    const up = Math.max(down + LIE, state === 'diveTackle' ? whistle + 40 : 0);
    act(id, { from: at, to: down, state, since });
    act(id, { from: down, to: up, state: 'down' });
    act(id, { from: up, to: up + kit.durationOf('getUp', b), state: 'getUp' });
  };
  /** A hit at `tick` on the man with it, by `by` (nobody: he stumbles). */
  const hitOn = (holder: string, by: readonly string[], tick: number, at: Point, from: Point) => {
    fall(holder, tick, 'tackled');
    if (by.length === 0) {
      const b = alignOf(holder).build;
      // It decides the down: called out.
      failures.push({
        kind: 'stumble',
        label: FAILURE_LABEL.stumble,
        by: holder,
        from: tick,
        to: tick + kit.durationOf('tackled', b),
        called: true,
      });
    }
    const ahead = unit(sub(at, from));
    by.forEach((id, i) => {
      const c = contact(alignOf(id).build);
      const side: Point =
        i === 0 ? ahead : [-ahead[1] * (i % 2 ? 1 : -1), ahead[0] * (i % 2 ? 1 : -1)];
      const spot = add(at, scale(side, i === 0 ? 0.7 : 1.0));
      if (tick - c > t0) runOf(id, { from: tick - c, to: tick - c, a: spot, b: spot, ball: false });
      fall(id, Math.max(t0, tick - c), 'tackle', tick - c);
    });
  };

  let holder = first;
  let at: Point = hit.at;
  let since = t0;
  let pending: { tick: number; by: readonly string[]; at: Point } | null =
    chain[0]!.kind === 'lateral'
      ? null
      : { tick: t0, by: hit.kind === 'sack' ? [hit.by] : hit.by, at };
  if (pending) {
    // The down's hit: drawn as the down drew it to here, then on the ground.
    fall(holder, t0, 'tackled');
    pending.by.forEach((id) => {
      const c = contact(alignOf(id).build);
      fall(id, t0, 'tackle', t0 - c);
    });
  }
  holds.push({ from: t0, kind: 'held', id: holder });
  let over = false;
  chain.forEach((b, i) => {
    if (over) throw new Error(`${call.id}: the chain goes on after the play is over`);
    const next = chain[i + 1];
    if (b.kind === 'fumble') {
      if (!pending) throw new Error(`${call.id}: a chain's fumble needs a hit before it`);
      const from = pending.at;
      const air = flightTicks('loose', from, b.lands, 1);
      holds.push({ from: pending.tick + 1, kind: 'air', flight: 'loose', a: from, b: b.lands });
      holds.push({ from: pending.tick + 1 + air, kind: 'ground', at: b.lands });
      say(pending.tick, 'fumble', 'fumble');
      const r = tickOf(b.t);
      if (!b.by) {
        say(r, 'outOfBounds', 'fumbled out of bounds');
        over = true;
        return;
      }
      holds.push({ from: r, kind: 'held', id: b.by });
      if (next) {
        // Scooped up on the run.
        runOf(b.by, { from: r, to: r, a: b.lands, b: b.lands, ball: true });
        say(r, 'recovered', `scooped up by ${b.by}`);
      } else {
        // Fallen on: a dive from a step off.
        const off = sub(b.lands, scale(unit(sub(b.lands, from)), -REACH));
        runOf(b.by, { from: r - DIVE, to: r, a: off, b: b.lands, ball: false });
        fall(b.by, r - DIVE, 'diveTackle');
        say(r, 'recovered', `recovered by ${b.by}`);
        over = true;
      }
      [holder, at, since, pending] = [b.by, b.lands, r, null];
      return;
    }
    if (pending) throw new Error(`${call.id}: a hit in a chain ends it, or the ball comes out`);
    if (b.kind === 'lateral') {
      const l = tickOf(b.t);
      if (b.by !== holder) throw new Error(`${call.id}: ${b.by} pitches a ball ${holder} has`);
      runOf(holder, { from: since, to: l, a: at, b: b.at, ball: true });
      const build = alignOf(holder).build;
      const m = kit.ballMoment('handoff', build, false);
      act(holder, {
        from: Math.max(t0, l - m),
        to: l - m + kit.durationOf('handoff', build),
        state: 'handoff',
        since: l - m,
      });
      const c = l + flightTicks('pitch', b.at, b.lands, 1);
      holds.push({ from: l, kind: 'air', flight: 'pitch', a: b.at, b: b.lands });
      holds.push({ from: c, kind: 'held', id: b.to });
      const tb = alignOf(b.to).build;
      const reach = c - kit.ballMoment('catch', tb, true);
      runOf(b.to, { from: c, to: c, a: b.lands, b: b.lands, ball: true });
      act(b.to, {
        from: reach,
        to: reach + kit.durationOf('catch', tb),
        state: 'catch',
        since: reach,
      });
      say(l, 'lateral', `lateral to ${b.to}`);
      [holder, at, since] = [b.to, b.lands, c];
      return;
    }
    if (b.kind === 'tackle' || b.kind === 'outOfBounds' || b.kind === 'touchdown') {
      const k = tickOf(b.t);
      const via = b.via ?? [];
      const path = [at, ...via, b.at];
      const lengths = path.slice(1).map((p, j) => dist(path[j]!, p));
      const total = lengths.reduce((s, x) => s + x, 0) || 1;
      let done = 0;
      path.slice(1).forEach((p, j) => {
        const a0 = since + Math.round(((k - since) * done) / total);
        done += lengths[j]!;
        const a1 = since + Math.round(((k - since) * done) / total);
        runOf(holder, { from: a0, to: a1, a: path[j]!, b: p, ball: true });
      });
      const came = path.at(-2)!;
      if (b.kind === 'tackle') {
        hitOn(holder, b.by, k, b.at, came);
        pending = { tick: k, by: b.by, at: b.at };
        say(k, 'tackle', b.by.length ? `tackled by ${b.by.join(' and ')}` : `${holder} stumbles`);
        if (next?.kind !== 'fumble') over = true;
      } else {
        const on = add(b.at, scale(unit(sub(b.at, came)), 3));
        runOf(holder, { from: k, to: k + 30, a: b.at, b: on, ball: true });
        if (b.kind === 'touchdown') act(holder, { from: k + 30, to: ticks, state: 'celebrate' });
        say(k, b.kind, b.kind === 'touchdown' ? 'touchdown' : 'out of bounds');
        over = true;
      }
      [at, since] = [b.at, k];
      return;
    }
    throw new Error(`${call.id}: a chain has no ${b.kind}`);
  });
  say(whistle, 'whistle', 'whistle');

  // ---- the ball, where its holder will be (filled in once he is drawn) ----
  const holdAt = (t: number): Hold => holds.findLast((h) => h.from <= t) ?? holds[0]!;

  // ---- everyone's spot, tick by tick ----
  const ids = players.map((p) => p.slot);
  const pos = new Map<string, Point[]>();
  const vel = new Map<string, number>();
  const start = (id: string): Point => {
    const p = strip.tracks.find((t) => t.actor.id === id)!.poses[t0]!;
    return [p.x, p.y];
  };
  for (const id of ids) {
    pos.set(id, [start(id)]);
    vel.set(id, 0);
  }
  const posAt = (id: string, t: number): Point => {
    const p = pos.get(id)!;
    return p[Math.max(0, Math.min(p.length - 1, t - t0))]!;
  };
  const stillAt = (id: string, t: number): boolean =>
    (acts.get(id) ?? []).some((a) => a.from <= t && t < a.to && STILL.has(a.state));
  const ballAt = (t: number): Point => {
    const h = holdAt(t);
    if (h.kind === 'held') return posAt(h.id, Math.min(t, t0 + pos.get(h.id)!.length - 1));
    if (h.kind === 'air') {
      const f = flightAt(h.flight, h.a, h.b, 1, t - h.from);
      return [f.x, f.y];
    }
    return h.at;
  };
  /** Each man's own distance round the ball, and the way he works round it. */
  const ring = new Map(
    ids.map((id, i) => [id, { r: 3.4 + (i % 4) * 1.3 + (i % 3) * 0.4, w: i % 2 ? TURN : -TURN }]),
  );
  for (let t = t0 + 1; t < ticks; t++) {
    const want = new Map<string, Point>();
    const free = new Set<string>();
    const ball = ballAt(t - 1);
    const h = holdAt(t);
    const carrier = h.kind === 'held' ? h.id : null;
    for (const id of ids) {
      const here = posAt(id, t - 1);
      const mine = runs.get(id) ?? [];
      const on = mine.find((r) => r.from <= t && t <= r.to);
      if (on) {
        // On his way, never quicker than his feet (late, he catches up).
        let to = lerp(on.a, on.b, (t - on.from) / Math.max(1, on.to - on.from));
        if (dist(here, to) > TOP / HZ) to = add(here, scale(unit(sub(to, here)), TOP / HZ));
        want.set(id, to);
        vel.set(id, dist(here, to) * HZ);
        continue;
      }
      if (stillAt(id, t)) {
        want.set(id, here);
        vel.set(id, 0);
        continue;
      }
      const next = mine.find((r) => r.from > t);
      if (next && t < whistle) {
        const left = (next.from - t) / HZ;
        const need = dist(here, next.a) / Math.max(1 / HZ, left);
        if (need >= APPROACH * topOf(id) || left * HZ <= 1) {
          const step = Math.min(dist(here, next.a), Math.min(need, TOP) / HZ);
          want.set(id, add(here, scale(unit(sub(next.a, here)), step)));
          vel.set(id, step * HZ);
          continue;
        }
      }
      // Off the ball: round it at his own distance, from his side, working round.
      let v = vel.get(id)!;
      let to = here;
      if (t < whistle) {
        const { r, w } = ring.get(id)!;
        const near = carrier && teamOf(carrier) !== teamOf(id) ? Math.max(r, CHASE_NEAR) : r;
        const from = unit(sub(here, ball));
        const a = Math.atan2(from[1], from[0]) + w;
        const spot = add(ball, [near * Math.cos(a), near * Math.sin(a)]);
        const d = dist(here, spot);
        const top = topOf(id) * FREE_PACE;
        v = Math.min(top, v + EASE, Math.max(WORK, d * 1.5));
        to = add(here, scale(unit(sub(spot, here)), Math.min(d, v / HZ)));
        // Never through the man with it.
        if (carrier && carrier !== id && dist(to, posAt(carrier, t - 1)) < 1.2) to = here;
      } else {
        v = Math.max(0, v - EASE * 2);
        to = add(here, scale(unit(sub(here, posAt(id, Math.max(t0, t - 2)))), v / HZ));
      }
      vel.set(id, v);
      want.set(id, to);
      free.add(id);
    }
    // Teammates part: those off the ball first, then anyone on his feet without it (a man
    // going to make a hit beside one lying there).
    const moves = (id: string): number =>
      free.has(id) ? 2 : id !== carrier && !stillAt(id, t) ? 1 : 0;
    for (let pass = 0; pass < 2; pass++)
      for (const a of ids)
        for (const b of ids) {
          if (a >= b || teamOf(a) !== teamOf(b)) continue;
          const [ma, mb] = [moves(a), moves(b)];
          if (ma === 0 && mb === 0) continue;
          const [pa, pb] = [want.get(a)!, want.get(b)!];
          const d = dist(pa, pb);
          if (d >= ROOM) continue;
          const u = d < 1e-6 ? ([0, 1] as Point) : unit(sub(pb, pa));
          const gap = ROOM - d;
          if (ma === mb) {
            want.set(a, sub(pa, scale(u, gap / 2)));
            want.set(b, add(pb, scale(u, gap / 2)));
          } else if (ma > mb) want.set(a, sub(pa, scale(u, gap)));
          else want.set(b, add(pb, scale(u, gap)));
        }
    for (const id of ids) {
      const here = posAt(id, t - 1);
      let to = want.get(id)!;
      // A part never makes him quicker than his feet.
      if (moves(id) > 0 && dist(here, to) > TOP / HZ)
        to = add(here, scale(unit(sub(to, here)), TOP / HZ));
      pos.get(id)!.push(to);
    }
  }

  // ---- drawn: a leg a tick, then simulate ----
  const watch = (t: number): Point | null => ballAt(Math.max(t0, t));
  const drawn = new Map<string, Pose<string>[]>();
  for (const p of players) {
    const id = p.slot;
    const track = strip.tracks.find((tr) => tr.actor.id === id)!;
    const s = track.poses[t0]!;
    const path = pos.get(id)!;
    const plan: ChainPlan = {
      actor: track.actor,
      start: path[0]!,
      facing: s.facing,
      legs: [{ end: t0, to: path[0]! }],
      acts: [
        // Held from the down: his state at the chain's start runs on as it was.
        ...(acts.get(id) ?? []),
      ],
      deps: new Set(),
      watch,
    };
    for (let t = t0 + 1; t < ticks; t++) {
      const h = holdAt(t);
      plan.legs.push({ end: t, to: path[t - t0]!, ball: h.kind === 'held' && h.id === id });
    }
    const sim = kit.simulate(plan, ticks);
    // His facing and state at the start are the down's.
    drawn.set(id, [...track.poses.slice(0, t0), ...sim.slice(t0)] as Pose<string>[]);
  }

  // ---- the officials: after the ball, at a distance ----
  const officials = strip.tracks.filter((tr) => tr.actor.kind === 'official');
  for (const tr of officials) {
    const s = tr.poses[t0]!;
    const off = sub([s.x, s.y], ballAt(t0));
    const r = Math.max(6, Math.hypot(off[0], off[1]));
    const path: Point[] = [[s.x, s.y]];
    for (let t = t0 + 1; t < ticks; t++) {
      const here = path.at(-1)!;
      const spot = t < whistle ? add(ballAt(t), scale(unit(sub(here, ballAt(t))), r)) : here;
      const d = dist(here, spot);
      path.push(add(here, scale(unit(sub(spot, here)), Math.min(d, 6 / HZ))));
    }
    const td = last.kind === 'touchdown' && tr.actor.id === 'R';
    const plan: ChainPlan = {
      actor: tr.actor,
      start: path[0]!,
      facing: s.facing,
      legs: [{ end: t0, to: path[0]! }, ...path.slice(1).map((to, i) => ({ end: t0 + 1 + i, to }))],
      acts: td
        ? [{ from: whistle + 10, to: whistle + 100, state: 'touchdown', since: whistle + 10 }]
        : [],
      deps: new Set(),
      watch,
    };
    const sim = kit.simulate(plan, ticks);
    drawn.set(tr.actor.id, [...tr.poses.slice(0, t0), ...sim.slice(t0)] as Pose<string>[]);
  }

  // ---- the ball, where its holder is drawn ----
  const ball: BallPose[] = strip.ball.slice(0, t0 + 1);
  for (let t = t0 + 1; t < ticks; t++) {
    const h = holdAt(t);
    if (h.kind === 'held') {
      const p = drawn.get(h.id)![t]!;
      ball.push({ x: p.x, y: p.y, height: 1, holder: h.id, flight: null });
    } else if (h.kind === 'air') {
      const f = flightAt(h.flight, h.a, h.b, 1, t - h.from);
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

  const tracks: Track[] = strip.tracks.map(
    (tr) => ({ actor: tr.actor, poses: drawn.get(tr.actor.id)! }) as Track,
  );
  // The down's own words up to its hit stand; its whistle and what came after go.
  const before = strip.events.filter(
    (e) => e.tick <= t0 && e.kind !== 'whistle' && !(e.tick === t0 && e.text === 'tackled by '),
  );
  return {
    ...strip,
    ticks,
    whistle,
    tracks,
    ball,
    // The down's feats to its hit, and those it lands as men go down in it (a sack).
    feats: [...strip.feats.filter((f) => f.from <= t0 + HZ), ...feats],
    failures: [...strip.failures.filter((f) => f.from <= t0), ...failures],
    events: [...before, ...events].sort((a, b) => a.tick - b.tick),
  };
};
