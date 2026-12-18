/**
 * THE PLAY CALL: everything decided about one down before it is drawn, as
 * plain data. The server makes these from a real play's record, filling what
 * the record doesn't say (server/src/fb/nfl/complete.py); the lab also has
 * hand-written ones (examples.ts). The choreographer (choreo.ts) turns one
 * into an ActionStrip.
 *
 * Coordinates are yards in the play's own frame: x downfield from the line
 * of scrimmage (the offense attacks +x), y across from the ball, + to the
 * offense's right (down the screen when the offense goes E). Times are
 * seconds after the snap.
 *
 * A call holds what happens, not how it looks: who lines up where, what
 * each player is assigned, and the beats of the outcome (handoff, throw,
 * catch, tackle, foul) with their times and spots, which the strip must pass
 * through exactly.
 */

import type { FlightKind } from '../players/ball';
import type { BuildName } from '../players/poses';

export type Point = readonly [x: number, y: number];

/** How a player waits for the snap. */
export type Stance = 'stance3' | 'stance2' | 'underCenter' | 'shotgun' | 'idle' | 'holdReady';

/**
 * How a kick at the posts ends: good, wide of an upright, off an upright or the crossbar, or
 * short. Which side is in where it goes (the attempt's `at`).
 */
export type KickResult = 'good' | 'wide' | 'upright' | 'crossbar' | 'short';

/** How a punt nobody returns dies: downed by the kicking team, out of bounds, or in the end zone. */
export type DeadHow = 'downed' | 'outOfBounds' | 'touchback';

export type Alignment = {
  /** The player's place in this call: LT, C, QB, RB, X, DE1, MLB, CB1, FS... */
  readonly slot: string;
  /** Roster position (QB, T, WR, DE, CB...). */
  readonly pos: string;
  readonly build: BuildName;
  readonly skin: number;
  readonly at: Point;
  readonly stance: Stance;
  /** Who: the game's player ref (`PlayerOut.ref`), when the record names him. */
  readonly player?: string | null;
  /** His top speed, yd/s; absent, his position's (choreo.ts SPEED). */
  readonly speed?: number | null;
};

export type Assignment =
  /**
   * Run block: engage defender `on` and drive by `drive` yards; with no one to block, step and
   * hold. `finish: 'pancake'` wins the bout outright: the man is driven back and put down.
   */
  | {
      readonly kind: 'block';
      readonly on?: string | null;
      readonly drive?: Point | null;
      readonly finish?: 'pancake' | null;
      /** He pulls: behind the line through here, then to his man. */
      readonly pull?: Point | null;
    }
  /**
   * Pass protection: set back, then engage defender `on`. On a screen he lets him by at
   * `release` (seconds) and leads the catch from `lead`.
   */
  | {
      readonly kind: 'protect';
      readonly on?: string | null;
      readonly release?: number | null;
      readonly lead?: Point | null;
    }
  /** A route: waypoints relative to the alignment. A target runs it, then to the catch. */
  | { readonly kind: 'route'; readonly path: readonly Point[] }
  /** The quarterback: what he does comes from the beats. */
  | { readonly kind: 'qb' }
  /** The back taking a handoff: his path comes from the beats; on a counter he steps to `jab` first. */
  | { readonly kind: 'mesh'; readonly jab?: Point | null }
  /** Rush the passer (or play the run) from the line. */
  | { readonly kind: 'rush' }
  /** Cover a receiver man to man. */
  | { readonly kind: 'man'; readonly on: string }
  /** Drop to a zone spot, relative to the ball. */
  | { readonly kind: 'zone'; readonly at: Point }
  /** Read the play, then pursue (linebackers against the run). */
  | { readonly kind: 'read' }
  /** Stand where lined up (victory formation). */
  | { readonly kind: 'stay' }
  /** The holder: takes the long snap kneeling and puts the ball down for the kick. */
  | { readonly kind: 'hold' }
  /** The kicker: a place kick off the hold, or the punter (the beats say which). */
  | { readonly kind: 'kick' }
  /** Down the field after a punt: a gunner from the snap, the shield once it is away. */
  | { readonly kind: 'cover' }
  /** The punt returner, deep. */
  | { readonly kind: 'return' };

/** What the QB does after the snap, besides the beats. */
/**
 * A fake handoff: the passer holds the ball out to `to` at `at`, at `t`, and has it back and
 * moves on at `kept`.
 */
export type Fake = {
  readonly t: number;
  readonly to: string;
  readonly at: Point;
  readonly kept: number;
};

