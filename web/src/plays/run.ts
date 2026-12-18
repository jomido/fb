/**
 * A RUN that ends in a tackle: the quarterback hands off, the back takes it through the hole
 * the record's gap and lane name, and he is brought down where the record spots the ball, by
 * the men it names.
 *
 * Planned backward from the end. The spot is fixed; the back runs at his natural pace, and
 * any time the record has to spare is his patience behind the line (a second at most), then
 * contact: held up and driven to the spot with the tacklers on him, then the pile. The
 * tacklers are cast first: each is freed (shedding his block, or reading from depth) in time
 * to meet the back where contact comes. Every other man has a job: the line and the tight
 * ends block the front, a fullback leads on a linebacker, the receivers stalk the backs over
 * them; the rest of the defense flows to the ball, keeping off him till contact, then joins
 * it.
 */

import { HALF_WIDTH, add, dist, scale, sub } from './geometry';
import { nearer } from './lineup';
import type { Player } from './men';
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

/** A back's pace with the ball when nobody is on him, yards per second. */
export const RUN_PACE = 6.5;
/** The longest he waits behind the line for his hole, ticks. */
export const PATIENCE = 48;
/** The longest he is held up and driven before he goes down, ticks. */
export const DRIVE = 130;
/** How fast a back gets up to speed, yards per second per second. */
export const CARRIER_ACCEL = 6;

/** Ticks to cover `d` yards from a standstill, speeding up at `accel` to `top`. */
export const runTicks = (d: number, top: number, accel: number): number => {
  const ramp = (top * top) / (2 * accel);
  const s = d <= ramp ? Math.sqrt((2 * d) / accel) : top / accel + (d - ramp) / top;
  return Math.round(s * HZ);
};

/** A tackler's pace to the ball when the plan times him, yards per second. */
export const TACKLER_PACE = 6;
/** Ticks from his going down to the whistle. */
export const DOWN_TO_WHISTLE = 18;
/** Ticks into the quarterback's handoff that the ball leaves him (players/poses.ts). */
const GIVE = 22;
/** Ticks into the back's takeHandoff that he has it. */
const TAKE = 14;
/** How near a block's two men stand, yards. */
const ENGAGED = 1.05;

/** The setting with the record's tacklers standing on the side the run goes to. */
export const castRun = (s: Setting): Setting => {
  const tackle = s.down.beats.find((b) => b.kind === 'tackle');
  const lane = tackle?.at?.lane;
  const toward: Point = [tackle?.at?.x ?? 0, lane === 'left' ? -5 : lane === 'right' ? 5 : 0];
  return tackle ? { ...s, spots: nearer(s.spots, s.men, tackle.who, toward) } : s;
};

type Block = { readonly by: Player; readonly on: Player; readonly until: number };

const sign = (v: number): 1 | -1 => (v < 0 ? -1 : 1);

