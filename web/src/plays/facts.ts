/**
 * THE FACTS: whether a strip meets its `Down`. The choreographer's one hard test: every
 * strip it makes must break none of these. How a strip looks is judged elsewhere
 * (docs/rules.md); these are only what the record says.
 *
 * Each fact is checked to a tolerance where the record is soft. So far:
 * - every man the record names has a track, in his unit, and each unit has the men the
 *   down has (all 22, or more where the record has more);
 * - seven officials;
 * - the set, then the snap at `SET`, unless a foul stopped play before it (no snap then);
 * - a down the record timed lasts its length to within `BEND` seconds, snap to whistle;
 * - the center holds the ball from the set to the snap (on a kickoff it lies on its tee
 *   till the kick);
 * - a kneel: an offensive man is down on a knee with the ball at the whistle;
 * - a spike: an offensive man spikes it, and it lies on the ground at the whistle;
 * - a handoff, a catch, a pick: the man it names has the ball from then to the whistle;
 * - a throw: it leaves at the record's time (to `THROW_NEAR` seconds, where the time is not
 *   filled), and comes down at its spot (to `SPOT_NEAR` yards downfield, on its side);
 * - an incompletion: nobody has the ball after the throw, and it lies on the ground at the
 *   whistle;
 * - a tackle or a sack: the ball dies at the record's spot, to `SPOT_NEAR` yards downfield
 *   and on its side of the ball (left, right, or within `MIDDLE` of it), with every man the
 *   record names as tackler or sacker within `TACKLER_NEAR` yards of it; a sacked ball is
 *   the offense's;
 * - out of bounds: the ball crosses the sideline (to `SPOT_NEAR` yards) on its side at the
 *   record's spot downfield, and is out at the whistle;
 * - a touchdown: the side that scores (the defense, on a pick or a kick return) carries
 *   the ball over the goal line by the whistle;
 * - a flag for every foul: one that stopped play before the whistle, any other after the
 *   snap, each thrown at the man the record names (within `FLAG_NEAR` yards).
 */

import type { Down } from './down';
import { HALF_WIDTH } from './geometry';
import { type ActionStrip, type BallPose, HZ, type Point, SET } from './strip';

const PASSES = new Set(['bullet', 'touch', 'lob']);

/** Kicks the other side returns: a touchdown on one is theirs. */
const RETURNED = new Set(['punt', 'kickoff']);

/** Whether a point is on a lane's side of the ball. */
const onSide = (lane: string | null | undefined, y: number): boolean =>
  !(
    (lane === 'left' && y > 0) ||
    (lane === 'right' && y < 0) ||
    (lane === 'middle' && Math.abs(y) > MIDDLE)
  );

/** How far a strip's length may be from the record's timed length, seconds. */
export const BEND = 1;
/** How near the record's spot the ball dies, yards downfield. */
export const SPOT_NEAR = 1;
/** How far across from the snap a run up the middle may end, yards. */
export const MIDDLE = 3;
/** How near the ball a named tackler is at the whistle, yards. */
export const TACKLER_NEAR = 2;
/** How near the record's time a throw leaves, seconds. */
export const THROW_NEAR = 0.5;
/** How near the man a flag must land, yards. */
export const FLAG_NEAR = 1.5;

