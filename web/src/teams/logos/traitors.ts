/**
 * Tucson Traitors: a snake in the grass: coiled, head raised and drawn back to strike,
 * jaws open on two fangs, forked tongue out. Plum with a dark diamond
 * back and an olive belly. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const TRAITORS: Logo = {
  city: 'Tucson',
  nickname: 'Traitors',
  legend: {
    k: ramp('ink', 0), // outline, mouth, pupil
    W: ramp('ash', 4), // fangs
    p: ramp('olive', 2), // belly, shade
    P: ramp('olive', 3), // belly
    q: ramp('olive', 4), // eye
    A: ramp('plum', 0), // scales, deep shade, diamonds
    K: ramp('plum', 1), // scales, shade
    M: ramp('plum', 2), // scales
    V: ramp('plum', 3), // scales, lit
    '9': ramp('plum', 4), // tongue
  },
  rows: [
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '........................kkkkk...................................',
    '.....................kkkVVVMMkkk................................',
    '..................kkkVVVVVVMMMMMk...............................',
    '...............kkkVVVVqqVVVMMMMMkk..............................',
    '..............kVVVVVVqqkqVMMMMMMVVkkkk..........................',
    '.............kVVVVVVVqqkqMMMMMMKMMMMVVkkk.......................',
    '............kVVVVVVVVVqkMMMMMMKKMMMMMMMMMk......................',
    '...........kMVVVVVVVVMMMMMMMMKKKAMMMMMMMMMkk....................',
    '...........kMMMMVMMMMMMMMMMMKKKKKAMMMMAMMMMMkk..................',
    '....k.......kkkkkkMMMMMMMMKKKKKKKMMAAAAAMMMMMMk.................',
    '...k9k......kkkWkkkWkkkMKKKKKKKKKKKMAAAAMMMMMMMkk...............',
    '....k9kkkkkk9kkWkkkWkkKMMKKKKKKKKppppAAAAMMMMMMMMk..............',
    '.....k9999999kkkkkkkkKMMMMKKKKKKKppppPMMMAAAAMMMMKk.............',
    '.....k99kkkkkkkkkkkkMMMMMMMkkkkkkkpppPPpMMAAAAMMKKk.............',
    '....k9kk.....kkkkkMMMMMMMMMk......kkkpppPMMAAAAMKKKk............',
    '...k9k.........kkMMMMMMMMkk..........kpPPpPMAMAMKKKk............',
    '....k...........kKKKKKKkk.............kkppPPMMAMKKKKk...........',
    '.................kkKKkk.................kpPPPMAAMKKKk...........',
    '...................kk....................kPppMAAAKKKk...........',
    '..........................................kPPMAAAMKKKk..........',
    '..........................................kPPPAAAMKKKk..........',
    '.........................kkkkkkkkkkkkkkkkkkPppMAAMKKKKk.........',
    '.....................kkkkVVVVVVVVVVVVVVVVVVkPPPMMMMKKKk.........',
    '...................kkVVVVVVVVVVVVMMMMMMMMMMpPPMMAMKKKAk.........',
    '.................kkVVVVVVVMMMMMMMMMMMMMMMMMPppAAAKKKAAk.........',
    '................kVVVVVVMMMMMMMAAAMMMMAAAMMPPPMAAAKKKAk..........',
    '...............kVVVVVMMAAAMMAAAAAAAAAAAAAMpPPMAAAKKAAk..........',
    '..............kVVVVMMMAAAAAMMAAAAMMMAAAAApppMMAAKKKAMk..........',
    '..............kVVVMMMAAAAAKKKKKAKKKKKKAKKpppMMAKKKAAKk..........',
    '.............kVVVMMAMMKKAKKKKKKKKKKKKKKKKppMMMMKKKAKKKk.........',
    '.............kVVMMMAKKKKKKKKKKKKKKKKKKKKKppMMMKKKAAKKKk.........',
    '............kkVVMMMMKMMKAAVVAAAAAAAKKKKKKKMMMKKKAAKKKAkk........',
    '...........kVVVVMMMAAAMMMMMMMVVVVVVVVVVVVVMMKKKAAAKKKAMMk.......',
    '..........kVVVVMMMMAAAAMMMMMMMMMMMMMMMMMMMMMKKAAAAKKAAMMMk......',
    '.........kVVVVMMMMMMAAAAMMMAAMMMMMMMMMMMMAAAMAAAAKKAAMMMMMk.....',
    '........kVVVVMMMMMMMAAAAMAAAAAMMMAAAAMMAAAAAAKKKKKAAAMMMMKKk....',
    '........kVVVMMMAMMMMKKMMMMAAAAAMAAAAAAMAAAAAKKKKKAAAAAMMMKKk....',
    '.......kVVVAMMMMKMMKKKKKKKKAAKKKMAAAAKKKKKAKKKKKAAAAAAMMMKKKk...',
    '.......kVVVAAAKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKAAAAKMMMMAMMKKKk...',
    '.......kVVMMAAAMKKAAAKKKKKKKKKKKKKKKKKKKKKKAAAAKKKKKMMAAKKKKk...',
    '.......kVMMMAAAMMMMMMMMMVKKKKKKKKKKKKKKAAAAVVVVVVVVMMAAAKKKAk...',
    '.......kMMMMAAAAMMMMMMMMMVVVVVVVVVVVVVVVVVVVVVVVMMMMAAAAKKAAk...',
    '........kMMMAAAAAMMMAMMMMMMMMMMVVVVVVVVVVMMMMMMAMMMAAAAAKAAk....',
    '........kMMMMMMMMAAAAAMMMMMMMMMMMMMMMMMMMMMMMMAAAAAMKKKKKAAk....',
    '.........kMMMKMMMMAAAAAMMAAAAMMMMAAMMMMAAAAMMAAAAAKKKKKKAAk.....',
    '..........kMKKKKMKKAAAMMAAAAAAMAAAAAAMAAAAAAMMAAAKKKKKAAAk......',
    '...........kKKKKKKKKKKKKMAAAAMMAAAAAAMMAAAAKKKKKKKKKAAAAk.......',
    '............kkKKKKKKKKKKKKKKKKKKKAAKKKKKKKKKKKKKKKKAAAkk........',
    '..............kkKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKAAAAAkk..........',
    '................kkkkKKKKKKKKKKKKKKKKKKKKKKKKKAAAkkkk............',
    '....................kkkkkKKKKKKKKKKKKKAAAAAkkkkk................',
    '.........................kkkkkkkkkkkkkkkkkk.....................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
  ],
};