/** An event both calls make likely on the down, and its chance. */
export type Likely = {
  readonly kind: string;
  readonly p: number;
};

export type Drop = {
  /** Where he sets, relative to the ball. */
  readonly set: Point;
  /** Seconds after the snap when he is set. */
  readonly t: number;
  /** Out of the pocket: he rolls out to here by the throw, and throws from it. */
  readonly out?: Point | null;
  /** First a fake handoff (play action, an RPO thrown). */
  readonly fake?: Fake | null;
};

export type Beat =
  /**
   * The ball handed to `to` at `at` at `t`. With `out`, he first fakes going out there, then
   * comes back to take it; with `wait`, he waits that long behind the line (at the run's first
   * via point) for his hole.
   */
  | {
      readonly kind: 'handoff';
      readonly t: number;
      readonly to: string;
      readonly at: Point;
      readonly out?: Point | null;
      readonly wait?: number | null;
    }
  /** A pass released at `t` toward `at`, where it arrives (or lands), at `pace` yd/s (the kind's speed when absent). */
  | {
      readonly kind: 'throw';
      readonly t: number;
      readonly to: string;
      readonly flight: Extract<FlightKind, 'bullet' | 'touch' | 'lob'>;
      readonly at: Point;
      readonly pace?: number | null;
    }
  | { readonly kind: 'catch'; readonly by: string }
  | { readonly kind: 'incomplete'; readonly defended?: string | null; readonly lands: Point }
  | { readonly kind: 'interception'; readonly by: string }
  | { readonly kind: 'scramble'; readonly t: number }
  | { readonly kind: 'sack'; readonly t: number; readonly by: string; readonly at: Point }
  /** `by` beats his man and reaches the passer at `t`, as the ball goes; with `hit` he knocks him down once it has gone. */
  | { readonly kind: 'pressure'; readonly t: number; readonly by: string; readonly hit: boolean }
  | { readonly kind: 'kneel'; readonly t: number }
  | { readonly kind: 'spike'; readonly t: number }
  /**
   * The ball carrier is brought down at `t`, the ball spotted at `at`, having run through
   * `via`. With `contact`, the first of `by` takes hold of him at `at` (his furthest point),
   * or `after` yards short of it along his way (yards after contact: he drives him on to
   * `at`), and he is held up and driven until `t`, to `down` if he is driven back (forward
   * progress keeps the ball at `at`); the pile then lies until `whistle`, when it is set.
   */
  | {
      readonly kind: 'tackle';
      readonly t: number;
      readonly by: readonly string[];
      readonly at: Point;
      readonly via?: readonly Point[] | null;
      readonly contact?: number | null;
      readonly after?: number | null;
      readonly down?: Point | null;
      readonly whistle?: number | null;
    }
  | {
      readonly kind: 'outOfBounds';
      readonly t: number;
      readonly at: Point;
      readonly via?: readonly Point[] | null;
    }
  | {
      readonly kind: 'touchdown';
      readonly t: number;
      readonly at: Point;
      readonly via?: readonly Point[] | null;
    }
  /**
   * A kick at the posts: `by` kicks it off the hold at `t`, and it ends as `result` says,
   * reaching `at` (where it passes the end line, meets the post, or comes down short).
   */
  | {
      readonly kind: 'attempt';
      readonly t: number;
      readonly by: string;
      readonly result: KickResult;
      readonly at: Point;
    }
  /** `by` punts at `t`; the ball comes down at `at` (caught there, or where it lands). */
  | { readonly kind: 'punt'; readonly t: number; readonly by: string; readonly at: Point }
  /**
   * `by` kicks off the tee at `t`; the ball comes down at `at` (caught there, or lands). With
   * a `fumble` straight after it it is an onside kick: along the ground, a big hop and
   * rolling, to `at`, where it is fallen on.
   */
  | { readonly kind: 'kickoff'; readonly t: number; readonly by: string; readonly at: Point }
  /** The returner `by` waves for a fair catch and catches the kick where it comes down. */
  | { readonly kind: 'fairCatch'; readonly by: string }
  /** The returner `by` catches the kick where it comes down and runs it back. */
  | { readonly kind: 'fielded'; readonly by: string }
  /**
   * The kick comes down at `at` at `t` onto the returner `by`, and off his hands: a `fumble`
   * follows (where it bounces, who falls on it).
   */
  | { readonly kind: 'muff'; readonly t: number; readonly by: string; readonly at: Point }
  /**
   * The kick (at the posts, or a punt) meets the hands of `by`, a rusher come free, at `at`
   * at `t`, just off the foot: a `fumble` follows (where it bounces, who falls on it). It
   * stands in for a kick at the posts' `attempt`; a punt's `at` is where it is blocked.
   */
  | { readonly kind: 'blocked'; readonly t: number; readonly by: string; readonly at: Point }
  /**
   * The snap comes off the quarterback `by`'s hands as it reaches him at `t` and drops at
   * `at`, a step from him; he bends and has it again at `gathered`, then drops back as on
   * any pass. Not a fumble: nobody else plays it, and the down goes on.
   */
  | {
      readonly kind: 'bobble';
      readonly t: number;
      readonly by: string;
      readonly at: Point;
      readonly gathered: number;
    }
  /**
   * The carrier `by` pitches it back at `t` from `at` (his run with it ends there, not
   * downed) to `to`, who has it at `lands`, behind him: `to` carries on to the play's end.
   */
  | {
      readonly kind: 'lateral';
      readonly t: number;
      readonly by: string;
      readonly to: string;
      readonly at: Point;
      readonly lands: Point;
    }
  /**
   * A kick nobody runs back dies at `at` at `t`: a punt bounces on from where it lands,
   * downed by `by`, out of bounds, or in the end zone; a kickoff goes out of bounds, or is a
   * touchback, through the end zone or caught in it by `by`, who takes a knee.
   */
  | {
      readonly kind: 'dead';
      readonly t: number;
      readonly at: Point;
      readonly how: DeadHow;
      readonly by?: string | null;
    }
  /**
   * The ball comes out as the carrier goes down (the play's tackle, sack or push out of
   * bounds), off a man's hands (a muff), or off the tee (an onside kick), and bounces loose
   * to `lands`, where `by` (either side's) has fallen on it by `t`; with no `by` it bounces
   * out of bounds there. The whistle follows it.
   */
  | {
      readonly kind: 'fumble';
      readonly t: number;
      readonly lands: Point;
      readonly by?: string | null;
    }
  /** A foul at `t` by `by`; `dead` fouls stop play before the snap (t < 0 is before it). */
  | {
      readonly kind: 'foul';
      readonly t: number;
      readonly by: string;
      readonly foul: string;
      readonly dead: boolean;
    };