/** Every fact of `down` the strip breaks, in words; empty when it meets them all. */
export const factsBroken = (down: Down, strip: ActionStrip): string[] => {
  const broken: string[] = [];
  const players = strip.tracks.flatMap((t) => (t.actor.kind === 'player' ? [t.actor] : []));
  const officials = strip.tracks.filter((t) => t.actor.kind === 'official').length;
  for (const unit of ['offense', 'defense'] as const) {
    const want = down.players.filter((m) => m.unit === unit).length;
    const have = players.filter((p) => p.team === unit).length;
    if (have !== want) broken.push(`${unit}: ${have} men, not ${want}`);
  }
  for (const m of down.players) {
    if (m.person === null) continue;
    const track = players.find((p) => p.id === m.person);
    if (!track) broken.push(`${m.person}: no track`);
    else if (track.team !== m.unit) broken.push(`${m.person}: on the ${track.team}, not ${m.unit}`);
  }
  if (officials !== 7) broken.push(`${officials} officials, not 7`);
  const dead = down.beats.some((b) => b.dead === true);
  if (dead && strip.snap !== null) broken.push('snapped, though a foul stopped play first');
  if (!dead && strip.snap !== SET) broken.push(`snap at ${strip.snap}, not ${SET}`);
  const timed = down.length !== null && !down.filled.includes('length');
  if (timed && strip.snap !== null) {
    const length = (strip.whistle - strip.snap) / HZ;
    if (Math.abs(length - down.length!) > BEND)
      broken.push(`lasts ${length.toFixed(2)} s, not ${down.length} s`);
  }
  const poseOf = (id: string, t: number) =>
    strip.tracks.find((tr) => tr.actor.id === id)?.poses[Math.max(0, Math.min(strip.ticks - 1, t))];
  const offense = new Set(players.filter((p) => p.team === 'offense').map((p) => p.id));
  const end = Math.min(strip.ticks - 1, strip.whistle);
  if (strip.snap !== null && down.concept === 'kickoff') {
    const first = strip.ball[0];
    const lies = strip.ball
      .slice(0, strip.snap)
      .every((b) => b.holder === null && b.x === first?.x && b.y === first.y);
    if (!lies) broken.push('the ball does not lie on its tee till the kick');
  } else if (strip.snap !== null) {
    const center = strip.ball[0]?.holder;
    const held = strip.ball.slice(0, strip.snap).every((b) => b.holder === center && center);
    if (!held || !offense.has(center ?? ''))
      broken.push('the ball is not the center`s till the snap');
  }
  const has = (kind: string) => down.beats.some((b) => b.kind === kind);
  if (has('kneel')) {
    const holder = strip.ball[end]?.holder ?? '';
    if (!offense.has(holder) || poseOf(holder, end)?.state !== 'kneel')
      broken.push('nobody of the offense is down on a knee with the ball at the whistle');
  }
  if (has('spike')) {
    const spiked = [...offense].some((id) =>
      strip.tracks.find((tr) => tr.actor.id === id)?.poses.some((p) => p.state === 'spike'),
    );
    const b = strip.ball[end];
    if (!spiked) broken.push('nobody spikes the ball');
    if (!b || b.holder !== null || b.flight !== null || b.height > 0)
      broken.push('the ball is not on the ground at the whistle');
  }
  for (const kind of ['handoff', 'catch', 'interception']) {
    const beat = down.beats.find((b) => b.kind === kind);
    if (!beat || beat.who.length === 0) continue;
    const to = beat.who[0]!;
    const first = strip.ball.findIndex((b) => b.holder === to);
    const kept = first >= 0 && strip.ball.slice(first, end + 1).every((b) => b.holder === to);
    if (!kept) broken.push(`${to} does not have the ball from the ${kind} to the whistle`);
  }
  const thrown = down.beats.findIndex((b) => b.kind === 'throw');
  if (thrown >= 0) broken.push(...throwBroken(down, strip, thrown));
  const ball = strip.ball[end];
  for (const kind of ['tackle', 'sack'] as const) {
    const beat = down.beats.find((b) => b.kind === kind);
    if (!beat || !ball) continue;
    if (beat.at?.x !== undefined && beat.at.x !== null) {
      if (Math.abs(ball.x - beat.at.x) > SPOT_NEAR)
        broken.push(`the ball dies at ${ball.x.toFixed(1)}, not ${beat.at.x}`);
      if (!onSide(beat.at.lane, ball.y))
        broken.push(`the ball dies at ${ball.y.toFixed(1)} across, not ${beat.at.lane}`);
    }
    for (const w of beat.who) {
      const p = poseOf(w, end);
      if (p && Math.hypot(p.x - ball.x, p.y - ball.y) > TACKLER_NEAR)
        broken.push(`${w}, who made the ${kind}, is not at the ball`);
    }
    if (kind === 'sack' && !offense.has(ball.holder ?? ''))
      broken.push('the sacked ball is not the offense`s');
  }
  const out = down.beats.find((b) => b.kind === 'outOfBounds');
  if (out && ball) {
    // Where it crosses the sideline, which the record spots; it is still out at the whistle.
    const across = (b: BallPose) => Math.abs(b.y + (down.hash ?? 0));
    const crossed = strip.ball.slice(0, end + 1).find((b) => across(b) >= HALF_WIDTH) ?? ball;
    if (out.at?.x !== undefined && out.at.x !== null && Math.abs(crossed.x - out.at.x) > SPOT_NEAR)
      broken.push(`the ball goes out at ${crossed.x.toFixed(1)}, not ${out.at.x}`);
    const past = across(ball) >= HALF_WIDTH - SPOT_NEAR;
    const sideOf = Math.sign(ball.y + (down.hash ?? 0));
    const side = out.at?.lane === 'left' ? -1 : out.at?.lane === 'right' ? 1 : 0;
    if (!past || (side !== 0 && sideOf !== side))
      broken.push(`the ball is not out of bounds on the ${out.at?.lane ?? 'either'} side`);
  }
  const score = down.beats.find((b) => b.kind === 'touchdown');
  if (score?.at?.x !== undefined && score.at.x !== null) {
    const goal = score.at.x;
    const theirs =
      down.beats.some((b) => b.kind === 'interception') || RETURNED.has(down.concept ?? '');
    const scorers = new Set(
      players.filter((p) => p.team === (theirs ? 'defense' : 'offense')).map((p) => p.id),
    );
    const over = strip.ball
      .slice(0, end + 1)
      .some((b) => scorers.has(b.holder ?? '') && (goal >= 0 ? b.x >= goal : b.x <= goal));
    if (!over) broken.push('nobody carries the ball over the goal line');
  }
  const fouls = down.beats.filter((b) => b.kind === 'foul');
  if (strip.flags.length < fouls.length)
    broken.push(`${strip.flags.length} flags for ${fouls.length} fouls`);
  fouls.forEach((f, i) => {
    const flag = strip.flags[i];
    if (!flag) return;
    if (f.dead === true && flag.tick > strip.whistle)
      broken.push('a dead-ball flag after the whistle');
    if (f.dead !== true && strip.snap !== null && flag.tick < strip.snap)
      broken.push('a flag before the snap for a foul after it');
    const by = f.who.find((w) => poseOf(w, 0));
    const at = by ? poseOf(by, flag.tick) : undefined;
    if (at && Math.hypot(at.x - flag.to[0], at.y - flag.to[1]) > FLAG_NEAR)
      broken.push(`the flag for ${by} lands away from him`);
  });
  return broken;
};

