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
 * meant to advance by distance covered instead (motion.ts).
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
const STANDING = 32;

/** The shadow offset for a height: ceil(h / 8), at most 4 (pixel-art.md 4). */
export const shadowOffset = (height: number): number => Math.min(4, Math.ceil(height / 8));

export const figure = (b: Build, g: Figure): { shapes: Shape[]; height: number } => {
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
    add({ kind: 'limb', m: 'jersey', z: Z.leg, a: knee, b: foot, r: b.leg - 0.15 });
    add({ kind: 'limb', m: 'pants', z: Z.leg, a: hip, b: knee, r: b.leg });
    add({ kind: 'blob', m: 'cleat', z: Z.leg, at: foot, rf: 1.6, rs: 1.1 });
  });
  if (g.back !== undefined) {
    const tail = g.back;
    const rear: Point = [tail, 0];
    add({ kind: 'blob', m: 'pants', z: Z.hips, at: rear, rf: 2.6, rs: b.hip + 1.2 });
    const mid = (lean + tail) / 2;
    add({
      kind: 'blob',
      m: 'jersey',
      z: Z.back,
      at: [mid, 0],
      rf: (lean - tail) / 2 + 0.5,
      rs: b.pad - 1.8,
      power: 3,
    });
  }
  // Arms: sleeve to the elbow, skin to the hand.
  const shoulders: [Point, Point] = [
    at(turnedShoulder(b.pad - 1.6, twist)),
    at(turnedShoulder(-(b.pad - 1.6), twist)),
  ];
  [g.right, g.left].forEach((arm, i) => {
    const z = arm.high ? Z.armHigh : Z.armLow;
    const sh = shoulders[i]!;
    add({ kind: 'limb', m: 'jersey', z, a: sh, b: arm.elbow, r: b.arm + 0.2 });
    add({
      kind: 'limb',
      m: 'trim',
      z,
      a: mix(sh, arm.elbow, 0.62),
      b: mix(sh, arm.elbow, 0.78),
      r: b.arm + 0.2,
    });
    add({ kind: 'limb', m: 'skin', z, a: arm.elbow, b: arm.hand, r: b.arm });
    add({ kind: 'blob', m: 'skin', z, at: arm.hand, rf: 1.25, rs: 1.25 });
  });
  add({
    kind: 'blob',
    m: 'jersey',
    z: Z.pads,
    at: [lean, 0],
    rf: b.padDepth,
    rs: b.pad,
    power: 2.6,
    turn: twist,
  });
  // Helmet: shell, the stripe down its crown, the facemask across its front.
  const [hf, hs] = g.head ?? [lean + 1, 0];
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
    add({ kind: 'blob', m: 'ball', z, at: g.ball, rf: 2.1, rs: 1.3 });
  }
  return { shapes, height: g.height ?? STANDING };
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
export type StateName =
  | 'idle'
  | 'walk'
  | 'stance3'
  | 'stance2'
  | 'underCenter'
  | 'shotgun'
  | 'run'
  | 'carry'
  | 'throw'
  | 'handoff'
  | 'takeHandoff'
  | 'catch';

export type State = {
  readonly title: string;
  readonly loop: boolean;
  /** A cycle whose frames advance by distance (motion.ts), not time. */
  readonly stride?: boolean;
  readonly frames: (b: Build) => readonly Frame[];
};

/** Hands hanging at the sides. */
const hanging = (b: Build, side: 1 | -1, forward = 1.5): Arm => ({
  elbow: [-0.5, side * (b.pad + 0.4)],
  hand: [forward, side * (b.pad + 0.6)],
});
const standFeet: readonly [Point, Point] = [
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

const cycle = (n: number, f: (i: number) => Figure, ticks: number): Frame[] =>
  Array.from({ length: n }, (_, i) => ({ figure: f(i), ticks }));

export const STATES: Readonly<Record<StateName, State>> = {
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
};

/** States still to draw: the second list. */
export const LATER: readonly string[] = [
  'snapping (center)',
  'backpedal',
  'shuffle / pass set',
  'blocking, engaged',
  'tackling: wrap, dive',
  'tackled, falling, down, getting up',
  'jumping catch',
  'diving catch',
  'cut / juke plant',
  'stiff arm',
  'pre-snap motion',
  'huddle',
  'QB kneel, spike',
  'kicking, punting, holding',
  'batting a pass down',
  'celebrating',
];
