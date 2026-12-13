/**
 * Cleveland Claws: a crab's claw raised and open: a round red palm, two curved
 * fingers with dark tips, pale bumps, sea spray around it. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const CLAWS: Logo = {
  city: 'Cleveland',
  nickname: 'Claws',
  legend: {
    k: ramp('ink', 0), // outline
    B: ramp('brick', 0), // shell, deep shade; tips, joints
    C: ramp('brick', 1), // shell, shade
    D: ramp('brick', 2), // shell
    E: ramp('brick', 3), // shell, lit; bumps
    '5': ramp('sea', 2), // spray, shade
    '6': ramp('sea', 3), // spray
    '7': ramp('sea', 4), // spray, lit
  },
  rows: [
    '................................................................',
    '........................kk......................................',
    '.......................k76k.....................................',
    '......................k7765k....................................',
    '.......................k65k..............kkkkkkkk...............',
    '........................kk...........kkkkDDDDCBBBkk.............',
    '................kkkk..............kkkDDDDDDDDCBBBBBk............',
    '...............k7776k............kEEDDDDDDDDCCBBBBBk............',
    '...............k7766k..........kkEEDDDDDDDDDCCBBkkk.............',
    '...............k6665k.........kEEEDDDDDDDDDkkkkk................',
    '...............k6655k........kEEEDDDDDDDDkk.....................',
    '................kkkk........kEEDDDDDDDDkk.......................',
    '...........................kEDDDDDDDDDk.........................',
    '...........................kDDDDDDDDDk..........................',
    '..........kkkk............kDDDDDDDDDk...........................',
    '.........k7776k..........kDDDDDDDDDk....................kk......',
    '........k777765k.........kDDDDDDDDDk...................kBBk.....',
    '........k777665k........kDDDDDDDDDDk...................kBBBk....',
    '........k776665k........kDDDDDDDDDk....................kBBBk....',
    '........k666655k.......kCDDDDDDDCCk....................kBBBk....',
    '.........k5555k........kCCCCCCCCCCk....................kBBBk....',
    '..........kkkk.........kCCCCCCCCCCk....................kDDDk....',
    '......................kCCCCCCCCCCk....................kDDDDk....',
    '......................kCCCCCCCCCCk....................kDDDDk....',
    '......................kCCCCCCCCCCkkk..................kDDDDk....',
    '......kkkk............kCCCEEDDDDDDDDkk...............kDDDDDk....',
    '.....k7776k...........kCEEEEDDDDDDDDDCkk.............kDDDDDk....',
    '.....k7766k..........kkEEEEDDDDDDDDDCCCBk...........kDDDDDDk....',
    '.....k6665k.........kEEEEEDDDDDDDDDDCCCBk..........kDDDDDDDk....',
    '.....k6655k........kEEEEEDDDDEEDDDDCCCCCBk......kkkDDDDDDDCk....',
    '......kkkk.........kEEEEDDDDDDDDDDDCCCCCCBkkkkkkDDDDDDDDDCk.....',
    '..................kEEEEDDDDDDDDDDDCCCCCCBBDDDDDDDDDDDDDDDCk.....',
    '.................kEEEDDDDDDDDDDDDDCEECCCBBBDDDDDDDDDDDDDCk......',
    '.................kEDDDDDEEDDDDDDDCCCCCCBBBBDDDDDDDDDDDDCCk......',
    '.................kDDDDDDDDDDDDDDCCCCCCCBBBBDDDDDDDDDDCCCk.......',
    '................kDDDDDDDDDDDDDDCCCCCCCBBBBBDDDDDDDDDCCCk........',
    '................kDDDDDDDDDDDDDCCCCCCCCBBBBBDDDDDDDCCCCk.........',
    '................kDDDDDDDDDDDDCCEECCCCBBBBBBDDDDDCCCCkk..........',
    '................kDDDDDDDDDDCCCCCCCCCBBBBBBBCCCCCCCCk............',
    '................kDDDDDDDDDCCCCCCCCCBBBBBBBCCCCCCkkk.............',
    '................kDDDDDDDCEECCCCCCCBBBBBBBBCCCkkk................',
    '................kDDDDCCCCCCCCCCCCBBBBBBBBBkkk...................',
    '.................kCCCCCCCCCCCCCBBBBBBBBBBk......................',
    '................kDBCCCCCCCCCCCBBBBBBBBBBk.......................',
    '...............kDDCBCCCCCCCCBBBBBBBBBBBBk.......................',
    '..............kDDCCCCCCCCCBBBBBBBBBBBBBk........................',
    '.............kDDDCCCBBBBBBBBBBBBBBBBBkk.........................',
    '............kDDDCBCCCCBBBBBBBBBBBBBBk...........................',
    '...........kDDDCCCBCCCBBBBBBBBBBBBkk............................',
    '..........kDDDCCCCCBCBBBBBBBBkkkkk..............................',
    '.........kDDDCCCCCCCBBBBBBBkk...................................',
    '........kCCCCCCCCCCCBBBBBkk.....................................',
    '.......kCCCCCCCCCCCBBBBBk.......................................',
    '.....kkCCCCCCCCCCBBBBBBk........................................',
    '....kBBCCCCCCCCCBBBBBkk.........................................',
    '....kBBBCCCCCCBBBBBkk...........................................',
    '...kBBBBBBBBBBBBBBk.............................................',
    '...kBBBBBBBBBBBBBk..............................................',
    '...kBBBBBBBBBBBBk...............................................',
    '...kBBBBBBBBBBBk................................................',
    '....kBBBBBBBBBk.................................................',
    '....kBBBBBBBBk..................................................',
    '.....kkBBBBkk...................................................',
    '.......kkkk.....................................................',
  ],
};
