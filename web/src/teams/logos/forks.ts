/**
 * Fargo Forks: a pitchfork standing upright in a haystack: four steel tines, a wooden
 * shaft, straw sticking out. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const FORKS: Logo = {
  city: 'Fargo',
  nickname: 'Forks',
  legend: {
    k: ramp('ink', 0), // outline
    v: ramp('ash', 2), // steel, shade
    w: ramp('ash', 3), // steel
    W: ramp('ash', 4), // steel, lit
    d: ramp('clay', 1), // wood, shade
    r: ramp('clay', 2), // wood
    R: ramp('clay', 3), // wood, lit
    O: ramp('olive', 1), // straw, deep shade
    p: ramp('olive', 2), // straw, shade
    P: ramp('olive', 3), // straw
    q: ramp('olive', 4), // straw, lit
  },
  rows: [
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '...........................kk.....kk............................',
    '..........................kWwk...kWwk...........................',
    '....................kk....kWwk...kWwk....kk.....................',
    '...................kWwk...kWwk...kWwk...kWwk....................',
    '...................kWwk...kWwk...kWwk...kWwk....................',
    '...................kWwk...kWwk...kWwk...kWwk....................',
    '...................kWwk...kWwk...kWwk...kWwk....................',
    '...................kWwk...kWwk...kWwk...kWwk....................',
    '...................kWwk...kWwk...kWwk...kWwk....................',
    '...................kWwk...kWwk...kWwk...kWwk....................',
    '...................kWwk...kWwk...kWwk...kWwk....................',
    '...................kWwk...kWwk...kWwk...kWwk....................',
    '...................kWwk...kWwk...kWwk...kWwk....................',
    '...................kWwk...kWwk...kWwk...kWwk....................',
    '...................kWwk...kWwk...kWwk...kWwk....................',
    '...................kWwk...kWwk...kWwk...kWwk....................',
    '...................kWwkkkkkWwkkkkkWwkkkkkWwk....................',
    '...................kWwWWWWWWwWWWWWWwWWWWWWwk....................',
    '..................kwWwwwwwwWwwwwwwWwwwwwwWwwk...................',
    '..................kwWwwwwwwWwwwwwwWwwwwwwWwwk...................',
    '...................kwwwwwwwwwwwwwwwwwwwwwwwk....................',
    '....................kkkkkkkkkWWwwvkkkkkkkkk.....................',
    '............................kWWwwvk.............................',
    '............................kWWwwvk.............................',
    '............................kWWwwvk.............................',
    '............................kRWwwdk.............................',
    '............................kRRrddk.............................',
    '............................kRRrddk.............................',
    '............................kRRrddk.............................',
    '............................kRRrddk.............................',
    '............................kRRrddk.............................',
    '............................kRRrddk.............................',
    '...........................kkRRrddk....k........................',
    '..........................kqqRRrddk..kkPk.......................',
    '.................k.......kqqqPRrddkkkPPPPk......................',
    '................kqkk.kkkkqqqqPPPPPPPPPPPPkk.....................',
    '................kqqqkqqqqqqqPPPPPPPPPPPPPPPkkkkkkkk.............',
    '...............kqqqqqqqqqqqqPPPPPPPpPPPPPPPppppppppk............',
    '...............kqqqqqqPqqqqPPPPPPPPpPPPPPPPpppOpppk.............',
    '........kk...kkqqqqqqqPPqqPPPPPPPpPPpPPPPPPpppOOppk.............',
    '.......kqqkkkqqqqqqqqqqPqPPPPPPPPppPPPPPPPpppppOpppk............',
    '.......kqqqqqqqqqqqqqqqqPpPPPPPPPPpPPPPPPpppppppOOpOkkkk........',
    '.......kqqqqqqqqqqqqqqPPPppPPPPPPPPppPPPPppppppppOpOOOOOkk......',
    '........kqqqqPqqqqqqPPPPPPpPPPPPPPPPppPPppppppppppOOOOOOOOk.....',
    '........kqqqqPPqqqPPPPPPPPPpPPPPPPPPPpppppppppppOOOOOOOOOk......',
    '.......kqqqqqqPqPPPPPPPPPPPPPpPPPPPPPPpOppppppppOOOOOOOOk.......',
    '...kkkkqqqqqPPPPpPPPPPPPPPPPPpPPPPPPPppOOpppppppOOOOOOOOOk......',
    '..kPPPPPPPPPPPPPppPPPPPPPPPpPPpPPPPPppppOppppppOOOOOOOOOOk......',
    '..kPPPPPPPPPPPPPPpPPPPPPPPPppPPPPPpppppppOppppOOOOOOOOOOOOkk....',
    '...kPPPPPPPPPPPPPPppPPPPPPPPpPPPPppppppppppOpOOOOOOOOOOOOOOOkk..',
    '....kPPPPPPPPPPPPPPppPPPPPPPPppppppppppppppOOOOOOOOOOOOOOOOOOOk.',
    '....kPPPPPPPPPPPPPPPpPPPPPPPPPpppppppppppppOOOOOOOOOOOOOOOOOOk..',
    '....kPPPPPPPPPPPPPPPPpPPPPPPppppppppppppppOOOOOOOOOOOOOOOOOkk...',
    '.....kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk.....',
    '................................................................',
    '................................................................',
    '................................................................',
  ],
};
