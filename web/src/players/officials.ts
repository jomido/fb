/**
 * OFFICIALS: the seven on-field officials, drawn on the player skeleton
 * (poses.ts) in their own outfit: a cap with a brim (white for the referee,
 * black for the rest), a striped shirt without pads, black pants. They move
 * as players do (standing, walking, running, backpedal: the same figures)
 * and add the signals that read from above. Signals to one side (first
 * down) are drawn to the right; to the left is the flip (hand 'left').
 */

import type { Point } from './body';
import {
  type Build,
  type Figure,
  type State,
  STATES,
  armsUp,
  crouch,
  hanging,
  out,
  standFeet,
} from './poses';

/** Slimmer than a light player, with no pads. */
export const OFFICIAL_BUILD: Build = { pad: 6.2, padDepth: 2.8, hip: 2.8, arm: 0.95, leg: 1.2 };

/** Referee, umpire, down judge, line judge, side judge, field judge, back judge. */
export const OFFICIALS = ['R', 'U', 'DJ', 'LJ', 'SJ', 'FJ', 'BJ'] as const;
export type Official = (typeof OFFICIALS)[number];

export const OFFICIAL_STATES = {
  idle: STATES.idle,
  walk: STATES.walk,
  run: STATES.run,
  backpedal: STATES.backpedal,
  touchdown: {
    title: 'signal: touchdown',
    loop: true,
    frames: (b) => [
      { figure: { ...armsUp(b, 2.5), feet: standFeet }, ticks: 40 },
      { figure: { ...armsUp(b, 2), feet: standFeet, head: [1, 0.5] }, ticks: 20 },
    ],
  },
  safety: {
    title: 'signal: safety (palms together overhead)',
    loop: true,
    frames: (b) => [
      { figure: { ...armsUp(b, 0.5), feet: standFeet }, ticks: 40 },
      { figure: { ...armsUp(b, 0.5), feet: standFeet, head: [1, 0.5] }, ticks: 20 },
    ],
  },
  firstDown: {
    title: 'signal: first down (to the right)',
    loop: true,
    frames: (b) => {
      const point = (f: number): Figure => ({
        right: { elbow: [0.5, b.pad + 3], hand: [f, out(b, 5)], high: true },
        left: hanging(b, -1),
        feet: standFeet,
        head: [1, 0.5],
      });
      return [
        { figure: point(0.5), ticks: 50 },
        { figure: point(1.5), ticks: 20 },
      ];
    },
  },
  incomplete: {
    title: 'signal: incomplete pass',
    loop: true,
    frames: (b) => {
      const wide: Figure = {
        right: { elbow: [1, b.pad + 2.5], hand: [1.5, out(b, 5)], high: true },
        left: { elbow: [1, -(b.pad + 2.5)], hand: [1.5, -out(b, 5)], high: true },
        feet: standFeet,
      };
      const crossed: Figure = {
        right: { elbow: [3, b.pad - 0.5], hand: [5, -2.5], high: true },
        left: { elbow: [3, -(b.pad - 0.5)], hand: [4.5, 2.5], high: true },
        feet: standFeet,
      };
      return [
        { figure: wide, ticks: 10 },
        { figure: crossed, ticks: 10 },
      ];
    },
  },
  timeOut: {
    title: 'signal: time out',
    loop: true,
    frames: (b) => [
      { figure: { ...armsUp(b, 3.5), feet: standFeet }, ticks: 12 },
      {
        figure: {
          right: { elbow: [2, b.pad - 1], hand: [3.5, -1.2], high: true },
          left: { elbow: [2, -(b.pad - 1)], hand: [3, 1.2], high: true },
          feet: standFeet,
        },
        ticks: 12,
      },
    ],
  },
  throwFlag: {
    title: 'throwing the flag',
    loop: false,
    frames: (b) => {
      const hold = (hand: Point, high = false): Figure => ({
        right: { elbow: [(hand[0] + 0) / 2, b.pad + 1.5], hand, high },
        left: hanging(b, -1),
        flag: hand,
        feet: standFeet,
      });
      return [
        { figure: hold([0.5, b.pad + 1]), ticks: 10 },
        { figure: { ...hold([-5, b.pad - 1], true), twist: 0.5 }, ticks: 10 },
        {
          figure: {
            twist: -0.3,
            right: { elbow: [4, b.pad], hand: [8.5, 4], high: true },
            left: hanging(b, -1),
            flag: [10.5, 4],
            feet: [
              [-3, 4],
              [4, -3],
            ],
          },
          ticks: 4,
        },
        {
          figure: {
            twist: -0.3,
            right: { elbow: [4, b.pad], hand: [8, 3], high: true },
            left: hanging(b, -1),
            feet: [
              [-3, 4],
              [4, -3],
            ],
          },
          ticks: 20,
        },
      ];
    },
  },
  spot: {
    title: 'spotting the ball',
    loop: true,
    frames: (b) => [
      {
        figure: {
          ...crouch(b),
          lean: 2,
          head: [4, 0],
          right: { elbow: [5, b.pad - 1], hand: [8.5, 1.5] },
          ball: [9.5, 0],
          height: 22,
        },
        ticks: 60,
      },
    ],
  },
} satisfies Record<string, State>;

export type OfficialStateName = keyof typeof OFFICIAL_STATES;