/** The facts of a throw: when it leaves, where it comes down, and an incompletion's ball. */
const throwBroken = (down: Down, strip: ActionStrip, i: number): string[] => {
  const broken: string[] = [];
  const beat = down.beats[i]!;
  const inAir = (b: BallPose | undefined) => b?.flight && PASSES.has(b.flight.kind);
  const first = strip.ball.findIndex(inAir);
  if (first < 0) return ['no throw'];
  let last = first;
  while (inAir(strip.ball[last + 1])) last++;
  const timed = beat.t !== null && beat.t !== undefined && !down.filled.includes(`beats.${i}.t`);
  if (timed && strip.snap !== null) {
    const t = (first - strip.snap) / HZ;
    if (Math.abs(t - beat.t!) > THROW_NEAR)
      broken.push(`the throw leaves at ${t.toFixed(2)} s, not ${beat.t} s`);
  }
  const landing = strip.ball[last]!;
  const at: Point = [landing.x, landing.y];
  if (beat.at?.x !== undefined && beat.at.x !== null && Math.abs(at[0] - beat.at.x) > SPOT_NEAR)
    broken.push(`the throw comes down at ${at[0].toFixed(1)}, not ${beat.at.x}`);
  if (!onSide(beat.at?.lane, at[1]))
    broken.push(`the throw comes down at ${at[1].toFixed(1)} across, not ${beat.at?.lane}`);
  if (down.beats.some((b) => b.kind === 'incomplete')) {
    const end = Math.min(strip.ticks - 1, strip.whistle);
    if (strip.ball.slice(first, end + 1).some((b) => b.holder !== null))
      broken.push('someone has the ball after an incompletion');
    const b = strip.ball[end];
    if (!b || b.flight !== null || b.height > 0)
      broken.push('the incomplete ball is not on the ground at the whistle');
  }
  return broken;
};
