/**
 * Boise Boilers: a copper kettle on the boil: a round body, a spout puffing steam, a
 * blue enamel handle and lid knob. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const BOILERS: Logo = {
  city: 'Boise',
  nickname: 'Boilers',
  legend: {
    k: ramp('ink', 0), // outline
    w: ramp('ash', 3), // steam, shade
    W: ramp('ash', 4), // steam
    d: ramp('clay', 1), // copper, deep shade
    r: ramp('clay', 2), // copper, shade
    R: ramp('clay', 3), // copper
    s: ramp('clay', 4), // copper, lit
    '1': ramp('sky', 1), // enamel, shade
    '2': ramp('sky', 2), // enamel
    '3': ramp('sky', 3), // enamel, lit
  },
  rows: [
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '........................................................kk......',
    '.....................................................kkkWWk.....',
    '....................................................kWWWWWWk....',
    '...................................................kWWWWWWWk....',
    '..................................................kWWWWWWWk.....',
    '..................................................kWWWWWWk......',
    '...................................................kWWWwk.......',
    '....................................................kwwk........',
    '..............................................kkkk..kkk.........',
    '.............................................kWWWWkkWWwk........',
    '.............................................kWWWWkWWWwwk.......',
    '.............................................kWWWWWWWWwwk.......',
    '..........................kkkkkk.............kWWWWWWWwwwk.......',
    '.......................kkk333322kkk...........kWWWWWwwwwk.......',
    '......................k333333322222k..........kWWWWwwwwk........',
    '....................kk33333333222222kk........kwwwwwwkk.........',
    '...................k333333kkkkkk222222k........kwwwwk...........',
    '...................k2222kk......kk2222k.........kkkk...kkkk.....',
    '..................k222kk..........kk222k.............kkWWWWk....',
    '.................k222k..............k222k...........kWWWWWWk....',
    '................k2222k.....kkkk.....k2222k.........kWWWWWWWk....',
    '................k222k.....k3332k.....k222k........kWWWWWWWWk....',
    '...............k111k......k3322k......k111k.......kWWWWWWkk.....',
    '...............k111k.....k232211k.....k111k........kWWWwk.......',
    '...............k111k..kkkks2211Rkkkk..k111k.........kwwk........',
    '..............k111k.kksssss1111RRRRrkk.k111k.........kkkk.......',
    '...............kkk.ksssssssssRRRRRRrrdk.kkk.........krrrrk......',
    '..................kdRRRRRRRRRRRRRrrrrrdk...........krrrrrk......',
    '.................kksddRRRRRRRrrrrrrrddrkk.........krrrrrrk......',
    '................ksssssddddrrrrrrddddRrrrrk.......krrrrrrrk......',
    '...............kssssssssssddddddRRRRRrrrrrk.....krrrrrrrk.......',
    '..............ksssssssssssRRRRRRRRRRRrrrrrrk...krrrrrrrk........',
    '.............ksssssssssssRRRRRRRRRRRrrrrrrrdk..krrrrrrk.........',
    '............kssssssssssRRRRRRRRRRRRrrrrrrrrddkkrrrrrrrk.........',
    '...........ksssssssssssRRRRRRRRRRRRrrrrrrrrdddrrrrrrrk..........',
    '...........kssssssssssRRRRRRRRRRRRrrrrrrrrddddrrrrrrk...........',
    '...........ksssssRssssRRRRRRRRRRRrrrrrrrrrddddrrrrrk............',
    '..........kRRRRRRRsssRRRRRRRRRRRrrrrrrrrrddddddrrrk.............',
    '..........kRRRRRRRRRRRRRRRRRRRRrrrrrrrrrrddddddrrk..............',
    '..........kRRRRRRRRRRRRRRRRRRrrrrrrrrrrrdddddddrk...............',
    '..........kRRRRRRRRRRRRRRRRRrrrrrrrrrrrddddddddrk...............',
    '..........kRRRRRRRRRRRRRRRrrrrrrrrrrrrdddddddddk................',
    '..........kRRRRRRRRRRRRRrrrrrrrrrrrrrddddddddddk................',
    '...........kRRRRRRRRRrrrrrrrrrrrrrrdddddddddddk.................',
    '...........krrrrrrrrrrrrrrrrrrrrrrddddddddddddk.................',
    '...........krrrrrrrrrrrrrrrrrrrrddddddddddddddk.................',
    '............krrrrrrrrrrrrrrrrrrddddddddddddddk..................',
    '.............krrrrrrrrrrrrrrddddddddddddddddk...................',
    '..............krrrrrrrrrrrdddddddddddddddddk....................',
    '...............kddddddddddddddddddddddddddk.....................',
    '................kddddddddddddddddddddddddk......................',
    '.................kkddddddddddddddddddddkkk......................',
    '................kdddddddddddddddddddddddddk.....................',
    '................kdddddddddddddddddddddddddk.....................',
    '.................kkkkkkkkkkkkkkkkkkkkkkkkk......................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
  ],
};
