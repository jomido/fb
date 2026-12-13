/**
 * Memphis Manatees: a manatee swimming right, chewing seagrass: round grey body,
 * paddle tail, whiskered snout, a trail of bubbles. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const MANATEES: Logo = {
  city: 'Memphis',
  nickname: 'Manatees',
  legend: {
    k: ramp('ink', 0), // outline, eye
    a: ramp('ash', 0), // skin, deep shade; folds
    b: ramp('ash', 1), // skin, shade
    v: ramp('ash', 2), // skin
    w: ramp('ash', 3), // skin, lit
    W: ramp('ash', 4), // catchlight
    T: ramp('sage', 1), // seagrass, shade
    u: ramp('sage', 2), // seagrass
    U: ramp('sage', 3), // seagrass, lit
    '5': ramp('sea', 2), // bubbles, shade
    '6': ramp('sea', 3), // bubbles
    '7': ramp('sea', 4), // bubbles, lit
  },
  rows: [
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '...........................................................kk...',
    '..........................................................k76k..',
    '.........................................................k7765k.',
    '.........................................................k6665k.',
    '..................................................kkkk....k55k..',
    '.................................................k7776k....kk...',
    '.................................................k7766k.........',
    '.................................................k7665k.........',
    '.................................................k6655k.........',
    '..................................................kkkk..kkkk....',
    '.......................................................k7776k...',
    '......................................................k777765k..',
    '......................................................k777665k..',
    '......................................................k776665k..',
    '......................................................k666655k..',
    '.......................................................k5555k...',
    '...............................................k........kkkk....',
    '................................kkkkk......kkkkvkkkk............',
    '...........................kkkkkwwvvvkkkkkkvvvvvvbbbk...........',
    '.........................kkwwwwwwvvvvvvvvvvvvvvvbbbbbk..........',
    '.......................kkwwwwwwwvvvvvvbvvvvvvvvvbbbbbbk.........',
    '.....................kkwwwwwwwwvvvvbvvbvvvvvvvvbbbbbbbbk........',
    '....................kwwwwwwwwvvvvvvbvvbvvvvvvvbbbbbbbbbbkk......',
    '...................kwwwwwwwwvvvvvvvbvvbvvvvvvbbWkbbbbbbbaak.....',
    '..................kwwwwwwwvvvvvvvvvbvvbvvvvvbbbkkbbbbbbaaak.....',
    '.................kwwwwwwvvvvvvvvvvvbvvbvvvvbbbbbbbbbbbaaaaak....',
    '................kwwwwwvvvvvvvvvvvvvvvvvvvvbbbbbbbbbbbbaaaaak....',
    '...............kwwwvvvvvvvvvvvvvvvvvvvvvvbbbbbbbbbbbbbbbbbak....',
    '...............kvvvvvvvvvvvvvvvvvvvvvvvvbbbbbbbbbbbbbbbbbbbk....',
    '...............kvvvvvvvvvvvvvvvvvvvvvvbbbbbbbbbbbbbbbbbbbbbak...',
    '..............kvvvvvvvvvvvvvvvvvvvvvbbbbbbbbbbbbbaabbbabbbbk....',
    '..............kvvvvvvvvvvvvvvvvvvvvbbbbbbbbbbbbbaaabbbbbabbk....',
    '..............kvvvvvvvvvvvvvvvvvvbbbbbbbbbbbbbbaaaabbbabbbbk....',
    '.............kvvvvvvvvvvvvvvvvvbbbbbbbbbbbbbbaaaaaabbbbbbbk.....',
    '.........kkkkvvvvvvvvvvvvvvvbbbbbbbbbbbbbbbbaaaaaaaabbbbbk......',
    '.......kkvvvvvvvvvvvvvvvvbbbbbbbbbbbbbbbbbaaaaaaaaakuuUUk.......',
    '......kvvvvvvvvvvvvvvvbbbbbbbbbbbbbbbbbbaaaaaaaakkkuTuUTUk......',
    '.....kvvvvabbbbbbbbbbbbbbbbbbbbbbbbbbbaavaaaaaak..kuTuUTUk......',
    '....kvvvvvabbbbbbbbbbbbbbbbbbbbbbbbbaaaavvvvaak..kuuTuUTUUk.....',
    '....kvvvvvabbbbbbbbbbbbbbbbbbbbbbaaaaaavvvvbbk...kuTuuUUTUk.....',
    '...kvvvvvbaabbbbbbbbbbbbbbbbbbaaaaaaaaavvbbbk...kuuTuuUUTUUk....',
    '..kvvvvvbbbaabbbbbkkkkbbbbbaaaaaaaaaaaabbbbbk...kuuTuuUUTUUk....',
    '..kvvvvbbbbbaaaakk....kkaaaaaaaaaaaaaabbbbbbk...kuuTukUUTUUk....',
    '..kvvbbbbbbaaaak........kkkkkaaaaakkkkbbbbbk....kuTuukkUTUUk....',
    '..kbbbbbbbaaaak..............kkkkk...kbbbaak....kuTuk.kUUTUk....',
    '..kbbbbbbaaaaak.....................kbaaaaak....kuTuk..kUTUk....',
    '..kbbbbaaaaaak......................kaaaaak.....kuuk...kUTUk....',
    '..kabaaaaaaak........................kkaaak......kk.....kUUk....',
    '...kaaaaaakk...........................kkk...............kk.....',
    '....kkkkkk......................................................',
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