export const planRun = (s: Setting): Plan | null => {
  const { down, men, spots, rng, qb } = s;
  const handoff = down.beats.find((b) => b.kind === 'handoff');
  const tackle = down.beats.find((b) => b.kind === 'tackle');
  const endX = tackle?.at?.x;
  if (!handoff || !tackle || endX === undefined || endX === null || !qb) return null;
  const at = (m: Player) => spots.get(m.id)!.at;
  const offense = men.filter((m) => m.team === 'offense');
  const defense = men.filter((m) => m.team === 'defense');
  const carrier =
    offense.find((m) => handoff.who.includes(m.id)) ??
    offense.find((m) => m.group === 'RB') ??
    offense.find((m) => m !== qb && m.group !== 'OL');
  if (!carrier) return null;
  const snap = SET;

  // Where: the hole by the gap and the lane, then the spot the record gives.
  const lane = tackle.at?.lane ?? null;
  const side: -1 | 0 | 1 = lane === 'left' ? -1 : lane === 'right' ? 1 : 0;
  // The edge of the line: its outermost lineman or attached end, not a split receiver.
  const onLine = offense.filter(
    (m) => at(m)[0] > -1.3 && (m.group === 'OL' || m.group === 'TE') && Math.abs(at(m)[1]) < 9,
  );
  const edge = (k: -1 | 1) => Math.max(0, ...onLine.map((m) => k * at(m)[1]));
  const gap = side === 0 ? null : (down.gap ?? 'tackle');
  const holeY =
    side === 0 || gap === null
      ? rng.range(-0.75, 0.75)
      : side * (gap === 'guard' ? 1.5 : gap === 'tackle' ? 3 : edge(side) + 1.8);
  const drift = side * rng.range(0, Math.min(4, Math.max(0, endX) / 3)) + rng.range(-0.5, 0.5);
  const inside = HALF_WIDTH - 2;
  const end: Point = [endX, Math.max(-inside - s.hash, Math.min(inside - s.hash, holeY + drift))];

  // The mesh, where the ball changes hands.
  const qbAt = at(qb);
  const shotgun = qbAt[0] < -3;
  const toward = sign(holeY || at(carrier)[1] || 1);
  const mesh: Point = shotgun
    ? [qbAt[0] + 0.3, qbAt[1] + 0.8 * sign(at(carrier)[1] - qbAt[1] || toward)]
    : [-4.2, Math.max(-1.2, Math.min(1.2, holeY * 0.3))];
  const handTick = snap + Math.max(36, Math.round((dist(at(carrier), mesh) / 5) * HZ));

  // Who brings him down: the men the record names, else the defender nearest the end.
  const named = defense.filter((m) => tackle.who.includes(m.id));
  const tacklers = named.length
    ? named
    : [defense.reduce((a, b) => (dist(at(b), end) < dist(at(a), end) ? b : a))];

  // When: the back's natural run to the contact, no sooner than a tackler can be there; then
  // what the record leaves to spare is patience behind the line, contact, and the pile.
  const hole: Point = [0.3, holeY];
  const stuffed = endX < 0.5;
  const from = stuffed ? mesh : hole;
  const reach = (p: Point) =>
    Math.max(...tacklers.map((m) => snap + 14 + Math.round((dist(at(m), p) / TACKLER_PACE) * HZ)));
  const wait: Point = [-1, holeY];
  // From the mesh (or, after waiting, from the wait) through the hole to a point.
  const route = (p: Point, waited: boolean): Point[] =>
    stuffed ? [mesh, p] : waited ? [wait, hole, p] : [mesh, hole, p];
  const length = (pts: readonly Point[]) =>
    pts.slice(1).reduce((n, q, i) => n + dist(pts[i]!, q), 0);
  const toWait = handTick + runTicks(dist(mesh, wait), RUN_PACE, CARRIER_ACCEL);
  const along = (p: Point, patience: number) =>
    patience > 0
      ? toWait + patience + runTicks(length(route(p, true)), RUN_PACE, CARRIER_ACCEL)
      : handTick + runTicks(length(route(p, false)), RUN_PACE, CARRIER_ACCEL);
  const record = snap + Math.round((down.length ?? 4) * HZ) - DOWN_TO_WHISTLE;
  const first = Math.max(along(end, 0), reach(end));
  const spare = Math.max(0, record - first);
  const patience = stuffed ? 0 : Math.min(spare, PATIENCE);
  const drive = Math.min(spare - patience, DRIVE);
  // He is met short of the spot, and driven on to it.
  const driven = drive > 10 ? Math.min(1.5, Math.max(0.3, dist(from, end))) : 0;
  const contact: Point = add(end, scale(sub(from, end), driven / Math.max(0.01, dist(from, end))));
  const meet = Math.max(along(contact, patience), reach(contact));
  const downTick = Math.max(meet + drive, record);
  const whistle = downTick + DOWN_TO_WHISTLE;

  // His appointments: the mesh, any wait, the hole, the contact.
  const leaving = patience > 0 ? toWait + patience : handTick;
  const last = route(contact, patience > 0);
  const share = stuffed
    ? 1
    : runTicks(dist(last[0]!, hole), RUN_PACE, CARRIER_ACCEL) /
      Math.max(1, runTicks(length(last), RUN_PACE, CARRIER_ACCEL));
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
  for (const m of of('OL'))
    pick(
      m,
      front.filter((d) => d.group === 'DL'),
      2.5,
    );
  for (const m of of('OL')) if (!blocks.some((b) => b.by === m)) pick(m, front, 4);
  for (const m of of('TE')) pick(m, front, 4);
  for (const m of of('RB').filter((r) => r !== carrier)) pick(m, front, 6);
  for (const m of of('WR'))
    pick(
      m,
      defense.filter((d) => d.group === 'DB'),
      5,
    );

  // A tackler in a block sheds it in time to get to the contact.
  const shedAt = new Map<string, number>();
  tacklers.forEach((m, i) => {
    const far = (dist(at(m), contact) / TACKLER_PACE) * HZ;
    shedAt.set(m.id, Math.max(snap + 12, meet - Math.round(far) - 12 + i * 6));
  });
  const blockOf = new Map(blocks.map((b) => [b.by.id, b]));
  const blockOn = new Map(blocks.map((b) => [b.on.id, b]));
  const engaged = (b: Block, t: number) => {
    const shed = shedAt.get(b.on.id);
    return t < b.until && (shed === undefined || t < shed);
  };

  const minds = new Map<string, KindMind>();
  const react = new Map(men.map((m) => [m.id, snap + rng.int(4, 14)]));
  const carrierAt = (all: ReadonlyMap<string, Body>) => all.get(carrier.id)!.at;
  const forward = (m: Player) => (m.team === 'offense' ? 1 : -1);

  // The back.
  minds.set(carrier.id, (t, me) => {
    const set = atSet(s, carrier, t, snap);
    if (set) return set;
    if (t >= downTick + 36 && t < whistle + 20)
      return { act: { state: 'down', since: downTick + 36 } };
    if (t >= whistle + 20 && t < whistle + 76)
      return { act: { state: 'getUp', since: whistle + 20 } };
    if (t >= whistle + 76) return null;
    if (t >= downTick) return { act: { state: 'tackled', since: downTick }, to: me.at };
    if (t >= meet)
      return { to: end, by: downTick, act: { state: 'heldUp', since: meet }, face: 'E' };
    const go = keep(legs, t, 8.5);
    const exchange = t >= handTick - TAKE && t < handTick + 21;
    if (exchange) return { ...go, act: { state: 'takeHandoff', since: handTick - TAKE } };
    return { ...go, carry: t >= handTick };
  });

  // The quarterback: to the mesh, the handoff, then a fake away from it.
  const giveAt: Point = shotgun ? qbAt : [mesh[0] + 0.5, mesh[1] - 0.7 * toward];
  const fake: Point = add(giveAt, [-1.5, -3 * toward]);
  minds.set(qb.id, (t) => {
    const set = atSet(s, qb, t, snap);
    if (set) return set;
    if (t < snap + 10) return { act: { state: 'takeSnap', since: snap } };
    if (t < handTick - GIVE) return { to: giveAt, by: handTick - GIVE, face: mesh };
    if (t < handTick + 26)
      return { to: giveAt, act: { state: 'handoff', since: handTick - GIVE }, face: mesh };
    if (t < whistle) return { to: fake, pace: 4 };
    return null;
  });

  // Blockers and the blocked.
  for (const m of men) {
    if (m === carrier || m === qb) continue;
    const mine = blockOf.get(m.id);
    const theirs = blockOn.get(m.id);
    const tackler = tacklers.includes(m);
    const go = react.get(m.id)!;
    minds.set(m.id, (t, me, all): Intent | null => {
      const set = atSet(s, m, t, snap);
      if (set) return set;
      const ball = carrierAt(all);
      if (mine && engaged(mine, t)) {
        const them = all.get(mine.on.id)!.at;
        const close = dist(them, me.at) < ENGAGED + 0.3;
        const to = add(them, [-ENGAGED, 0]);
        return close
          ? { to, pace: 2, act: { state: 'block', since: snap + 4 }, face: 'E' }
          : { to, through: true };
      }
      if (theirs && engaged(theirs, t)) {
        const them = all.get(theirs.by.id)!.at;
        const close = dist(them, me.at) < ENGAGED + 0.3;
        const to = add(them, [ENGAGED, 0]);
        if (m.group === 'DL' && t < snap + 4) return stance(spots.get(m.id)!);
        return close
          ? { to, pace: 2, act: { state: 'block', since: snap + 4 }, face: 'W' }
          : { to, pace: 4 };
      }
      const shed = shedAt.get(m.id);
      if (tackler && shed !== undefined && theirs && t < shed + 12)
        return { act: { state: 'rushMove', since: shed }, to: me.at };
      if (t >= whistle) {
        if (tackler && t < whistle + 40) return { act: { state: 'down', since: downTick + 30 } };
        return null;
      }
      if (tackler) {
        if (t >= downTick)
          return { act: { state: 'tackle', since: downTick - 8 }, to: add(ball, [0.6, 0]) };
        if (t >= meet - 4 && dist(me.at, ball) < 1.6)
          return { act: { state: 'anchor', since: meet }, to: add(ball, [0.8, 0]), face: 'W' };
        if (t >= meet - 4) return { to: add(ball, [0.8, 0]), face: ball };
        if (t < go) return { to: me.at, face: ball };
        return { to: add(contact, [0.8, 0]), by: meet, face: ball };
      }
      if (t < go) return { to: me.at, face: ball };
      if (m.team === 'offense') {
        // No man to block: downfield a few steps, then watch.
        return { to: add(spots.get(m.id)!.at, [4 * forward(m), 0]), pace: 3, face: ball };
      }
      // The rest of the defense flows to the ball: off him till contact, then onto him.
      const off = sub(me.at, ball);
      const d = Math.hypot(off[0], off[1]) || 1;
      if (t >= meet && d < 6)
        return {
          to: add(ball, scale(off, 1 / d)),
          act: d < 1.3 ? { state: 'drive', since: meet } : null,
          face: ball,
        };
      return { to: add(ball, scale(off, 3 / d)), pace: 7, face: ball };
    });
  }

  const holder = (t: number) => (t < snap ? s.center.id : t < handTick ? qb.id : carrier.id);
  return {
    snap,
    whistle,
    minds,
    ball: (t, where) => held(holder(t), where),
    dead: end,
    events: [{ tick: handTick, kind: 'handoff', text: 'handoff' }],
  };
};
