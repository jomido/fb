/**
 * HAND-WRITTEN CALLS: one complete PlayCall per scrimmage outcome, for the
 * lab and the tests. Each is the kind of call the server's completion makes;
 * `facts` marks what a real play's record would have pinned (the rest was
 * chosen to fit).
 *
 * Numbers are checked against people: nobody runs faster than about 10
 * yards a second (the tests hold every strip to it), and the beats leave
 * time for the drawn exchanges (a handoff needs the QB at the mesh a third
 * of a second early).
 */

import type {
  Alignment,
  Assignment,
  Beat,
  Evasion,
  Feat,
  DeadHow,
  Drop,
  KickResult,
  LeadBlock,
  PlayCall,
  Point,
} from './call';
import { speedOf } from './choreo';
import {
  DEFENSE,
  OFFENSE,
  type DefenseFront,
  type OffenseFormation,
  fieldGoal,
  fieldGoalBlock,
  kickoff,
  kickoffReturn,
  punt,
  puntReturn,
} from './formations';

type Jobs = Record<string, Assignment>;

/**
 * Each man his own speed, as the server gives a real call (complete.top_speed): his
 * position's, a few percent either way by his slot, the same in every example.
 */
const own = (p: Alignment): Alignment => {
  let h = 7;
  for (const ch of p.slot) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return { ...p, speed: Math.round(speedOf(p.pos) * (1 + ((h % 11) - 5) / 100) * 100) / 100 };
};

const call = (
  id: string,
  title: string,
  o: {
    formation: OffenseFormation;
    front: DefenseFront;
    coverage: string;
    concept: string;
    jobs: Jobs;
    beats: readonly Beat[];
    feats?: readonly Feat[];
    qb?: Drop;
    facts?: readonly string[];
    hash?: number;
    down?: number;
    distance?: number;
    yardline?: number;
  },
): PlayCall => {
  const formed = OFFENSE[o.formation]();
  const offense = formed.map(own);
  // By the goal line the end line is the back of the field: nobody lines up past a yard short of it.
  const deepest = 110 - (o.yardline ?? 35) - 1;
  const defense = (o.front === 'nickel' ? DEFENSE.nickel(formed) : DEFENSE.base())
    .map(own)
    .map((p) => (p.at[0] > deepest ? { ...p, at: [deepest, p.at[1]] as const } : p));
  return {
    id,
    title,
    situation: {
      down: o.down ?? 1,
      distance: o.distance ?? 10,
      yardline: o.yardline ?? 35,
      hash: o.hash ?? 0,
    },
    offense: {
      personnel: o.formation === 'victory' ? '22' : '11',
      formation: o.formation,
      players: offense,
    },
    defense: {
      personnel: o.front === 'nickel' ? 'nickel' : 'base',
      front: o.front === 'nickel' ? '4-2-5' : '4-3',
      coverage: o.coverage,
      players: defense,
    },
    concept: o.concept,
    ...(o.qb ? { qb: o.qb } : {}),
    assignments: o.jobs,
    beats: o.beats,
    facts: o.facts ?? [],
    ...(o.feats ? { feats: o.feats } : {}),
  };
};

// ---- assignments ----------------------------------------------------------------

/** Man under, two deep: the nickel's usual look. */
const COVER_2_MAN: Jobs = {
  DE1: { kind: 'rush' },
  DT1: { kind: 'rush' },
  DT2: { kind: 'rush' },
  DE2: { kind: 'rush' },
  WLB: { kind: 'zone', at: [6, -3.5] },
  MLB: { kind: 'zone', at: [6, 3] },
  CB1: { kind: 'man', on: 'X' },
  CB2: { kind: 'man', on: 'Z' },
  NB: { kind: 'man', on: 'SL' },
  FS: { kind: 'zone', at: [16, -8] },
  SS: { kind: 'zone', at: [15, 8] },
};

/** Against the run: the linebackers read, the strong safety comes down. */
const RUN_FIT: Jobs = {
  ...COVER_2_MAN,
  WLB: { kind: 'read' },
  MLB: { kind: 'read' },
  SS: { kind: 'zone', at: [8, 5] },
};

/** Zone blocking: each lineman on the man in front, the center and TE up to the linebackers. */
const runBlocks = (drive: Point): Jobs => ({
  LT: { kind: 'block', on: 'DE1', drive },
  LG: { kind: 'block', on: 'DT1', drive },
  C: { kind: 'block', on: 'WLB', drive },
  RG: { kind: 'block', on: 'DT2', drive },
  RT: { kind: 'block', on: 'DE2', drive },
  TE: { kind: 'block', on: 'MLB', drive },
});

/** Receivers on a run: release and stalk their corner. */
const STALK: Jobs = {
  X: { kind: 'route', path: [[5, 0]] },
  SL: { kind: 'route', path: [[4, 0]] },
  Z: { kind: 'route', path: [[5, 0]] },
};

/** Five-man protection, the back helping. */
const PROTECT: Jobs = {
  LT: { kind: 'protect', on: 'DE1' },
  LG: { kind: 'protect', on: 'DT1' },
  C: { kind: 'protect' },
  RG: { kind: 'protect', on: 'DT2' },
  RT: { kind: 'protect', on: 'DE2' },
  RB: { kind: 'protect' },
};

const ROUTES: Jobs = {
  X: { kind: 'route', path: [[18, 0]] },
  SL: { kind: 'route', path: [[3, 0]] },
  Z: {
    kind: 'route',
    path: [
      [10, 0],
      [9, -1],
    ],
  },
  TE: {
    kind: 'route',
    path: [
      [6, 0],
      [10, 3],
    ],
  },
};

const everyone = (slots: readonly string[], job: Assignment): Jobs =>
  Object.fromEntries(slots.map((s) => [s, job]));