export type BeatKind = Beat['kind'];

/**
 * A feat of heroism: one man's effort, shaping how he moves between beats, never where or
 * when they land. A `burst`: he runs flat out, quicker than before and after, from `start`
 * to `end` (seconds after the snap). A chase-down may end in a `shoestring` tackle: he
 * dives at the carrier's ankles.
 */
export type Burst = {
  readonly kind: 'burst';
  readonly by: string;
  readonly start: number;
  readonly end: number;
  readonly shoestring?: boolean;
};

/**
 * A feat: `by` puts a man down, and so makes the play: a `pancake` (the man he blocks), a
 * `sack`, or a `hit` on the passer that spoils the throw. It lands when the man goes down.
 */
export type Knockdown = { readonly kind: 'pancake' | 'sack' | 'hit'; readonly by: string };

/**
 * A feat: the carrier `by` meets `on` on his way at `t` (seconds) and gets by him: a stiff
 * arm (`on` trips and falls), a spin (`on` grabs at air and stumbles), a juke (`on` dives
 * and misses), a hurdle (`on` dives at his legs and he leaps over) or a broken tackle (`on`
 * wraps him up, is dragged and slides off); `on` gets up and chases on.
 */
export type Evasion = {
  readonly kind: 'stiffArm' | 'spin' | 'juke' | 'hurdle' | 'brokenTackle';
  readonly by: string;
  readonly on: string;
  readonly t: number;
  /** A broken tackle: seconds he drags the man, slowed, before he slides off. */
  readonly drag?: number | null;
};

/**
 * A feat: `by`, out ahead of the carrier, meets `on` at `at` at `t` (seconds), short of the
 * carrier's way, as `on` comes to cut him off, and drives him off it and down; `on` gets up
 * and chases on.
 */
export type LeadBlock = {
  readonly kind: 'leadBlock';
  readonly by: string;
  readonly on: string;
  readonly t: number;
  readonly at: Point;
};

/**
 * A feat the record names, at a beat the call already has: `by` makes a leaping catch, a
 * diving catch (down where he caught it), a one-handed catch (he runs on with it), a toe
 * tap (caught at the sideline), a breakup (laid out for it, a divingBreakup, is a fill),
 * a pick (a leapingPick on a contested ball), an escape (a throw out of the pocket under
 * pressure), or a dive (a touchdown run punched in from the goal line).
 */
