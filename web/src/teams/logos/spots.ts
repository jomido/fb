/**
 * Spokane Spots: a ladybird from above: a glossy red shell with seven black spots,
 * a black head with white cheeks, six legs. Lit from the top left.
 * Ringed in light (the halo) so the dark legs and head read on dark backgrounds.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const SPOTS: Logo = {
  city: 'Spokane',
  nickname: 'Spots',
  halo: ramp('ash', 3),
  legend: {
    k: ramp('ink', 0), // outline, shell seam, antennae
    j: ramp('ink', 1), // spots, head, legs
    w: ramp('ash', 3), // halo
    W: ramp('ash', 4), // cheeks
    B: ramp('brick', 0), // shell, shade
    C: ramp('brick', 1), // shell
    D: ramp('brick', 2), // shell, lit
    E: ramp('brick', 3), // shine
  },
  rows: [
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '..........................w............w........................',
    '.........................wkw..........wkw.......................',
    '........................wkjkw........wkjkw......................',
    '........................wkjjkw......wkjjkw......................',
    '.........................wkjjkw....wkjjkw.......................',
    '..........................wkjjkw..wkjjkw........................',
    '...........................wkjkwwwwkjkw.........................',
    '...........................wwkkkkkkkkww.........................',
    '..........................wkkjjjjjjjjkkw........................',
    '.........................wkjjjjjjjjjjjjkw.......................',
    '........................wkjjWWjjjjjjWWjjkw......................',
    '........................wkjWWWWjjjjWWWWjkw......................',
    '.......................wkjjWWWWjjjjWWWWjjkw.....................',
    '.......................wkjjjWDDjjjjCCWjjjkw.....................',
    '.......................wkjDDDDjjjkjjCCCCjkw.....................',
    '.....................wwkDDDDDDjjjkjjCCCCCCkww...................',
    '....................wkkDDDDDDDjjjkjjCCCCCCCkkw..................',
    '...................wkDDEEEDDDDDjjkjDCCCCCCCCBkw.................',
    '..................wkDDEEEEDDDDDDjkDDCCCCCCCCBBkw................',
    '..................wkDDEEEEDDDDDDDkDDCCCCCCCCBBkw................',
    '.................wkDDDEEEDDDDDDDDkDDCCCCCCCCBBBkw...............',
    '................wkDDDDDjjDDDDDDDDkDCCCCCCjjCBBBBkw..............',
    '...............wwkDDDDjjjjDDDDDDDkDCCCCCjjjjBBBBkww.............',
    '.............wwkkDDDEjjjjjjDDDDDDkCCCCCjjjjjjBBBBkkww...........',
    '............wkkjjDDDEjjjjjjDDDDDDkCCCCCjjjjjjBBBBjjkkw..........',
    '...........wkjjjkDDDDDjjjjDDDDDDDkCCCCCCjjjjBBBBBkjjjkw.........',
    '...........wkjkkDDDDDDDjjDDDDDDDCkCCCCCCCjjBBBBBBBkkjkw.........',
    '............wkwkDDDDDDDDDDDDDDDCCkCCCCCCCCCBBBBBBBkwkw..........',
    '.............wwkCDDDDDDDDDDDDDCCCkCCCCCCCCBBBBBBBBkww...........',
    '..............wkCDDDDDDDDDDDDCCCCkCCCCCCCBBBBBBBBBkw............',
    '.............wwkCDDDDDDDDDDCCCCCCkCCCCCCCBBBBBBBBBkww...........',
    '............wkkjCCCDDDDDDCCCCCCCCkCCCCCCBBBBBBBBBBjkkw..........',
    '...........wkjjjCCCCCjjjjCCCCCCCCkCCCCCBBjjjjBBBBBjjjkw.........',
    '...........wkjkkCCCCjjjjjjCCCCCCCkCCCCBBjjjjjjBBBBkkjkw.........',
    '............wkwwkCCCjjjjjjCCCCCCCkCCCBBBjjjjjjBBBkwwkw..........',
    '.............w.wkCCCjjjjjjCCCCCCCkCCBBBBjjjjjjBBBkw.w...........',
    '...............wkCCCjjjjjjCCCCCCCkCBBBBBjjjjjjBBBkw.............',
    '.............wwkkjCCCjjjjCCCCCCCCkBBBBBBBjjjjBBBjkkww...........',
    '............wkkjjjCCCCCCCCCCCCCBBkBBBBBBBBBBBBBBjjjkkw..........',
    '...........wkjjjkkkBCCCCCCjjjjBBBkBBjjjjBBBBBBBkkkjjjkw.........',
    '...........wkjkkwwwkBBCCCjjjjjjBBkBjjjjjjBBBBBkwwwkkjkw.........',
    '............wkww..wkBBBBBjjjjjjBBkBjjjjjjBBBBBkw..wwkw..........',
    '.............w.....wkBBBBjjjjjjBBkBjjjjjjBBBBkw.....w...........',
    '....................wkkBBBjjjjBBBkBBjjjjBBBkkw..................',
    '.....................wwkBBBBBBBBBkBBBBBBBBkww...................',
    '.......................wkkBBBBBBBkBBBBBBkkw.....................',
    '........................wwkkkBBBBkBBBkkkww......................',
    '..........................wwwkkkkwkkkwww........................',
    '.............................wwww.www...........................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
  ],
};
