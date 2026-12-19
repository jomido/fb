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
 * - a down the record timed lasts its length to within `BEND` seconds, snap to whistle, or
 *   longer when the ball comes loose (the story over the clock);
 * - the center holds the ball from the set to the snap (on a kickoff it lies on its tee
 *   till the kick);
 * - a kneel: an offensive man is down on a knee with the ball at the whistle;
 * - a spike: an offensive man spikes it, and it lies on the ground at the whistle;
 * - a handoff, a catch, a pick: the man it names has the ball from then to the whistle
 *   (or, where the down goes on past a fumble, a muff, a block or a lateral, at some time);
 *   a fumble's man who falls on it, and a lateral's, have it at some time;
 * - a throw: it leaves at the record's time (to `THROW_NEAR` seconds, where the time is not
 *   filled), and comes down at its spot (to `SPOT_NEAR` yards downfield, on its side);
 * - an incompletion: nobody has the ball after the throw, and it lies on the ground at the
 *   whistle; a drop (as charted) comes down within `DROP_NEAR` yards of its target;
 * - a tackle or a sack that ends the down: the ball dies at the record's spot, to
 *   `SPOT_NEAR` yards downfield and on its side of the ball (left, right, or within
 *   `MIDDLE` of it), with every man the record names as tackler or sacker within
 *   `TACKLER_NEAR` yards of it; a sacked ball is the offense's. One before a break is a
 *   hit: its men get within `TACKLER_NEAR` of the ball or the man who last had it;
 * - a fumble, a muff, a block: the ball is loose after the snap; a down ended by a man
 *   falling on it ends at the record's last spot;
 * - out of bounds (a man's, or a loose ball's): the ball crosses the sideline or the end
 *   line (to `SPOT_NEAR` yards) on its side at the record's spot downfield, and is out at
 *   the whistle;
 * - a touchdown: carried over the offense's goal line by one of them, or over theirs by
 *   one of the defense, by the whistle;
 * - a flag for every foul: one that stopped play before the whistle, any other after the
 *   snap, each thrown at the man the record names (within `FLAG_NEAR` yards);
 * - a sack or a pick the record names a man for: his star; a failure called out only on a
 *   down that scores, and no more than one.
 */

import type { Down } from './down';
import { HALF_WIDTH } from './geometry';
import { looseOf } from './loose';
import { type ActionStrip, type BallPose, HZ, type Point, SET } from './strip';

const PASSES = new Set(['bullet', 'touch', 'lob']);

/** Beats after which a man may not keep the ball to the whistle. */
const BREAKS = new Set(['fumble', 'muff', 'blocked', 'lateral']);
/** Beats that give a man the ball. */
const HOLDS = new Set(['handoff', 'catch', 'interception', 'fumble', 'lateral']);