export type Moment = {
  readonly kind:
    | 'leapingCatch'
    | 'divingCatch'
    | 'oneHandedCatch'
    | 'toeTap'
    | 'breakup'
    | 'divingBreakup'
    | 'pick'
    | 'leapingPick'
    | 'escape'
    | 'dive';
  readonly by: string;
};

/**
 * A feat: the carrier `by` is met at the goal line by `on` at `t` (seconds, the touchdown)
 * and stretches the ball over as he is taken down. A fill: no record names one.
 */
export type Reach = {
  readonly kind: 'reach';
  readonly by: string;
  readonly on: string;
  readonly t: number;
};

export type Feat = Burst | Knockdown | Evasion | Moment | LeadBlock | Reach;

/**
 * A failure: the carrier `by` stumbles at `t` (seconds). With an `end` he keeps his feet, off
 * balance and slowed (choreo.ts STUMBLE_PACE) until then, and a chaser closes; with none he
 * goes down untouched (a chain's tackle by nobody).
 */
export type Stumble = {
  readonly kind: 'stumble';
  readonly by: string;
  readonly t: number;
  readonly end?: number | null;
};

/**
 * A failure: the catch's target `by` has it off his hands as he catches it at `t`, bobbles it
 * and has it at `end`, going on slowed (choreo.ts JUGGLE_PACE) meanwhile, and a chaser closes.
 */
export type Juggle = {
  readonly kind: 'juggle';
  readonly by: string;
  readonly t: number;
  readonly end: number;
};

/** The opposite of a feat: one that decided the down is called out, the rest happen unlabelled. */
export type Failure = Stumble | Juggle;

/** Optional fields may be null: the server sends None as null (`net/schema.ts`, `wire.test.ts`). */
export type PlayCall = {
  readonly id: string;
  readonly title: string;
  readonly situation: {
    readonly down: number;
    readonly distance: number;
    /** Yards from the offense's own goal line to the ball. */
    readonly yardline: number;
    /** The ball across the field: yards from the middle, + to the offense's right. */
    readonly hash: number;
  };
  readonly offense: {
    readonly personnel: string;
    readonly formation: string;
    readonly players: readonly Alignment[];
    /** The routes the receivers run together on a pass. */
    readonly pattern?: string | null;
  };
  readonly defense: {
    readonly personnel: string;
    readonly front: string;
    readonly coverage: string;
    readonly players: readonly Alignment[];
  };
  readonly concept: string;
  readonly qb?: Drop | null;
  readonly assignments: Readonly<Record<string, Assignment>>;
  readonly beats: readonly Beat[];
  /** Paths into this call that are facts from the record; everything else was filled. */
  readonly facts: readonly string[];
  readonly feats?: readonly Feat[] | null;
  readonly failures?: readonly Failure[] | null;
  /** Events the two calls make likely (the choreographer picks among them where they fit). */
  readonly likely?: readonly Likely[] | null;
  /**
   * The down goes on after its end (its last tackle or sack, a hit the ball comes loose on, or
   * where the carrier pitches it, to the chain's first lateral): in order, a `fumble` (loose
   * off the last hit to `lands`, had by `by` at `t`; with no `by`, out of bounds there and
   * over), a `lateral` by whoever has it, a `tackle` (by nobody: he stumbles; a fumble may
   * follow it), and the play's end: `outOfBounds`, `touchdown`, a tackle, or a fumble fallen
   * on (chain.ts).
   */
  readonly chain?: readonly Beat[] | null;
};

/** The first beat of a kind. */
export const beatOf = <K extends BeatKind>(
  call: PlayCall,
  kind: K,
): Extract<Beat, { kind: K }> | undefined =>
  call.beats.find((b): b is Extract<Beat, { kind: K }> => b.kind === kind);

/** Every reason a call can't be drawn; empty when it can. */
/** Yards from the middle of the field to a sideline. */
export const FIELD_HALF_WIDTH = 160 / 6;

/** Whether a spot is in the field of play, end zones included: short of both end lines and
 * both sidelines. */
export const inside = (s: PlayCall['situation'], [x, y]: Point): boolean =>
  -(s.yardline + 10) < x && x < 110 - s.yardline && Math.abs(y + s.hash) < FIELD_HALF_WIDTH;

