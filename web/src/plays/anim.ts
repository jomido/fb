/** How long each state's drawing lasts, by build: the frames' ticks (players/poses.ts). */

import { OFFICIAL_BUILD, OFFICIAL_STATES, type OfficialStateName } from '../players/officials';
import { BUILDS, type BuildName, STATES, type StateName } from '../players/poses';

const kept = new Map<string, readonly number[]>();

/** Each frame's ticks for a player's state. */
export const durations = (state: StateName, build: BuildName): readonly number[] => {
  const key = `${state}/${build}`;
  let d = kept.get(key);
  if (!d) kept.set(key, (d = STATES[state].frames(BUILDS[build]).map((f) => f.ticks)));
  return d;
};

/** Each frame's ticks for an official's state. */
export const officialDurations = (state: OfficialStateName): readonly number[] => {
  const key = `official/${state}`;
  let d = kept.get(key);
  if (!d) kept.set(key, (d = OFFICIAL_STATES[state].frames(OFFICIAL_BUILD).map((f) => f.ticks)));
  return d;
};

/** A player's state from start to its last frame's start (a one-shot's whole move). */
export const lengthOf = (state: StateName, build: BuildName): number =>
  durations(state, build)
    .slice(0, -1)
    .reduce((a, b) => a + b, 0);
