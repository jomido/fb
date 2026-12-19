/**
 * A RUN: the quarterback hands off (or keeps it, or the man a direct snap goes to runs it),
 * the back takes it through the hole the record's gap and lane name, and the carry ends where
 * the record says: brought down at its spot by the men it names, run out of bounds there, or
 * into the end zone (tackle.ts).
 *
 * Planned backward from the end. The spot is fixed; the back runs at his natural pace, and
 * any time the record has to spare is his patience behind the line (a second at most), then
 * contact: held up and driven to the spot with the tacklers on him, then the pile. The
 * tacklers are cast first: each is freed (shedding his block, or reading from depth) in time
 * to meet the back where contact comes. A receiver or an end handed it runs a jet sweep.
 * Every other man has a job: the line and the tight ends block the front, a fullback leads
 * on a linebacker, the receivers stalk the backs over them; the rest of the defense flows to
 * the ball, keeping off him till contact, then joins it.
 *
 * How the line blocks it is the scheme (`schemeOf`), the record's where it charts one (a
 * sneak), else chosen to suit the down, seeded:
 * - **zone**: the line steps to the play's side together (on a handoff to a back for a
 *   gain), then takes the men in front of it; farther on a run round the end.
 * - **power**: the guard from the far side pulls behind the line and leads through the hole
 *   onto a linebacker, who reads till he comes.
 * - **draw**: the line sets as for a pass and the quarterback shows one, the linebackers
 *   dropping, and the ball is handed off late; only where the record leaves the time.
 * - **sneak**: the quarterback follows the center straight ahead, the line driving.
 */

import { add, dist, scale, sub } from './geometry';
import { nearer } from './lineup';
import { type Player, speedOf } from './men';
import {
  type KindMind,
  type Leg,
  type Plan,
  type Setting,
  atSet,
  held,
  keep,
  stance,
} from './script';
import type { Body, Intent } from './sim';
import { HZ, type Point, SET } from './strip';
import {
  BREAKAWAY,
  CARRIER_ACCEL,
  DOWN_TO_WHISTLE,
  DRIVE,
  LONG_CARRY,
  RUN_PACE,
  TACKLER_PACE,
  carrierMind,
  endAt,
  endEvent,
  endSignal,
  endingOf,
  ended,
  pathTicks,
  runDistance,
  pursuerMind,
  runTicks,
  tacklerMind,
  teammateMind,
} from './tackle';

/** The longest he waits behind the line for his hole, ticks. */
export const PATIENCE = 48;
/** A tackler's move off his block, ticks; and how fast he gets going after it. */
const SHED_MOVE = 12;
const SHED_ACCEL = 5;
/** Ticks into the quarterback's handoff that the ball leaves him (players/poses.ts). */
const GIVE = 22;
/** A jet sweep: ticks from the snap to the handoff, and his pace in motion, yards a second. */
const JET_HAND = 36;
const JET_PACE = 7;
/** Seconds of a run before its tackler can set off for it: the snap and the handoff. */
const TACKLE_LEAD = 0.5;
/** Out of bounds short of this many yards downfield, a run bounces outside the edge. */
const BOUNCE_UNDER = 8;
/** Ticks the keeper takes the snap before he runs. */
const TAKE_SNAP = 10;
/** Ticks into the back's takeHandoff that he has it. */
const TAKE = 14;
/** How near a block's two men stand, yards. */
const ENGAGED = 1.05;
/** A draw: ticks later the ball is handed off, and before it the line stops showing pass. */
const DRAW_HOLD = 24;
const DRAW_SET = 12;
/** Yards a linebacker drops at a draw's show of pass. */
const DRAW_DROP = 2.5;
/** Zone: ticks the line steps to the play's side, and how far, yards; round the end. */
const ZONE_STEP = 16;
const ZONE_WIDE = 1;
const STRETCH_STEP = 28;
const STRETCH_WIDE = 2.2;
/** A puller's pace behind the line, yards a second. */
const PULL_PACE = 6;

export type Scheme = 'zone' | 'power' | 'draw' | 'sneak';

/**
 * How the line blocks a run. A sneak is the record's; a draw needs `room` ticks to spare for
 * its late handoff and a hole inside; power needs a side and a hole inside the end. `pick`
 * (0 to 1) is the seeded choice among those the down allows.
 */
