/**
 * A DROPBACK: the quarterback drops to pass and the down ends one of three ways the record
 * tells: a throw (caught and run with, incomplete, or picked off and returned), a sack, or a
 * scramble; a carry ends in a tackle, out of bounds or in the end zone (tackle.ts).
 *
 * The line and any back or end kept in protect; the record's rushers (`look.rushers`, the
 * men it names as sackers or hitters first, then the front, then blitzers) take them on, a
 * man each; the rest of the defense covers, man or zone as the look says. The receivers run
 * routes, the target the one the record charts, built to bring him to the spot where the
 * ball comes down (`throw.at`) when it gets there: the throw leaves at the record's time,
 * and its flight is timed to meet him (a later throw only when he cannot get there sooner).
 * What follows the ball is the end of a carry (tackle.ts), timed to the record's whistle.
 *
 * What the record charts is drawn: a play fake to the nearest back before the drop; a roll
 * out of the pocket toward the throw's side; a drop in the hands of its man, who is set for
 * it; a contested ball, the nearest man in coverage going up with the target (a catch then
 * is a leaping one); a hit on the passer just after the ball leaves; a screen's two linemen
 * out in front of it. The other receivers run a combination of routes for each side.
 *
 * A sack: the sacker sheds his block in time to meet the passer where the record spots it,
 * the passer stepping up or drifting to it (he drops no deeper than a step behind it). A
 * scramble: he holds in the pocket, breaks out to the side the record gives, and runs to
 * the spot.
 */

import { FLIGHTS, type FlightKind, flightAt, flightTicks } from '../players/ball';
import { facingOf } from '../players/motion';
import type { Down } from './down';
import { featLabel } from './feats';
import { HALF_WIDTH, add, clamp, dist, laneRange, lerp, scale, sub } from './geometry';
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
  sharp,
} from './script';
import type { Body, Intent } from './sim';
import { type FeatSpan, HZ, type Point, SET, type StripEvent } from './strip';
import {
  BREAKAWAY,
  CARRIER_ACCEL,
  DOWN_TO_WHISTLE,
  type Finish,
  HIT,
  RUN_PACE,
  TACKLER_PACE,
  carrierMind,
  finish,
  endAt,
  endEvent,
  endSignal,
  endingOf,
  pursuerMind,
  runDistance,
  runTicks,
  tacklerMind,
  teammateMind,
  trail,
} from './tackle';

export type Dropback = 'pass' | 'sack' | 'scramble';

/** Ticks the quarterback takes the snap. */
const TAKE = 10;
/** Ticks into the throwing drawing that the ball leaves his hand (players/poses.ts `throw`). */
export const THROW_RELEASE = 24;
/** Ticks before the ball gets to him that a catcher reaches for it. */
const CATCH_REACH = 10;
/** How near a block's two men stand, yards. */
const ENGAGED = 1.05;
/** How fast a receiver gets to his top speed (`men.speedOf`). */
const RECEIVER_ACCEL = 6;
/** The slowest and fastest a throw may be made, as shares of its kind's speed
 * (players/ball.ts): slower to meet a man who is late, faster to fit the record's time. */
const SLOWEST = 0.6;
/** Ticks a short throw may hang, however slow that makes it. */
const SOFTEST = 72;
/** Seconds after the record's throw time that a man may get to where it comes down: its
 * flight, and a step's slack. */
const QUICK_SPARE = 0.35;
/** Caught this far past the line, a lineman who makes the tackle has dropped into a zone. */
const DROP_PAST = 5;
/** Ticks a rusher plays his move to shed a block, standing. */
const SHED_MOVE = 12;
/** Ticks a lineman who must make the tackle keeps in hand to rush and still get there. */
const FAR_SPARE = 30;
/** Seconds of a down a man who makes the tackle has not to run to it in: the snap, the
 * whistle. */
const TACKLE_SPARE = 1.2;
const FASTEST = 1.4;
/** A catch going out of bounds is made on his way there, at this pace, yards a second;
 * at `CATCH_RUN` when he has farther to go than `STRAIGHT_OUT` and little time for it. */
const CATCH_DRIFT = 3;
const CATCH_RUN = 6;
/** How nearly his way to the catch must head where he runs after it (the cosine) for a
 * catch made in stride. */
const IN_STRIDE = 0.8;
/** Ticks early at most that a man gets to a catch and still makes it in stride. */
const ON_TIME = 6;
/** Yards downfield of the catch within which he goes straight out. */
const STRAIGHT_OUT = 6;
/** Yards past where he meets a catch that a man who makes the tackle after it sits. */
const CHASE_PAST = 1.5;
/** Yards farther past where a scramble ends that a man who makes the tackle sits. */
const SPY_PAST = 4;
/** Yards short of a picked throw that a man of the passing side who makes the tackle runs. */
const PICK_SHORT = 4;
/** How fast a man caught coming back from his break is still going back, yards a second. */
const COMEBACK = 3;
/** Ticks after the catch a hitch's target needs to stop, turn and gain ground. */
const TURN_ROOM = 60;
/** How fast a pick's man is still going the way he came to it, yards a second. */
const PICK_DRIFT = 3.5;
/** Seconds of the facts' bend (facts.BEND) a throw away may use to come down. */
const THROWAWAY_BEND = 0.6;
/** The run after a catch drifts across in full when the record leaves `DRIFT_FROM` +
 * `DRIFT_OVER` ticks after it; not at all with `DRIFT_FROM` or fewer. */
const DRIFT_FROM = 30;
const DRIFT_OVER = 60;
/** Ticks short of his getting there that an incomplete throw may come down. */
const OVERTHROWN = 40;

/** Ticks into the quarterback's handoff that the ball would leave him (players/poses.ts). */
const GIVE = 22;
/** A play fake: ticks from the snap to it, under center and from the shotgun; and the
 * ticks from the snap a passer needs before his throw to make one. */
const FAKE_UNDER = 34;
const FAKE_GUN = 28;
const FAKE_ROOM_UNDER = 70;
const FAKE_ROOM_GUN = 52;
/** Yards a linebacker steps up at a play fake. */
const BITE = 1.5;
/** Out of the pocket, he rolls this far across at most, yards, at this pace; less than
 * `ROLL_LEAST`, he stays in it. */
const ROLL = 6;
const ROLL_PACE = 6;
const ROLL_LEAST = 2;
/** Ticks after the ball leaves that a man the record has hit the passer gets to him. */
const HIT_AFTER = 8;
/** Ticks a hit passer is going down, lies, and gets up. */
const HIT_FALL = 36;
const HIT_LIES = 30;
const HIT_UP = 56;
/** How near the man must be for the passer to go down, yards. */
const HIT_NEAR = 1.8;
/** Ticks after he could first be there that a ball he drops comes down: he is set for it. */
const DROP_SET = 24;
/** Ticks before the ball that a man leaping for a contested one goes up. */
const LEAP_REACH = 14;
/** A screen: its linemen leave the rush this long before the throw, ticks. */
const SCREEN_LEAVE = 40;
/** A protector's pace after the ball once it is thrown, yards per second: a lineman's jog. */
const TRAIL_PACE = 5;
/** Ticks from the throw before a protector turns and goes after it, fewest and most. */
const TRAIL_REACT = [4, 12] as const;

const sign = (v: number): 1 | -1 => (v < 0 ? -1 : 1);

/** A route for a man who is not the target: how deep he breaks, and where he heads then
 * (downfield, and across toward the sideline he lines up nearer: negative is inside). */
