/**
 * THE RULES: what a drawn down must not look like, by what Jon saw (docs/rules.md). Each
 * rule is a pure check over a down's action strip that names who broke it and from which
 * tick to which. They report, they do not gate: `scripts/season.ts` counts them over a
 * season, and the lab's Downs page shows them. The facts a strip must meet are another
 * thing (plays/facts.ts).
 *
 * Each threshold was tuned on the down that showed its fault.
 */

import { groupOf } from './men';
import { HZ, type ActionStrip, type Track } from './strip';

export type RuleId = 'linemenStand';

/** A rule broken: by whom, and over which ticks. */
export type Break = {
  readonly rule: RuleId;
  readonly who: string;
  readonly from: number;
  readonly to: number;
};

export type Rule = {
  readonly id: RuleId;
  /** Its number in docs/rules.md. */
  readonly n: number;
  /** In plain words, as anyone watching would say it. */
  readonly says: string;
  readonly check: (strip: ActionStrip) => readonly Break[];
};

/** How long the ball must stay live after the throw for linemen to be seen standing. */
const STAND_AFTER = 1.5 * HZ;
/** How far from a lineman the ball must end for him to have had somewhere to go, yards. */
const STAND_FAR = 10;
/** How much nearer to where the ball ends a lineman must get, yards. */
const STAND_NEARER = 3;

const at = <T>(xs: readonly T[], t: number): T => xs[Math.max(0, Math.min(xs.length - 1, t))]!;

/**
 * 1. Linemen stand around after a pass: from the throw till the ball is dead, with it live
 * a while and ending well away, each offensive lineman gets nearer where it ends.
 */
const linemenStand = (strip: ActionStrip): Break[] => {
  const thrown = strip.events.find((e) => e.kind === 'throw')?.tick;
  if (thrown === undefined) return [];
  // Live till the whistle, or till it falls incomplete.
  const dead =
    strip.events.find((e) => e.kind === 'incomplete' && e.tick >= thrown)?.tick ?? strip.whistle;
  if (dead - thrown < STAND_AFTER) return [];
  const end = at(strip.ball, dead);
  const linemen = strip.tracks.filter(
    (t): t is Extract<Track, { actor: { kind: 'player' } }> =>
      t.actor.kind === 'player' &&
      t.actor.team === 'offense' &&
      groupOf({ pos: t.actor.pos, unit: 'offense' }) === 'OL',
  );
  const out: Break[] = [];
  for (const t of linemen) {
    const from = at(t.poses, thrown);
    const to = at(t.poses, dead);
    const before = Math.hypot(end.x - from.x, end.y - from.y);
    const after = Math.hypot(end.x - to.x, end.y - to.y);
    if (before >= STAND_FAR && before - after < STAND_NEARER)
      out.push({ rule: 'linemenStand', who: t.actor.id, from: thrown, to: dead });
  }
  return out;
};

export const RULES: readonly Rule[] = [
  {
    id: 'linemenStand',
    n: 1,
    says: 'Linemen stand around after a pass, while everyone else goes after the ball',
    check: linemenStand,
  },
];

/** Every rule a strip breaks, in the rules' order. */
export const rulesBroken = (strip: ActionStrip): Break[] => RULES.flatMap((r) => r.check(strip));
