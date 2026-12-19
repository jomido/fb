/**
 * The men of a down as actors: each with his group (what he plays), his build and his skin.
 * A man the record names keeps his skin from down to down (it comes from his ref); one it
 * does not name gets one from the down's seed.
 */

import type { Rng } from '../core/rng';
import { SKINS } from '../players/kit';
import { BUILD_OF, type BuildName } from '../players/poses';
import type { Down, Man } from './down';
import type { PlayerActor } from './strip';

export type Group = 'QB' | 'RB' | 'TE' | 'WR' | 'OL' | 'DL' | 'LB' | 'DB' | 'K';

const GROUPS: Readonly<Record<string, Group>> = {
  QB: 'QB',
  RB: 'RB', FB: 'RB', HB: 'RB',
  TE: 'TE',
  WR: 'WR',
  C: 'OL', G: 'OL', T: 'OL', OL: 'OL', OT: 'OL', OG: 'OL',
  DE: 'DL', DT: 'DL', NT: 'DL', DL: 'DL',
  LB: 'LB', OLB: 'LB', ILB: 'LB', MLB: 'LB',
  CB: 'DB', S: 'DB', FS: 'DB', SS: 'DB', DB: 'DB', SAF: 'DB',
  K: 'K', P: 'K', LS: 'K',
}; // prettier-ignore

/** What a man plays, by his position; one with none, by his unit. */
export const groupOf = (m: Pick<Man, 'pos' | 'unit'>): Group =>
  GROUPS[m.pos ?? ''] ?? (m.unit === 'offense' ? 'WR' : 'LB');

/** By weight when the record has it, else by position. */
export const buildOf = (m: Pick<Man, 'pos' | 'weight'>, group: Group): BuildName => {
  if (m.weight !== null) return m.weight >= 280 ? 'heavy' : m.weight <= 205 ? 'light' : 'normal';
  return BUILD_OF[m.pos ?? ''] ?? (group === 'OL' || group === 'DL' ? 'heavy' : 'normal');
};

const hash = (s: string): number => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
};

export type Player = PlayerActor & { readonly group: Group };

/** Every man of the down, each with an id: his ref, or `u<i>` (his place) for one unnamed. */
export const menOf = (down: Down, rng: Rng): Player[] =>
  down.players.map((m, i) => {
    const group = groupOf(m);
    return {
      kind: 'player',
      id: m.person ?? `u${i}`,
      team: m.unit,
      pos: m.pos ?? group,
      build: buildOf(m, group),
      skin: m.person ? hash(m.person) % SKINS.length : rng.int(0, SKINS.length - 1),
      group,
    };
  });

/** A man's top speed (yards per second) and how fast he gets to it: a lineman is slower. */
export const speedOf = (p: Player): { readonly top: number; readonly accel: number } =>
  p.group === 'OL' || p.group === 'DL'
    ? { top: 6.5, accel: 5 }
    : p.group === 'WR'
      ? { top: 9.5, accel: 6 }
      : { top: 8.5, accel: 6 };
