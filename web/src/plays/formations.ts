/**
 * FORMATIONS: where eleven players line up, by name, in the call's frame
 * (call.ts: yards from the ball, + downfield and to the offense's right).
 * The defense lines up against the offense it sees: corners over the wide
 * receivers, the nickel over the slot. Pure data and small functions; the
 * lab's hand-written calls and, later, the fill step pick from these.
 *
 * Spacing: linemen 1.5 yards apart, just behind the ball (the neutral zone
 * is the ball's length); wide receivers inside the sidelines whichever hash
 * the ball is on (the field is 53.3 yards wide, the hashes 3.1 from the
 * middle).
 */

import type { BuildName } from '../players/poses';
import type { Alignment, Point, Stance } from './call';

const player = (
  slot: string,
  pos: string,
  build: BuildName,
  at: Point,
  stance: Stance,
  skin: number,
): Alignment => ({ slot, pos, build, at, stance, skin });

const line = (split = 1.55): Alignment[] =>
  (
    [
      ['LT', 'T', -2 * split],
      ['LG', 'G', -split],
      ['C', 'C', 0],
      ['RG', 'G', split],
      ['RT', 'T', 2 * split],
    ] as const
  ).map(([slot, pos, y], i) =>
    player(slot, pos, 'heavy', [slot === 'C' ? -0.6 : -0.8, y], 'stance3', (i * 3) % 4),
  );

export const OFFENSE = {
  /** 11 personnel, QB under centre, one back behind him, TE right. */
  singleback: (): Alignment[] => [
    ...line(),
    player('TE', 'TE', 'normal', [-0.9, 4.7], 'stance3', 2),
    player('QB', 'QB', 'normal', [-1.2, 0], 'underCenter', 1),
    player('RB', 'RB', 'light', [-6.5, 0], 'stance2', 3),
    player('X', 'WR', 'light', [-0.9, -16], 'stance2', 0),
    player('SL', 'WR', 'light', [-1.6, -9], 'stance2', 2),
    player('Z', 'WR', 'light', [-1.6, 15], 'stance2', 1),
  ],
  /** 11 personnel, QB in the shotgun with the back beside him. */
  shotgun: (): Alignment[] => [
    ...line(),
    player('TE', 'TE', 'normal', [-0.9, 4.7], 'stance3', 2),
    player('QB', 'QB', 'normal', [-5, 0], 'shotgun', 1),
    player('RB', 'RB', 'light', [-5, 1.7], 'stance2', 3),
    player('X', 'WR', 'light', [-0.9, -16], 'stance2', 0),
    player('SL', 'WR', 'light', [-1.6, -9], 'stance2', 2),
    player('Z', 'WR', 'light', [-1.6, 15], 'stance2', 1),
  ],
  /** Victory: everyone tight around the QB, a back deep to field a fumble. */
  victory: (): Alignment[] => [
    ...line(),
    player('TE', 'TE', 'normal', [-0.9, 4.7], 'stance3', 2),
    player('TE2', 'TE', 'normal', [-0.9, -4.7], 'stance3', 0),
    player('QB', 'QB', 'normal', [-1.2, 0], 'underCenter', 1),
    player('UB1', 'FB', 'normal', [-2.6, -1.4], 'stance2', 3),
    player('UB2', 'RB', 'normal', [-2.6, 1.4], 'stance2', 2),
    player('RB', 'RB', 'light', [-8, 0], 'stance2', 1),
  ],
};

/** Where the holder puts the ball down for a kick: 7 yards behind it. */
export const KICK_SPOT: Point = [-7, 0];
/**
 * Where the holder kneels: beside the spot, the ball to his left (poses.ts HOLD_BESIDE, px at
 * 16 a yard), so a right-footed kicker plants on its other side.
 */
export const HOLD_AT: Point = [KICK_SPOT[0] - 0.1, 0.73];