export const schemeOf = (run: {
  readonly sneak: boolean;
  /** Handed to a back from the backfield, through a hole, for a gain. */
  readonly plain: boolean;
  readonly side: -1 | 0 | 1;
  readonly gap: string | null;
  readonly room: number;
  readonly pick: number;
}): Scheme => {
  if (run.sneak) return 'sneak';
  if (!run.plain) return 'zone';
  const inside = run.side === 0 || run.gap === 'guard';
  if (inside && run.room >= DRAW_HOLD + 10 && run.pick < 0.3) return 'draw';
  if (run.side !== 0 && run.gap !== 'end' && run.pick >= 0.3 && run.pick < 0.7) return 'power';
  return 'zone';
};

/** The setting with the record's tacklers standing on the side the run goes to. */
export const castRun = (s: Setting): Setting => {
  const tackle = endingOf(s.down)?.beat;
  const lane = tackle?.at?.lane;
  const toward: Point = [tackle?.at?.x ?? 0, lane === 'left' ? -5 : lane === 'right' ? 5 : 0];
  let spots = tackle ? nearer(s.spots, s.men, tackle.who, toward) : new Map(s.spots);
  // One of the defense still too far to get there by the record's time (a safety deep and
  // wide on a short run): he lines up where any back or backer nearer would.
  const covers = (m: Player) => m.group === 'DB' || m.group === 'LB';
  const time = Math.max(0, (s.down.length ?? 5) - TACKLE_LEAD);
  for (const m of s.men.filter((p) => p.team === 'defense' && tackle?.who.includes(p.id))) {
    const from = spots.get(m.id)?.at;
    if (
      from &&
      covers(m) &&
      dist(from, toward) > runDistance(time, speedOf(m).top, speedOf(m).accel)
    )
      spots = nearer(spots, s.men, [m.id], toward, (mate, him) => covers(mate) && covers(him));
  }
  // A receiver or an end handed it runs a jet sweep: he takes it at speed across the
  // backfield, from a few yards off the line on the side away from where he goes.
  const given = s.down.beats.find((b) => b.kind === 'handoff')?.who[0];
  const jet = s.men.find((m) => m.id === given && (m.group === 'WR' || m.group === 'TE'));
  const was = jet ? spots.get(jet.id) : undefined;
  // One lined up as a back stays there.
  if (jet && was && was.at[0] > -2) {
    const from = lane === 'left' ? 1 : lane === 'right' ? -1 : was.at[1] < 0 ? -1 : 1;
    spots.set(jet.id, { ...was, at: [-1.5, from * 5.5], stance: 'stance2' });
  }
  return { ...s, spots };
};

type Block = {
  readonly by: Player;
  readonly on: Player;
  readonly until: number;
  /** A puller: behind the line to here by this tick, then onto his man. */
  readonly via?: Point;
  readonly viaBy?: number;
};

const sign = (v: number): 1 | -1 => (v < 0 ? -1 : 1);

