/**
 * Real downs, one of each shape the record has, filled as a game fills them: the
 * choreographer's fixture. Generated from the server's `contract.json`
 * (`vp run gen:downs`); a server test fails when it is stale. People are `p1..`, ids
 * count from 1, and each down has a name that starts with its season when it has one.
 */

import downs from './downs.json' with { type: 'json' };
import type { Down } from './down';

export type Named = { readonly name: string; readonly down: Down };

export const FIXTURE: readonly Named[] = downs as Named[];
