/**
 * Miami Mongols: a steppe warrior's helmet, front view: a pointed steel dome with a
 * spike and a red horsehair plume, a blue brow band with studs, and
 * lamellar flaps round a dark face opening. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const MONGOLS: Logo = {
  city: 'Miami',
  nickname: 'Mongols',
  legend: {
    k: ramp('ink', 0), // outline, plate seams
    j: ramp('ink', 1), // inside the helmet
    b: ramp('ash', 1), // steel, deep shade
    v: ramp('ash', 2), // steel, shade
    w: ramp('ash', 3), // steel
    W: ramp('ash', 4), // steel, lit
    B: ramp('brick', 0), // plume, shade
    C: ramp('brick', 1), // plume
    D: ramp('brick', 2), // plume, lit
    '1': ramp('sky', 1), // lamellar, shade
    '2': ramp('sky', 2), // lamellar
    '3': ramp('sky', 3), // band, lamellar lit
  },
  rows: [
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '...............................kk...............................',
    '..............................kWvk..............................',
    '..............................kWvk..............................',
    '..............................kWvk.kkkk.........................',
    '..............................kWwkkDDCCk........................',
    '.............................kWWwbCCCDDCk.......................',
    '.............................kwwvbDCCCDDDk......................',
    '.............................kWbbCCDCCCCDDkk....................',
    '.............................kWwwCBCDCCCCCDDk...................',
    '.............................kwwvbCBCDCCCCCCDk..................',
    '............................kWvvbbwCBDDCCCCCCCk.................',
    '............................kWwwwwwkkCDDDCCCCCCk................',
    '...........................kWWwwwwwwkkCDDDCCCCCCk...............',
    '..........................kWWWwwwwwwwkkCDDDCCCCCCk..............',
    '.........................kkWWWwwwwwwwkkkCDDDCCCCCk..............',
    '.......................kkWWWWWwwwwwwwwvkkCDDDCCCCCk.............',
    '......................kWWWWWWWwwwwwwwwvvvkCDDDCCCCk.............',
    '....................kkWWWWWWWwwwwwwwwwvvvvkDDDBBCCCk............',
    '...................kWWWWWWWWWwwwwwwwwvvvvvvvDBBBBBCCk...........',
    '..................kWWWWWWWWWwwwwwwwwwvvvvvvvbBBBBBBCk...........',
    '.................kWWWWWWWWWWwwwwwwwwwvvvvvvvbbBBBBBBCk..........',
    '.................kWWWWWWWWWwwwwwwwwwvvvvvvvvbbBBBBBBBk..........',
    '................kWWWWWWWWWwwwwwwwwwwvvvvvvvbbbbBBBBBBBk.........',
    '...............kWWWWWWWWWwwwwwwwwwwvvvvvvvvbbbbBBBBBBBBk........',
    '...............kwWWWWWWWwwwwwwwwwwwvvvvvvvvbbbbbBBBBBBBk........',
    '..............kwwwWWWwwwwwwwwwwwwwvvvvvvvvbbbbbbBBBBBBBk........',
    '..............kwwwwwwwwwwwwwwwwwwvvvvvvvvvbbbbbbbBBBBBBk........',
    '..............kwwwwwwwwwwwwwwwwwwvvvvvvvvbbbbbbbbkBBBBBk........',
    '..............kwwwwwwwwwwwwwwwwwvvvvvvvvvbbbbbbbbkBBBBBBk.......',
    '.............kwwwwwwwwwwwwwwwwwvvvvvvvvvbbbbbbbbbbkBBBBBk.......',
    '.............kwwwwwwwwwwwwwwwwvvvvvvvvvvbbbbbbbbbbkkBBBBk.......',
    '............k33333333333333333333333333333333333333kkkkBk.......',
    '............k33333333333333333333333333333333333333k...k........',
    '............k2222W222222W2222222W2222222W222222W222k............',
    '............k22222222222222222222222222222222222222k............',
    '............k22222222222222222222222222222222222222k............',
    '............k3213213213jjjjjjjjjjjjjjjjjj1121121121k............',
    '............k3213213213jjjjjjjjjjjjjjjjjj1121121121k............',
    '............k3213213213jjjjjjjjjjjjjjjjjj1121121121k............',
    '............k3213213213jjjjjjjjjjjjjjjjjj1121121121k............',
    '...........k13213213213jjjjjjjjjjjjjjjjjj11211211211k...........',
    '............kkkkkkkkkkkjjjjjjjjjjjjjjjjjjkkkkkkkkkkk............',
    '...........k32132132132jjjjjjjjjjjjjjjjjj12112112112k...........',
    '...........k32132132132jjjjjjjjjjjjjjjjjj12112112112k...........',
    '...........k32132132132jjjjjjjjjjjjjjjjjj12112112112k...........',
    '..........k1321321321321jjjjjjjjjjjjjjjj2121121121121k..........',
    '..........k1321321321321jjjjjjjjjjjjjjjj2121121121121k..........',
    '...........kkkkkkkkkkkkkjjjjjjjjjjjjjjjjkkkkkkkkkkkkk...........',
    '..........k21321321321321jjjjjjjjjjjjjj12112112112112k..........',
    '..........k213213213213212jjjjjjjjjjjj212112112112112k..........',
    '.........k32132132132132122jjjjjjjjjj22121121121121121k.........',
    '.........k321321321321321221jjjjjjjj122121121121121121k.........',
    '.........k3213213213213212212jjjjjj2122121121121121121k.........',
    '..........kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk..........',
    '.........k21k21k21k21k21k21k21k21k21k21k21k11k11k11k11k.........',
    '.........k21k21k21k21k21k21k21k21k21k21k21k11k11k11k11k.........',
    '.........k21k21k21k21k21k21k21k21k21k21k21k11k11k11k11k.........',
    '..........kk.kk.kk.kk.kk.kk.kk.kk.kk.kk.kk.kk.kk.kk.kk..........',
    '................................................................',
    '................................................................',
  ],
};
