/**
 * Portland Pirates: a pirate captain's tricorn hat, facing out: a dark hat with gold
 * trim, a pink cockade, a sweeping plume. Lit from the top left.
 * Ringed in light (the halo) so the dark hat reads on dark backgrounds.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const PIRATES: Logo = {
  city: 'Portland',
  nickname: 'Pirates',
  halo: ramp('ash', 3),
  legend: {
    k: ramp('ink', 0), // outline
    j: ramp('ink', 1), // hat, shade
    g: ramp('ink', 2), // hat
    h: ramp('ink', 3), // hat, lit
    w: ramp('ash', 3), // halo
    L: ramp('flame', 3), // trim, shade
    y: ramp('flame', 4), // trim
    '+': ramp('blush', 1), // plume and cockade, shade
    '=': ramp('blush', 2), // plume and cockade
    '*': ramp('blush', 3), // plume, lit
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
    '......................ww.....www................................',
    '.....................wkkwwwwwkkkww..............................',
    '.............ww..wwwwk**kkkkk***kkwwwww.........................',
    '............wkkwwkkkk***==*==***==kkkkkw........................',
    '...........wk**kk**==**=======*===*=***kw.......................',
    '..........wk**==k*=+++++++++++++=+===*==kw......................',
    '.........wk**=++++==+===++==++==+++=+===+kww....................',
    '.........wk*===++==+k==++k=++==+++=++==++=kkw...................',
    '..........wk==++kkkkwkkkkwkkk=+++=++=++++==*kw..................',
    '...........wk++kwwww.wwww.wwwkkkk++==++++=+==kw.................',
    '............wkkw.............wwwwk==+++++++==kw.................',
    '.............ww..................wk++++=++==++kw................',
    '............................wwwwwwwkk==+++=+++kw................',
    '.........................wwwkkkkkkkkk**===++++=kw...............',
    '........................wkkkhhhhhgggkk===++++=+kw...............',
    '......................wwkhhhhhhhggggggg=+++++++=kw..............',
    '.....................wkkhhhhhhhhgggggggg+++++++==kw.............',
    '...w................wkhhhhhhhhhhgggggggggj=+++==+kw.........w...',
    '..wkww.............wkhhhhhhhhhhgggggggggjjj++==++kw.......wwkw..',
    '.wkykkw............wkhhhhhhhhhggggggggggjjj=+=+++kw......wkkLkw.',
    '..wkyykww.........wkhhhhhhhhhgggggggggggjjjj=++++kw....wwkLLkw..',
    '...wkyykkww......wkhhhhhhhhhgggggggggggjjjjjj+++=kw..wwkkLLkw...',
    '....wkyyhkkw.....wkhhhhhhhggggggggggggjjjjjjj++=++kwwkkjLLkw....',
    '.....wkyyhhkwwww.wkhhhhhggggggggggggggjjjjjjj+=++=kwkjjLLkw.....',
    '......wkyyhhkkkkwkghhggggggggggggggggjjjjjjjjj+++=+kjjLLkw......',
    '......wkyyyhhhyykkggggggggggggggggggjjjjjjjjjj++LLjjjLLkw.......',
    '.......wkyyhhhyyyyyygggggggggggggggjjjjjjjjjLLLLLLjjjLLkw.......',
    '........wkyyhhhhhyyyyyyggggggggggjjjjjjjjLLLLLLjjjjjLLkw........',
    '.........wkyygggggggyyyyyyygggggjjjjjLLLLLLLjjjjjjjLLkw.........',
    '..........wkyyggggggggggyyyyyyjjjjLLLLLLjjjjjjjjjjLLkw..........',
    '...........wkyyggggggggggggyyyyLLLLLLjjjjjjjjjjjjLLkw...........',
    '............wkyygggggggggggggggLLgjjjjjjjjjjjjjjLLkw............',
    '.............wkyyygggggggggggg***=jjjjjjjjjjjjLLLkw.............',
    '..............wkyyyyggggggggg***==+jjjjjjjjjLLLLkw..............',
    '...............wkkyyygggggggg**yy=+jjjjjjjjLLLkkw...............',
    '................wwkkyyygggggg*=yy++jjjjjjLLLkkww................',
    '..................wwkyyyggggg===+++jjjjjLLLkww..................',
    '....................wkkyyygggg++++jjjjLLLkkw....................',
    '.....................wwkkyyyggggggjjLLLkkww.....................',
    '.......................wwkyyygggggjLLLkww.......................',
    '.........................wkkyyyggLLLkkw.........................',
    '..........................wwkkyLLLkkww..........................',
    '............................wwkLLkww............................',
    '..............................wkkw..............................',
    '...............................ww...............................',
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