export const planRun = (s: Setting): Plan | null => {
  const { down, men, spots, rng, qb, hash } = s;
  const handoff = down.beats.find((b) => b.kind === 'handoff');
  const ending = endingOf(down);
  const endX = ending?.beat.at?.x;
  if (!ending || endX === undefined || endX === null || !qb) return null;
  const { how, beat } = ending;
  const at = (m: Player) => spots.get(m.id)!.at;
  const offense = men.filter((m) => m.team === 'offense');
  const defense = men.filter((m) => m.team === 'defense');
  // Handed off, or the quarterback's own (or the man a direct snap goes to).
  const keeper = handoff ? undefined : (offense.find((m) => m.id === down.snapped) ?? qb);
  const carrier =
    keeper ??
    offense.find((m) => handoff!.who.includes(m.id)) ??
    offense.find((m) => m.group === 'RB') ??
    offense.find((m) => m !== qb && m.group !== 'OL');
  if (!carrier) return null;
  const snap = SET;

  // Where: the hole by the gap and the lane, then the spot the record gives.
  const lane = beat.at?.lane ?? null;
  const side: -1 | 0 | 1 = lane === 'left' ? -1 : lane === 'right' ? 1 : 0;
  // The edge of the line: its outermost lineman or attached end, not a split receiver.
  const onLine = offense.filter(
    (m) => at(m)[0] > -1.3 && (m.group === 'OL' || m.group === 'TE') && Math.abs(at(m)[1]) < 9,
  );
  const edge = (k: -1 | 1) => Math.max(0, ...onLine.map((m) => k * at(m)[1]));
  // Out of bounds short of the sticks or behind the line, he bounces outside the edge on the
  // side he goes out, short of the line: no hairpin through the hole to the sideline.
  const outSide: -1 | 1 = side !== 0 ? side : hash > 0 ? -1 : 1;
  const bounce = how === 'out' && endX < BOUNCE_UNDER;
  const gap = bounce ? 'end' : side === 0 ? null : (down.gap ?? 'tackle');
  const holeSide = bounce ? outSide : side;
  // A sneak goes straight ahead, behind the center.
  const sneak = down.concept === 'sneak' && keeper === qb && !bounce;
  const gapY =
    holeSide === 0 || gap === null
      ? rng.range(-0.75, 0.75)
      : holeSide * (gap === 'guard' ? 1.5 : gap === 'tackle' ? 3 : edge(holeSide) + 1.8);
  const holeY = sneak ? holeSide * 0.7 : gapY;
  const drift = side * rng.range(0, Math.min(4, Math.max(0, endX) / 3)) + rng.range(-0.5, 0.5);
  const end = endAt(how, endX, how === 'out' ? (lane ?? null) : null, hash, holeY + drift);

  // The mesh, where the ball changes hands (where the keeper takes the snap).
  const qbAt = at(qb);
  const shotgun = qbAt[0] < -3;
  const toward = sign(holeY || at(carrier)[1] || 1);
  // A jet sweep's man (a receiver or an end lined up on the line, outside it) is in motion
  // before the snap, timed to take it at speed as soon as the quarterback can give it; from
  // the shotgun, crossing in front of him.
  const outside = (m: Player) =>
    at(m)[0] > -2 && Math.abs(at(m)[1]) > edge(at(m)[1] < 0 ? -1 : 1) + 0.5;
  const jet = !keeper && (carrier.group === 'WR' || carrier.group === 'TE') && outside(carrier);
  const mesh: Point = keeper
    ? add(at(keeper), [0.4, 0])
    : jet && shotgun
      ? [qbAt[0] + 1.2, qbAt[1]]
      : shotgun
        ? [qbAt[0] + 0.3, qbAt[1] + 0.8 * sign(at(carrier)[1] - qbAt[1] || toward)]
        : [-4.2, Math.max(-1.2, Math.min(1.2, holeY * 0.3))];
  const handBase = keeper
    ? snap + TAKE_SNAP
    : jet
      ? snap + JET_HAND
      : snap + Math.max(36, Math.round((dist(at(carrier), mesh) / 5) * HZ));

  // Who brings him down: the men the record names, else the defender nearest the end; out of
  // bounds, the nearest forces him; nobody stops a score.
  const named = defense.filter((m) => beat.who.includes(m.id));
  const tacklers =
    how === 'score'
      ? []
      : named.length
        ? named
        : [defense.reduce((a, b) => (dist(at(b), end) < dist(at(a), end) ? b : a))];

  // When: the back's natural run to the contact, no sooner than a tackler can be there; then
  // what the record leaves to spare is patience behind the line, contact, and the pile. Out of
  // bounds or into the end zone, nobody meets him: what is left he takes getting there.
  const pace = how === 'tackle' && endX <= LONG_CARRY ? RUN_PACE : BREAKAWAY;
  const hole: Point = [bounce ? Math.min(0.3, endX - 1) : 0.3, holeY];
  const stuffed = endX < 0.5 && how === 'tackle';
  const from = stuffed ? mesh : hole;
  const reach = (p: Point) =>
    how === 'tackle'
      ? Math.max(
          ...tacklers.map((m) => snap + 14 + Math.round((dist(at(m), p) / TACKLER_PACE) * HZ)),
        )
      : 0;
  const wait: Point = [Math.min(-1, hole[0]), holeY];
  // From the mesh (or, after waiting, from the wait) through the hole to a point.
  const route = (p: Point, waited: boolean): Point[] =>
    stuffed ? [mesh, p] : waited ? [wait, hole, p] : [mesh, hole, p];
  const record = snap + Math.round((down.length ?? 4) * HZ) - DOWN_TO_WHISTLE;
  // The scheme: a draw's handoff comes late, out of the time the record has to spare.
  const quickest = handBase + pathTicks(route(end, false), pace, CARRIER_ACCEL);
  const plain = !keeper && !jet && !stuffed && !bounce && endX >= 1;
  const scheme = schemeOf({
    sneak,
    plain,
    side,
    gap,
    room: record - Math.max(quickest, reach(end)),
    pick: ((s.seed >>> 8) % 1000) / 1000,
  });
  const handTick = handBase + (scheme === 'draw' ? DRAW_HOLD : 0);
  const motion = jet ? handTick - runTicks(dist(at(carrier), mesh), JET_PACE, CARRIER_ACCEL) : null;
  const toWait = handTick + runTicks(dist(mesh, wait), RUN_PACE, CARRIER_ACCEL);
  const along = (p: Point, patience: number) =>
    patience > 0
      ? toWait + patience + pathTicks(route(p, true), pace, CARRIER_ACCEL)
      : handTick + pathTicks(route(p, false), pace, CARRIER_ACCEL);
  const first = Math.max(along(end, 0), reach(end));
  const spare = Math.max(0, record - first);
  const waits =
    stuffed || keeper || jet || (how !== 'tackle' && down.filled.includes('length'))
      ? 0
      : Math.min(spare, PATIENCE);
  // Waiting is a longer way round: none, where it would make him late.
  const patience =
    how !== 'tackle' && waits > 0 && along(end, waits) > Math.max(record, first) ? 0 : waits;
  const drive = how === 'tackle' ? Math.min(spare - patience, DRIVE) : 0;
  // He is met short of the spot, and driven on to it.
  const driven = drive > 10 ? Math.min(1.5, Math.max(0.3, dist(from, end))) : 0;
  const contact: Point = add(end, scale(sub(from, end), driven / Math.max(0.01, dist(from, end))));
  // Nobody stops him: he takes longer only to fit a length the record really timed.
  const timed = !down.filled.includes('length');
  const meet = Math.max(
    along(contact, patience),
    reach(contact),
    how === 'tackle' || !timed ? 0 : record,
  );
  const downTick = how === 'tackle' ? Math.max(meet + drive, record) : meet;
  const fin = ended(how, from, contact, end, meet, downTick);
  const whistle = fin.whistle;

  // His appointments: the mesh, any wait, the hole, the contact.
  const leaving = patience > 0 ? toWait + patience : handTick;
  const last = route(contact, patience > 0);
  const share = stuffed
    ? 1
    : pathTicks(last.slice(0, -1), RUN_PACE, CARRIER_ACCEL) /
      Math.max(1, pathTicks(last, RUN_PACE, CARRIER_ACCEL));
  const legs: Leg[] = [
    { to: mesh, by: handTick },
    ...(patience > 0
      ? [
          { to: wait, by: toWait },
          { to: wait, by: leaving },
        ]
      : []),
    ...(stuffed ? [] : [{ to: hole, by: leaving + Math.round((meet - leaving) * share) }]),
    { to: contact, by: meet },
  ];

  // Blocks: the line on the front, a lead back and spare linemen on linebackers, the ends on
  // the edge, the receivers on the backs over them.
  const blocks: Block[] = [];
  const taken = new Set<string>();
  const front = defense.filter((m) => at(m)[0] < 6 && Math.abs(at(m)[1]) < 7);
  const pick = (by: Player, from: readonly Player[], reach: number) => {
    const free = from.filter((d) => !taken.has(d.id) && Math.abs(at(d)[1] - at(by)[1]) <= reach);
    const on = free.sort((a, b) => dist(at(a), at(by)) - dist(at(b), at(by)))[0];
    if (!on) return;
    taken.add(on.id);
    blocks.push({ by, on, until: whistle + 10 });
  };
  const of = (g: string) => offense.filter((m) => m.group === g);
  // Power: the guard from the far side pulls, to the man off the line nearest the hole.
  const across = [...of('OL')].sort((a, b) => at(a)[1] - at(b)[1]);
  const puller =
    scheme === 'power' && across.length >= 5 ? across[side > 0 ? 1 : across.length - 2] : undefined;
  const lead: Point = [2.5, holeY];
  const led = puller
    ? front.filter((d) => d.group !== 'DL').sort((a, b) => dist(at(a), lead) - dist(at(b), lead))[0]
    : undefined;
  if (puller && led && puller !== s.center) {
    const via: Point = [-1.6, holeY - side * 0.8];
    taken.add(led.id);
    blocks.push({
      by: puller,
      on: led,
      until: whistle + 10,
      via,
      viaBy: snap + 6 + runTicks(dist(at(puller), via), PULL_PACE, 5),
    });
  }
  const blocking = (m: Player) => blocks.some((b) => b.by === m);
  for (const m of of('OL'))
    if (!blocking(m))
      pick(
        m,
        front.filter((d) => d.group === 'DL'),
        2.5,
      );
  for (const m of of('OL')) if (!blocking(m)) pick(m, front, 4);
  for (const m of of('TE')) pick(m, front, 4);
  for (const m of of('RB').filter((r) => r !== carrier)) pick(m, front, 6);
  for (const m of of('WR'))
    pick(
      m,
      defense.filter((d) => d.group === 'DB'),
      5,
    );

  // A tackler in a block sheds it in time to get to the contact: his move off the block,
  // then a run from a stand (from a yard off where he lined up, where the block has him).
  const shedAt = new Map<string, number>();
  tacklers.forEach((m, i) => {
    const far = runTicks(dist(at(m), contact) + 1, TACKLER_PACE, SHED_ACCEL);
    shedAt.set(m.id, Math.max(snap + 12, meet - far - SHED_MOVE - 6 + i * 4));
  });
  const blockOf = new Map(blocks.map((b) => [b.by.id, b]));
  const blockOn = new Map(blocks.map((b) => [b.on.id, b]));
  const engaged = (b: Block, t: number) => {
    const shed = shedAt.get(b.on.id);
    return t < b.until && (shed === undefined || t < shed);
  };

  const zoneWay = sign(holeY || 1);
  const [zoneTicks, zoneWide] =
    gap === 'end' ? [STRETCH_STEP, STRETCH_WIDE] : [ZONE_STEP, ZONE_WIDE];
  const minds = new Map<string, KindMind>();
  const react = new Map(men.map((m) => [m.id, snap + rng.int(4, 14)]));
  const carrierAt = (all: ReadonlyMap<string, Body>) => all.get(carrier.id)!.at;
  const forward = (m: Player) => (m.team === 'offense' ? 1 : -1);

  // The back (or the keeper).
  minds.set(carrier.id, (t, me) => {
    const set = motion !== null && t >= motion ? null : atSet(s, carrier, t, snap);
    if (set) return set;
    if (t >= meet) return carrierMind(fin, add(end, fin.toward))(t, me);
    if (keeper && t < handTick) return { act: { state: 'takeSnap', since: snap } };
    const go = keep(legs, t, 8.5);
    // Over the sideline or the goal line he runs on through it.
    const last = go?.to === contact;
    const on = go && last && how !== 'tackle' ? { ...go, through: true } : go;
    const exchange = !keeper && t >= handTick - TAKE && t < handTick + 21;
    if (exchange) return { ...on, act: { state: 'takeHandoff', since: handTick - TAKE } };
    return { ...on, carry: t >= handTick };
  });

  // The quarterback: to the mesh, the handoff, then a fake away from it.
  const giveAt: Point = shotgun ? qbAt : [mesh[0] + 0.5, mesh[1] - 0.7 * toward];
  const fake: Point = add(giveAt, [-1.5, -3 * toward]);
  if (!keeper)
    minds.set(qb.id, (t) => {
      const set = atSet(s, qb, t, snap);
      if (set) return set;
      if (t < snap + 10) return { act: { state: 'takeSnap', since: snap } };
      // A draw: he shows pass till he gives it.
      if (scheme === 'draw' && t < handTick - GIVE)
        return shotgun
          ? { to: giveAt, act: { state: 'pocket', since: snap + 10 }, face: 'E' }
          : {
              to: giveAt,
              by: handTick - GIVE,
              act: { state: 'drop', since: snap + 10 },
              face: 'E',
            };
      if (t < handTick - GIVE) return { to: giveAt, by: handTick - GIVE, face: mesh };
      if (t < handTick + 26)
        return { to: giveAt, act: { state: 'handoff', since: handTick - GIVE }, face: mesh };
      if (t < whistle) return { to: fake, pace: 4 };
      return null;
    });

  // Blockers and the blocked.
  for (const m of men) {
    if (m === carrier || (m === qb && !keeper)) continue;
    const mine = blockOf.get(m.id);
    const theirs = blockOn.get(m.id);
    const tackler = tacklers.includes(m);
    const go = react.get(m.id)!;
    const home = spots.get(m.id)!.at;
    minds.set(m.id, (t, me, all): Intent | null => {
      const set = atSet(s, m, t, snap);
      if (set) return set;
      const ball = carrierAt(all);
      if (mine && engaged(mine, t)) {
        const lineman = m.group === 'OL' || m.group === 'TE';
        // A draw's line sets as for a pass; a puller goes behind the line first; a zone's
        // line steps to the play's side together.
        if (scheme === 'draw' && m.group === 'OL' && t < handTick - DRAW_SET)
          return {
            to: add(home, [-0.8, 0]),
            pace: 3,
            act: { state: 'passSet', since: go },
            face: 'E',
          };
        if (mine.via && mine.viaBy !== undefined && t < mine.viaBy)
          return { to: mine.via, by: mine.viaBy, through: true };
        if (scheme === 'zone' && plain && lineman && t < snap + zoneTicks)
          return { to: add(home, [0.3, zoneWay * zoneWide]), pace: 4, face: 'E' };
        const them = all.get(mine.on.id)!.at;
        const close = dist(them, me.at) < ENGAGED + 0.3;
        // A sneak's line drives its men back.
        if (scheme === 'sneak' && lineman)
          return close
            ? {
                to: add(them, [-0.5, 0]),
                pace: 2.5,
                act: { state: 'drive', since: snap + 4 },
                face: 'E',
              }
            : { to: add(them, [-ENGAGED, 0]), through: true };
        const to = add(them, [-ENGAGED, 0]);
        return close
          ? { to, pace: 2, act: { state: 'block', since: snap + 4 }, face: 'E' }
          : { to, through: true };
      }
      // A puller's man reads till he comes.
      const reading = theirs?.viaBy !== undefined && t < theirs.viaBy;
      if (theirs && engaged(theirs, t) && !reading) {
        const them = all.get(theirs.by.id)!.at;
        const close = dist(them, me.at) < ENGAGED + 0.3;
        const to = add(them, [ENGAGED, 0]);
        if (m.group === 'DL' && t < snap + 4) return stance(spots.get(m.id)!);
        return close
          ? { to, pace: 2, act: { state: 'block', since: snap + 4 }, face: 'W' }
          : { to, pace: 4 };
      }
      const shed = shedAt.get(m.id);
      if (tackler && shed !== undefined && theirs && t < shed + SHED_MOVE)
        return { act: { state: 'rushMove', since: shed }, to: me.at };
      if (tackler) {
        if (t < go) return { to: me.at, face: ball };
        return tacklerMind(fin, 8.5)(t, me, ball);
      }
      if (t >= whistle && how !== 'score') return null;
      if (t < go) return { to: me.at, face: ball };
      if (m.team === 'offense') {
        if (how === 'score' && t >= meet) return teammateMind(fin)(t, me, ball);
        if (t >= whistle) return null;
        // No man to block: downfield a few steps, then watch.
        return { to: add(spots.get(m.id)!.at, [4 * forward(m), 0]), pace: 3, face: ball };
      }
      // At a draw's show of pass, the men off the line drop.
      if (scheme === 'draw' && m.group !== 'DL' && t < handTick - DRAW_SET)
        return { to: add(home, [DRAW_DROP, 0]), pace: 4, face: ball };
      // The rest of the defense flows to the ball: off him till contact, then onto him.
      return pursuerMind(fin, 7)(t, me, ball);
    });
  }

  const holder = (t: number) => (t < snap ? s.center.id : t < handTick ? qb.id : carrier.id);
  return {
    snap,
    whistle,
    minds,
    ball: (t, where) => held(holder(t), where),
    dead: end,
    signal: endSignal(fin),
    carry: { holder: carrier.id, from: handTick, finish: fin, tacklers: tacklers.map((m) => m.id) },
    events: [
      ...(keeper ? [] : [{ tick: handTick, kind: 'handoff', text: 'handoff' }]),
      ...endEvent(fin),
    ],
  };
};
