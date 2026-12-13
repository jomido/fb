/**
 * Bufallo Butchers: a butcher's cleaver, blade up and to the right: a broad steel blade
 * with a hang hole and a pale honed edge, a wine-red handle with steel
 * rivets. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const BUTCHERS: Logo = {
  city: 'Bufallo',
  nickname: 'Butchers',
  legend: {
    k: ramp('ink', 0), // outline, hang hole
    b: ramp('ash', 1), // steel, deep shade
    v: ramp('ash', 2), // steel, shade
    w: ramp('ash', 3), // steel, rivets
    W: ramp('ash', 4), // steel, lit
    '3': ramp('sky', 3), // honed edge
    '4': ramp('sky', 4), // edge glint
    I: ramp('rose', 0), // handle, deep shade
    J: ramp('rose', 1), // handle
    Q: ramp('rose', 2), // handle, lit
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
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '...............................................kkk..............',
    '.............................................kkwwwk.............',
    '............................................kwwwwwwk............',
    '..........................................kkwwwwwwwwk...........',
    '........................................kkwwwwwwwwwwk...........',
    '.......................................kwwwwwwwwwwwwwk..........',
    '.....................................kkwwwwwwkkkwwwwwwk.........',
    '....................................kWwwwwwwkkkkkwwwwvk.........',
    '..................................kkWwwwwwwwkkkkkwwwvvvk........',
    '................................kkWWwwwwwwwwkkkkkwwvvvvvk.......',
    '...............................kWWWwwwwwwwwwwkkkwwvvvvvvk.......',
    '.............................kkWWWwwwwwwwwwwwwwwwvvvvvvvvk......',
    '............................kWWWWWwwwwwwwwwwwwwwvvvvvvvvbk......',
    '..........................kkWWWWWwwwwwwwwwwwwwwvvvvvvvvbbbk.....',
    '........................kkWWWWWWwwwwwwwwwwwwwwvvvvvvvvbbbbbk....',
    '.......................kWWWWWWWwwwwwwwwwwwwwwvvvvvvvvbbbbbbk....',
    '.......................kkWWWWWwwwwwwwwwwwwwwvvvvvvvvbbbbbbbbk...',
    '.....................kkWWWWWWwwwwwwwwwwwwwwvvvvvvvvbbbbbbbbbbk..',
    '....................kWWWWWWWwwwwwwwwwwwwwwwvvvvvvvvbbbbbbbbbvk..',
    '....................kkWWWWWwwwwwwwwwwwwwwwvvvvvvvvbbbbbbbbvv33k.',
    '...................kQQWWWWwwwwwwwwwwwwwwwvvvvvvvvbbbbbbbvvv333k.',
    '.................kkQQQQWwwwwwwwwwwwwwwwwvvvvvvvvbbbbbbbvv33334k.',
    '...............kkQQQQJJJwwwwwwwwwwwwwwwvvvvvvvvbbbbbbvvv33334k..',
    '..............kQQQQQJJJJwwwvvwwwwwwwwwvvvvvvvvbbbbbbvv3333444k..',
    '............kkQQQQJJJJJJIvvvvvwwwwwwwvvvvvvvvbbbbbvv3333444kk...',
    '...........kQQQQQJJJJJJIIIvvvkwwwwwwvvvvvvvvbbbbvvv333344kk.....',
    '.........kkQQQQwwJJJJIIIIIvvk.kwwwwvvvvvvvvbbbbvv3333444k.......',
    '.......kkQQQQJJwwwJJIIIIkkkk..kwwwvvvvvvvvbbbvvv333344kk........',
    '......kQQQQQJJJwwwIIIIkk.......kwvvvvvvvvbbbvv3333444k..........',
    '....kkQQQQJJJJJJIIIIIk..........kvvvvvvvbbvv3333444kk...........',
    '...kQQQQQwJJJJJIIIIkk...........kvvvvvvvvvv333344kk.............',
    '..kQQQQJwwwJJIIIIIk..............kvvvvvvv3333444k...............',
    '.kQQQJJJwwwJIIIIkk................kvvvvv333344kk................',
    '.kQQJJJJJJIIIIkk..................kvvv3333444k..................',
    '.kJJJJJJIIIIIk.....................k3333444kk...................',
    '.kJJJJJIIIIkk......................k33344kk.....................',
    '..kJJIIIIIk.........................k444k.......................',
    '...kIIIIkk...........................kkk........................',
    '....kIkk........................................................',
    '.....k..........................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
  ],
};
