/**
 * Reno Rascals: a raccoon's face, facing out: grey fur, a dark mask and forehead
 * stripe, white brows and muzzle, tongue cheekily out. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const RASCALS: Logo = {
  city: 'Reno',
  nickname: 'Rascals',
  legend: {
    k: ramp('ink', 0), // outline, eyes, nose
    j: ramp('ink', 1), // mask, inner ears
    b: ramp('ash', 1), // fur, shade
    v: ramp('ash', 2), // fur
    w: ramp('ash', 3), // fur, lit; white fur, shade
    W: ramp('ash', 4), // white fur, catchlights
    Q: ramp('rose', 2), // tongue, shade
    S: ramp('rose', 3), // tongue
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
    '.........kkkkkk..................................kkkkkk.........',
    '........kwwwwwwkk..............................kkbbbbbbk........',
    '.......kwwwwwwwwwk............................kbbbbbbbbbk.......',
    '.......kwwwwwwwwwwk..........................kbbbbbbbbbbk.......',
    '......kwwwwwwwwwwwk..........................kbbbbbbbbbbbk......',
    '......kwwwwwwwwwwwwk........................kbbbbbbbbbbbbk......',
    '......kwwwwwwjwwwwwwk......................kvvbbbbjbbbbbbk......',
    '......kwwwwwjjjjwwwwk......................kvvvbjjjjbbbbbk......',
    '......kwwwwwjjjjjwwwk......................kvvvjjjjjbbbbbk......',
    '.......kwwwjjjjjjjwwwk.....kkkkkkkkkk.....kvvvjjjjjjjbbbk.......',
    '.......kwwwwjjjjjjwwwk.kkkkwwwwjjwwvvkkkk.kvvvjjjjjjbbbbk.......',
    '.......kwwwwjjjjjjwwwkkwwwwwwwwjjwvvvvvvvkkvvvjjjjjjbbbbk.......',
    '........kwwwjjjjjjjwwwwwwwwwwwwjjwvvvvvvvvvvvjjjjjjjbbbk........',
    '.........kwwwjjjjjwwwwwwwwwwwwwjjvvvvvvvvvvvvvjjjjjbbbk.........',
    '.........kwwwwjjjwwwwwwwwwwwwwwjjvvvvvvvvvvvvvvjjjbbbbk.........',
    '..........kwwwwwwwwwwwwwwwwwwwwjjvvvvvvvvvvvvvvvbbbbbk..........',
    '...........kkwwwwwwwWWWWWWwwwwwjjvvvvvWWWWWWvvvvvbbkk...........',
    '.............kwwwWWWWWWWWWWWwwwjjvvvWWWWWWWWWWWvvvk.............',
    '............kwwWWWWWWWWWWWWWwwvjjvvvWWWWWWWWWWWWWvbk............',
    '............kwWWWWWWWWWWWWWwwvvjjvvvvWWWWWWWWWWWWWbk............',
    '...........kwwWjjjjjWWWWWwwvvvvjjvvvvvvWWWWWjjjjjWbbk...........',
    '..........kwwjjjjjjjjjjwwwvvvvvjjvvvvvvvvjjjjjjjjjjbbk..........',
    '..........kwjjjjjjjjjjjjjvvvvvvjjvvvvvvjjjjjjjjjjjjjbk..........',
    '..........kjjjjjjjjjjjjjjjjvvvvjjvvvvjjjjjjjjjjjjjjjjk..........',
    '.........kwjjjjjjjjjjWWkjjjjvvjjjjvvjjjjjWWkjjjjjjjjjbk.........',
    '.........kwwjjjjjjjjjkkkjjjjjvjjjjvjjjjjjkkkjjjjjjjjbbk.........',
    '.........kwwjjjjjjjjjkkkjjjjjvjjjjvjjjjjjkkkjjjjjjjjbbk.........',
    '.........kvvvjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjbbbk.........',
    '.........kvvvvjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjbbbbk.........',
    '.........kvvvvvvjjjjjjjjjjjjjvjjjjvjjjjjjjjjjjjjbbbbbbk.........',
    '.........kvvvvvvvvjjjjjjjjjjvkkkkkkvjjjjjjjjjjbbbbbbbbk.........',
    '.........kvvvvvvvvvvvjjjjWWWWkkkkkkWWWWjjjjbbbbbbbbbbbk.........',
    '..........kvvvvvvvvvvvvWWWWWWkkkkkkWWWWwwbbbbbbbbbbbbk..........',
    '.........kvvvvvvvvvvvvWWWWWWWkkkkkkWWWwwwwbbbbbbbbbbbbk.........',
    '.......kkvvvvvvvvvvvvvWWWWWWWWWWkWWWWwwwwwbbbbbbbbbbbbbkk.......',
    '......kvvvvvvvvvvvvvvvWWWWWWWWWWkWWWwwwwwwbbbbbbbbbbbbbbbk......',
    '.....kvvvvvvvvvvvvvvvvWWWWWWWWkkWkkwwwwwwwbbbbbbbbbbbbbbbbk.....',
    '....kvvvvvvvvvvvvvvvvvWWWWWWWWSSSQQQwwwwwwbbbbbbbbbbbbbbbbbk....',
    '.....kkvvbbvvvvvvvvvvvwWWWWWWWSSSQQQwwwwwwbbbbbbbbbbbbbbbkk.....',
    '.......kkkbbvvvvvvvvvvvwwwwwwwSSSQQQwwwwwbbbbbbbbbbbbbkkk.......',
    '........kbbbbbbvvvvvvvvbbwwwwwSSSQQQwwwbbbbbbbbbbbbbbbbk........',
    '.......kbbbbbbbbbbbbbbbbbbbbbbSSSQQQbbbbbbbbbbbbbbbbbbbbk.......',
    '......kbbbbbbkkkkkkbbbbbbbbbbbbSSQQbbbbbbbbbbkkkkkbbbbbbbk......',
    '.....kbbkkkkk......kkbbbbbbbbbbbbbbbbbbbbbbkk.....kkkkkbbbk.....',
    '......kk.............kkbbbbbbbbbbbbbbbbbbkk............kkk......',
    '.......................kkkkbbbbbbbbbbkkkk.......................',
    '...........................kkkkkkkkkk...........................',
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
