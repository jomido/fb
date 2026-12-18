/**
 * POSES: every state a player can be in, as frames of shapes (body.ts),
 * for each build. A frame is a `Figure`: where the pads, helmet, hands,
 * elbows, feet and ball are in the body frame (f forward, s right, art px
 * from the anchor), drawn for 16 px per yard. `figure` turns that into
 * shapes, layered by height: legs, then back and hips, arms (low), pads,
 * arms (raised), helmet, ball.
 *
 * Builds: heavy for linemen, normal for QB, TE, FB and LB, light for RB, WR,
 * DB and kickers. Durations are in 60 Hz ticks; cycles (walk, run) are
 * meant to advance by distance covered instead (motion.ts). Sideways moves
 * (shuffle, cut) are drawn going right; going left is the exact flip
 * (sprite.ts, hand 'left').
 */

import type { Point, Shape } from './body';

export type BuildName = 'light' | 'normal' | 'heavy';

export type Build = {
  /** Half-width of the shoulder pads, across (s). */
  readonly pad: number;
  /** Half-depth of the pads, front to back (f). */
  readonly padDepth: number;
  /** Half-width of the hips. */
  readonly hip: number;
  /** Arm and leg thickness (radius). */
  readonly arm: number;
  readonly leg: number;
};

export const BUILDS: Readonly<Record<BuildName, Build>> = {
  light: { pad: 6.6, padDepth: 3.1, hip: 2.6, arm: 0.95, leg: 1.2 },
  normal: { pad: 7.6, padDepth: 3.4, hip: 3.1, arm: 1.05, leg: 1.35 },
  heavy: { pad: 8.6, padDepth: 4.1, hip: 4.1, arm: 1.3, leg: 1.6 },
};

/** Which build a position wears. */
export const BUILD_OF: Readonly<Record<string, BuildName>> = {
  C: 'heavy',
  G: 'heavy',
  T: 'heavy',
  DT: 'heavy',
  DE: 'heavy',
  NT: 'heavy',
  QB: 'normal',
  TE: 'normal',
  FB: 'normal',
  LB: 'normal',
  RB: 'light',
  WR: 'light',
  CB: 'light',
  S: 'light',
  K: 'light',
  P: 'light',
};

type Arm = {
  readonly elbow: Point;
  readonly hand: Point;
  /** Raised arms draw over the pads. */
  readonly high?: boolean;
};

export type Figure = {
  /** Pads centre, forward of the anchor. */
  readonly lean?: number;
  /** Helmet centre; default just ahead of the pads. */
  readonly head?: Point;
  /** Shoulder line turned, radians; positive pulls the right shoulder back. */
  readonly twist?: number;
  /** A flat back running from the pads back to this f (bent over: stances). */
  readonly back?: number;
  readonly right: Arm;
  readonly left: Arm;
  /** Feet, right then left. */
  readonly feet: readonly [Point, Point];
  readonly ball?: Point;
  /** Ball height: over the hands (in flight, held high) or under them (tucked). */
  readonly ballHigh?: boolean;
  /** Height of the top of the player above the ground, px: sets the cast shadow's offset. */
  readonly height?: number;
  /** Off the ground by this many px (jumps, dives): the shadow falls further away. */
  readonly air?: number;
  /** The ball stood on its tip (held for a kick): round from above. */
  readonly ballRound?: boolean;
  /** The penalty flag, in a hand. */
  readonly flag?: Point;
};

const Z = {
  leg: 0,
  hips: 1,
  back: 2,
  armLow: 2.5,
  pads: 3,
  armHigh: 4,
  ballLow: 3.5,
  helmet: 5,
  ballHigh: 6,
};

const HELMET = { rf: 4.3, rs: 3.6 };
const CAP = { rf: 3, rs: 2.7 };
const STANDING = 32;

/**
 * The shadow offset: ceil(height / 8), at most 4 (pixel-art.md 4), plus up
 * to 2 more while airborne, so a leap reads even for a player already at the
 * cap (the named exception in pixel-art.md 12).
 */
export const shadowOffset = (height: number, air = 0): number =>
  Math.min(4, Math.ceil(height / 8)) + Math.min(2, Math.ceil(air / 8));

/** Who wears the figure: a player (helmet, pads, jersey) or an official (cap, striped shirt, no pads). */
export type Outfit = 'player' | 'official';

export const figure = (
  b: Build,
  g: Figure,
  outfit: Outfit = 'player',
): { shapes: Shape[]; height: number; air: number } => {
  const official = outfit === 'official';
  /** The top: a jersey, or a striped shirt. */
  const top = (shape: Omit<Extract<Shape, { kind: 'blob' }>, 'm'>): Shape =>
    official ? { ...shape, m: 'shirt', banded: true } : { ...shape, m: 'jersey' };
  const lean = g.lean ?? 0;
  const twist = g.twist ?? 0;
  const shapes: Shape[] = [];
  const add = (s: Shape): void => {
    shapes.push(s);
  };
  const at = (p: Point): Point => [p[0] + lean, p[1]];
  // Legs: pants from the hip to the knee, socks (jersey colour) to the cleat.
  g.feet.forEach((foot, i) => {
    const side = i === 0 ? 1 : -1;
    const hip: Point = [lean - 1.5, side * b.hip];
    const knee = mix(hip, foot, 0.55);
    add({
      kind: 'limb',
      m: official ? 'pants' : 'jersey',
      z: Z.leg,
      a: knee,
      b: foot,
      r: b.leg - 0.15,
    });
    add({ kind: 'limb', m: 'pants', z: Z.leg, a: hip, b: knee, r: b.leg });
    add({ kind: 'blob', m: 'cleat', z: Z.leg, at: foot, rf: 1.6, rs: 1.1 });
  });
  if (g.back !== undefined) {
    const tail = g.back;
    const rear: Point = [tail, 0];
    add({ kind: 'blob', m: 'pants', z: Z.hips, at: rear, rf: 2.6, rs: b.hip + 1.2 });
    const mid = (lean + tail) / 2;
    add(
      top({
        kind: 'blob',
        z: Z.back,
        at: [mid, 0],
        rf: (lean - tail) / 2 + 0.5,
        rs: b.pad - 1.8,
        power: 3,
      }),
    );
  }
  // Arms: sleeve to the elbow, skin to the hand.
  const shoulders: [Point, Point] = [
    at(turnedShoulder(b.pad - 1.6, twist)),
    at(turnedShoulder(-(b.pad - 1.6), twist)),
  ];
  [g.right, g.left].forEach((arm, i) => {
    const z = arm.high ? Z.armHigh : Z.armLow;
    const sh = shoulders[i]!;
    if (official) {
      // Short sleeves: skin from just past the shoulder.
      add({ kind: 'limb', m: 'shirt', z, a: sh, b: mix(sh, arm.elbow, 0.45), r: b.arm + 0.2 });
      add({ kind: 'limb', m: 'skin', z, a: mix(sh, arm.elbow, 0.45), b: arm.elbow, r: b.arm });
    } else {
      add({ kind: 'limb', m: 'jersey', z, a: sh, b: arm.elbow, r: b.arm + 0.2 });
      add({
        kind: 'limb',
        m: 'trim',
        z,
        a: mix(sh, arm.elbow, 0.62),
        b: mix(sh, arm.elbow, 0.78),
        r: b.arm + 0.2,
      });
    }
    add({ kind: 'limb', m: 'skin', z, a: arm.elbow, b: arm.hand, r: b.arm });
    add({ kind: 'blob', m: 'skin', z, at: arm.hand, rf: 1.25, rs: 1.25 });
  });
  add(
    top({
      kind: 'blob',
      z: Z.pads,
      at: [lean, 0],
      rf: b.padDepth,
      rs: b.pad,
      power: official ? 2.2 : 2.6,
      turn: twist,
    }),
  );
  const [hf, hs] = g.head ?? [lean + 1, 0];
  if (g.flag) add({ kind: 'blob', m: 'flag', z: Z.ballHigh, at: g.flag, rf: 1.3, rs: 1.6 });
  if (official) {
    // A cap: the crown, and a brim a little lower out front.
    add({ kind: 'blob', m: 'cap', z: Z.helmet, at: [hf - 0.3, hs], rf: CAP.rf, rs: CAP.rs });
    add({
      kind: 'blob',
      m: 'cap',
      z: Z.helmet - 0.5,
      at: [hf + CAP.rf - 0.2, hs],
      rf: 1.6,
      rs: 2.6,
    });
    if (g.ball) add({ kind: 'blob', m: 'ball', z: Z.ballLow, at: g.ball, rf: 2.1, rs: 1.3 });
    return { shapes, height: g.height ?? STANDING, air: g.air ?? 0 };
  }
  // Helmet: shell, the stripe down its crown, the facemask across its front.
  add({ kind: 'blob', m: 'helmet', z: Z.helmet, at: [hf, hs], rf: HELMET.rf, rs: HELMET.rs });
  add({
    kind: 'limb',
    m: 'stripe',
    z: Z.helmet,
    a: [hf - HELMET.rf + 0.8, hs],
    b: [hf + HELMET.rf - 1.6, hs],
    r: 0.5,
  });
  add({
    kind: 'limb',
    m: 'facemask',
    z: Z.helmet,
    a: [hf + HELMET.rf + 0.2, hs - 1.8],
    b: [hf + HELMET.rf + 0.2, hs + 1.8],
    r: 0.6,
  });
  if (g.ball) {
    const z = g.ballHigh ? Z.ballHigh : Z.ballLow;
    const [rf, rs] = g.ballRound ? [1.4, 1.4] : [2.1, 1.3];
    add({ kind: 'blob', m: 'ball', z, at: g.ball, rf, rs });
  }
  return { shapes, height: g.height ?? STANDING, air: g.air ?? 0 };
};