type Route = { readonly depth: number; readonly to: readonly [x: number, out: number] };
const ROUTES = {
  go: { depth: 12, to: [32, 0] },
  seam: { depth: 12, to: [30, -2] },
  hitch: { depth: 6, to: [5, -1] },
  curl: { depth: 11, to: [10, -1.5] },
  corner: { depth: 10, to: [19, 8] },
  post: { depth: 10, to: [21, -8] },
  dig: { depth: 12, to: [12, -12] },
  shallow: { depth: 5, to: [5, -12] },
  out: { depth: 10, to: [10, 6] },
  slant: { depth: 2, to: [9, -7] },
  flat: { depth: 1, to: [2.5, 7] },
  stick: { depth: 5, to: [5, 1.5] },
} satisfies Record<string, Route>;
type RouteName = keyof typeof ROUTES;
/** Routes that work together, outermost man first, by how many line up on a side. */
const COMBOS: readonly (readonly RouteName[][])[] = [
  [],
  [['go'], ['curl'], ['dig'], ['post'], ['out']],
  [
    ['hitch', 'corner'],
    ['slant', 'flat'],
    ['go', 'seam'],
    ['curl', 'flat'],
    ['shallow', 'dig'],
  ],
  [
    ['go', 'out', 'flat'],
    ['go', 'stick', 'flat'],
    ['go', 'seam', 'shallow'],
    ['curl', 'corner', 'flat'],
  ],
];

/** The seconds more than its length the facts allow a down to run (facts.BEND), less a
 * margin. */
const OUT_BEND = 0.7;
/** Going out within this many yards downfield of the throw, he is caught near the
 * sideline. */
const OUT_NEAR = 12;
/** With less room than this to be caught in and still get out in time, yards, he is caught
 * near the sideline. */
const OUT_ROOM = 25;

/**
 * How far in from the sideline a catch that goes out of bounds after is made, yards; null
 * where he has room to be caught anywhere. Near it when he goes out a step or two later, or
 * when from farther in he could not get out in the time the record leaves after the throw.
 */
export const outCatchIn = (down: Down): number | null => {
  const ends = endingOf(down);
  const thrown = down.beats.find((b) => b.kind === 'throw');
  if (ends?.how !== 'out' || !thrown) return null;
  const dx = Math.abs((ends.beat.at?.x ?? 0) - (thrown.at?.x ?? 0));
  if (dx < OUT_NEAR) return 2 + 0.5 * dx;
  // Thrown to the middle, it is caught there.
  if (down.filled.includes('length') || down.length === null || thrown.at?.lane === 'middle')
    return null;
  // After the throw, the flight (from a step behind the line) and the whistle are not his
  // to run in.
  const air = thrown.at?.x ?? 8;
  const flight = (Math.max(0, air) + 6) / FLIGHTS[flightOf(air)].speed;
  const left = down.length - (thrown.t ?? 2.5) - flight - DOWN_TO_WHISTLE / HZ + OUT_BEND;
  const can = runDistance(left, BREAKAWAY, CARRIER_ACCEL);
  const room = Math.sqrt(Math.max(0, can * can - dx * dx));
  return room < OUT_ROOM ? Math.max(2, room * 0.7) : null;
};

/** The men the record names moved nearer where they do it (lineup.ts `nearer`). */
export const castDropback = (s: Setting): Setting => {
  const { down, hash } = s;
  let spots = s.spots;
  const move = (ids: readonly string[], to: Point) => {
    if (ids.length > 0) spots = nearer(spots, s.men, ids, to);
  };
  const toward = (x: number | null | undefined, lane: string | null | undefined): Point => {
    const r = laneRange(lane, hash);
    return [x ?? 8, clamp(lane === 'left' ? -12 : lane === 'right' ? 12 : 0, r)];
  };
  const beat = (k: string) => down.beats.find((b) => b.kind === k);
  const thrown = beat('throw');
  const ends = endingOf(down);
  if (thrown) {
    // Where it is caught: toward its lane, or near the sideline when he goes out after.
    const inFrom = outCatchIn(down);
    const lane = beat('catch') ? (ends?.beat.at?.lane ?? thrown.at?.lane) : thrown.at?.lane;
    const line = endAt('out', 0, lane, hash, 0)[1];
    const to: Point =
      inFrom !== null
        ? [thrown.at?.x ?? 8, clamp(line - sign(line) * inFrom, laneRange(thrown.at?.lane, hash))]
        : toward(thrown.at?.x, thrown.at?.lane);
    move(thrown.who, to);
    // Thrown too soon for him to get there from his place (a screen, a quick throw): he
    // lines up where a receiver nearer it would.
    const t = thrown.t ?? 2.5;
    const target = s.men.find((m) => m.team === 'offense' && thrown.who.includes(m.id));
    const from = target && spots.get(target.id)?.at;
    const reach = (m: Player) => runDistance(t + QUICK_SPARE, speedOf(m).top, RECEIVER_ACCEL);
    if (target && from && dist(from, to) > reach(target)) {
      const catches = (m: Player) => ['WR', 'TE', 'RB'].includes(m.group);
      spots = nearer(spots, s.men, [target.id], to, (mate, him) => catches(mate) && catches(him));
    }
  }
  // The man of the defense at the ball likewise: too far, he lines up where a back nearer
  // it would. An incomplete throw comes down near its target.
  const covers = (m: Player) => m.group === 'DB' || m.group === 'LB';
  const aimed = s.men.find((m) => m.team === 'offense' && thrown?.who.includes(m.id));
  const aimedAt = aimed && spots.get(aimed.id)?.at;
  for (const k of ['interception', 'incomplete']) {
    if (!thrown || !beat(k)) continue;
    const to: Point =
      k === 'incomplete' && aimedAt
        ? [thrown.at?.x ?? 8, clamp(aimedAt[1], laneRange(thrown.at?.lane, hash))]
        : toward(thrown.at?.x, thrown.at?.lane);
    move(beat(k)!.who, to);
    const t = thrown.t ?? 2.5;
    for (const m of s.men.filter((p) => p.team === 'defense' && beat(k)!.who.includes(p.id))) {
      const from = spots.get(m.id)?.at;
      if (
        from &&
        covers(m) &&
        dist(from, to) > runDistance(t + QUICK_SPARE, speedOf(m).top, RECEIVER_ACCEL)
      )
        spots = nearer(spots, s.men, [m.id], to, (mate, him) => covers(mate) && covers(him));
    }
  }
  // The men who make the tackle too, when they could not get there in the down's time.
  const ending = ends;
  if (ending) {
    // After a pick, the passing side's tacklers come from around where it was thrown.
    const picked = !!beat('interception');
    const to =
      picked && thrown
        ? toward(thrown.at?.x, thrown.at?.lane)
        : toward(ending.beat.at?.x, ending.beat.at?.lane);
    move(ending.beat.who, to);
    // On a scramble he is in coverage till it starts: whoever is nearest it.
    const most = beat('scramble')
      ? 0
      : TACKLER_PACE * Math.max(1, (down.length ?? 5) - TACKLE_SPARE);
    const catches = (m: Player) => ['WR', 'TE', 'RB'].includes(m.group);
    const side = picked ? 'offense' : 'defense';
    const may = picked ? catches : covers;
    for (const m of s.men.filter((p) => p.team === side && ending.beat.who.includes(p.id))) {
      const from = spots.get(m.id)?.at;
      if (from && may(m) && dist(from, to) > (picked ? 0 : most))
        spots = nearer(spots, s.men, [m.id], to, (mate, him) => may(mate) && may(him));
    }
  }
  return { ...s, spots };
};

/** Where a route breaks, by its charted name, for a man from `from` to the catch at `c`. */
const breakOf = (route: string | null | undefined, from: Point, c: Point): Point | null => {
  const r = (route ?? '').toUpperCase();
  const depth = c[0];
  if (depth < 2 || /SCREEN|FLAT|SWING|SHALLOW|DRAG/.test(r)) return null;
  if (/SLANT|CROSS|ANGLE/.test(r)) return [Math.min(2, depth), from[1]];
  if (/HITCH|CURL|COMEBACK/.test(r)) return [depth + 2, from[1] + (c[1] - from[1]) * 0.3];
  if (/OUT|IN|DIG/.test(r)) return [depth, from[1]];
  if (/POST|CORNER|WHEEL/.test(r)) return [depth * 0.55, from[1]];
  // A go, a seam or a fade, or anything else: a stem, then on to the ball.
  return Math.abs(c[1] - from[1]) < 3 ? null : [depth * 0.5, from[1]];
};