/** The ball on the ground or bouncing, nobody's. */
const isLoose = (b: BallPose): boolean =>
  b.holder === null && (b.flight === null || !PASSES.has(b.flight.kind));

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
/** How near its target a dropped ball comes down, yards. */
export const DROP_NEAR = 1.5;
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
    const longer = length > down.length! && looseOf(down) !== null;
    if (Math.abs(length - down.length!) > BEND && !longer)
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
  // The beats in order, the chain's after them: a down that goes on past a break.
  const seq = [...down.beats, ...down.chain].filter(
    (b) => b.kind !== 'foul' && b.kind !== 'bobble',
  );
  const last = seq.at(-1);
  const breaks = (i: number) => seq.slice(i + 1).some((b) => BREAKS.has(b.kind));
  const hasIt = (to: string) => strip.ball.slice(0, end + 1).some((b) => b.holder === to);
  seq.forEach((beat, i) => {
    if (!HOLDS.has(beat.kind) || beat.who.length === 0) return;
    if (beat.kind === 'fumble' && beat.how === 'outOfBounds') return;
    const to = beat.who[0]!;
    if (breaks(i) || beat.kind === 'fumble' || beat.kind === 'lateral') {
      if (!hasIt(to)) broken.push(`${to} never has the ball after the ${beat.kind}`);
      return;
    }
    const first = strip.ball.findIndex((b) => b.holder === to);
    const kept = first >= 0 && strip.ball.slice(first, end + 1).every((b) => b.holder === to);
    if (!kept) broken.push(`${to} does not have the ball from the ${beat.kind} to the whistle`);
  });
  const thrown = down.beats.findIndex((b) => b.kind === 'throw');
  if (thrown >= 0) broken.push(...throwBroken(down, strip, thrown));
  const ball = strip.ball[end];
  // A tackle or a sack that ends the down: the ball dies there, its men on it. One before
  // a break is a hit: its men get to the ball.
  for (const beat of seq) {
    const kind = beat.kind;
    if ((kind !== 'tackle' && kind !== 'sack') || !ball) continue;
    if (beat !== last) {
      // The man with the ball, or who last had it.
      const had: (string | null)[] = [];
      strip.ball.forEach((b, t) => had.push(b.holder ?? had[t - 1] ?? null));
      for (const w of beat.who) {
        const met = strip.ball.slice(0, end + 1).some((b, t) => {
          const p = poseOf(w, t);
          const h = had[t] ? poseOf(had[t]!, t) : undefined;
          const near = (q: { x: number; y: number }) =>
            p !== undefined && Math.hypot(p.x - q.x, p.y - q.y) <= TACKLER_NEAR;
          return near(b) || (h !== undefined && had[t] !== w && near(h));
        });
        if (!met) broken.push(`${w}, who made the ${kind}, never gets to the ball`);
      }
      continue;
    }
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
  // A down ended by a man falling on a loose ball: it dies at the record's last spot.
  if (last?.kind === 'fumble' && last.how !== 'outOfBounds' && ball) {
    const x = last.at?.x ?? seq.at(-2)?.at?.x ?? null;
    if (x !== null && Math.abs(ball.x - x) > SPOT_NEAR)
      broken.push(`the ball dies at ${ball.x.toFixed(1)}, not ${x}`);
  }
  if (seq.some((b) => b.kind === 'muff' || b.kind === 'blocked' || b.kind === 'fumble')) {
    const loose = strip.snap !== null && strip.ball.slice(strip.snap, end + 1).some(isLoose);
    if (!loose) broken.push('the ball is never loose');
  }
  const yl = down.yardline ?? 50;
  const beyond = (b: BallPose) => b.x > 110 - yl || b.x < -yl - 10;
  const outs = seq.filter(
    (b) => b.kind === 'outOfBounds' || (b.kind === 'fumble' && b.how === 'outOfBounds'),
  );
  const out = outs.at(-1);
  if (out && ball) {
    // Where it crosses the sideline (or the end line), which the record spots; it is still
    // out at the whistle.
    const outX = outs
      .map((b) => b.at?.x ?? null)
      .filter((x) => x !== null)
      .at(-1);
    const across = (b: BallPose) => (beyond(b) ? HALF_WIDTH : Math.abs(b.y + (down.hash ?? 0)));
    const crossed = strip.ball.slice(0, end + 1).find((b) => across(b) >= HALF_WIDTH) ?? ball;
    if (outX !== undefined && Math.abs(crossed.x - outX) > SPOT_NEAR)
      broken.push(`the ball goes out at ${crossed.x.toFixed(1)}, not ${outX}`);
    const past = across(ball) >= HALF_WIDTH - SPOT_NEAR;
    const sideOf = Math.sign(ball.y + (down.hash ?? 0));
    const side = out.at?.lane === 'left' ? -1 : out.at?.lane === 'right' ? 1 : 0;
    if (!past || (side !== 0 && sideOf !== side && !beyond(ball)))
      broken.push(`the ball is not out of bounds on the ${out.at?.lane ?? 'either'} side`);
  }
  const score = seq.find((b) => b.kind === 'touchdown');
  if (score) {
    // Over the offense's goal by one of them, or over theirs by one of the defense; the
    // record leaves out which in a chain.
    const goals = (score.at?.x ?? null) === null ? [100 - yl, -yl] : [score.at!.x!];
    const team = new Map(players.map((p) => [p.id, p.team]));
    const over = strip.ball
      .slice(0, end + 1)
      .some((b) =>
        goals.some((goal) =>
          goal >= 0
            ? b.x >= goal && team.get(b.holder ?? '') === 'offense'
            : b.x <= goal && team.get(b.holder ?? '') === 'defense',
        ),
      );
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
    const target = beat.who
      .map((w) => strip.tracks.find((tr) => tr.actor.id === w)?.poses[last])
      .find((p) => p !== undefined);
    if (down.drop && target && Math.hypot(target.x - at[0], target.y - at[1]) > DROP_NEAR)
      broken.push('the dropped ball does not come down at its target');
  }
  // The feats the record names get their star; a failure is called out only on a score.
  const starred = (kind: string, who: readonly string[]) =>
    strip.feats.some((f) => f.kind === kind && who.includes(f.by));
  for (const [beat, feat] of [
    ['sack', 'sack'],
    ['interception', 'pick'],
  ] as const)
    for (const b of down.beats.filter((x) => x.kind === beat && x.who.length > 0))
      if (!starred(feat, b.who)) broken.push(`the ${beat} has no star for ${b.who.join(', ')}`);
  const called = strip.failures.filter((f) => f.called);
  if (called.length > 1) broken.push(`${called.length} failures called out, not one`);
  if (called.length && ![...down.beats, ...down.chain].some((b) => b.kind === 'touchdown'))
    broken.push('a failure called out on a down nobody scores');
  return broken;
};