const turnedShoulder = (s: number, twist: number): Point => [
  -s * Math.sin(twist),
  s * Math.cos(twist),
];
const mix = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];

// ---- the states -------------------------------------------------------------

export type Frame = { readonly figure: Figure; readonly ticks: number };
export type StateName = keyof typeof FIRST | keyof typeof SECOND;

export type State = {
  readonly title: string;
  readonly loop: boolean;
  /** A cycle whose frames advance by distance (motion.ts), not time. */
  readonly stride?: boolean;
  readonly frames: (b: Build) => readonly Frame[];
};

/** Hands hanging at the sides. */
export const hanging = (b: Build, side: 1 | -1, forward = 1.5): Arm => ({
  elbow: [-0.5, side * (b.pad + 0.4)],
  hand: [forward, side * (b.pad + 0.6)],
});
export const standFeet: readonly [Point, Point] = [
  [2.5, 3],
  [2.5, -3],
];

/** Running legs and pumping arms, phase 0..5 (0 and 3 are the long strides). */
const runFigure = (b: Build, phase: number): Figure => {
  const stride = [8, 4, 0.5, -7, -3, 0.5][phase]!;
  const other = [-7, -3, 0.5, 8, 4, 0.5][phase]!;
  const swing = (f: number, side: 1 | -1): Arm => ({
    elbow: [f * 0.4 - 0.5, side * (b.pad + 0.8)],
    hand: [f * 0.75 + 0.5, side * (b.pad + (f > 0 ? -0.6 : 0.8))],
  });
  return {
    lean: 1,
    head: [3, 0],
    feet: [
      [stride, 2.6],
      [other, -2.6],
    ],
    // Arms swing opposite their legs.
    right: swing(other, 1),
    left: swing(stride, -1),
  };
};

/** The ball tucked under the right arm, against the chest. */
const tucked = (b: Build): Pick<Figure, 'right' | 'ball'> => ({
  right: { elbow: [-1.5, b.pad + 0.6], hand: [4, b.pad - 2.6] },
  ball: [2.6, b.pad - 2.4],
});
const carryFigure = (b: Build, phase: number): Figure => ({ ...runFigure(b, phase), ...tucked(b) });

export const cycle = (n: number, f: (i: number) => Figure, ticks: number): Frame[] =>
  Array.from({ length: n }, (_, i) => ({ figure: f(i), ticks }));