const OFFENSE_SLOTS = (f: OffenseFormation): string[] => OFFENSE[f]().map((p) => p.slot);
const DEFENSE_SLOTS = DEFENSE.base().map((p) => p.slot);

// ---- the calls -------------------------------------------------------------------

/** The inside zone run down from behind, the free safety's chase; got by the SS on the way. */
/**
 * `on`: the carrier's evasion of the strong safety on the way, or a lead block; with
 * `shoestring`, the free safety's chase-down ends at his ankles.
 */
const runDown = (
  id: string,
  title: string,
  on: Evasion['kind'] | LeadBlock,
  shoestring = false,
): PlayCall =>
  call(id, title, {
    formation: 'singleback',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'inside zone',
    jobs: {
      ...runBlocks([1, 0.3]),
      RG: { kind: 'block', on: 'DT2', drive: [1, 0.3], finish: 'pancake' },
      ...STALK,
      QB: { kind: 'qb' },
      RB: { kind: 'mesh' },
      ...RUN_FIT,
    },
    beats: [
      { kind: 'handoff', t: 1, to: 'RB', at: [-3.5, 0.7] },
      {
        kind: 'tackle',
        t: 5.6,
        by: ['FS'],
        at: [26, 4],
        via: [
          [-1, 1.8],
          [1.5, 2.4],
          [12, 6],
        ],
      },
    ],
    feats: [
      { kind: 'pancake', by: 'RG' },
      typeof on === 'string' ? { kind: on, by: 'RB', on: 'SS', t: 2.9 } : on,
      { kind: 'burst', by: 'FS', start: 4.6, end: 5.6, shoestring },
    ],
    facts: ['beats.tackle.at', 'beats.tackle.by'],
  });

/** The out route broken up by the corner: standing, or laid out for it. */
const brokenUp = (kind: 'breakup' | 'divingBreakup'): PlayCall =>
  call(
    kind === 'breakup' ? 'pass-incomplete' : 'pass-dive-breakup',
    kind === 'breakup' ? 'Out route, broken up' : 'Out route, the corner laid out to break it up',
    {
      formation: 'shotgun',
      front: 'nickel',
      coverage: 'cover 2 man',
      concept: 'dropback',
      qb: { set: [-6, 0], t: 0.8 },
      jobs: {
        ...PROTECT,
        ...ROUTES,
        Z: { kind: 'route', path: [[10, 0]] },
        QB: { kind: 'qb' },
        ...COVER_2_MAN,
      },
      beats: [
        { kind: 'throw', t: 1.9, to: 'Z', flight: 'touch', at: [12, 20] },
        { kind: 'incomplete', defended: 'CB2', lands: [13.5, 22] },
      ],
      feats: [{ kind, by: 'CB2' }],
      facts: ['beats.throw.to', 'beats.incomplete.defended'],
    },
  );

/** Picked off by the free safety: in stride, or up over the receiver for it. */
const pickedOff = (kind: 'pick' | 'leapingPick'): PlayCall =>
  call(
    kind === 'pick' ? 'pass-interception' : 'pass-leaping-pick',
    kind === 'pick'
      ? 'Picked off by the free safety'
      : 'Picked off by the free safety, up over the receiver',
    {
      formation: 'singleback',
      front: 'nickel',
      coverage: 'cover 2 man',
      concept: 'dropback',
      qb: { set: [-7, 0], t: 1.2 },
      jobs: {
        ...PROTECT,
        ...ROUTES,
        SL: { kind: 'route', path: [[8, 0]] },
        QB: { kind: 'qb' },
        ...COVER_2_MAN,
      },
      beats: [
        { kind: 'throw', t: 2.2, to: 'SL', flight: 'touch', at: [16, -4] },
        { kind: 'interception', by: 'FS' },
        { kind: 'tackle', t: 4.9, by: ['TE'], at: [6, 3], via: [[12, -2]] },
      ],
      feats: [{ kind, by: 'FS' }],
      facts: ['beats.interception.by', 'beats.tackle.by'],
    },
  );

/** The slant to the slot, caught in stride, or in one hand. */
const slant = (id: string, title: string, feats: readonly Feat[] = []): PlayCall =>
  call(id, title, {
    feats,
    formation: 'shotgun',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'quick game',
    qb: { set: [-5.8, 0], t: 0.7 },
    jobs: {
      ...PROTECT,
      ...ROUTES,
      SL: { kind: 'route', path: [[3, 0]] },
      QB: { kind: 'qb' },
      ...COVER_2_MAN,
    },
    beats: [
      { kind: 'throw', t: 1.2, to: 'SL', flight: 'bullet', at: [6, -6] },
      { kind: 'catch', by: 'SL' },
      { kind: 'tackle', t: 2.6, by: ['WLB'], at: [9.5, -4.5] },
    ],
    facts: ['beats.throw.to', 'beats.throw.at', 'beats.tackle.at', 'beats.tackle.by'],
  });

/** The kick unit's blocks on the block unit, both lines in order across: the right edge comes free. */
const KICK_BLOCKS: Readonly<Record<string, string>> = {
  W2: 'EDGE', TE2: 'DL1', LT: 'DL2', LG: 'DL3', C: 'DL4',
  RG: 'DL5', RT: 'DL6', TE: 'DL7', W: 'DL8',
}; // prettier-ignore

/**
 * A kick at the posts from `yardline`, on `hash`: it reaches `at` (where it passes the end line,
 * meets the post, or comes down) and ends as `result` says; or, given `blocked`, it never gets
 * there: those beats stand in for the attempt.
 */
