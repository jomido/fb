/**
 * Youngstown Yellows: a sunflower facing out: two rings of golden petals round a dark
 * disc, on a stem with two leaves. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const YELLOWS: Logo = {
  city: 'Youngstown',
  nickname: 'Yellows',
  legend: {
    k: ramp('ink', 0), // outline
    l: ramp('flame', 2), // petals, shade
    L: ramp('flame', 3), // petals
    y: ramp('flame', 4), // petals, lit
    o: ramp('olive', 0), // disc, centre
    O: ramp('olive', 1), // disc; stem and leaves, shade
    p: ramp('olive', 2), // disc rim, lit; stem and leaves
    P: ramp('olive', 3), // leaves, lit
  },
  rows: [
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '...............................kk...............................',
    '..........................k...kylk...k..........................',
    '.........................klk..kylk..klk.........................',
    '.....................kk..kllkkyyylkkllk..kk.....................',
    '....................kylk.klllkyyylklllk.kLlk....................',
    '....................kyylkllllyyyyylllllkLLlk....................',
    '................k...kyyylllllyyyyylllllLLLlk...k................',
    '...............klkkkkyyyyylllyyyyylllLLLLLlkkkklk...............',
    '................klllkyyyyyyllyyyyyylLLLLLLlklllk................',
    '................kllllyyyyyyllyyyyyllLLLLLLlllllk................',
    '................kllllyyyyyyllyyyyyllLLLLLLlllllk................',
    '.............kkkkkllllyyyyyylyyyyylLLLLLLLllllkkkkk.............',
    '............kyyyyyyylllyyyyyllyyyylLLLLLLllLLLLLLLlk............',
    '............klyyyyyyylllyyyylOOOOOOLLLLLllLLLLLLLLlk............',
    '.............klyyyyyyylllyyppppOOOOOOLLllLLLLLLLLlk.............',
    '..............klyyyyyyyllpppppppOOOOOOolLLLLLLLLlk..............',
    '...........kkkllyyyyyyyyppppppppOOOOOOooLLLLLLLlllkkk...........',
    '..........kllllllyyyyyyypppppppOOOOOOOooLLLLLLLllllllk..........',
    '...........kllllllllyyyppppppppOOOOOOOoooLLLllllllllk...........',
    '............kllllllllllpppppppooooooOOooollllllllllk............',
    '............kkyyyyyyylOppppppooooooooOooooLLLLLLLlkk............',
    '..........kkyyyyyyyyyyOppppOooooooooooooooLLLLLLLLLLkk..........',
    '.........kyyyyyyyyyyyyOOOOOOooooooooooooooLLLLLLLLLLLlk.........',
    '.........kllyyyyyyyyyyOOOOOOooooooooooooooLLLLLLLLLLllk.........',
    '..........kkllyyyyyyyyOOOOOOooooooooooooooLLLLLLLLllkk..........',
    '............kklllyllllOOOOOOoooooooooooooollllLlllkk............',
    '............klllllllLLLOOOOOoooooooooooooLLllllllllk............',
    '...........klllllLLLLLLOOOOOOooooooooooooLLLLLllllllk...........',
    '..........klllllLLLLLLLLoOOOOoooooooooooLLLLLLLllllllk..........',
    '...........kkkllLLLLLLLLooooooooooooooooLLLLLLLlllkkk...........',
    '..............kLLLLLLLLlloooooooooooooollLLLLLLLlk..............',
    '.............kLLLLLLLLllLLLooooooooooLLlllLLLLLLLlk.............',
    '............kLLLLLLLLllLLLLLlooooooLLLLLlllLLLLLLLlk............',
    '............klllllllllLLLLLLlLLLLLlLLLLLLllllllllllk............',
    '.............kkkkklllLLLLLLLlLLLLLllLLLLLLllllkkkkk.............',
    '................kllllLLLLLLllLLLLLllLLLLLLlllllk................',
    '................kllllLLLLLLllLLLLLllLLLLLLlllllk................',
    '................klllkLLLLLLllLLLLLLllLLLLLlklllk................',
    '...............klkkkkLLLLllllLLLLLlllllLLLlkkkklk...............',
    '................k...kLLLlllllLLLLLllllllLLlk...k................',
    '....................kLLlklllllLLLLlllllklLlk....................',
    '....................kllk.klllkLLLlklllk.kllk....................',
    '.....................kkkkkllkkLLLlkkllk..kk.....................',
    '.....................kkPpplpOkpLlk..klk.........................',
    '...................kkPPPppppOOpllk...k..........................',
    '..................kPPPPPpOOOOkpOOk.kkkkkk.......................',
    '.................kPPPPPpOpOOOkpOOkkPPPPPpkk.....................',
    '................kPPPPpOOpOOOkkpOOkPPPPPPPppkk...................',
    '...............kPPPPOOppOOOk.kpOOkkPPOOPPPpppk..................',
    '..............kPPPpOppOOOOk..kpOOkkpPPPOPpppppk.................',
    '..............kppOOppOOOOk...kpOOk.kppppOOppppOk................',
    '.............kpppppOOOOkk....kpOOk..kpppppOOppOOk...............',
    '..............kpOOOOOkk......kpOOk...kppppppOOOOOk..............',
    '...............kkkkkk........kpOOk....kOOOOOOOOOOk..............',
    '............................kppOOk.....kkOOOOOOOOOk.............',
    '............................kppOOk.......kkOOOOOOk..............',
    '............................kppOOk.........kkkkkk...............',
    '.............................kpOk...............................',
    '..............................kk................................',
  ],
};
