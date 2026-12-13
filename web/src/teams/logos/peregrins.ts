/**
 * Pittsburgh Peregrins: a peregrine falcon's head in profile, facing right: a slate hood and
 * dark moustache stripe, a white cheek and barred breast, a yellow eye ring
 * and beak base, a hooked beak. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const PEREGRINS: Logo = {
  city: 'Pittsburgh',
  nickname: 'Peregrins',
  legend: {
    k: ramp('ink', 0), // outline, eye
    j: ramp('ink', 1), // moustache stripe, beak tip, bars
    a: ramp('ash', 0), // hood, shade
    b: ramp('ash', 1), // hood; beak
    v: ramp('ash', 2), // hood, lit; beak, lit
    w: ramp('ash', 3), // cheek and breast, shade
    W: ramp('ash', 4), // cheek and breast; catchlight
    L: ramp('flame', 3), // eye ring, beak base; shade
    y: ramp('flame', 4), // eye ring, beak base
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
    '.......................kkkkkkkk.................................',
    '....................kkkvvvvbbbbkkk..............................',
    '..................kkvvvvvvvbbbbbbbkk............................',
    '.................kvvvvvvvvbbbbbbbbbak...........................',
    '................kvvvvvvvvvbbbbbbbbaaak..........................',
    '...............kvvvvvvvvvbbbbbbbbbaaaak.........................',
    '..............kvvvvvvvvvbbbbbbbbbaaaaaak........................',
    '.............kvvvvvvvvbbbbbbbbbbbaayaaaakkkkkkkk................',
    '.............kvvvvvvvbbbbbbbbbbbayyyyLaayyyvvvvvk...............',
    '............kvvvvvvWWWWbbbbbbjbayykkkLLayyyvvvvvvkk.............',
    '............kvvvbbbWWWWWWWWWWjjjykWkkkLayyyvvvvvvvvk............',
    '...........kbbbbbbbWWWWWWWWWWjjyykkkkkLLyyybbbbbbbbjk...........',
    '...........kbbbbbbbWWWWWWWWWWjjjykkkkkLwwyybbbbbbbbjjk..........',
    '...........kbbbbbbbWWWWWWWWWWjjjLLkkkLLwwLLbbbbbbbbjjk..........',
    '...........kbbbbbbbWWWWWWWWWWjjjjLLLLLwwwLLbbbbbbbbjjk..........',
    '...........kbbbbbbbWWWWWWWWWWjjjjjjLwwwwwLLbbbbbbbbjjjk.........',
    '...........kaaaaaaaWWWWWWWWWWjjjjjjwwwwwwLLaaaaaakkkjjk.........',
    '...........kaaaaaaaWWWWWWWWWWjjjjjjwwwwwwLLaaaaak...kjk.........',
    '...........kaaaaaaaWWWWWWWWWWjjjjjjwwwwwwLLaaaak.....k..........',
    '............kaaaaaaWWWWWWWWWWjjjjjjwwwwwwkkkkkk.................',
    '............kaaaaaaWWWWWWWWWwjjjjjjwwwwwwk......................',
    '.............kaaaaaWWWWWWWwwwjjjjjwwwwwwk.......................',
    '.............kaaaaaWWWWWwwwwwwjjjjwwwwwwk.......................',
    '.............kbaaaaWWwwwwwwwwwjjjjwwwwwwk.......................',
    '.............kbbaaawwwwwwwwwwwjjjwwwwwwwwk......................',
    '.............kbbbaawwwwwwwwwwwwjjwwwwwwwwk......................',
    '.............kbbbbawwwwwwwwwwwwjwwwwWwwwwk......................',
    '.............kbbbbbbwwwwwwwwwwwwwwWWwwwwwwk.....................',
    '.............kbbbbbbWWWwwwwwwwwWWWWWwwwwwwk.....................',
    '.............kbbbbbbbWWWWWWWWWWWWWWwwwwwwwk.....................',
    '............kbbbbbbbbWWWWWWWWWWWWWWwwwwwwwwk....................',
    '............kbbbbbbbbWWWWWWWWWWWWWwwwwwwwwwk....................',
    '............kbbbbbbbbWWWWWWWWWWWWwwwwwwwwwwk....................',
    '............kbbbbbbbbWWWWWWWWWWWWwwwwwwwwwwwk...................',
    '............kbbbbbbbbWWWWWWWWWWWwwwwwwwwwwwwk...................',
    '.............kbbbbbbbjjWWWjjjWWwjjjwwwjjjwwwk...................',
    '.............kbbbbbbbbWWWWWWWWwwwwwwwwwwwwwwk...................',
    '..............kbbbbbbbWWWWWWWwwwwwwwwwwwwwwwk...................',
    '..............kbbbbbbbWWWWWwwwwwwwwwwwwwwwwwk...................',
    '...............kbbbbbbWjjjwwwjjjwwwjjjwwwwwwk...................',
    '...............kbbbbbbWWwwwwwwwwwwwwwwwwwwwwk...................',
    '...............kbbbbbbwwwwwwwwwwwwwwwwwwwwwk....................',
    '................kbbbbbbwwwwwwwwwwwwwwwwwwwwk....................',
    '................kbbbbbbwwwjjjwwwjjjwwwjjjwwk....................',
    '.................kbbbbkwwwwwwwwwwwwwwwkkwwwk....................',
    '.................kbbbk.kwwwwwwkkwwwwwk..kwwk....................',
    '..................kbk...kwwwwk..kwwwwk...kwk....................',
    '...................k.....kwwk....kwwk.....k.....................',
    '..........................kk......kk............................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
  ],
};
