/**
 * THE DOWN: one down as the record has it, as the server sends it (server/src/fb/nfl/down.py,
 * where each field is described). Its facts, and only true fills: what an older source lacks
 * that the newest has, each named in `filled`. Nothing about how the down looks (where men
 * line up, their jobs, their paths, feats) is in it: that is the choreographer's
 * (docs/choreographer.md), which turns a Down into an ActionStrip (strip.ts).
 *
 * Spots are yards in the down's frame: `x` downfield from the line of scrimmage (the
 * offense attacks +x), the side of the field as a `lane` from the offense's view. Times are
 * seconds after the snap. People are the game's refs (`p1..`); a man the record does not
 * name has none.
 *
 * The shapes are the generated wire types (net/schema.ts), named as down.py names them.
 */

import type { components } from '../net/schema';

type Schemas = components['schemas'];

export type Down = Schemas['Down'];
export type Beat = Schemas['Beat'];
export type Man = Schemas['Man'];
export type Look = Schemas['Look'];
export type Spot = Schemas['Spot'];
export type Lane = NonNullable<Spot['lane']>;