/** Deep zones by the coverage's name. */
const deepIn = (coverage: string | null | undefined): number => {
  const c = coverage ?? '';
  if (c.includes('0')) return 0;
  if (c.includes('1')) return 1;
  if (c.includes('3')) return 3;
  if (c.includes('4') || c.includes('6') || c.includes('quarters')) return 4;
  return 2;
};

const flightOf = (air: number): FlightKind => (air < 10 ? 'bullet' : air < 22 ? 'touch' : 'lob');

export const planDropback = (s: Setting, kind: Dropback): Plan | null => {
  const { down, men, spots, rng, qb, hash } = s;
  if (!qb) return null;
  const at = (m: Player) => spots.get(m.id)!.at;
  const byId = new Map(men.map((m) => [m.id, m]));
  const beat = (k: string) => down.beats.find((b) => b.kind === k);
  const offense = men.filter((m) => m.team === 'offense');
  const defense = men.filter((m) => m.team === 'defense');
  const ofSide = (ids: readonly string[], team: Player['team']) =>
    ids.flatMap((id) => {
      const m = byId.get(id);
      return m && m.team === team ? [m] : [];
    });
  const nearestTo = (from: readonly Player[], p: Point) =>
    from.reduce((a, b) => (dist(at(b), p) < dist(at(a), p) ? b : a));
  const snap = SET;
  const record = snap + Math.round((down.length ?? 5) * HZ) - DOWN_TO_WHISTLE;

  // The drop: five steps from under center, a step or two from the shotgun.
  const qbAt = at(qb);
  const shotgun = qbAt[0] < -3;
  // Sacked near the line, he gets no deeper than a step behind where he goes down.
  const sackX = kind === 'sack' ? beat('sack')?.at?.x : null;
  const deepest = shotgun ? qbAt[0] - 1.5 : -7;
  const full: Point = [
    sackX === null || sackX === undefined
      ? deepest
      : Math.max(deepest, Math.min(qbAt[0], Math.min(sackX, -0.5) - 1.5)),
    qbAt[1],
  ];
  const dropTicks = shotgun ? 30 : 60;

  // The throw, its time and where it comes down.
  const thrown = kind === 'pass' ? beat('throw') : undefined;
  if (kind === 'pass' && !thrown) return null;
  const caught = beat('catch');
  const picked = beat('interception');
  const target = thrown ? offense.find((m) => thrown.who.includes(m.id) && m !== qb) : undefined;
  // The target's top speed, and the defense's at the ball (`men.speedOf`).
  const top = target ? speedOf(target).top : 8.5;
  const backTop = (m: Player) => speedOf(m).top;
  let release = thrown
    ? Math.max(
        snap + TAKE + THROW_RELEASE + 4,
        snap + Math.round((thrown.t ?? rng.range(2.2, 2.9)) * HZ),
      )
    : Number.POSITIVE_INFINITY;
  const dropBy = Math.min(snap + TAKE + dropTicks, release - THROW_RELEASE);
  const pocket = lerp(qbAt, full, Math.min(1, (dropBy - snap - TAKE) / dropTicks));
  const air = thrown?.at?.x ?? 8;
  const lanes = laneRange(thrown?.at?.lane, hash);
  // Out of the pocket (as charted), he rolls toward the side he throws to, as far as the
  // time before the throw allows, and throws from there.
  const rollSide =
    thrown?.at?.lane === 'left' ? -1 : thrown?.at?.lane === 'right' ? 1 : s.seed % 2 ? 1 : -1;
  const rollRoom = (release - THROW_RELEASE - dropBy) / HZ - 0.3;
  const rollFar =
    kind === 'pass' && down.out_of_pocket
      ? Math.min(ROLL, runDistance(Math.max(0, rollRoom), ROLL_PACE, CARRIER_ACCEL))
      : 0;
  const [inL, inR] = laneRange(null, hash);
  const throwFrom: Point =
    rollFar >= ROLL_LEAST
      ? [pocket[0] + 0.5, clamp(pocket[1] + rollSide * rollFar, [inL + 3, inR - 3])]
      : pocket;
  const rolls = throwFrom !== pocket;
  const hand = add(throwFrom, [0.5, 0.3]);
  // Across, where the ball comes down: near whoever has to get there (the picker on a pick,
  // else the target), and near the sideline when he goes out a step or two after.
  const picker = ofSide(picked?.who ?? [], 'defense')[0];
  const ends = endingOf(down);
  const inFrom = outCatchIn(down);
  const outSide =
    inFrom !== null
      ? endAt('out', 0, caught ? ends?.beat.at?.lane : thrown?.at?.lane, hash, 0)[1]
      : null;
  // A lineman who knocks it down is at the line: it is thrown near him, not the target, when
  // he could not get to the target in time.
  const batter = ofSide(beat('incomplete')?.who ?? [], 'defense').find(
    (m) =>
      m.group === 'DL' &&
      (!target ||
        dist(at(m), [air, clamp(at(target)[1], lanes)]) >
          runDistance((release - snap) / HZ + QUICK_SPARE, speedOf(m).top, RECEIVER_ACCEL)),
  );
  const near = picker ?? batter ?? target;
  // Thrown away to the sideline; nearer, when the record's whistle leaves too little time for
  // the flight (its fastest), but on its side.
  const throwTimed = down.length !== null && !down.filled.includes('length');
  const awayLeft = (record + THROWAWAY_BEND * HZ - release) / HZ;
  const awayReach = Math.max(0, awayLeft) * FLIGHTS.bullet.speed * FASTEST;
  const awayTo = throwTimed
    ? Math.min(HALF_WIDTH, Math.sqrt(Math.max(0, awayReach ** 2 - (air - pocket[0]) ** 2)))
    : HALF_WIDTH;
  const cY =
    outSide !== null && inFrom !== null
      ? clamp(outSide - sign(outSide) * inFrom, lanes)
      : near
        ? clamp(at(near)[1] + rng.range(-3, 3), lanes)
        : clamp(sign(lanes[0] + lanes[1] || 1) * awayTo, lanes);
  // No farther across than the target gets by the time it comes down: a quick throw is
  // caught where he is, and he runs on to the sideline after.
  const flight = flightOf(air);
  const by = (release - snap - 4 + flightTicks(flight, hand, [air, cY], 1)) / HZ;
  const speeding = top / RECEIVER_ACCEL;
  const gets =
    by < speeding ? (RECEIVER_ACCEL * by * by) / 2 : (top * speeding) / 2 + top * (by - speeding);
  const from = target && !picker ? at(target) : null;
  const across = from ? Math.sqrt(Math.max(0, (gets - 1) ** 2 - (air - from[0]) ** 2)) : 0;
  const c: Point = [air, from ? clamp(clamp(cY, [from[1] - across, from[1] + across]), lanes) : cY];
  const reach = dist(hand, c);
  // His route as charted, unless it cannot get him there in time: then straight there.
  const usual = flightTicks(flight, hand, c, 1);
  const timeOf = (pts: readonly Point[]) =>
    snap +
    4 +
    (pts.length === 3 && sharp(pts[0]!, pts[1]!, pts[2]!)
      ? runTicks(dist(pts[0]!, pts[1]!), top, RECEIVER_ACCEL) +
        runTicks(dist(pts[1]!, pts[2]!), top, RECEIVER_ACCEL)
      : runTicks(
          pts.slice(1).reduce((n, p, i) => n + dist(pts[i]!, p), 0),
          top,
          RECEIVER_ACCEL,
        ));
  // A catch that goes out of bounds is caught on the way there: drifting, straight out about
  // where it is made; running, where the record leaves little time for the way (outCatchIn).
  // Any catch with a run after it the way his route already goes is made in stride, when he
  // is not there early to wait for it.
  const driftOf = (how: string, end: Point): number =>
    !caught
      ? 0
      : how !== 'out'
        ? dist(c, end) >= STRAIGHT_OUT && headed(end) > IN_STRIDE && arrival - natural <= ON_TIME
          ? CATCH_RUN
          : 0
        : Math.abs(end[0] - c[0]) < STRAIGHT_OUT
          ? CATCH_DRIFT
          : inFrom !== null && Math.abs(end[0] - c[0]) >= OUT_NEAR && headed(end) > 0.5
            ? CATCH_RUN
            : 0;
  // How nearly his way to the catch heads where he goes after it (the cosine).
  const headed = (end: Point): number => {
    const from = path.at(-2);
    if (!from || dist(from, c) < 0.1 || dist(c, end) < 0.1) return 0;
    const a = sub(c, from);
    const b = sub(end, c);
    return (a[0] * b[0] + a[1] * b[1]) / (dist(from, c) * dist(c, end));
  };
  // The time the carry after it takes (to the sideline, going out), or the ball's after an
  // incompletion.
  const endX = endingOf(down)?.beat.at?.x;
  const following =
    endX === undefined || endX === null
      ? flightTicks('loose', c, add(c, [1.5, 0]), 1)
      : outSide !== null
        ? 16 + runTicks(dist(c, [endX, outSide]), BREAKAWAY, CARRIER_ACCEL)
        : 16 + runTicks(Math.abs(endX - air) + 1.5, RUN_PACE, 6);
  // The charted route, unless it would leave too little time for what follows.
  const charted = target ? breakOf(down.route, at(target), c) : null;
  const late = (pts: readonly Point[]) =>
    timeOf(pts) > Math.max(release + usual, record - Math.max(60, following));
  // A drop (as charted) comes down in his hands: he goes straight to it and is set for it,
  // whatever his route (off a break he could be a step or two from it).
  const dropped = !!down.drop && !!beat('incomplete') && !picked && !!target;
  const route = target && charted && !late([at(target), charted, c]) && !dropped ? charted : null;
  const path = target ? (route ? [at(target), route, c] : [at(target), c]) : [];
  const pathLength = path.slice(1).reduce((n, p, i) => n + dist(path[i]!, p), 0);
  const natural = target ? timeOf(path) : snap;
  const fastest = flightTicks(flight, hand, c, 1, FLIGHTS[flight].speed * FASTEST);
  // A short one may be lofted to wait for him, up to `SOFTEST` ticks in the air.
  const slowest = Math.max(SOFTEST, Math.round((reach / (FLIGHTS[flight].speed * SLOWEST)) * HZ));
  // The men of the defense at the ball (the pick, a breakup) sit deeper than it, and come
  // forward to it as it comes.
  const incomplete = beat('incomplete');
  const atBall = [
    ...ofSide(picked?.who ?? [], 'defense'),
    ...ofSide(incomplete?.who ?? [], 'defense'),
  ];
  if (picked && !ofSide(picked.who, 'defense').length) {
    const backs = defense.filter((m) => m.group !== 'DL');
    atBall.unshift(nearestTo(backs.length ? backs : defense, c));
  }
  // A contested ball (as charted) with nobody of the defense named at it: the nearest man
  // in coverage who can be there when it comes down goes up for it with the target.
  const tackling = endingOf(down)?.beat.who ?? [];
  const contester =
    down.contested && target && !picked && atBall.length === 0
      ? defense
          .filter(
            (m) =>
              m.group !== 'DL' &&
              !down.qb_hit.includes(m.id) &&
              !tackling.includes(m.id) &&
              snap + 6 + runTicks(dist(at(m), c), backTop(m), RECEIVER_ACCEL) <= release + usual,
          )
          .sort((a, b) => dist(at(a), c) - dist(at(b), c))[0]
      : undefined;
  // One too far to sit there before the throw goes straight for the ball, and a lineman
  // always; one who sits breaks on it as it is thrown.
  const sitOf = (i: number): Point => [c[0] + 2.5, c[1] + (i % 2 ? -1 : 1)];
  const go = (m: Player, from: Point, to: Point) =>
    runTicks(dist(from, to), backTop(m), RECEIVER_ACCEL);
  const sits = atBall.map(
    (m, i) => m.group !== 'DL' && snap + 6 + go(m, at(m), sitOf(i)) <= release,
  );
  const theirs = atBall.map((m, i) =>
    sits[i]
      ? Math.max(snap + 6 + go(m, at(m), sitOf(i)) + go(m, sitOf(i), c), release + 12)
      : snap + 6 + go(m, at(m), c),
  );
  // As the throw allows, it comes down when the men get there; sooner when the record's
  // whistle leaves too little time for what follows.
  // On a pick the target may be late: it is the picker who must be there.
  // Thrown away from him, it may come down a step or two ahead of him.
  const ready = Math.max(
    target && !picked ? natural + (dropped ? DROP_SET : incomplete ? -OVERTHROWN : 0) : 0,
    ...theirs,
  );
  let arrival = Math.max(release + usual, ready);
  if (arrival > record - following)
    arrival = Math.max(record - following, release + fastest, ready);
  if (arrival - release > slowest) release = arrival - slowest;
  const speed = reach / Math.max(1 / HZ, (arrival - release) / HZ);

  // Ticks a rusher takes from shedding his block to get to a point: his move, then from a
  // stand at his own pace, from about where the rush has taken him.
  const fromRush = (m: Player, p: Point) =>
    SHED_MOVE + runTicks(dist(lerp(at(m), full, 0.4), p), speedOf(m).top, speedOf(m).accel);

  // Who rushes and who protects.
  const sacked = beat('sack');
  const want = Math.max(3, Math.min(8, down.look.rushers ?? 4));
  const named = ofSide([...(sacked?.who ?? []), ...down.qb_hit], 'defense').filter(
    (m) => !atBall.includes(m),
  );
  const byFront = (m: Player) => at(m)[0] + Math.abs(at(m)[1]) * 0.3;
  const rushers = [...named];
  // A man the record has make the tackle after a catch drops to cover, rather than rush
  // himself out of it: a back always, a lineman when it is caught past the line (a zone
  // exchange) or too far from it to get there from the rush by the whistle.
  const catchTacklers = kind === 'pass' && !picked ? (endingOf(down)?.beat.who ?? []) : [];
  const tackleAt: Point = [endingOf(down)?.beat.at?.x ?? c[0], c[1]];
  const stays = (m: Player) =>
    catchTacklers.includes(m.id) &&
    (m.group !== 'DL' || c[0] >= DROP_PAST || fromRush(m, tackleAt) > record - release - FAR_SPARE);
  for (const g of ['DL', 'LB', 'DB'] as const)
    for (const m of defense.filter((d) => d.group === g).sort((a, b) => byFront(a) - byFront(b)))
      if (
        rushers.length < want &&
        !rushers.includes(m) &&
        !atBall.includes(m) &&
        m !== contester &&
        !stays(m)
      )
        rushers.push(m);
  const covers = defense.filter((m) => !rushers.includes(m));
  const protect = offense.filter((m) => m.group === 'OL');
  const extra = rushers.length - protect.length;
  const spare = offense
    .filter((m) => (m.group === 'RB' || m.group === 'TE') && m !== target)
    .sort((a, b) => dist(at(a), qbAt) - dist(at(b), qbAt));
  for (const m of spare.slice(0, Math.max(0, extra))) protect.push(m);
  const runners = offense.filter((m) => m !== qb && !protect.includes(m));
  const pairOf = new Map<string, Player>();
  const free = new Set(protect.map((m) => m.id));
  for (const r of [...rushers].sort((a, b) => Math.abs(at(a)[1]) - Math.abs(at(b)[1]))) {
    const mine = protect
      .filter((p) => free.has(p.id))
      .sort((a, b) => Math.abs(at(a)[1] - at(r)[1]) - Math.abs(at(b)[1] - at(r)[1]))[0];
    if (!mine) continue;
    free.delete(mine.id);
    pairOf.set(r.id, mine);
    pairOf.set(mine.id, r);
  }

  // How it ends: the carry after the ball, the sack, or the scramble.
  const ending = endingOf(down);
  const tackle = ending?.beat;
  // Out of bounds or in, he slows to fit only a length the record really timed.
  const timed = !down.filled.includes('length');
  const how = ending?.how ?? 'tackle';
  // A hitch's target comes back to the ball, unless the record has him gain ground after it
  // sooner than he could stop and turn: then he is caught going on.
  const gains = (tackle?.at?.x ?? -Infinity) > c[0] + 0.5 && record - arrival < TURN_ROOM;
  const comesBack = !!route && !!target && sharp(at(target), route, c) && !gains;
  // The men the record has bring him down; out of bounds, the nearest forces him; nobody
  // stops a score.
  // None named: the nearest of them not rushing, if any is.
  const stoppers = (named: Player[], foes: Player[], at: Point): Player[] => {
    if (how === 'score') return [];
    if (named.length) return named;
    const free = foes.filter((m) => !rushers.includes(m));
    return [nearestTo(free.length ? free : foes, at)];
  };
  let carrier: Player | null = null;
  let carry: Finish | null = null;
  let carryFrom = 0;
  let tacklers: Player[] = [];
  let escape = Number.POSITIVE_INFINITY;
  let out: Point = pocket;
  // Where a tackler is about when the carry starts: the men at the ball are there.
  // Where a man is about when the carry starts: at the ball if he is in on the catch; a man
  // in coverage as far toward it as he can run from the snap; a rusher still deep in it.
  const estimate = (m: Player, p: Point) => {
    if (m === target || atBall.includes(m)) return c;
    if (rushers.includes(m)) return lerp(at(m), p, 0.6);
    const d = dist(at(m), p);
    const can = (TACKLER_PACE * Math.max(0, arrival + 6 - snap - 20)) / HZ;
    return lerp(at(m), p, Math.max(0, Math.min(d - 1.5, can)) / Math.max(d, 0.01));
  };
  if (
    kind === 'pass' &&
    (caught || picked) &&
    tackle?.at?.x !== undefined &&
    tackle.at.x !== null
  ) {
    const catcher = caught ? target : atBall[0];
    if (!catcher) return null;
    carrier = catcher;
    const foes = catcher.team === 'offense' ? defense : offense;
    const lane = caught ? tackle.at.lane : null;
    // Caught on or over the goal line, it scores where it is caught.
    const inZone = how === 'score' && caught && c[0] >= tackle.at.x - 0.5;
    // He goes on across the field as the record's time after the catch allows: none, when it
    // leaves none.
    const driftRoom = Math.min(1, Math.max(0, (record - arrival - DRIFT_FROM) / DRIFT_OVER));
    const end: Point = inZone
      ? [c[0] + 0.6, c[1]]
      : endAt(
          how,
          tackle.at.x,
          lane,
          hash,
          c[1] + rng.range(-4, 4) * (caught ? 0.6 : 1) * driftRoom,
        );
    const them = ofSide(tackle.who, catcher.team === 'offense' ? 'defense' : 'offense');
    tacklers = stoppers(
      them,
      foes.filter((m) => m !== qb),
      end,
    );
    carryFrom = arrival + 6;
    // Caught coming back from the break of his route (a hitch), he is still going back.
    const comeback =
      how === 'tackle' && route && comesBack && dist(route, c) > 0.1
        ? scale(sub(c, route), COMEBACK / dist(route, c))
        : undefined;
    // A pick's man is still going the way he came to it.
    const came = sits[0] ? sitOf(0) : at(catcher);
    const pickedMoving =
      dist(came, c) > 0.1 ? scale(sub(c, came), PICK_DRIFT / dist(came, c)) : undefined;
    carry = finish({
      from: c,
      start: carryFrom,
      end,
      tacklers: tacklers.map((m) => estimate(m, c)),
      paces: tacklers.map((m) => speedOf(m).top),
      record: how === 'tackle' || timed ? record : null,
      how,
      // Free of the men about him, at his own top speed; going out, on the way there as planned.
      top: how === 'out' ? undefined : speedOf(catcher).top,
      moving: driftOf(how, end)
        ? scale(sub(end, c), driftOf(how, end) / Math.max(0.1, dist(c, end)))
        : picked
          ? pickedMoving
          : comeback,
    });
    // A rusher the record has make the tackle starts for it at the throw: too far to get
    // there by the time the record has him, the down is not drawn yet.
    const far = them.some(
      (m) => rushers.includes(m) && fromRush(m, carry!.contact) > carry!.downTick - release,
    );
    if (far) return null;
  } else if (kind === 'pass' && !beat('incomplete')) return null;
  if (kind === 'sack') {
    const x = sacked?.at?.x;
    if (x === undefined || x === null) return null;
    carrier = qb;
    const them = ofSide(sacked!.who, 'defense');
    tacklers = them.length ? them : [nearestTo(defense, pocket)];
    const end: Point = [Math.min(x, -0.5), pocket[1] + rng.range(-1.5, 1.5)];
    carryFrom = snap + TAKE + dropTicks + 10;
    carry = finish({
      from: pocket,
      start: carryFrom,
      end,
      tacklers: tacklers.map((m) => lerp(at(m), pocket, 0.3)),
      record,
      pushed: [-1, 0],
    });
  }
  if (kind === 'scramble') {
    const x = tackle?.at?.x;
    if (x === undefined || x === null) return null;
    carrier = qb;
    const side = tackle!.at!.lane === 'left' ? -1 : tackle!.at!.lane === 'right' ? 1 : 0;
    const prefer = pocket[1] + side * rng.range(4, 10) + rng.range(-1, 1);
    const end = endAt(how, x, tackle!.at!.lane, hash, prefer);
    out = [pocket[0] + 1, pocket[1] + (side || sign(end[1] - pocket[1])) * 3.5];
    tacklers = stoppers(ofSide(tackle!.who, 'defense'), defense, end);
    const earliest = snap + TAKE + dropTicks + 30;
    const toOut = runTicks(dist(pocket, out), RUN_PACE, 6);
    const plan = (go: number) =>
      finish({
        from: out,
        start: go + toOut,
        end,
        tacklers: tacklers.map((m) => estimate(m, end)),
        paces: tacklers.map((m) => speedOf(m).top),
        record: how === 'tackle' || timed ? record : null,
        how,
      });
    let first = plan(earliest);
    const lag = first.meet - (earliest + toOut + runTicks(dist(out, first.contact), RUN_PACE, 6));
    escape = Math.min(snap + Math.round(4.5 * HZ), earliest + Math.max(0, lag - 10));
    first = plan(escape);
    carryFrom = escape + toOut;
    carry = first;
  }
  // An incomplete ball comes down past him; a dropped one at his feet.
  const wobble = rng.range(-1, 1);
  const land: Point = dropped ? add(c, [0.5, wobble * 0.5]) : add(c, [1.5, wobble]);
  const landTicks = flightTicks('loose', c, land, 1);
  const whistle = carry
    ? carry.whistle
    : Math.max(arrival + landTicks + DOWN_TO_WHISTLE, record + DOWN_TO_WHISTLE);
  // The pass rush gives way: at the throw, the sack, or the scramble.
  const rushEnds = Math.min(release, escape, kind === 'sack' && carry ? carry.meet : Infinity);

  // A man the record has hit the passer on a throw gets to him just after it leaves: the
  // first it names who is rushing and has no tackle to make after.
  const hitter =
    kind === 'pass' && !tacklers.includes(qb)
      ? ofSide(down.qb_hit, 'defense').find((m) => rushers.includes(m) && !tacklers.includes(m))
      : undefined;
  const hitAt = release + HIT_AFTER;
  const hitFrom = hitter
    ? Math.max(snap + 20, hitAt - fromRush(hitter, throwFrom) - (rolls ? 12 : 0))
    : 0;
  // A play fake (as charted): the nearest back who is not the target comes across the
  // quarterback, who shows him the ball before he drops; the linebackers step up at it. Not
  // when the throw comes too soon for one.
  const fakeTick = snap + (shotgun ? FAKE_GUN : FAKE_UNDER);
  const faker =
    down.concept === 'play action' &&
    release - THROW_RELEASE >= snap + (shotgun ? FAKE_ROOM_GUN : FAKE_ROOM_UNDER)
      ? offense
          .filter((m) => m.group === 'RB' && m !== target && m !== qb)
          .sort((a, b) => dist(at(a), qbAt) - dist(at(b), qbAt))[0]
      : undefined;
  const fakeSide = faker ? sign(at(faker)[1] - qbAt[1] || (s.seed % 2 ? 1 : -1)) : 1;
  const fakeAt: Point = shotgun ? qbAt : [qbAt[0] - 2.5, qbAt[1] + 0.5 * fakeSide];
  const fakeMesh: Point = shotgun
    ? [qbAt[0] + 0.9, qbAt[1]]
    : [fakeAt[0] - 0.2, fakeAt[1] + 0.8 * fakeSide];
  const fakeOn: Point = shotgun ? [-0.8, qbAt[1] - 2 * fakeSide] : [-0.8, fakeMesh[1] + fakeSide];
  const fakeDrop = faker ? Math.min(Math.max(dropBy, fakeTick + 24), release - THROW_RELEASE) : 0;
  // A screen: the two linemen nearest it leave the rush before the throw and get out in
  // front of the man it goes to.
  const screeners =
    kind === 'pass' &&
    caught &&
    target &&
    c[0] < 3 &&
    (down.concept === 'screen' || /SCREEN/i.test(down.route ?? ''))
      ? protect
          .filter((m) => m.group === 'OL' && m !== s.center)
          .sort((a, b) => Math.abs(at(a)[1] - c[1]) - Math.abs(at(b)[1] - c[1]))
          .slice(0, 2)
      : [];
  const screenLeave = Math.max(snap + 30, release - SCREEN_LEAVE);
  const screening = (m: Player | undefined, t: number) =>
    m !== undefined && t >= screenLeave && screeners.includes(m);

  // A man's man in man coverage; a zone's spot otherwise.
  const man = down.look.man === true || /man|cover 0|cover 1/.test(down.look.coverage ?? '');
  const covering = new Map<string, Player>();
  // The men the record has bring down the catch cover where they meet him, a zone just past
  // it, even in man: on a man, one may be carried the wrong way to turn in time. On a
  // scramble, likewise past where it ends.
  const chasers =
    carrier && carrier.team === 'offense' && (carrier !== qb || kind === 'scramble')
      ? tacklers.filter((m) => covers.includes(m))
      : [];
  // After a catch, just past where he is met (a screen tackled downfield): coming from deep,
  // he stops in front of him rather than running on past.
  const chaseAt: Point =
    kind === 'scramble' && carry
      ? add(carry.end, [SPY_PAST, 0])
      : carry && carrier !== qb
        ? carry.contact
        : c;
  if (man) {
    const left = covers.filter((d) => !chasers.includes(d));
    const open = runners.filter((r) => !(r === target && chasers[0]));
    for (const r of [...open].sort((a, b) => Math.abs(at(b)[1]) - Math.abs(at(a)[1]))) {
      const fits = left.filter((d) => (r.group === 'WR' ? d.group === 'DB' : true));
      const pool = fits.length ? fits : left;
      if (!pool.length) break;
      const d = pool.reduce((a, b) =>
        Math.abs(at(b)[1] - at(r)[1]) < Math.abs(at(a)[1] - at(r)[1]) ? b : a,
      );
      covering.set(d.id, r);
      left.splice(left.indexOf(d), 1);
    }
  }
  const zoned = covers.filter((d) => !covering.has(d.id)).sort((a, b) => at(b)[0] - at(a)[0]);
  const deep = Math.min(
    zoned.length,
    man ? Math.min(1, deepIn(down.look.coverage)) : deepIn(down.look.coverage),
  );
  const [fieldL, fieldR] = laneRange(null, hash);
  const zoneOf = new Map<string, Point>();
  zoned.forEach((d, i) => {
    if (i < deep) {
      const y = fieldL + ((i + 0.5) / deep) * (fieldR - fieldL);
      zoneOf.set(d.id, [rng.range(14, 18), clamp(y, [fieldL + 4, fieldR - 4])]);
    } else zoneOf.set(d.id, [rng.range(6, 9), clamp(at(d)[1] * 0.8, [fieldL + 3, fieldR - 3])]);
  });
  chasers.forEach((d, i) => {
    if (!covering.has(d.id))
      zoneOf.set(d.id, [chaseAt[0] + CHASE_PAST, clamp(chaseAt[1] + i * 2, [fieldL, fieldR])]);
  });

  const minds = new Map<string, KindMind>();
  const ballAt = (all: ReadonlyMap<string, Body>, t: number): Point => {
    if (t >= release && t < arrival) return c;
    const h = holder(t);
    return (h && all.get(h)?.at) || c;
  };
  const after = (m: Player, t: number, me: Body, all: ReadonlyMap<string, Body>) => {
    // Once the ball is caught or he has run with it: the end of the carry.
    if (!carry || !carrier || t < carryFrom) return null;
    if (m === carrier) return carrierMind(carry, add(carry.end, carry.toward))(t, me);
    const ball = all.get(carrier.id)!.at;
    if (tacklers.includes(m)) return tacklerMind(carry, speedOf(m).top)(t, me, ball);
    if (m.team !== carrier.team) return pursuerMind(carry, 7)(t, me, ball);
    if (kind === 'sack') return t < carry.whistle ? { to: me.at, face: ball } : null;
    return teammateMind(carry, protect.includes(m) ? TRAIL_PACE : undefined)(t, me, ball);
  };

  // The quarterback.
  const qbFace = c;
  minds.set(qb.id, (t, me, all): Intent | null => {
    const set = atSet(s, qb, t, snap);
    if (set) return set;
    if (t < snap + TAKE) return { act: { state: 'takeSnap', since: snap } };
    if (carrier === qb && carry) {
      if (t >= carryFrom) return carrierMind(carry, add(carry.end, carry.toward))(t, me);
      if (t >= escape) return { to: out, pace: RUN_PACE, carry: true };
      if (kind === 'sack' && t >= dropBy)
        return { to: pocket, act: { state: 'pocket', since: dropBy }, face: 'E' };
    }
    if (faker && t < fakeTick + 10) {
      if (t < fakeTick - GIVE) return { to: fakeAt, by: fakeTick - GIVE, face: fakeMesh };
      return { to: fakeAt, act: { state: 'handoff', since: fakeTick - GIVE }, face: fakeMesh };
    }
    const dropEnd = faker ? fakeDrop : dropBy;
    if (t < dropEnd)
      return { to: pocket, by: dropEnd, act: { state: 'drop', since: snap + TAKE }, face: 'E' };
    if (t < release - THROW_RELEASE)
      return rolls
        ? { to: throwFrom, pace: ROLL_PACE, carry: true }
        : { to: pocket, act: { state: 'pocket', since: dropEnd }, face: 'E' };
    // Hit as he lets it go (as charted), if the man got there: down, and up again.
    const hit = hitter && t >= hitAt ? all.get(hitter.id) : undefined;
    if (hit && t < hitAt + HIT_FALL + HIT_LIES + HIT_UP && dist(hit.at, me.at) < HIT_NEAR + 1) {
      if (t < hitAt + HIT_FALL)
        return { act: { state: 'tackled', since: hitAt }, to: me.at, accel: HIT };
      if (t < hitAt + HIT_FALL + HIT_LIES)
        return { act: { state: 'down', since: hitAt + HIT_FALL } };
      return { act: { state: 'getUp', since: hitAt + HIT_FALL + HIT_LIES } };
    }
    if (t < release + 20)
      return {
        to: throwFrom,
        act: { state: 'throw', since: release - THROW_RELEASE },
        face: qbFace,
      };
    // Picked off, he goes after the man with it, the tackle his if the record says so.
    const own = carrier && carrier.team !== qb.team ? after(qb, t, me, all) : null;
    if (own) return own;
    if (t >= whistle) return null;
    return { to: me.at, face: ballAt(all, t) };
  });

  // The line, and the backs and ends kept in: set, then a man each.
  const setOf = (m: Player): Point => [at(m)[0] - 1.3, at(m)[1] * 1.08];
  for (const m of protect) {
    const go = snap + rng.int(1, 4);
    const leave = rushEnds + rng.int(10, 40);
    // From the same draw as his leaving, so the down's other choices stay as they were.
    const follows =
      release + TRAIL_REACT[0] + ((leave - rushEnds) % (TRAIL_REACT[1] - TRAIL_REACT[0] + 1));
    minds.set(m.id, (t, me, all) => {
      const set = atSet(s, m, t, snap);
      if (set) return set;
      // A screen's linemen let their men go and get out in front of it.
      if (screening(m, t) && t < carryFrom) {
        const i = screeners.indexOf(m);
        return { to: add(c, [2 + i * 1.5, i ? 1.8 : -1.8]), by: arrival };
      }
      if (t < rushEnds) {
        if (t < go) return { to: me.at, face: 'E' };
        const him = pairOf.get(m.id);
        const them = him ? all.get(him.id)!.at : null;
        if (them && dist(them, me.at) < ENGAGED + 0.4) {
          const to = add(them, [-ENGAGED, 0]);
          return { to, pace: 1.5, act: { state: 'block', since: snap + 6 }, face: 'E' };
        }
        const sunk = Math.min(1.2, Math.max(0, (t - snap) / HZ) * 0.35);
        const spot = add(setOf(m), [-sunk, 0]);
        return { to: spot, pace: 3, act: { state: 'passSet', since: go }, face: 'E' };
      }
      const own = after(m, t, me, all);
      if (own) return own;
      if (t >= whistle) return null;
      const ball = ballAt(all, t);
      // Once it is thrown, after it: to where it comes down, and the man with it; till it is dead.
      if (kind === 'pass' && t >= follows)
        return t < arrival + landTicks || carry
          ? trail(me.at, ball, TRAIL_PACE)
          : { to: me.at, face: ball };
      if (t >= leave) return { to: add(me.at, [0.5, 0]), pace: 2, face: ball };
      return { to: me.at, face: ball };
    });
  }

  // The rush.
  const shedAt = new Map<string, number>();
  if (carry && carrier?.team === 'offense')
    for (const m of tacklers)
      if (rushers.includes(m) && pairOf.has(m.id)) {
        shedAt.set(
          m.id,
          Math.max(snap + 30, Math.min(carry.meet - fromRush(m, carry.contact), rushEnds)),
        );
      }
  for (const m of rushers) {
    const blocker = pairOf.get(m.id);
    const shed = shedAt.get(m.id);
    const hurry = kind === 'pass' ? release + (down.pressure ? 2 : 18) : rushEnds + 10;
    minds.set(m.id, (t, me, all) => {
      const set = atSet(s, m, t, snap);
      if (set) return set;
      const qbNow = all.get(qb.id)!.at;
      if (shed !== undefined && t >= shed && t < shed + SHED_MOVE)
        return { act: { state: 'rushMove', since: shed }, to: me.at, face: qbNow };
      // The man who hits the passer: off his block in time, at him, on him, and up again.
      if (m === hitter && t >= hitFrom && t < hitAt + HIT_FALL + HIT_LIES + HIT_UP) {
        if (blocker && t < hitFrom + SHED_MOVE)
          return { act: { state: 'rushMove', since: hitFrom }, to: me.at, face: qbNow };
        if (t < hitAt) return { to: qbNow, by: hitAt, through: true, face: qbNow };
        if (dist(me.at, qbNow) > HIT_NEAR + 1) return { to: me.at, face: ballAt(all, t) };
        if (t < hitAt + HIT_FALL)
          return { act: { state: 'tackle', since: hitAt - 8 }, to: qbNow, accel: HIT };
        if (t < hitAt + HIT_FALL + HIT_LIES)
          return { act: { state: 'down', since: hitAt + HIT_FALL } };
        return { act: { state: 'getUp', since: hitAt + HIT_FALL + HIT_LIES } };
      }
      const loose = (shed !== undefined && t >= shed) || screening(blocker, t);
      if (blocker && !loose && t < rushEnds) {
        const them = all.get(blocker.id)!.at;
        const into = add(them, [ENGAGED, 0]);
        if (dist(them, me.at) < ENGAGED + 0.4)
          return { to: into, pace: 1.5, act: { state: 'drive', since: snap + 6 }, face: 'W' };
        return { to: into, pace: 5 };
      }
      const own = after(m, t, me, all);
      if (own) return own;
      if (t >= whistle) return null;
      // The record's tackler: once it is thrown, after the catch.
      if (carry && tacklers.includes(m) && t >= release && kind === 'pass')
        return tacklerMind(carry, speedOf(m).top)(t, me, ballAt(all, t));
      if (t >= rushEnds && !loose) return { to: me.at, face: ballAt(all, t) };
      // Free: at the passer.
      if (t < hurry) return { to: add(qbNow, [1.2, 0]), by: hurry, face: qbNow };
      return { to: add(qbNow, [1.2, 0]), pace: 2, face: qbNow };
    });
  }

  // The routes: the target's to the ball, the rest to their depths, then to the ball.
  const holdAt = arrival - Math.min(30, Math.max(0, arrival - natural) / 2);
  const targetLegs: Leg[] = target
    ? [
        ...(route
          ? [
              {
                to: route,
                // His share of the time by the ground, but at the break in time to turn
                // there and get to the ball from a stand.
                by: Math.min(
                  snap +
                    4 +
                    Math.round(
                      ((holdAt - snap - 4) * dist(at(target), route)) / Math.max(0.1, pathLength),
                    ),
                  comesBack
                    ? holdAt - runTicks(dist(route, c), top, RECEIVER_ACCEL)
                    : Number.POSITIVE_INFINITY,
                ),
              },
            ]
          : []),
        { to: c, by: Math.round(holdAt) },
        { to: c, by: arrival },
      ]
    : [];
  // The other routes work together: a combination for the men on each side of the ball,
  // outermost first; a back swings out or sits over the ball. One that would end where the
  // ball comes down runs deep instead.
  const routeOf = new Map<string, Route>();
  for (const k of [-1, 1] as const) {
    const side = runners
      .filter((m) => m.group !== 'RB' && sign(at(m)[1] || 1) === k)
      .sort((a, b) => Math.abs(at(b)[1]) - Math.abs(at(a)[1]));
    const combos = COMBOS[Math.min(3, side.length)]!;
    const combo = combos.length ? combos[rng.int(0, combos.length - 1)]! : [];
    side.forEach((m, i) => routeOf.set(m.id, ROUTES[combo[Math.min(i, combo.length - 1)]!]));
  }
  // He goes up for a contested ball.
  const leaps = !!contester && !!target;
  const reachFor = leaps ? LEAP_REACH : CATCH_REACH;
  for (const m of runners) {
    const start = at(m);
    const out = sign(start[1] || 1);
    const swing = rng.next() < 0.5;
    const given: Route =
      routeOf.get(m.id) ??
      (swing ? { depth: -1, to: [1.5, 9] } : { depth: 2, to: [3.5, -Math.abs(start[1]) * 0.5] });
    const ends = (r: Route): Point => [
      r.to[0],
      clamp(start[1] + out * r.to[1], [fieldL + 2, fieldR - 2]),
    ];
    const mine = m !== target && dist(ends(given), c) < 4 ? ROUTES.go : given;
    const drawn = mine.depth;
    const wide = ends(mine)[1];
    // One the record has make the tackle after a pick runs short of where it is thrown, and
    // drifts toward it, so he is near enough to get back.
    const back = picked && tacklers.includes(m);
    const depth = back ? Math.max(1, Math.min(drawn, c[0] - PICK_SHORT)) : drawn;
    const turn: Point = [depth, start[1]];
    const away: Point = back ? [depth + 2, lerp([0, start[1]], c, 0.5)[1]] : [mine.to[0], wide];
    const go = snap + rng.int(2, 6);
    minds.set(m.id, (t, me, all) => {
      const set = atSet(s, m, t, snap);
      if (set) return set;
      const own = after(m, t, me, all);
      if (own) return own;
      if (t >= whistle) return null;
      if (m === target) {
        // Going out of bounds after it, he catches it on his way there.
        if (t >= arrival - reachFor && t < arrival + 24 && (caught || !picked)) {
          const drift = carry && t >= arrival ? driftOf(carry.how, carry.end) : 0;
          return {
            to: drift ? carry!.end : c,
            pace: drift || undefined,
            act: { state: leaps ? 'jumpCatch' : 'catch', since: arrival - reachFor },
            face: hand,
          };
        }
        if (t < arrival)
          return {
            ...keep(targetLegs, t, top, me.at),
            face: t > release ? hand : undefined,
          };
        return { to: me.at, face: ballAt(all, t) };
      }
      if (t < go) return { to: me.at };
      if (t >= release) return { to: lerp(me.at, c, 0.3), pace: 4, face: ballAt(all, t) };
      if (me.at[0] < depth - 0.5 && dist(me.at, away) > dist(turn, away))
        return { to: turn, through: true };
      return { to: away, pace: 7 };
    });
  }

  // The coverage: on his man, or to his spot and on whoever comes into it; then the ball.
  const catcher = kind === 'pass' && picked ? carrier : null;
  for (const m of covers) {
    const his = covering.get(m.id);
    const zone = zoneOf.get(m.id);
    const inside = -sign(at(m)[1] || 1);
    const bites =
      !!faker &&
      m.group === 'LB' &&
      !tacklers.includes(m) &&
      !atBall.includes(m) &&
      m !== contester;
    minds.set(m.id, (t, me, all) => {
      const set = atSet(s, m, t, snap);
      if (set) return set;
      const own = after(m, t, me, all);
      if (own) return own;
      if (t >= whistle) return null;
      const ball = ballAt(all, t);
      const i = atBall.indexOf(m);
      if (i >= 0 && t < arrival + 20) {
        const sit = sitOf(i);
        if (m === catcher && t >= arrival - CATCH_REACH)
          return { to: c, act: { state: 'catch', since: arrival - CATCH_REACH }, face: hand };
        if (m !== catcher && t >= arrival - 8) {
          const act = { state: 'batDown', since: arrival - 8 };
          return { to: add(c, [0.6, 0]), act, face: hand };
        }
        const near = m === catcher ? c : add(c, [0.8, 0.4]);
        const by = m === catcher ? arrival - 2 : arrival - 8;
        if (t >= release || !sits[i] || dist(me.at, sit) < 1) return { to: near, by, face: hand };
        return { to: sit, by: release, face: ball };
      }
      if (m === contester && t >= release && t < arrival + 14) {
        const near = add(c, [0.7, 0.4]);
        if (t < arrival - 8) return { to: near, by: arrival - 8, face: hand };
        return { to: near, act: { state: 'batDown', since: arrival - 8 }, face: hand };
      }
      if (t >= release && chasers.includes(m)) return { to: add(c, [1.5, 0]), face: ball };
      if (bites && t >= snap + 8 && t < fakeTick + 6)
        return { to: add(at(m), [-BITE, 0]), pace: 4, face: all.get(qb.id)!.at };
      if (t >= release) {
        const near = dist(me.at, c) < 15;
        return { to: add(c, [1.2, 0]), pace: near ? 8 : 4, face: ball };
      }
      if (his) {
        const them = all.get(his.id)!.at;
        return { to: add(them, [1.2, inside * 0.6]), face: t > snap + 30 ? ball : undefined };
      }
      if (zone) {
        if (dist(me.at, zone) > 1.5 && t < snap + 90) return { to: zone, face: ball };
        const there = runners
          .map((r) => all.get(r.id)!.at)
          .filter((p) => dist(p, zone) < 7)
          .sort((a, b) => dist(a, zone) - dist(b, zone))[0];
        return { to: there ? lerp(zone, there, 0.4) : zone, pace: 5, face: ball };
      }
      return { to: me.at, face: ball };
    });
  }

  // The ball: the center's, the passer's, in the air, then caught, or down and bouncing.
  const catchHolder = carrier && carrier !== qb ? carrier.id : null;
  function holder(t: number): string | null {
    if (t < snap) return s.center.id;
    if (t < release) return qb!.id;
    if (t < arrival) return null;
    return catchHolder;
  }
  const facing = facingOf(c[0] - hand[0], c[1] - hand[1]);
  const events: StripEvent[] = [];
  if (kind === 'pass') {
    events.push({ tick: release, kind: 'throw', text: 'throw' });
    events.push({
      tick: arrival,
      kind: caught ? 'catch' : picked ? 'interception' : 'incomplete',
      text: caught ? 'caught' : picked ? 'picked off' : 'incomplete',
    });
  }
  if (kind === 'sack' && carry) events.push({ tick: carry.meet, kind: 'sack', text: 'sack' });
  if (kind === 'scramble') events.push({ tick: escape, kind: 'scramble', text: 'scramble' });
  if (carry) events.push(...endEvent(carry));
  // The feats the record names: the sack, the pick, a breakup.
  const feats: FeatSpan[] = [];
  const feat = (kind: FeatSpan['kind'], by: Player | undefined, from: number, to: number) => {
    if (by) feats.push({ kind, label: featLabel(kind, false), by: by.id, from, to });
  };
  if (kind === 'sack' && carry) feat('sack', tacklers[0], carry.meet, carry.downTick);
  if (kind === 'pass' && picked) feat('pick', catcher ?? undefined, arrival - CATCH_REACH, arrival);
  const breaker = atBall.find((m) => m !== catcher && incomplete?.who.includes(m.id));
  if (kind === 'pass' && breaker) feat('breakup', breaker, arrival - 8, arrival);
  if (caught && leaps) feat('leapingCatch', target, arrival - reachFor, arrival);
  if (hitter) feat('hit', hitter, hitAt - 8, hitAt);

  // The back a play fake goes to: across the quarterback and into the line, then his own.
  if (faker) {
    const own = minds.get(faker.id);
    minds.set(faker.id, (t, me, all) => {
      const set = atSet(s, faker, t, snap);
      if (set) return set;
      if (t < fakeTick + 8) {
        const go: Intent = { to: fakeMesh, by: fakeTick, through: true };
        return t >= fakeTick - 14
          ? { ...go, act: { state: 'takeHandoff', since: fakeTick - 14 } }
          : go;
      }
      if (t < fakeTick + 34 && t < carryFrom) return { to: fakeOn, pace: 6 };
      return own ? own(t, me, all) : null;
    });
  }
  return {
    snap,
    whistle,
    minds,
    ball: (t, where) => {
      if (kind !== 'pass' || t < release) return held(holder(t)!, where);
      if (t < arrival) {
        const into = t - release;
        const f = flightAt(flight, hand, c, 1, into, speed);
        return {
          x: f.x,
          y: f.y,
          height: f.height,
          holder: null,
          flight: { kind: flight, tick: into, facing },
        };
      }
      if (catchHolder) return held(catchHolder, where);
      const into = t - arrival;
      if (into < landTicks) {
        const f = flightAt('loose', c, land, 1, into);
        return {
          x: f.x,
          y: f.y,
          height: f.height,
          holder: null,
          flight: { kind: 'loose', tick: into, facing },
        };
      }
      return { x: land[0], y: land[1], height: 0, holder: null, flight: null };
    },
    dead: carry ? carry.end : [0, 0],
    carry:
      carry && carrier
        ? {
            holder: carrier.id,
            from: carrier === qb ? snap + TAKE : arrival,
            finish: carry,
            tacklers: tacklers.map((m) => m.id),
          }
        : undefined,
    signal: carry
      ? endSignal(carry)
      : { state: 'incomplete', from: whistle + 10, to: whistle + 70 },
    events,
    feats,
  };
};

/** Which dropback a down is, by its beats' kinds in order, if one this module draws. */
export const dropbackOf = (kinds: string): Dropback | null => {
  if (/^throw ((catch|interception) (tackle|outOfBounds|touchdown)|incomplete)$/.test(kinds))
    return 'pass';
  if (kinds === 'sack') return 'sack';
  if (/^scramble (tackle|outOfBounds|touchdown)$/.test(kinds)) return 'scramble';
  return null;
};
