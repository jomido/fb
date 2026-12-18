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
 * - a down the record timed lasts its length to within `BEND` seconds, snap to whistle.
 */

import type { Down } from './down';
import { type ActionStrip, HZ, SET } from './strip';

/** How far a strip's length may be from the record's timed length, seconds. */
export const BEND = 1;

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
  return broken;
};