const kick = (
  id: string,
  title: string,
  concept: 'field goal' | 'extra point',
  yardline: number,
  hash: number,
  result: KickResult,
  at: Point,
  blocked?: Beat[],
): PlayCall => {
  const jobs: Jobs = {
    ...Object.fromEntries(
      Object.entries(KICK_BLOCKS).map(([b, on]): [string, Assignment] => [
        b,
        { kind: 'protect', on },
      ]),
    ),
    H: { kind: 'hold' },
    K: { kind: 'kick' },
    ...everyone(Object.values(KICK_BLOCKS), { kind: 'rush' }),
    EDGE2: { kind: 'rush' },
    S: { kind: 'stay' },
  };
  return {
    id,
    title,
    situation: { down: 4, distance: 6, yardline, hash },
    offense: { personnel: 'kick', formation: 'field goal', players: fieldGoal().map(own) },
    defense: {
      personnel: 'block',
      front: 'field goal block',
      coverage: 'none',
      players: fieldGoalBlock(Math.min(12, 100 - yardline + 8)).map(own),
    },
    concept,
    assignments: jobs,
    beats: blocked ?? [{ kind: 'attempt', t: 1.3, by: 'K', result, at }],
    facts: blocked
      ? ['beats.blocked', 'situation.yardline']
      : ['beats.attempt.result', 'situation.yardline'],
  };
};

/**
 * A punt from `yardline` on `hash`: it comes down at `lands` (the returner starts at `back`)
 * and ends there in a fair catch, bounces on to die at `dead`, or is fielded and run back
 * to `ret` (a tackle, out of bounds or a touchdown).
 */
const punted = (
  id: string,
  title: string,
  yardline: number,
  hash: number,
  back: Point,
  lands: Point,
  end:
    | { fair: true }
    | { t: number; at: Point; how: DeadHow; by?: string }
    | { ret: Beat; after?: Beat[] }
    | { muff: Beat; after?: Beat[] },
): PlayCall => {
  const offense = punt(hash).map(own);
  const shield: Readonly<Record<string, string>> = {
    W2: 'DL1', LT: 'DL2', LG: 'DL3', RG: 'DL4', RT: 'DL5', W: 'DL6',
  }; // prettier-ignore
  const jobs: Jobs = {
    ...Object.fromEntries(
      Object.entries(shield).map(([b, on]): [string, Assignment] => [b, { kind: 'protect', on }]),
    ),
    C: { kind: 'protect' },
    PP: { kind: 'protect' },
    G: { kind: 'cover' },
    G2: { kind: 'cover' },
    P: { kind: 'kick' },
    ...everyone(Object.values(shield), { kind: 'rush' }),
    V1: { kind: 'man', on: 'G' },
    V2: { kind: 'man', on: 'G' },
    V3: { kind: 'man', on: 'G2' },
    V4: { kind: 'man', on: 'G2' },
    PR: { kind: 'return' },
  };
  const last: Beat[] =
    'fair' in end
      ? [{ kind: 'fairCatch', by: 'PR' }]
      : 'muff' in end
        ? [{ kind: 'muff', t: 6.45, by: 'PR', at: lands }, end.muff, ...(end.after ?? [])]
        : 'ret' in end
          ? [{ kind: 'fielded', by: 'PR' }, end.ret, ...(end.after ?? [])]
          : [{ kind: 'dead', t: end.t, at: end.at, how: end.how, by: end.by ?? null }];
  return {
    id,
    title,
    situation: { down: 4, distance: 8, yardline, hash },
    offense: { personnel: 'punt', formation: 'punt', players: offense },
    defense: {
      personnel: 'return',
      front: 'punt return',
      coverage: 'none',
      players: puntReturn(offense, back).map(own),
    },
    concept: 'punt',
    assignments: jobs,
    beats: [{ kind: 'punt', t: 2.05, by: 'P', at: lands }, ...last],
    facts: ['beats.punt.at.0'],
  };
};

/**
 * A kickoff from the kicking team's 35, the middle of the field: it comes down at `lands`
 * and ends as `end` says (the returner waits at the 2 yd line, across from it).
 */
const kickedOff = (
  id: string,
  title: string,
  lands: Point,
  end: readonly Beat[],
  hands = false,
): PlayCall => {
  const offense = kickoff(0).map(own);
  // Against an onside kick, the hands team, all up (formations.py ONSIDE_MIDDLE, ONSIDE_DEEP).
  const back: Point = hands ? [34, 0] : [63, Math.round(lands[1] * 50) / 100];
  const defense = kickoffReturn(0, back, hands ? 15 : 24).map(own);
  const jobs: Jobs = {
    K: { kind: 'kick' },
    ...Object.fromEntries(
      offense
        .filter((a) => a.slot !== 'K')
        .map((a): [string, Assignment] => [a.slot, { kind: 'cover' }]),
    ),
    ...Object.fromEntries(
      defense.map((a): [string, Assignment] => [
        a.slot,
        a.slot === 'KR' ? { kind: 'return' } : { kind: 'protect' },
      ]),
    ),
  };
  return {
    id,
    title,
    situation: { down: 1, distance: 10, yardline: 35, hash: 0 },
    offense: { personnel: 'kickoff', formation: 'kickoff', players: offense },
    defense: { personnel: 'return', front: 'kickoff return', coverage: 'none', players: defense },
    concept: 'kickoff',
    assignments: jobs,
    beats: [{ kind: 'kickoff', t: 0.1, by: 'K', at: lands }, ...end],
    facts: ['beats.kickoff.at.0'],
  };
};