export const problems = (call: PlayCall): string[] => {
  const out: string[] = [];
  const slots = [...call.offense.players, ...call.defense.players].map((p) => p.slot);
  const known = new Set(slots);
  if (known.size !== slots.length) out.push('a slot is used twice');
  if (call.offense.players.length !== 11) out.push('the offense is not 11');
  if (call.defense.players.length !== 11) out.push('the defense is not 11');
  for (const p of call.offense.players) if (p.at[0] >= 0) out.push(`${p.slot} lines up offside`);
  for (const p of call.defense.players) if (p.at[0] <= 0) out.push(`${p.slot} lines up offside`);
  for (const p of [...call.offense.players, ...call.defense.players])
    if (!inside(call.situation, p.at)) out.push(`${p.slot} lines up out of bounds`);
  for (const [slot, a] of Object.entries(call.assignments)) {
    if (!known.has(slot)) out.push(`assignment for unknown ${slot}`);
    if ('on' in a && a.on && !known.has(a.on)) out.push(`${slot} is assigned unknown ${a.on}`);
  }
  for (const p of slots) if (!call.assignments[p]) out.push(`${p} has no assignment`);
  for (const b of call.beats) {
    const who = 'to' in b ? b.to : 'by' in b ? b.by : undefined;
    for (const w of Array.isArray(who) ? who : who ? [who] : [])
      if (!known.has(w)) out.push(`${b.kind} names unknown ${w}`);
  }
  // A fumble returned: the hit ends the run, and the return has an end of its own after it.
  const loose = call.beats.findIndex((b) => b.kind === 'fumble');
  const before = loose < 0 ? call.beats : call.beats.slice(0, loose);
  const isEnd = (b: Beat): boolean =>
    [
      'tackle',
      'outOfBounds',
      'touchdown',
      'incomplete',
      'sack',
      'kneel',
      'spike',
      'attempt',
      'fairCatch',
      'muff',
      'blocked',
      'dead',
    ].includes(b.kind);
  const ends = before.filter(isEnd);
  if (loose >= 0 && call.beats.slice(loose).filter(isEnd).length > 1)
    out.push('a fumble is run back to more than one end');
  const dead = call.beats.some((b) => b.kind === 'foul' && b.dead);
  // An onside kick is loose off the tee: the fumble is its end.
  const onside = loose >= 0 && ends.length === 0 && before.some((b) => b.kind === 'kickoff');
  if (ends.length !== 1 && !dead && !onside) out.push('a play needs exactly one way to end');
  for (const f of call.feats ?? []) {
    if (!known.has(f.by)) out.push(`${f.kind} by unknown ${f.by}`);
    if ('on' in f && !known.has(f.on)) out.push(`${f.kind} on unknown ${f.on}`);
    if (f.kind === 'burst' && !(f.end > f.start))
      out.push(`${f.kind} by ${f.by} ends before it starts`);
  }
  const chain = call.chain ?? [];
  for (const b of chain) {
    const who = 'to' in b ? b.to : 'by' in b ? b.by : undefined;
    for (const w of Array.isArray(who) ? who : who ? [who] : [])
      if (!known.has(w)) out.push(`${b.kind} names unknown ${w}`);
    if (!['fumble', 'lateral', 'tackle', 'outOfBounds', 'touchdown'].includes(b.kind))
      out.push(`a chain has no ${b.kind}`);
  }
  if (chain.length > 0) {
    const from = call.beats.findLast((b) => b.kind === 'tackle' || b.kind === 'sack');
    if (!from) out.push('a chain goes on from a tackle or a sack');
    chain.forEach((b, i) => {
      const before = i === 0 ? from : chain[i - 1];
      if (b.kind === 'fumble' && before?.kind !== 'tackle' && before?.kind !== 'sack')
        out.push('a fumble in a chain comes out on a hit');
      if (b.kind !== 'fumble' && i > 0 && before?.kind === 'tackle')
        out.push('a tackle in a chain ends it, or the ball comes out');
      const ends =
        b.kind === 'outOfBounds' || b.kind === 'touchdown' || (b.kind === 'fumble' && !b.by);
      if (ends && i < chain.length - 1) out.push('a chain goes on after the play is over');
    });
  }
  const timed = [...call.beats, ...chain]
    .filter((b) => 't' in b)
    .map((b) => (b as { t: number }).t);
  if (timed.some((t, i) => i > 0 && t < timed[i - 1]!)) out.push('beats are out of order');
  return out;
};

/**
 * How much of a path the record gives: a fact covers its own path and
 * everything under it ('fact'); a fact under the path covers some of it
 * ('part': a spot known downfield, `beats.tackle.at.0`); else 'fill'.
 */
export const provenance = (facts: readonly string[], path: string): 'fact' | 'part' | 'fill' =>
  facts.some((f) => path === f || path.startsWith(`${f}.`))
    ? 'fact'
    : facts.some((f) => f.startsWith(`${path}.`))
      ? 'part'
      : 'fill';