/** The first list: standing, stances, running, the ball's main moments. */
const FIRST = {
  idle: {
    title: 'standing',
    loop: true,
    frames: (b) => [
      { figure: { right: hanging(b, 1), left: hanging(b, -1), feet: standFeet }, ticks: 70 },
      {
        figure: { right: hanging(b, 1, 2.5), left: hanging(b, -1), feet: standFeet, head: [1, 1] },
        ticks: 30,
      },
      { figure: { right: hanging(b, 1), left: hanging(b, -1), feet: standFeet }, ticks: 50 },
      {
        figure: { right: hanging(b, 1), left: hanging(b, -1, 2.5), feet: standFeet, head: [1, -1] },
        ticks: 30,
      },
    ],
  },
  walk: {
    title: 'walking',
    loop: true,
    stride: true,
    frames: (b) =>
      cycle(
        4,
        (i) => {
          const step = [4.5, 2, -1.5, 2][i]!;
          const back = [-1.5, 2, 4.5, 2][i]!;
          return {
            feet: [
              [step, 3],
              [back, -3],
            ],
            right: hanging(b, 1, back - 0.5),
            left: hanging(b, -1, step - 0.5),
          };
        },
        12,
      ),
  },
  stance3: {
    title: 'three-point stance',
    loop: true,
    frames: (b) => {
      const pose = (shift: number): Figure => ({
        lean: 3,
        back: -6.5,
        head: [7.5 + shift, 0],
        right: { elbow: [6.5, b.pad - 1.5], hand: [10, 3.5] },
        left: { elbow: [0.5, -(b.pad + 1)], hand: [-2.5, -(b.pad - 0.5)] },
        feet: [
          [-9.5, 4.5],
          [-8, -5],
        ],
        height: 16,
      });
      return [
        { figure: pose(0), ticks: 90 },
        { figure: pose(-1), ticks: 20 },
      ];
    },
  },
  stance2: {
    title: 'ready (two-point)',
    loop: true,
    frames: (b) => {
      const pose = (shift: number): Figure => ({
        lean: 1.5 + shift,
        head: [3.5 + shift, 0],
        right: { elbow: [1.5, b.pad + 0.6], hand: [4 + shift, b.pad - 1.5] },
        left: { elbow: [1.5, -(b.pad + 0.6)], hand: [4 + shift, -(b.pad - 1.5)] },
        feet: [
          [-4.5, 3.5],
          [4, -3],
        ],
        height: 26,
      });
      return [
        { figure: pose(0), ticks: 60 },
        { figure: pose(1), ticks: 40 },
      ];
    },
  },
  underCenter: {
    title: 'QB under center',
    loop: true,
    frames: () => [
      {
        figure: {
          lean: 2,
          head: [4.5, 0],
          right: { elbow: [5, 4], hand: [9, 0.8] },
          left: { elbow: [5, -4], hand: [9, -0.8] },
          feet: [
            [-1, 4.5],
            [-1, -4.5],
          ],
          height: 22,
        },
        ticks: 60,
      },
      {
        figure: {
          lean: 2,
          head: [4.5, 1],
          right: { elbow: [5, 4], hand: [9, 0.8] },
          left: { elbow: [5, -4], hand: [9, -0.8] },
          feet: [
            [-1, 4.5],
            [-1, -4.5],
          ],
          height: 22,
        },
        ticks: 25,
      },
    ],
  },
  shotgun: {
    title: 'QB in shotgun',
    loop: true,
    frames: (b) => [
      {
        figure: {
          right: { elbow: [3, b.pad - 0.5], hand: [6, 2] },
          left: { elbow: [3, -(b.pad - 0.5)], hand: [6, -2] },
          feet: [
            [1, 4],
            [1, -4],
          ],
        },
        ticks: 60,
      },
      {
        figure: {
          head: [1, -1],
          right: { elbow: [3, b.pad - 0.5], hand: [6, 2] },
          left: { elbow: [3, -(b.pad - 0.5)], hand: [6, -2] },
          feet: [
            [1, 4],
            [1, -4],
          ],
        },
        ticks: 30,
      },
    ],
  },
  run: {
    title: 'running',
    loop: true,
    stride: true,
    frames: (b) => cycle(6, (i) => runFigure(b, i), 6),
  },
  carry: {
    title: 'running with the ball',
    loop: true,
    stride: true,
    frames: (b) => cycle(6, (i) => carryFigure(b, i), 6),
  },
  throw: {
    title: 'throwing',
    loop: false,
    frames: (b) => {
      const set: Figure = {
        right: { elbow: [2, b.pad - 1], hand: [4.5, 1.5] },
        left: { elbow: [2, -(b.pad - 1)], hand: [4.5, -1.5] },
        ball: [5, 0],
        ballHigh: true,
        feet: [
          [0, 4],
          [1, -4],
        ],
      };
      return [
        { figure: set, ticks: 10 },
        {
          // Wind up: shoulders turned, ball back behind the helmet, front arm pointing.
          figure: {
            twist: 0.8,
            head: [1, -0.5],
            right: { elbow: [-4, b.pad - 0.5], hand: [-6.5, 5], high: true },
            left: { elbow: [3, -(b.pad - 1)], hand: [7.5, -3.5], high: true },
            ball: [-7, 4.2],
            ballHigh: true,
            feet: [
              [-4, 4],
              [5, -3],
            ],
          },
          ticks: 14,
        },
        {
          // Release: the arm comes through high.
          figure: {
            twist: -0.35,
            lean: 1,
            head: [2.5, 0],
            right: { elbow: [4, b.pad - 1.5], hand: [9.5, 3], high: true },
            left: { elbow: [-1.5, -(b.pad + 0.5)], hand: [0.5, -(b.pad - 0.5)] },
            ball: [11, 2.5],
            ballHigh: true,
            feet: [
              [-3, 4],
              [5, -3],
            ],
          },
          ticks: 4,
        },
        {
          // Follow through, across the body.
          figure: {
            twist: -0.6,
            lean: 1.5,
            head: [3, 0],
            right: { elbow: [4.5, 2.5], hand: [6, -3.5], high: true },
            left: { elbow: [-2.5, -(b.pad + 0.5)], hand: [-1, -(b.pad - 0.5)] },
            feet: [
              [2, 4.5],
              [4, -3],
            ],
          },
          ticks: 14,
        },
        { figure: { right: hanging(b, 1), left: hanging(b, -1), feet: standFeet }, ticks: 20 },
      ];
    },
  },
  handoff: {
    title: 'handing off',
    loop: false,
    frames: (b) => {
      const reach = (ball: boolean): Figure => ({
        twist: -0.3,
        head: [1, 1],
        right: { elbow: [2, b.pad + 1.5], hand: [2, 12.2] },
        left: { elbow: [3.5, 2], hand: [3, 9.8] },
        ...(ball ? { ball: [2.5, 11.2] as Point } : {}),
        feet: [
          [0, 4.5],
          [1, -3.5],
        ],
      });
      return [
        {
          figure: {
            right: { elbow: [2, b.pad - 1], hand: [4.5, 1.5] },
            left: { elbow: [2, -(b.pad - 1)], hand: [4.5, -1.5] },
            ball: [5, 0],
            ballHigh: true,
            feet: standFeet,
          },
          ticks: 10,
        },
        { figure: reach(true), ticks: 12 },
        { figure: reach(false), ticks: 10 },
        { figure: { right: hanging(b, 1), left: hanging(b, -1), feet: standFeet }, ticks: 16 },
      ];
    },
  },
  takeHandoff: {
    title: 'taking a handoff',
    loop: false,
    frames: (b) => {
      // The pocket: the near (left) arm high across the chest, the far arm low across the belly.
      const pocket = (phase: number, ball: boolean): Figure => ({
        ...runFigure(b, phase),
        left: { elbow: [3.5, -(b.pad + 0.5)], hand: [5, 3], high: true },
        right: { elbow: [1, b.pad + 0.5], hand: [3, -3] },
        ...(ball ? { ball: [3.5, 0] as Point } : {}),
      });
      return [
        { figure: pocket(0, false), ticks: 7 },
        { figure: pocket(1, false), ticks: 7 },
        { figure: pocket(2, true), ticks: 8 },
        { figure: carryFigure(b, 3), ticks: 7 },
        { figure: carryFigure(b, 4), ticks: 7 },
      ];
    },
  },
  catch: {
    title: 'catching',
    loop: false,
    frames: (b) => {
      const reach = (phase: number, ball: boolean): Figure => ({
        ...runFigure(b, phase),
        right: { elbow: [5, 3.5], hand: [10, 1.6], high: true },
        left: { elbow: [5, -3.5], hand: [10, -1.6], high: true },
        ...(ball ? { ball: [11.5, 0] as Point, ballHigh: true } : {}),
      });
      return [
        { figure: reach(0, false), ticks: 6 },
        { figure: reach(1, true), ticks: 6 },
        {
          figure: {
            ...runFigure(b, 2),
            right: { elbow: [3, 4], hand: [6, 1.6], high: true },
            left: { elbow: [3, -4], hand: [6, -1.6], high: true },
            ball: [7, 0],
            ballHigh: true,
          },
          ticks: 6,
        },
        { figure: carryFigure(b, 3), ticks: 8 },
        { figure: carryFigure(b, 4), ticks: 8 },
      ];
    },
  },
} satisfies Record<string, State>;

/** The first list, typed as states, for poses built from them. */
const first: Readonly<Record<keyof typeof FIRST, State>> = FIRST;

// ---- the second list ----------------------------------------------------------