export const EXAMPLES: readonly PlayCall[] = [
  call('run-inside', 'Inside zone right, 6 yards', {
    formation: 'singleback',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'inside zone',
    jobs: {
      ...runBlocks([1, 0.3]),
      ...STALK,
      QB: { kind: 'qb' },
      RB: { kind: 'mesh' },
      ...RUN_FIT,
    },
    beats: [
      { kind: 'handoff', t: 1, to: 'RB', at: [-3.5, 0.7] },
      {
        kind: 'tackle',
        t: 2.4,
        by: ['MLB', 'SS'],
        at: [6, 3.2],
        via: [
          [-1, 1.8],
          [1.5, 2.4],
        ],
      },
    ],
    facts: ['beats.handoff.to', 'beats.tackle.at', 'beats.tackle.by', 'beats.tackle.t'],
  }),
  call('run-outside', 'Outside zone left, 12 yards', {
    formation: 'singleback',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'outside zone',
    jobs: {
      ...runBlocks([0.6, -1]),
      LT: { kind: 'block', on: 'DE1', drive: [0.6, -1], finish: 'pancake' },
      ...STALK,
      QB: { kind: 'qb' },
      RB: { kind: 'mesh' },
      ...RUN_FIT,
    },
    beats: [
      { kind: 'handoff', t: 0.9, to: 'RB', at: [-4.2, -1.2] },
      {
        kind: 'tackle',
        t: 3.4,
        by: ['CB1'],
        at: [12, -11],
        via: [
          [-2.5, -4.5],
          [0.5, -7.5],
        ],
      },
    ],
    facts: ['beats.tackle.at', 'beats.tackle.by'],
  }),
  runDown(
    'run-down',
    'Inside zone, 26 yards: a stiff arm, then run down from behind by the free safety',
    'stiffArm',
  ),
  runDown(
    'run-shoestring',
    'Inside zone, 26 yards: the free safety runs him down and dives at his ankles',
    'stiffArm',
    true,
  ),
  runDown('run-spin', 'Inside zone, 26 yards: a spin past the strong safety', 'spin'),
  runDown('run-juke', 'Inside zone, 26 yards: the strong safety dives and misses', 'juke'),
  runDown('run-lead', 'Inside zone, 26 yards: Z drives his corner off the run', {
    kind: 'leadBlock',
    by: 'Z',
    on: 'CB2',
    t: 3.25,
    at: [12.9, 6.7],
  }),
  runDown('run-hurdle', 'Inside zone, 26 yards: over the strong safety as he dives', 'hurdle'),
  runDown(
    'run-broken',
    "Inside zone, 26 yards: through the strong safety's tackle",
    'brokenTackle',
  ),
  call('run-dive', 'Goal to go from the 1: punched in with a dive', {
    formation: 'singleback',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'inside zone',
    yardline: 99,
    distance: 1,
    jobs: {
      ...runBlocks([1, 0.3]),
      ...STALK,
      QB: { kind: 'qb' },
      RB: { kind: 'mesh' },
      ...RUN_FIT,
    },
    beats: [
      { kind: 'handoff', t: 1, to: 'RB', at: [-3.5, 0.7] },
      { kind: 'touchdown', t: 2.2, at: [2, 0.6], via: [[-1, 0.6]] },
    ],
    feats: [{ kind: 'dive', by: 'RB' }],
    facts: ['beats.touchdown.at'],
  }),
  call('run-reach', 'Goal to go from the 6: met at the goal line, stretched over', {
    formation: 'singleback',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'inside zone',
    yardline: 94,
    distance: 6,
    jobs: {
      ...runBlocks([1, 0.3]),
      ...STALK,
      QB: { kind: 'qb' },
      RB: { kind: 'mesh' },
      ...RUN_FIT,
    },
    beats: [
      { kind: 'handoff', t: 1, to: 'RB', at: [-3.5, 0.7] },
      { kind: 'touchdown', t: 2.9, at: [6.5, 1.2], via: [[0, 0.8]] },
    ],
    feats: [{ kind: 'reach', by: 'RB', on: 'SS', t: 2.9 }],
    facts: ['beats.touchdown.at'],
  }),
  call('run-loss', 'Stuffed in the backfield, -2', {
    formation: 'singleback',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'inside zone',
    jobs: {
      ...runBlocks([1, 0.3]),
      RG: { kind: 'block', on: 'DT2', drive: [-1.6, 0] },
      ...STALK,
      QB: { kind: 'qb' },
      RB: { kind: 'mesh' },
      ...RUN_FIT,
    },
    beats: [
      { kind: 'handoff', t: 0.9, to: 'RB', at: [-3.8, 0.5] },
      { kind: 'tackle', t: 1.5, by: ['DT2'], at: [-2, 1.6], via: [[-2.8, 1.2]] },
    ],
    facts: ['beats.tackle.at', 'beats.tackle.by'],
  }),
  slant('pass-short', 'Slant to the slot, 13 yards'),
  // The snap off his hands at his feet: he bends and gathers it in, then sets and throws late.
  call('pass-bobble', 'The snap bobbled, gathered in: slant to the slot, 13 yards', {
    formation: 'shotgun',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'quick game',
    qb: { set: [-5.8, 0], t: 1.3 },
    jobs: {
      ...PROTECT,
      ...ROUTES,
      SL: { kind: 'route', path: [[3, 0]] },
      QB: { kind: 'qb' },
      ...COVER_2_MAN,
    },
    beats: [
      { kind: 'bobble', t: 0.35, by: 'QB', at: [-5.7, 0.9], gathered: 0.95 },
      { kind: 'throw', t: 1.75, to: 'SL', flight: 'bullet', at: [8, -7] },
      { kind: 'catch', by: 'SL' },
      { kind: 'tackle', t: 3.1, by: ['WLB'], at: [11, -5.5] },
    ],
    facts: ['beats.bobble', 'beats.throw.to', 'beats.throw.at', 'beats.tackle.at'],
  }),
  slant('pass-one-hand', 'Slant to the slot, one hand out for it: 13 yards', [
    { kind: 'oneHandedCatch', by: 'SL' },
  ]),
  call('pass-dive', 'Out to the slot, laid out for it: 9 yards', {
    formation: 'shotgun',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'quick game',
    qb: { set: [-5.8, 0], t: 0.7 },
    jobs: {
      ...PROTECT,
      ...ROUTES,
      SL: { kind: 'route', path: [[4, 0]] },
      QB: { kind: 'qb' },
      ...COVER_2_MAN,
    },
    beats: [
      { kind: 'throw', t: 1.5, to: 'SL', flight: 'bullet', at: [8.5, -9] },
      { kind: 'catch', by: 'SL' },
      { kind: 'tackle', t: 3.4, by: ['WLB'], at: [9, -9.5] },
    ],
    feats: [{ kind: 'divingCatch', by: 'SL' }],
    facts: ['beats.throw.to', 'beats.throw.at', 'beats.tackle.at', 'beats.tackle.by'],
  }),
  call('pass-deep', 'Go route down the left side, 41 yards', {
    formation: 'singleback',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'dropback',
    qb: { set: [-7.5, 0], t: 1.3 },
    jobs: {
      ...PROTECT,
      ...ROUTES,
      X: { kind: 'route', path: [[10, 0]] },
      QB: { kind: 'qb' },
      ...COVER_2_MAN,
    },
    beats: [
      { kind: 'throw', t: 2.4, to: 'X', flight: 'lob', at: [38, -15] },
      { kind: 'catch', by: 'X' },
      { kind: 'tackle', t: 5.75, by: ['CB1'], at: [40.5, -15.5] },
    ],
    feats: [{ kind: 'leapingCatch', by: 'X' }],
    facts: ['beats.throw.at', 'beats.tackle.at', 'beats.tackle.by'],
  }),
  // Play action: the fake to the back, the linebackers step up to it, the dig behind them.
  call('pass-play-action', 'Play action, the dig behind the linebackers: 19 yards', {
    formation: 'singleback',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'play action',
    qb: {
      set: [-5.4, 0],
      t: 1.85,
      fake: { t: 0.95, to: 'RB', at: [-3.6, 0.7], kept: 1.38 },
    },
    jobs: {
      ...PROTECT,
      ...ROUTES,
      RB: {
        kind: 'route',
        path: [
          [7.5, 2.2],
          [9, 7],
        ],
      },
      X: { kind: 'route', path: [[14, 0]] },
      QB: { kind: 'qb' },
      ...COVER_2_MAN,
    },
    beats: [
      { kind: 'throw', t: 2.7, to: 'X', flight: 'touch', at: [16, -9] },
      { kind: 'catch', by: 'X' },
      { kind: 'tackle', t: 4.6, by: ['FS'], at: [19, -7] },
    ],
    facts: ['beats.throw.at', 'beats.tackle.by'],
  }),
  ...(['breakup', 'divingBreakup'] as const).map((kind) => brokenUp(kind)),
  call('pass-toe-tap', 'Out route, toes in at the sideline: 12 yards', {
    formation: 'shotgun',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'dropback',
    qb: { set: [-6, 0], t: 0.8 },
    jobs: {
      ...PROTECT,
      ...ROUTES,
      Z: {
        kind: 'route',
        path: [
          [9, 0],
          [12.6, 8],
        ],
      },
      QB: { kind: 'qb' },
      ...COVER_2_MAN,
    },
    beats: [
      { kind: 'throw', t: 2.3, to: 'Z', flight: 'touch', at: [12, 25.4] },
      { kind: 'catch', by: 'Z' },
      { kind: 'outOfBounds', t: 4.3, at: [12.6, 26.4] },
    ],
    feats: [{ kind: 'toeTap', by: 'Z' }],
    facts: ['beats.throw.to', 'beats.outOfBounds.at'],
  }),
  ...(['pick', 'leapingPick'] as const).map((kind) => pickedOff(kind)),
  call('pass-hit', 'Hit as he throws: post down the middle, 21 yards', {
    formation: 'singleback',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'dropback',
    qb: { set: [-7.5, 0], t: 1.3 },
    jobs: {
      ...PROTECT,
      ...ROUTES,
      SL: { kind: 'route', path: [[10, 0]] },
      QB: { kind: 'qb' },
      ...COVER_2_MAN,
    },
    beats: [
      { kind: 'throw', t: 2.6, to: 'SL', flight: 'touch', at: [16, -3] },
      { kind: 'pressure', t: 2.85, by: 'DE2', hit: true },
      { kind: 'catch', by: 'SL' },
      { kind: 'tackle', t: 5.2, by: ['FS'], at: [21, -1.5] },
    ],
    facts: ['beats.pressure.by', 'beats.pressure.hit', 'beats.tackle.at'],
  }),
  call('pass-pressure', 'Out route under pressure, incomplete', {
    formation: 'shotgun',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'dropback',
    qb: { set: [-6, 0], t: 0.8 },
    jobs: {
      ...PROTECT,
      ...ROUTES,
      Z: { kind: 'route', path: [[10, 0]] },
      QB: { kind: 'qb' },
      ...COVER_2_MAN,
    },
    beats: [
      { kind: 'throw', t: 2.3, to: 'Z', flight: 'touch', at: [12, 20] },
      { kind: 'pressure', t: 2.3, by: 'DE1', hit: false },
      { kind: 'incomplete', lands: [13.5, 22] },
    ],
    facts: ['beats.throw.to'],
  }),
  call('pass-rollout', 'Out of the pocket under pressure: out route, incomplete', {
    formation: 'shotgun',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'dropback',
    qb: { set: [-6, 0], t: 0.8, out: [-5, 5.5] },
    jobs: {
      ...PROTECT,
      ...ROUTES,
      Z: { kind: 'route', path: [[10, 0]] },
      QB: { kind: 'qb' },
      ...COVER_2_MAN,
    },
    beats: [
      { kind: 'throw', t: 3.2, to: 'Z', flight: 'touch', at: [14, 20] },
      { kind: 'pressure', t: 3.2, by: 'DE2', hit: false },
      { kind: 'incomplete', lands: [13.5, 22] },
    ],
    feats: [{ kind: 'escape', by: 'QB' }],
    facts: ['beats.throw.to', 'qb.out'],
  }),
  call('pass-spoiled', 'Hit as he throws: out route, incomplete', {
    formation: 'shotgun',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'dropback',
    qb: { set: [-6, 0], t: 0.8 },
    jobs: {
      ...PROTECT,
      ...ROUTES,
      Z: { kind: 'route', path: [[10, 0]] },
      QB: { kind: 'qb' },
      ...COVER_2_MAN,
    },
    beats: [
      { kind: 'throw', t: 2.3, to: 'Z', flight: 'touch', at: [12, 20] },
      { kind: 'pressure', t: 2.55, by: 'DE1', hit: true },
      { kind: 'incomplete', lands: [13.5, 22] },
    ],
    feats: [{ kind: 'hit', by: 'DE1' }],
    facts: ['beats.throw.to'],
  }),
  call('holding', 'Holding on the right tackle, incomplete', {
    formation: 'shotgun',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'dropback',
    qb: { set: [-6, 0], t: 0.8 },
    jobs: {
      ...PROTECT,
      ...ROUTES,
      X: { kind: 'route', path: [[12, 0]] },
      QB: { kind: 'qb' },
      ...COVER_2_MAN,
    },
    beats: [
      { kind: 'foul', t: 1.7, by: 'RT', foul: 'offensive holding', dead: false },
      { kind: 'throw', t: 2.6, to: 'X', flight: 'touch', at: [14, -16] },
      { kind: 'incomplete', lands: [15.5, -18] },
    ],
    facts: ['beats.foul.by', 'beats.foul.foul'],
  }),
  call('sack', 'Sacked by the right end', {
    formation: 'singleback',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'dropback',
    qb: { set: [-7, 0], t: 1.3 },
    jobs: { ...PROTECT, ...ROUTES, QB: { kind: 'qb' }, ...COVER_2_MAN },
    beats: [{ kind: 'sack', t: 2.9, by: 'DE2', at: [-7.5, 0.6] }],
    feats: [{ kind: 'sack', by: 'DE2' }],
    facts: ['beats.sack.by', 'beats.sack.at'],
  }),
  call('scramble', 'Scramble right, out of bounds', {
    formation: 'shotgun',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'dropback',
    qb: { set: [-6, 0], t: 0.8 },
    jobs: { ...PROTECT, ...ROUTES, QB: { kind: 'qb' }, ...COVER_2_MAN },
    beats: [
      { kind: 'scramble', t: 2.6 },
      { kind: 'outOfBounds', t: 6.3, at: [4, 26.4], via: [[-4, 8]] },
    ],
    facts: ['beats.outOfBounds.at'],
  }),
  call('fumble-self', 'Inside zone, 6 yards: it comes out on the tackle, he falls on it', {
    formation: 'singleback',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'inside zone',
    jobs: {
      ...runBlocks([1, 0.3]),
      ...STALK,
      QB: { kind: 'qb' },
      RB: { kind: 'mesh' },
      ...RUN_FIT,
    },
    beats: [
      { kind: 'handoff', t: 1, to: 'RB', at: [-3.5, 0.7] },
      {
        kind: 'tackle',
        t: 2.4,
        by: ['MLB', 'SS'],
        at: [6, 3.2],
        via: [
          [-1, 1.8],
          [1.5, 2.4],
        ],
      },
      { kind: 'fumble', t: 3.4, lands: [7.2, 4.6], by: 'RB' },
    ],
    facts: ['beats.tackle.at', 'beats.tackle.by', 'beats.fumble.by'],
  }),
  call('fumble-mate', 'Inside zone, 6 yards: it comes out, the right guard falls on it', {
    formation: 'singleback',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'inside zone',
    jobs: {
      ...runBlocks([1, 0.3]),
      ...STALK,
      QB: { kind: 'qb' },
      RB: { kind: 'mesh' },
      ...RUN_FIT,
    },
    beats: [
      { kind: 'handoff', t: 1, to: 'RB', at: [-3.5, 0.7] },
      {
        kind: 'tackle',
        t: 2.4,
        by: ['MLB', 'SS'],
        at: [6, 3.2],
        via: [
          [-1, 1.8],
          [1.5, 2.4],
        ],
      },
      { kind: 'fumble', t: 3.6, lands: [4.8, 2.2], by: 'RG' },
    ],
    facts: ['beats.tackle.at', 'beats.tackle.by', 'beats.fumble.by'],
  }),
  call('fumble-lost', 'Inside zone, 6 yards: it comes out, the will linebacker falls on it', {
    formation: 'singleback',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'inside zone',
    jobs: {
      ...runBlocks([1, 0.3]),
      ...STALK,
      QB: { kind: 'qb' },
      RB: { kind: 'mesh' },
      ...RUN_FIT,
    },
    beats: [
      { kind: 'handoff', t: 1, to: 'RB', at: [-3.5, 0.7] },
      {
        kind: 'tackle',
        t: 2.4,
        by: ['MLB', 'SS'],
        at: [6, 3.2],
        via: [
          [-1, 1.8],
          [1.5, 2.4],
        ],
      },
      { kind: 'fumble', t: 3.6, lands: [7.4, 1.4], by: 'WLB' },
    ],
    facts: ['beats.tackle.at', 'beats.tackle.by', 'beats.fumble.by'],
  }),
  // Under center he has it 8 ticks after the snap (takeSnap): off his hands there, it rolls
  // back, and a tackle through the line falls on it.
  call('fumble-snap', 'Fumbled snap: off his hands, the defense falls on it', {
    formation: 'singleback',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'inside zone',
    jobs: {
      ...runBlocks([1, 0.3]),
      ...STALK,
      QB: { kind: 'qb' },
      RB: { kind: 'block' },
      ...RUN_FIT,
    },
    beats: [
      { kind: 'muff', t: 0.13, by: 'QB', at: [-1.2, 0] },
      { kind: 'fumble', t: 2.2, lands: [-3, -1], by: 'DT1' },
    ],
    facts: ['beats.muff', 'beats.fumble.by'],
  }),
  call('fumble-return', 'Inside zone: it comes out, the will linebacker runs it back 11 yards', {
    formation: 'singleback',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'inside zone',
    jobs: {
      ...runBlocks([1, 0.3]),
      ...STALK,
      QB: { kind: 'qb' },
      RB: { kind: 'mesh' },
      ...RUN_FIT,
    },
    beats: [
      { kind: 'handoff', t: 1, to: 'RB', at: [-3.5, 0.7] },
      {
        kind: 'tackle',
        t: 2.4,
        by: ['MLB', 'SS'],
        at: [6, 3.2],
        via: [
          [-1, 1.8],
          [1.5, 2.4],
        ],
      },
      { kind: 'fumble', t: 4.1, lands: [7.4, 1.4], by: 'WLB' },
      { kind: 'tackle', t: 6.4, by: ['QB'], at: [-4, 6.5] },
    ],
    facts: ['beats.tackle.at', 'beats.tackle.by', 'beats.fumble.by'],
  }),
  call(
    'fumble-scoop-score',
    'Sacked, and it comes out: a defensive tackle scoops it up and scores',
    {
      formation: 'shotgun',
      front: 'nickel',
      coverage: 'cover 2 man',
      concept: 'dropback',
      yardline: 14,
      qb: { set: [-7, 0], t: 1.3 },
      jobs: { ...PROTECT, ...ROUTES, QB: { kind: 'qb' }, ...COVER_2_MAN },
      beats: [
        { kind: 'sack', t: 2.9, by: 'DE2', at: [-7.5, 0.6] },
        { kind: 'fumble', t: 4.4, lands: [-8.6, -1.2], by: 'DT1' },
        { kind: 'touchdown', t: 5.6, at: [-15, -2.5] },
      ],
      feats: [{ kind: 'sack', by: 'DE2' }],
      facts: ['beats.sack.by', 'beats.fumble.by'],
    },
  ),
  call('fumble-sack', 'Sacked, and it comes out: the left tackle falls on it', {
    formation: 'shotgun',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'dropback',
    qb: { set: [-7, 0], t: 1.3 },
    jobs: { ...PROTECT, ...ROUTES, QB: { kind: 'qb' }, ...COVER_2_MAN },
    beats: [
      { kind: 'sack', t: 2.9, by: 'DE2', at: [-7.5, 0.6] },
      { kind: 'fumble', t: 4.2, lands: [-8.6, -1.2], by: 'LT' },
    ],
    feats: [{ kind: 'sack', by: 'DE2' }],
    facts: ['beats.sack.by', 'beats.fumble.by'],
  }),
  call('fumble-out', 'Scramble right: knocked out, and it comes loose over the sideline', {
    formation: 'shotgun',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'dropback',
    qb: { set: [-6, 0], t: 0.8 },
    jobs: { ...PROTECT, ...ROUTES, QB: { kind: 'qb' }, ...COVER_2_MAN },
    beats: [
      { kind: 'scramble', t: 2.6 },
      { kind: 'outOfBounds', t: 6.3, at: [4, 26.4], via: [[-4, 8]] },
      { kind: 'fumble', t: 6.9, lands: [5, 27.7] },
    ],
    facts: ['beats.outOfBounds.at', 'beats.fumble.how'],
  }),
  call('kneel', 'Victory formation: the kneel', {
    formation: 'victory',
    front: 'base',
    coverage: 'none',
    concept: 'kneel',
    jobs: {
      ...everyone(OFFENSE_SLOTS('victory'), { kind: 'stay' }),
      QB: { kind: 'qb' },
      ...everyone(DEFENSE_SLOTS, { kind: 'stay' }),
    },
    beats: [{ kind: 'kneel', t: 0.25 }],
    facts: ['concept'],
    down: 4,
    yardline: 30,
  }),
  call('spike', 'Spike to stop the clock', {
    formation: 'singleback',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'spike',
    jobs: {
      ...everyone(OFFENSE_SLOTS('singleback'), { kind: 'stay' }),
      QB: { kind: 'qb' },
      ...everyone(
        DEFENSE_SLOTS.filter((s) => !['SLB'].includes(s)),
        { kind: 'stay' },
      ),
      NB: { kind: 'stay' },
    },
    beats: [{ kind: 'spike', t: 0.2 }],
    facts: ['concept'],
    down: 2,
    distance: 6,
  }),
  call('false-start', 'False start on the right tackle', {
    formation: 'singleback',
    front: 'nickel',
    coverage: 'cover 2 man',
    concept: 'dropback',
    jobs: { ...PROTECT, ...ROUTES, QB: { kind: 'qb' }, ...COVER_2_MAN },
    beats: [{ kind: 'foul', t: -0.3, by: 'RT', foul: 'false start', dead: true }],
    facts: ['beats.foul'],
    hash: 3.1,
  }),
  kick(
    'kick-good',
    'Field goal from the left hash, 44 yards: good',
    'field goal',
    73,
    -3.1,
    'good',
    [37, 3.9],
  ),
  kick('kick-wide', 'Extra point: no good, wide right', 'extra point', 85, 0, 'wide', [25, 4.5]),
  // Blocked: the free edge gets a hand on it just off the foot; it drops behind the line and
  // he falls on it.
  kick(
    'kick-blocked',
    'Field goal: blocked, fallen on',
    'field goal',
    70,
    0,
    'good',
    [0, 0],
    [
      { kind: 'blocked', t: 1.48, by: 'EDGE2', at: [-5.24, 0.96] },
      { kind: 'fumble', t: 3.2, lands: [-8.5, 1.8], by: 'EDGE2' },
    ],
  ),
  kick(
    'kick-upright',
    'Field goal, 50 yards: no good, off the left upright',
    'field goal',
    67,
    0,
    'upright',
    [43, -3.08],
  ),
  kick(
    'kick-short',
    'Field goal, 58 yards: no good, short',
    'field goal',
    59,
    3.1,
    'short',
    [47, -2.6],
  ),
  punted('punt-fair', 'Punt, 44 yards: fair catch', 30, 3.1, [46, -2], [44, -4.5], { fair: true }),
  // Each dies as the ball stops: down at 2.05 s plus its flight (13 yd/s from PUNT_SPOT), then
  // its bounce on (7 yd/s), and 0.15 s to settle (complete.py complete_punt).
  punted('punt-downed', 'Punt, 47 yards: downed at the 6', 47, 0, [44, 2], [41, 3], {
    t: 7.25,
    at: [47, 1.5],
    how: 'downed',
    by: 'G',
  }),
  punted('punt-out', 'Punt, 38 yards: out of bounds', 40, 3.1, [44, -12], [35, -26], {
    t: 7.15,
    at: [38, -30.3],
    how: 'outOfBounds',
  }),
  punted('punt-touchback', 'Punt into the end zone: touchback', 55, -3.1, [42, 3], [44, 4], {
    t: 7.47,
    at: [50, 5],
    how: 'touchback',
  }),
  // Caught at 6.45 s (as a fair catch), then run back at the carrier's pace.
  punted('punt-return', 'Punt, 44 yards: returned 14, tackled', 30, 3.1, [46, -2], [44, -4.5], {
    ret: { kind: 'tackle', t: 8.9, by: ['G2', 'G'], at: [30, -10], via: [[38, -1]] },
  }),
  punted(
    'punt-return-fumble',
    'Punt, 44 yards: returned 8, stripped, a gunner falls on it',
    30,
    3.1,
    [46, -2],
    [44, -4.5],
    {
      ret: { kind: 'tackle', t: 7.9, by: ['G2'], at: [36, -6] },
      after: [{ kind: 'fumble', t: 9.2, lands: [34.2, -7.4], by: 'G' }],
    },
  ),
  // Off his hands as it comes down at 6.45 s: it bounces back past him, and a gunner, down
  // under it, falls on it.
  punted(
    'punt-muff',
    'Punt, 44 yards: muffed, a gunner falls on it',
    30,
    3.1,
    [46, -2],
    [44, -4.5],
    {
      muff: { kind: 'fumble', t: 8.3, lands: [41, -6.5], by: 'G' },
    },
  ),
  // Muffed, it bounces on past him; he picks it up on the run and brings it back 8 yards,
  // and a gunner tackles him.
  punted(
    'punt-muff-return',
    'Punt, 44 yards: muffed, picked up and run back 8 yards',
    30,
    3.1,
    [46, 6],
    [44, 4.5],
    {
      muff: { kind: 'fumble', t: 7.5, lands: [47, 5], by: 'PR' },
      after: [{ kind: 'tackle', t: 9.4, by: ['G2'], at: [36, 3] }],
    },
  ),
  punted('punt-return-td', 'Punt, 44 yards: returned for a touchdown', 30, 3.1, [46, 4], [44, 6], {
    ret: {
      kind: 'touchdown',
      t: 17,
      at: [-31, -12],
      via: [
        [24, -6],
        [6, 2],
      ],
    },
  }),
  // Each comes down 6 ticks (0.1 s) and its flight (18 yd/s from the tee) after the snap; a
  // knee 0.3 s after, a bounce on (7 yd/s) and 0.15 s to settle (complete.py
  // complete_kickoff).
  kickedOff(
    'kickoff-touchback',
    'Kickoff: touchback, downed in the end zone',
    [70, 2],
    [{ kind: 'dead', t: 4.28, at: [70, 2], how: 'touchback', by: 'KR' }],
  ),
  kickedOff(
    'kickoff-through',
    'Kickoff: touchback, through the end zone',
    [72, -3],
    [{ kind: 'dead', t: 4.97, at: [77, -3], how: 'touchback', by: null }],
  ),
  kickedOff(
    'kickoff-fair',
    'Kickoff: fair catch at the 7',
    [58, 4],
    [{ kind: 'fairCatch', by: 'KR' }],
  ),
  kickedOff(
    'kickoff-return',
    'Kickoff: returned 26, tackled',
    [64, -2],
    [
      { kind: 'fielded', by: 'KR' },
      { kind: 'tackle', t: 7.8, by: ['R3', 'L3'], at: [38, -9], via: [[52, 3]] },
    ],
  ),
  kickedOff(
    'kickoff-return-td',
    'Kickoff: returned for a touchdown',
    [66, 5],
    [
      { kind: 'fielded', by: 'KR' },
      {
        kind: 'touchdown',
        t: 18.2,
        at: [-36, 10],
        via: [
          [45, -6],
          [10, 14],
        ],
      },
    ],
  ),
  // Onside: off the tee along the ground, a big hop, rolling to a stop 10 yards on (11
  // yd/s), and the hands team's man falls on it.
  kickedOff(
    'onside-kick',
    'Onside kick: 10 yards, the receivers fall on it',
    [10, -9],
    [{ kind: 'fumble', t: 1.9, lands: [10, -9], by: 'F2' }],
    true,
  ),
];
