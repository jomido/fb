/**
 * Stockton Stalkers: a black panther's head, facing out and snarling: a wedge of a face
 * under a heavy brow, narrowed teal eyes, fangs bared. A sheen on the
 * crown and cheekbones; a light halo keeps it off dark backgrounds. Lit
 * from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const STALKERS: Logo = {
  city: 'Stockton',
  nickname: 'Stalkers',
  halo: ramp('ash', 3),
  legend: {
    k: ramp('ink', 0), // outline, brow, pupils, mouth
    j: ramp('ink', 1), // fur
    g: ramp('ink', 2), // fur, lit
    b: ramp('ash', 1), // sheen
    w: ramp('ash', 3), // halo
    W: ramp('ash', 4), // fangs, catchlight
    '6': ramp('sea', 3), // eyes
    '7': ramp('sea', 4), // eyes, lit
  },
  rows: [
    '................................................................',
    '................................................................',
    '................................................................',
    '...........w........................................w...........',
    '..........wkw......................................wkw..........',
    '.........wkgkww..................................wwkjkw.........',
    '.........wkgbkkww..............................wwkkjjkw.........',
    '.........wkbbbbkkw............................wkkjjjjkw.........',
    '.........wkbbbbbbkw..........................wkjjjjjjkw.........',
    '.........wkbbbbbbbkw.......wwwwwwwwww.......wkjjjjjjjkw.........',
    '........wkbbbbbbbbbkw..wwwwkkkkkkkkkkwwww..wkjjjjjjjjjkw........',
    '........wkbbbkkkkbbbkwwkkkkggggggggggkkkkwwkjjjkkkkjjjkw........',
    '.......wkbbbbkkkkkbbkkkbbbbggggggggggggggkkkjjkkkkkjjjjkw.......',
    '.......wkbbbbkkkkkbbbbbbbbgggggggggggggggjjjjjkkkkkjjjjkw.......',
    '.......wkbbbbkkkkkbbbbbbbgggggggggggggggjjjjjjkkkkkjjjjkw.......',
    '........wkbbbkkkkbbbbbbbggggggggggggggggjjjjjjjkkkkjjjkw........',
    '........wkbbbbkkbbbbbbbggggggggggggggggjjjjjjjjjkkjjjjkw........',
    '.........wkbbbbbbbbbbbgggggggggggggggggjjjjjjjjjjjjjjkw.........',
    '..........wkbbbbbbbbbgggggggggggggggggjjjjjjjjjjjjjjkw..........',
    '...........wkbbbbbbggggggggggggggggggjjjjjjjjjjjjjjkw...........',
    '..........wkbbbbbggggggggggggggggggggjjjjjjjjjjjjjjjkw..........',
    '..........wkggggggggggggggggggggggggjjjjjjjjjjjjjjjjkw..........',
    '..........wkgggggggggggggggggggggggjjjjjjjjjjjjjjjjjkw..........',
    '.........wkggkkgggggggggggggggggggjjjjjjjjjjjjjjjkkjjkw.........',
    '.........wkggkkkkkkkgggggggggggggjjjjjjjjjjjkkkkkkjjjkw.........',
    '.........wkgggkkkkkkkkkkggggggggjjjjjjjjkkkkkkkkkkjjjkw.........',
    '.........wkgggggkkkkkkkkkkkkkggjjjjkkkkkkkkkkkkjjjjjjkw.........',
    '.........wkgggggggg77k7kkkkkkjjjjjjkkkkkk7k77jjjjjjjjkw.........',
    '.........wkggggggg7W7k77777kkjjjjjjkk77777k777jjjjjjjkw.........',
    '..........wkggggg6666k6666jjjjjjjjjjjj6666k6666jjjjjkw..........',
    '..........wkgggg66666k666jjjjjjjjjjjjjj666k66666jjjjkw..........',
    '..........wkgggg66666k66jjjjjjjjjjjjjjjj66k66666jjjjkw..........',
    '.........wkggggggggjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjkw.........',
    '........wkjjjjjjjjjjjjjjjjkkkkkkkkkkkkjjjjjjjjjjjjjjjjkw........',
    '.......wkjjjjjjjjjjjjjjjjjjkbbbkkkkkkjjjjjjjjjjjjjjjjjjkw.......',
    '......wkjjjjjjjjjjjjjjjjjjjjkbkkkkkkjjjjjjjjjjjjjjjjjjjjkw......',
    '.....wkjjjjjjjjjjjjjjjjjjjjjkkkkkkkkjjjjjjjjjjjjjjjjjjjjjkw.....',
    '....wkjjjjkkkkjjjjjjjjjjjjjjjkkkkkkjjjjjjjjjjjjjjjkkkkjjjjkw....',
    '.....wkkkkwwkjjjjjjjjjjjgggggggkkgggggjjjjjjjjjjjjjkwwkkkkw.....',
    '......wwww.wkjjjjjjjjjgggggggggggggggjjjjjjjjjjjjjjkw.wwww......',
    '..........wkjjjjjjjjjjgggggggggggggjjjjjjjjjjjjjjjjjkw..........',
    '.........wkjjjjjjjjjjgggkggggggggjjjjjjkjjjjjjjjjjjjjkw.........',
    '.........wkjjjjjjkjjjjggggkgggjjjjjjjkjjjjjjjjkjjjjjjkw.........',
    '........wkjjkkkkkwkjjjjjkjjjjjjjjjjjjjjkjjjjjkwkkkkkjjkw........',
    '.........wkkwwwww.wkjjjjjjjjjjjjjjjjjjjjjjjjkw.wwwwwkkw.........',
    '..........ww.......wkkjjkkkWWkkkkkkkWWkkjjkkw.......ww..........',
    '....................wwkkjkkWWkkkkkkkWWkjkkww....................',
    '......................wwkkkWWkkkkkkkWWkkww......................',
    '........................wwkWWkkkkkkkWWkw........................',
    '..........................wkkkWkkkWkkkw.........................',
    '...........................wkkWkkkWkww..........................',
    '..........................wkkjjjjjjkkw..........................',
    '.........................wkjjjjjjjjjjkw.........................',
    '.........................wkjjjjjjjjjjkw.........................',
    '.........................wkjjjjjjjjjjkw.........................',
    '..........................wkkjjjjjjkkw..........................',
    '...........................wwkkkkkkww...........................',
    '.............................wwwwww.............................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
  ],
};