/** A hand held out to the side, `by` past the shoulder pad, kept inside the cell for every build. */
export const out = (b: Build, by: number): number => Math.min(b.pad + by, 11.8);

/** Lying face down along the facing, arms at the sides or reaching forward. */
const prone = (
  b: Build,
  o: { reach?: boolean; ball?: Point; height?: number; air?: number } = {},
): Figure => ({
  lean: 4,
  back: -5,
  head: [8, 0],
  right: o.reach
    ? { elbow: [7.5, b.pad - 1], hand: [11, 4.5], high: true }
    : { elbow: [1, b.pad + 1.2], hand: [3.5, b.pad + 2.2] },
  left: o.reach
    ? { elbow: [7.5, -(b.pad - 1)], hand: [11, -4.5], high: true }
    : { elbow: [1, -(b.pad + 1.2)], hand: [3.5, -(b.pad + 2.2)] },
  feet: [
    [-11, 3],
    [-11, -3],
  ],
  ...(o.ball ? { ball: o.ball, ballHigh: true } : {}),
  height: o.height ?? 6,
  ...(o.air ? { air: o.air } : {}),
});

/** Down on the right knee, left foot forward. */
const kneeling = (
  b: Build,
  arms?: Pick<Figure, 'right' | 'left' | 'ball' | 'ballHigh' | 'ballRound'>,
): Figure => ({
  lean: 0.5,
  head: [2, 0],
  right: hanging(b, 1),
  left: hanging(b, -1),
  feet: [
    [-7, 3],
    [3.5, -3],
  ],
  height: 20,
  ...arms,
});

/** Leaning into a block, hands on the man in front. */
const blocking = (b: Build, step: 0 | 1): Figure => ({
  lean: 2.5,
  head: [5, 0],
  right: { elbow: [5, b.pad + 0.5], hand: [9, 3.5], high: true },
  left: { elbow: [5, -(b.pad + 0.5)], hand: [9, -3.5], high: true },
  feet: step
    ? [
        [-3, 4.5],
        [-6.5, -4.5],
      ]
    : [
        [-6.5, 4.5],
        [-3, -4.5],
      ],
  height: 26,
});

/** Arms up over the helmet (from above: hands just ahead of it). */
export const armsUp = (b: Build, wide = 2.5): Pick<Figure, 'right' | 'left'> => ({
  right: { elbow: [2, b.pad - 1], hand: [3.5, wide], high: true },
  left: { elbow: [2, -(b.pad - 1)], hand: [3.5, -wide], high: true },
});

/** The ball held at the chest in both hands: under the helmet, over the hands. */
const holdingBall = (b: Build): Pick<Figure, 'right' | 'left' | 'ball' | 'ballHigh'> => ({
  right: { elbow: [2.5, b.pad - 1], hand: [5.5, 1.6] },
  left: { elbow: [2.5, -(b.pad - 1)], hand: [5.5, -1.6] },
  ball: [6.5, 0],
  ballHigh: false,
});

export const crouch = (b: Build): Figure => ({
  lean: 1,
  head: [3, 0],
  right: hanging(b, 1, 3),
  left: hanging(b, -1, 3),
  feet: [
    [1, 3.5],
    [1, -3.5],
  ],
  height: 24,
});

/** Kicking stance: arms out for balance. */
const balance = (b: Build): Pick<Figure, 'right' | 'left'> => ({
  right: { elbow: [0, b.pad + 2], hand: [0.5, out(b, 4.5)] },
  left: { elbow: [1, -(b.pad + 2)], hand: [3, -out(b, 4.5)] },
});

/** Ticks the holder has the snap in his hands before he puts it down (`hold`, frame 0). */
export const HOLD_PLACE = 8;
/** Where he puts it down, px: this far to his left and ahead, whatever his build. */
export const HOLD_BESIDE = 11.6;
export const HOLD_AHEAD = 1.6;