/**
 * The kick (formations.py `field_goal`): seven on the line, tight, a wing outside each end,
 * the holder kneeling beside where the ball goes down, the kicker back and to his left (a
 * right-footed kicker's angle).
 */
export const fieldGoal = (): Alignment[] => [
  ...line(1.3),
  player('TE', 'TE', 'normal', [-0.9, 3.9], 'stance3', 2),
  player('TE2', 'TE', 'normal', [-0.9, -3.9], 'stance3', 0),
  player('W', 'TE', 'normal', [-1.9, 5], 'stance2', 3),
  player('W2', 'TE', 'normal', [-1.9, -5], 'stance2', 1),
  player('H', 'P', 'light', HOLD_AT, 'holdReady', 2),
  player('K', 'K', 'light', [KICK_SPOT[0] - 3.2, -1.3], 'idle', 0),
];

export type OffenseFormation = keyof typeof OFFENSE;

const slotOf = (offense: readonly Alignment[], slot: string): Point =>
  offense.find((p) => p.slot === slot)?.at ?? [0, 0];

/** Four down linemen: ends outside the tackles, tackles on the guards. */
const front4 = (): Alignment[] =>
  (
    [
      ['DE1', 'DE', -4.6],
      ['DT1', 'DT', -1.2],
      ['DT2', 'DT', 1.2],
      ['DE2', 'DE', 4.6],
    ] as const
  ).map(([slot, pos, y], i) => player(slot, pos, 'heavy', [0.9, y], 'stance3', (i * 3 + 1) % 4));

export const DEFENSE = {
  /** 4-2-5: two linebackers and a nickel back over the slot. */
  nickel: (offense: readonly Alignment[]): Alignment[] => {
    const x = slotOf(offense, 'X');
    const z = slotOf(offense, 'Z');
    const sl = slotOf(offense, 'SL');
    return [
      ...front4(),
      player('WLB', 'LB', 'normal', [5, -2.4], 'stance2', 2),
      player('MLB', 'LB', 'normal', [5, 2.2], 'stance2', 0),
      player('CB1', 'CB', 'light', [6, x[1]], 'stance2', 3),
      player('CB2', 'CB', 'light', [6, z[1]], 'stance2', 1),
      player('NB', 'CB', 'light', [5, sl[1]], 'stance2', 0),
      player('FS', 'S', 'light', [13, -6], 'idle', 2),
      player('SS', 'S', 'light', [12, 6.5], 'idle', 3),
    ];
  },
  /** 4-3 base, tight: against heavy sets and the kneel. */
  base: (): Alignment[] => [
    ...front4(),
    player('WLB', 'LB', 'normal', [4.5, -3.5], 'stance2', 2),
    player('MLB', 'LB', 'normal', [4.5, 0], 'stance2', 0),
    player('SLB', 'LB', 'normal', [4.5, 3.5], 'stance2', 1),
    player('CB1', 'CB', 'light', [5, -9], 'stance2', 3),
    player('CB2', 'CB', 'light', [5, 9], 'stance2', 1),
    player('FS', 'S', 'light', [11, -4], 'idle', 2),
    player('SS', 'S', 'light', [10, 4], 'idle', 3),
  ],
};

/**
 * Against the kick (formations.py `field_goal_block`): eight down in the gaps, a rusher off
 * each edge, and a man back `deep` yards for a miss.
 */
export const fieldGoalBlock = (deep: number): Alignment[] => [
  ...[-4.55, -3.25, -1.95, -0.65, 0.65, 1.95, 3.25, 4.55].map((y, i) =>
    player(`DL${i + 1}`, Math.abs(y) < 2 ? 'DT' : 'DE', 'heavy', [0.9, y], 'stance3', i % 4),
  ),
  player('EDGE', 'LB', 'normal', [1.2, -6.2], 'stance2', 1),
  player('EDGE2', 'LB', 'normal', [1.2, 6.2], 'stance2', 3),
  player('S', 'S', 'light', [deep, 0], 'idle', 2),
];

export type DefenseFront = keyof typeof DEFENSE;