/** The second list: snaps, footwork, contact, the ground, the air, kicks. */
const SECOND = {
  snap: {
    title: 'snapping (center)',
    loop: false,
    frames: (b) => {
      const stance = first.stance3.frames(b)[0]!.figure;
      return [
        {
          figure: {
            ...stance,
            right: { elbow: [7.5, b.pad - 2], hand: [10.5, 1.8], high: true },
            ball: [11.5, 0],
          },
          ticks: 30,
        },
        // The ball goes back between the legs, out of sight under the body.
        {
          figure: { ...stance, right: { elbow: [4, b.pad - 2], hand: [-1, 1] } },
          ticks: 6,
        },
        { figure: blocking(b, 0), ticks: 20 },
      ];
    },
  },
  takeSnap: {
    title: 'QB taking the snap',
    loop: false,
    frames: (b) => {
      const under = first.underCenter.frames(b)[0]!.figure;
      return [
        { figure: { ...under, ball: [9.5, 0], ballHigh: true }, ticks: 8 },
        { figure: { ...under, lean: 1, head: [3, 0], ...holdingBall(b) }, ticks: 10 },
        { figure: { ...holdingBall(b), feet: standFeet }, ticks: 20 },
      ];
    },
  },
  backpedal: {
    title: 'backpedal',
    loop: true,
    stride: true,
    frames: (b) =>
      cycle(
        4,
        (i) => {
          const pump = [1, 0, -1, 0][i]!;
          return {
            lean: 1.5,
            head: [3.5, 0],
            right: { elbow: [-1.5, b.pad + 0.8], hand: [1.5 - pump, b.pad + 0.2] },
            left: { elbow: [-1.5, -(b.pad + 0.8)], hand: [1.5 + pump, -(b.pad + 0.2)] },
            // Steps ahead of the pads, where they show from above.
            feet: [
              [[5.5, 3.5, 1.5, 3.5][i]!, 3],
              [[1.5, 3.5, 5.5, 3.5][i]!, -3],
            ],
            height: 28,
          };
        },
        7,
      ),
  },
  shuffle: {
    title: 'shuffle (to the right)',
    loop: true,
    stride: true,
    frames: (b) =>
      cycle(
        4,
        (i) => {
          const [r, l] = [
            [7.5, -4.5],
            [6, -3.5],
            [4.5, -2.5],
            [6, -3.5],
          ][i]!;
          return {
            lean: 1.5,
            head: [3.5, 0],
            right: { elbow: [1.5, b.pad + 0.6], hand: [4, b.pad - 1.5] },
            left: { elbow: [1.5, -(b.pad + 0.6)], hand: [4, -(b.pad - 1.5)] },
            feet: [
              [4.5, r!],
              [4.5, l!],
            ],
            height: 28,
          };
        },
        7,
      ),
  },
  passSet: {
    title: 'pass set (kick slide)',
    loop: true,
    stride: true,
    frames: (b) =>
      cycle(
        4,
        (i) => ({
          lean: 1.5,
          head: [3.5, 0],
          right: { elbow: [2, b.pad], hand: [5.5, 3], high: true },
          left: { elbow: [2, -b.pad], hand: [5.5, -3], high: true },
          feet: [
            [[-2, -4.5, -3, -2][i]!, [5.5, 6.5, 6, 5.5][i]!],
            [[0, 0, -1.5, -1][i]!, -4.5],
          ],
          height: 28,
        }),
        8,
      ),
  },
  block: {
    title: 'blocking, engaged',
    loop: true,
    frames: (b) => [
      { figure: blocking(b, 0), ticks: 14 },
      { figure: blocking(b, 1), ticks: 14 },
    ],
  },
  tackle: {
    title: 'tackling (wrap)',
    loop: false,
    frames: (b) => [
      {
        figure: {
          lean: 2,
          head: [4.5, 0],
          right: { elbow: [4, b.pad + 1.5], hand: [8, b.pad], high: true },
          left: { elbow: [4, -(b.pad + 1.5)], hand: [8, -b.pad], high: true },
          feet: [
            [-5, 3.5],
            [2, -3.5],
          ],
          height: 26,
        },
        ticks: 8,
      },
      {
        figure: {
          lean: 3,
          head: [6, 3],
          right: { elbow: [6, b.pad], hand: [8.5, 1], high: true },
          left: { elbow: [6, -b.pad], hand: [8.5, -1], high: true },
          feet: [
            [-6, 3.5],
            [-1, -3.5],
          ],
          height: 22,
        },
        ticks: 10,
      },
      {
        figure: {
          lean: 3.5,
          head: [6.5, 3],
          right: { elbow: [6, b.pad], hand: [8.5, 1], high: true },
          left: { elbow: [6, -b.pad], hand: [8.5, -1], high: true },
          feet: [
            [-8, 3],
            [-3, -3.5],
          ],
          height: 22,
        },
        ticks: 12,
      },
    ],
  },
  diveTackle: {
    title: 'diving tackle',
    loop: false,
    frames: (b) => [
      { figure: { ...crouch(b), lean: 2.5, head: [5, 0], height: 20 }, ticks: 6 },
      { figure: prone(b, { reach: true, height: 10, air: 8 }), ticks: 10 },
      { figure: prone(b, { reach: true }), ticks: 20 },
    ],
  },
  tackled: {
    title: 'tackled: stumble, fall',
    loop: false,
    frames: (b) => [
      {
        figure: {
          lean: 3,
          head: [6, 1.5],
          twist: 0.2,
          right: { elbow: [1, b.pad + 2], hand: [2, out(b, 4.5)] },
          left: { elbow: [2, -(b.pad + 2)], hand: [5, -out(b, 3.5)] },
          feet: [
            [-6, 4],
            [1, -3],
          ],
          height: 26,
        },
        ticks: 8,
      },
      {
        figure: {
          lean: 4,
          back: -3.5,
          head: [8, 0.5],
          right: { elbow: [7, b.pad], hand: [10.5, 4.5], high: true },
          left: { elbow: [7, -b.pad], hand: [10.5, -4.5], high: true },
          feet: [
            [-9, 3],
            [-7, -3],
          ],
          height: 14,
        },
        ticks: 8,
      },
      { figure: prone(b), ticks: 20 },
    ],
  },
  slip: {
    title: 'slip: his feet go out from under him',
    loop: false,
    frames: (b) => [
      {
        // The plant foot skids on out ahead and wide; upright, he throws his arms out.
        figure: {
          lean: -0.5,
          head: [1.5, 0.5],
          right: { elbow: [0, b.pad + 2.5], hand: [1.5, out(b, 6.5)], high: true },
          left: { elbow: [0.5, -(b.pad + 2.5)], hand: [2.5, -out(b, 6)], high: true },
          feet: [
            [-3, 3],
            [7, -4],
          ],
          height: 28,
        },
        ticks: 6,
      },
      {
        // Both feet out in front, he sits back, a hand going down to the turf behind him.
        figure: {
          lean: -2,
          head: [-0.5, -1.5],
          twist: -0.4,
          right: { elbow: [1, b.pad + 2.5], hand: [3, out(b, 6)], high: true },
          left: { elbow: [-2, -(b.pad + 1)], hand: [-4.5, -(b.pad + 2)] },
          feet: [
            [6, 4],
            [9, -2],
          ],
          height: 16,
        },
        ticks: 8,
      },
      // He rolls over onto the turf.
      { figure: prone(b, { height: 10 }), ticks: 8 },
      { figure: prone(b), ticks: 12 },
    ],
  },
  down: {
    title: 'down on the ground',
    loop: true,
    frames: (b) => [
      { figure: prone(b), ticks: 80 },
      { figure: { ...prone(b), head: [8, 1] }, ticks: 30 },
    ],
  },
  getUp: {
    title: 'getting up',
    loop: false,
    frames: (b) => [
      {
        figure: {
          ...prone(b, { height: 10 }),
          right: { elbow: [3, b.pad + 1.5], hand: [5, b.pad + 0.5] },
          left: { elbow: [3, -(b.pad + 1.5)], hand: [5, -(b.pad + 0.5)] },
        },
        ticks: 12,
      },
      {
        figure: {
          lean: 3,
          back: -3,
          head: [6.5, 0],
          right: { elbow: [4, b.pad + 0.5], hand: [6.5, 5] },
          left: { elbow: [4, -(b.pad + 0.5)], hand: [6.5, -5] },
          feet: [
            [-6, 3],
            [-6, -3],
          ],
          height: 14,
        },
        ticks: 12,
      },
      { figure: kneeling(b), ticks: 12 },
      { figure: { right: hanging(b, 1), left: hanging(b, -1), feet: standFeet }, ticks: 20 },
    ],
  },
  jumpCatch: {
    title: 'jumping catch',
    loop: false,
    frames: (b) => [
      { figure: crouch(b), ticks: 6 },
      { figure: { ...armsUp(b), feet: standFeet, air: 8 }, ticks: 6 },
      {
        figure: { ...armsUp(b), feet: standFeet, air: 16, ball: [4.5, 0], ballHigh: true },
        ticks: 8,
      },
      { figure: { ...crouch(b), ...holdingBall(b) }, ticks: 8 },
      { figure: carryFigure(b, 0), ticks: 8 },
    ],
  },
  diveCatch: {
    title: 'diving catch',
    loop: false,
    frames: (b) => [
      { figure: { ...crouch(b), lean: 2.5, head: [5, 0], height: 20, ...armsUp(b) }, ticks: 6 },
      {
        figure: {
          ...prone(b, { height: 10, air: 8 }),
          right: { elbow: [7.5, 4], hand: [11, 2], high: true },
          left: { elbow: [7.5, -4], hand: [11, -2], high: true },
          ball: [11.5, 0],
          ballHigh: true,
        },
        ticks: 10,
      },
      {
        figure: {
          ...prone(b),
          // The ball on the ground in front, under the helmet's brim.
          right: { elbow: [7, 5], hand: [10, 2.8], high: true },
          left: { elbow: [7, -5], hand: [10, -2.8], high: true },
          ball: [11.5, 0],
          ballHigh: false,
        },
        ticks: 24,
      },
    ],
  },
  stumble: {
    title: 'stumble with the ball, keeping his feet',
    loop: false,
    frames: (b) => {
      // The ball stays tucked; the free arm does the work. His toe catches and he lurches;
      // pitched forward, his hand goes down to the turf; two short stagger steps still pitched
      // forward, the hand reaching ahead to catch himself; then he gathers into his stride.
      const ball = tucked(b);
      return [
        {
          figure: {
            lean: 3,
            head: [6, 0.5],
            ...ball,
            left: { elbow: [3, -(b.pad + 1)], hand: [6, -(b.pad + 1.5)] },
            feet: [
              [-7, 2.6],
              [1.5, -2.6],
            ],
            height: 27,
          },
          ticks: 6,
        },
        {
          figure: {
            lean: 4,
            back: -2,
            head: [7.5, -1],
            ...ball,
            left: { elbow: [5, -b.pad], hand: [8.5, -4], high: true },
            feet: [
              [-5, 3],
              [3, -3],
            ],
            height: 22,
          },
          ticks: 10,
        },
        {
          figure: {
            lean: 3,
            head: [6, 1],
            ...ball,
            left: { elbow: [3, -(b.pad + 1.5)], hand: [6.5, -(b.pad + 2)] },
            feet: [
              [4, 3],
              [-4, -3],
            ],
            height: 24,
          },
          ticks: 8,
        },
        {
          figure: {
            lean: 3,
            head: [6, -0.5],
            ...ball,
            left: { elbow: [2.5, -(b.pad + 1.5)], hand: [5.5, -(b.pad + 2.5)] },
            feet: [
              [-3, 3.5],
              [4, -3.5],
            ],
            height: 25,
          },
          ticks: 8,
        },
        {
          figure: {
            lean: 2,
            head: [4.5, 1],
            ...ball,
            left: { elbow: [0, -(b.pad + 1.5)], hand: [1.5, -out(b, 4)] },
            feet: [
              [3.5, 3],
              [-2.5, -3.2],
            ],
            height: 27,
          },
          ticks: 8,
        },
        { figure: { ...carryFigure(b, 0), lean: 1.5, head: [3.5, 0] }, ticks: 20 },
      ];
    },
  },
  juggle: {
    title: 'juggling a catch, running',
    loop: false,
    frames: (b) => {
      // It comes off his hands as he catches it: up off the right hand, out to the right, the
      // left hand bats it back across, both hands trap it, and he pulls it in to his carry.
      const hands = (phase: number, right: Point, left: Point, ball: Point): Figure => ({
        ...runFigure(b, phase),
        right: { elbow: [right[0] / 2, Math.max(3, right[1] / 2 + 2)], hand: right, high: true },
        left: { elbow: [left[0] / 2, Math.min(-3, left[1] / 2 - 2)], hand: left, high: true },
        ball,
        ballHigh: true,
      });
      return [
        { figure: hands(0, [9.5, 2], [9.5, -1.5], [12, 2.5]), ticks: 5 },
        { figure: { ...hands(1, [8.5, 5], [8, -1], [9, 6.5]), twist: 0.3 }, ticks: 5 },
        { figure: hands(2, [8, 2.5], [10.5, 0], [11, -1]), ticks: 5 },
        { figure: hands(3, [8, 1.6], [8, -1.6], [9.5, 0]), ticks: 5 },
        { figure: hands(4, [5.5, 1.5], [5.5, -1.5], [6.5, 0]), ticks: 5 },
        // Away, slowed, his stride going on to the end of it.
        ...[0, 1, 2, 3, 4].map((phase) => ({ figure: carryFigure(b, phase), ticks: 5 })),
      ];
    },
  },
  cut: {
    title: 'cut (to the right)',
    loop: false,
    frames: (b) => [
      {
        figure: {
          lean: 1.5,
          twist: 0.3,
          head: [3, 2.5],
          right: { elbow: [-1, b.pad + 0.5], hand: [1, b.pad - 1] },
          left: { elbow: [1, -(b.pad + 2)], hand: [3, -(b.pad + 4)] },
          feet: [
            [-3, 2],
            [1, -7.5],
          ],
          height: 28,
        },
        ticks: 5,
      },
      {
        figure: {
          lean: 1.5,
          twist: 0.6,
          head: [3, 3.5],
          right: { elbow: [-1, b.pad + 1], hand: [2, b.pad + 0.5] },
          left: { elbow: [2, -(b.pad + 1.5)], hand: [5, -(b.pad + 1)] },
          feet: [
            [4, 3],
            [-2, -5.5],
          ],
          height: 28,
        },
        ticks: 5,
      },
    ],
  },
  stiffArm: {
    title: 'stiff arm',
    loop: true,
    stride: true,
    frames: (b) =>
      cycle(
        6,
        (i) => ({
          ...carryFigure(b, i),
          left: { elbow: [3.5, -(b.pad + 1.5)], hand: [7, -Math.min(b.pad + 2.5, 10)], high: true },
        }),
        6,
      ),
  },
  huddle: {
    title: 'huddle',
    loop: true,
    frames: (b) => {
      const pose = (turn: number): Figure => ({
        lean: 2,
        head: [4.5, turn],
        right: { elbow: [1.5, b.pad + 0.5], hand: [3.5, b.pad - 1] },
        left: { elbow: [1.5, -(b.pad + 0.5)], hand: [3.5, -(b.pad - 1)] },
        feet: [
          [1.5, 4.5],
          [1.5, -4.5],
        ],
        height: 24,
      });
      return [
        { figure: pose(0), ticks: 70 },
        { figure: pose(1), ticks: 30 },
      ];
    },
  },
  kneel: {
    title: 'QB kneel',
    loop: true,
    frames: (b) => [
      { figure: kneeling(b, holdingBall(b)), ticks: 80 },
      { figure: { ...kneeling(b, holdingBall(b)), head: [2, 1] }, ticks: 30 },
    ],
  },
  spike: {
    title: 'spiking the ball',
    loop: false,
    frames: (b) => [
      { figure: { ...holdingBall(b), feet: standFeet }, ticks: 8 },
      {
        figure: {
          twist: -0.2,
          lean: 1.5,
          head: [3, 0],
          right: { elbow: [5, 3], hand: [9, 1.5] },
          left: { elbow: [-1.5, -(b.pad + 0.5)], hand: [0.5, -(b.pad - 0.5)] },
          ball: [10.5, 1],
          feet: [
            [-3, 4],
            [4, -3],
          ],
        },
        ticks: 8,
      },
      { figure: { right: hanging(b, 1), left: hanging(b, -1), feet: standFeet }, ticks: 20 },
    ],
  },
  kick: {
    title: 'kicking (place kick)',
    loop: false,
    frames: (b) => [
      { figure: runFigure(b, 3), ticks: 8 },
      {
        figure: {
          lean: 1,
          head: [2.5, 0],
          ...balance(b),
          feet: [
            [-7, 3],
            [3, -4],
          ],
        },
        ticks: 6,
      },
      {
        figure: {
          twist: -0.2,
          head: [1.5, 0],
          ...balance(b),
          feet: [
            [11, 1],
            [2, -4],
          ],
        },
        ticks: 6,
      },
      {
        figure: {
          head: [1.5, 0],
          ...balance(b),
          feet: [
            [9, 0.5],
            [1, -4],
          ],
          height: 30,
        },
        ticks: 16,
      },
    ],
  },
  punt: {
    title: 'punting',
    loop: false,
    frames: (b) => [
      {
        figure: {
          right: { elbow: [4, 4], hand: [7, 1.5] },
          left: { elbow: [4, -4], hand: [7, -1.5] },
          ball: [8, 0],
          ballHigh: true,
          feet: [
            [1, 3.5],
            [3, -3],
          ],
        },
        ticks: 10,
      },
      {
        figure: {
          lean: 1,
          right: { elbow: [3, b.pad], hand: [5, b.pad + 1] },
          left: { elbow: [4, -4], hand: [7, -1.5] },
          ball: [9, 0.5],
          feet: [
            [-6, 3],
            [3, -3.5],
          ],
        },
        ticks: 6,
      },
      {
        figure: {
          ...balance(b),
          head: [1.5, 0],
          feet: [
            [11.5, 0.5],
            [2, -3.5],
          ],
        },
        ticks: 6,
      },
      {
        figure: {
          ...balance(b),
          head: [1.5, 0],
          feet: [
            [9, 0.5],
            [1, -3.5],
          ],
          height: 30,
        },
        ticks: 16,
      },
    ],
  },
  hold: {
    title: 'holding for a kick',
    loop: false,
    frames: (b) => {
      // Kneeling beside the spot, the ball to his left (a right-footed kicker plants on the
      // other side of it): caught in front, put down on its tip under a finger, kicked away.
      const caught = kneeling(b, holdingBall(b));
      const down = (ball: boolean): Figure =>
        kneeling(b, {
          right: hanging(b, 1, 3),
          left: { elbow: [3, -(b.pad + 1)], hand: [2, -(HOLD_BESIDE - 1.5)] },
          ...(ball ? { ball: [HOLD_AHEAD, -HOLD_BESIDE] as Point, ballRound: true } : {}),
        });
      return [
        { figure: caught, ticks: HOLD_PLACE },
        { figure: down(true), ticks: 60 },
        { figure: down(false), ticks: 30 },
      ];
    },
  },
  holdReady: {
    title: 'holder waiting for the snap',
    loop: true,
    frames: (b) => {
      const pose = (reach: number): Figure =>
        kneeling(b, {
          right: { elbow: [4.5, 3.5], hand: [7.5 + reach, 2] },
          left: { elbow: [4.5, -3.5], hand: [7.5 + reach, -2] },
        });
      return [
        { figure: pose(0), ticks: 70 },
        { figure: pose(0.5), ticks: 30 },
      ];
    },
  },
  fairCatch: {
    title: 'waving for a fair catch',
    loop: true,
    frames: (b) => {
      const wave = (out: number): Figure => ({
        head: [1.5, 0],
        right: { elbow: [1, b.pad - 1], hand: [2.5, out], high: true },
        left: hanging(b, -1, 2.5),
        feet: standFeet,
      });
      return [
        { figure: wave(2.5), ticks: 10 },
        { figure: wave(5.5), ticks: 10 },
      ];
    },
  },
  downBall: {
    title: 'downing a punt',
    loop: true,
    frames: (b) => [
      {
        figure: {
          lean: 2,
          head: [4.5, 0],
          right: { elbow: [5, b.pad - 2], hand: [10, 2] },
          left: hanging(b, -1, 3),
          feet: [
            [1, 3.5],
            [-2.5, -3.5],
          ],
          height: 22,
        },
        ticks: 60,
      },
    ],
  },
  batDown: {
    title: 'batting a pass down',
    loop: false,
    frames: (b) => [
      { figure: crouch(b), ticks: 6 },
      { figure: { ...armsUp(b, 3), feet: standFeet, air: 8 }, ticks: 8 },
      {
        figure: {
          ...armsUp(b, 3),
          right: { elbow: [3, b.pad - 1], hand: [6, 2.5], high: true },
          feet: standFeet,
          air: 12,
        },
        ticks: 8,
      },
      { figure: crouch(b), ticks: 10 },
    ],
  },
  shed: {
    title: 'breaking a tackle (driving on, twisting out of it, ball tucked)',
    loop: false,
    frames: (b) => [
      { figure: { ...carryFigure(b, 0), lean: 3, twist: 0.4 }, ticks: 6 },
      { figure: { ...carryFigure(b, 2), lean: 3, twist: -0.4 }, ticks: 6 },
      { figure: { ...carryFigure(b, 4), lean: 2.5, twist: 0.3 }, ticks: 6 },
      { figure: { ...carryFigure(b, 0), lean: 2 }, ticks: 6 },
    ],
  },
  heldUp: {
    title: 'held up and driven (both arms over the ball, leaning in, feet churning)',
    loop: true,
    frames: (b) =>
      cycle(
        4,
        (i) => {
          const sway = [1, 0, -1, 0][i]!;
          return {
            lean: 2,
            head: [4.5, 0.6 * sway],
            twist: 0.2 * sway,
            // The ball tucked high, the other hand clamped over its nose.
            right: { elbow: [-1, b.pad + 0.4], hand: [3.5, b.pad - 2.8] },
            left: { elbow: [3.5, -1], hand: [5, b.pad - 3.2], high: true },
            ball: [3.4, b.pad - 2.4],
            feet: [
              [[-2, -4, -5.5, -4][i]!, 4],
              [[-5.5, -4, -2, -4][i]!, -4],
            ],
            height: 26,
          };
        },
        6,
      ),
  },
  hurdle: {
    title: 'hurdling a man (ball tucked, legs split)',
    loop: false,
    frames: (b) => [
      { figure: { ...carryFigure(b, 0), lean: 1.5, air: 4 }, ticks: 4 },
      {
        figure: {
          ...carryFigure(b, 1),
          lean: 1.5,
          feet: [
            [7, 1.5],
            [-7, -1.5],
          ],
          air: 14,
        },
        ticks: 14,
      },
      { figure: { ...carryFigure(b, 2), air: 4 }, ticks: 4 },
    ],
  },
  oneHandCatch: {
    title: 'one-handed catch (the right hand out high to the side)',
    loop: false,
    frames: (b) => {
      const left = runFigure(b, 0).left;
      const reach = (phase: number, ball: boolean): Figure => ({
        ...runFigure(b, phase),
        twist: -0.3,
        // Out to the side as far as every build's cell allows.
        right: { elbow: [4.5, b.pad + 1], hand: [8.5, 6.5], high: true },
        left,
        ...(ball ? { ball: [9, 6] as Point, ballHigh: true } : {}),
      });
      return [
        { figure: reach(0, false), ticks: 6 },
        { figure: reach(1, true), ticks: 6 },
        {
          figure: {
            ...runFigure(b, 2),
            right: { elbow: [3, b.pad], hand: [6, 3], high: true },
            ball: [6.5, 2.4],
            ballHigh: true,
          },
          ticks: 6,
        },
        { figure: carryFigure(b, 3), ticks: 8 },
        { figure: carryFigure(b, 4), ticks: 8 },
      ];
    },
  },
  toeTap: {
    title: 'toe-tap catch at the sideline (feet together, dragged in)',
    loop: false,
    frames: (b) => {
      // Up on his toes, feet drawn together under him, leaning back to keep them in.
      const tap = (
        hands: Pick<Figure, 'right' | 'left' | 'ball' | 'ballHigh'>,
        air: number,
      ): Figure => ({
        ...hands,
        lean: -1,
        head: [-0.5, 0],
        feet: [
          [-1.5, 1.2],
          [-0.5, -1.2],
        ],
        air,
      });
      return [
        {
          figure: tap(
            {
              right: { elbow: [5, 3.5], hand: [10, 1.6], high: true },
              left: { elbow: [5, -3.5], hand: [10, -1.6], high: true },
            },
            4,
          ),
          ticks: 6,
        },
        {
          figure: tap(
            {
              right: { elbow: [4, 3.5], hand: [8, 1.6], high: true },
              left: { elbow: [4, -3.5], hand: [8, -1.6], high: true },
              ball: [9.5, 0],
              ballHigh: true,
            },
            0,
          ),
          ticks: 10,
        },
        { figure: tap(holdingBall(b), 0), ticks: 10 },
        { figure: carryFigure(b, 0), ticks: 8 },
      ];
    },
  },
  diveBat: {
    title: 'diving to break up a pass',
    loop: false,
    frames: (b) => [
      { figure: { ...crouch(b), lean: 2.5, head: [5, 0], height: 20 }, ticks: 6 },
      {
        figure: {
          ...prone(b, { height: 10, air: 8 }),
          // The near hand flung out ahead to knock it away, the other trailing.
          right: { elbow: [8, 3.5], hand: [12.5, 4], high: true },
          left: { elbow: [4, -5], hand: [6.5, -6], high: true },
        },
        ticks: 10,
      },
      { figure: prone(b, { reach: true }), ticks: 20 },
    ],
  },
  celebrate: {
    title: 'celebrating',
    loop: true,
    frames: (b) => {
      const up = (air: number): Figure => ({
        right: { elbow: [0.5, b.pad + 2], hand: [1, out(b, 4.5)], high: true },
        left: { elbow: [0.5, -(b.pad + 2)], hand: [1, -out(b, 4.5)], high: true },
        feet: standFeet,
        air,
      });
      return [
        { figure: up(0), ticks: 14 },
        { figure: up(8), ticks: 14 },
      ];
    },
  },
  drop: {
    title: 'QB dropping back (ball at the chest)',
    loop: true,
    stride: true,
    frames: (b) =>
      cycle(
        4,
        (i) => ({
          lean: 1,
          head: [3, 0],
          ...holdingBall(b),
          feet: [
            [[5, 3, 1, 3][i]!, 3],
            [[1, 3, 5, 3][i]!, -3],
          ],
        }),
        7,
      ),
  },
  pocket: {
    title: 'QB set in the pocket (ball at the chest, feet alive)',
    loop: true,
    frames: (b) => [
      { figure: { ...holdingBall(b), feet: standFeet }, ticks: 12 },
      {
        figure: {
          ...holdingBall(b),
          feet: [
            [1, 3.5],
            [-0.5, -3.5],
          ],
        },
        ticks: 12,
      },
    ],
  },
  // The struggle on the line (the choreographer picks among these by who is winning).
  drive: {
    title: 'driving a man back (low, arms locked, feet churning)',
    loop: true,
    frames: (b) =>
      cycle(
        4,
        (i) => ({
          lean: 3.5,
          head: [6, 0],
          right: { elbow: [6, b.pad], hand: [10, 3.2], high: true },
          left: { elbow: [6, -b.pad], hand: [10, -3.2], high: true },
          feet: [
            [[-4, -6, -7.5, -6][i]!, 4.5],
            [[-7.5, -6, -4, -6][i]!, -4.5],
          ],
          height: 24,
        }),
        6,
      ),
  },
  anchor: {
    title: 'anchoring (sat back on a wide base, absorbing)',
    loop: true,
    frames: (b) => {
      const pose = (slide: number): Figure => ({
        lean: 0.5,
        head: [3, 0],
        right: { elbow: [5.5, b.pad + 0.3], hand: [9, 3.8], high: true },
        left: { elbow: [5.5, -(b.pad + 0.3)], hand: [9, -3.8], high: true },
        feet: [
          [-1 - slide, 6],
          [-4 + slide, -6],
        ],
        height: 28,
      });
      return [
        { figure: pose(0), ticks: 16 },
        { figure: pose(1.5), ticks: 16 },
      ];
    },
  },
  rushMove: {
    title: 'pass-rush move (swim: the arm over the blocker)',
    loop: false,
    frames: (b) => [
      {
        figure: {
          twist: 0.6,
          lean: 2,
          head: [4.5, 0],
          right: { elbow: [2, b.pad - 1], hand: [4, -1.5], high: true },
          left: { elbow: [5, -(b.pad + 0.5)], hand: [9, -3.5], high: true },
          feet: [
            [-3, 4.5],
            [-6, -4.5],
          ],
          height: 26,
        },
        ticks: 6,
      },
      {
        figure: {
          twist: -0.4,
          lean: 3,
          head: [5.5, 0.5],
          right: { elbow: [6, b.pad - 1], hand: [10, 4], high: true },
          left: { elbow: [3, -(b.pad + 0.5)], hand: [6, -(b.pad + 0.5)] },
          feet: [
            [-1, 4.5],
            [-6, -3.5],
          ],
          height: 26,
        },
        ticks: 8,
      },
      { figure: blocking(b, 1), ticks: 8 },
    ],
  },
  offBalance: {
    title: 'off balance (knocked back, arms out to stay up)',
    loop: true,
    frames: (b) => {
      const pose = (sway: number): Figure => ({
        ...balance(b),
        head: [1, 1.2 * sway],
        feet: [
          [2, 5 * sway],
          [-5, -2.5 * sway],
        ],
        height: 30,
      });
      return [
        { figure: pose(1), ticks: 10 },
        { figure: pose(-1), ticks: 10 },
      ];
    },
  },
  grab: {
    title: 'holding (beaten, sat back and clutching his man by the jersey)',
    loop: true,
    frames: (b) => {
      const pose = (tug: number): Figure => ({
        lean: -0.5,
        head: [1.5, 0.5 * tug],
        twist: 0.25 * tug,
        right: { elbow: [5, b.pad + 0.5], hand: [9, 1.3], high: true },
        left: { elbow: [5, -(b.pad + 0.5)], hand: [8.5, -1.3], high: true },
        feet: [
          [-5 + tug, 5],
          [-3 - tug, -5],
        ],
        height: 28,
      });
      return [
        { figure: pose(1), ticks: 12 },
        { figure: pose(-1), ticks: 12 },
      ];
    },
  },
  diveOver: {
    title: 'diving over the goal line (the ball reached out ahead)',
    loop: false,
    frames: (b) => [
      {
        figure: { ...crouch(b), lean: 2.5, head: [5, 0], height: 20, ...holdingBall(b) },
        ticks: 6,
      },
      {
        figure: {
          ...prone(b, { height: 10, air: 8 }),
          right: { elbow: [7.5, 4], hand: [11, 2], high: true },
          left: { elbow: [7.5, -4], hand: [11, -2], high: true },
          ball: [11.5, 0],
          ballHigh: true,
        },
        ticks: 12,
      },
      {
        figure: {
          ...prone(b),
          right: { elbow: [7, 5], hand: [10, 2.8], high: true },
          left: { elbow: [7, -5], hand: [10, -2.8], high: true },
          ball: [11.5, 0],
          ballHigh: false,
        },
        ticks: 24,
      },
    ],
  },
} satisfies Record<string, State>;

export const STATES: Readonly<Record<StateName, State>> = { ...FIRST, ...SECOND };

/** Notes on what isn't a drawing of its own. */
export const LATER: readonly string[] = [
  'pre-snap motion: a jog (run or walk) in any facing; nothing new to draw',
];
