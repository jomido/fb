/**
 * Dallas Diggers: a shovel standing in a heap of earth beside a fresh hole: a steel
 * blade, a wooden shaft, a red D-grip; the hole dark and deep. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const DIGGERS: Logo = {
  city: 'Dallas',
  nickname: 'Diggers',
  legend: {
    k: ramp('ink', 0), // outline
    g: ramp('ink', 2), // earth and wood, shade; the hole's far wall
    h: ramp('ink', 3), // earth and wood
    i: ramp('ink', 4), // earth and wood, lit
    v: ramp('ash', 2), // steel, shade
    w: ramp('ash', 3), // steel
    W: ramp('ash', 4), // steel, lit
    A: ramp('plum', 0), // hole, depths
    K: ramp('plum', 1), // hole, far wall in the dark
    Q: ramp('rose', 2), // grip, shade
    S: ramp('rose', 3), // grip
  },
  rows: [
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '.......................kkk......................................',
    '......................kSSSk.....................................',
    '....................kkSSQQk.....................................',
    '...................kSSSQQQk.....................................',
    '.................kkSSQQQhhk.....................................',
    '................kSSQQQQkhhk.....................................',
    '..............kkSSQQQkkkhhk.....................................',
    '.............kSSQQQQk..khhk.....................................',
    '............kSSQQQkk...khhk.....................................',
    '............kQQQQikk...khhk.....................................',
    '.............kkkiiiikk.khhk.....................................',
    '................kkiiiikkhhk.....................................',
    '..................kkiiiihhk.....................................',
    '....................kkiiiihk....................................',
    '......................kkiihk....................................',
    '.......................kiihgk...................................',
    '........................kiihgk..................................',
    '.........................kihhk..................................',
    '.........................kiihgk.................................',
    '..........................kiihgk................................',
    '...........................kihhk................................',
    '...........................kiihgk...............................',
    '............................kiihgk..............................',
    '.............................kihhk..............................',
    '.............................kiihgk.............................',
    '..............................kiihgk............................',
    '...............................kihwwk...........................',
    '...............................kiWwwwk....k.....................',
    '................................kWwwwk...kvk....................',
    '................................kWWwwwkkkvvk....................',
    '................................kWWWwwwvvvvvk...................',
    '.................................kWWwwwwvvvvk...................',
    '..................................kWwwwwvvvvvk..................',
    '.................................kkwwwvwwvvvvvk.................',
    '................................kWWwwwvwwwvvvvk.................',
    '...............................kWWWWwwwvwwvvvvvk................',
    '...................kkkkkkkkkkkkkWWWWwwwvvwwvvvvk................',
    '..............kkkkkiiiiiiiiiiiiiiWWWWwwwvwwwvvvvk...............',
    '...........kkkiiiiiiiiiiiiiiiiiiihWWWWwwwvwwvvvvvk..............',
    '.........kkiiiiiiiiiiiiiiiiiiiiihhhWWWwwwvvwwviiiik.............',
    '.......kkiiiiiiiiiiiiiiiiiiiiiihhhhWWWWwwwvwwiiiiiik...kk.......',
    '......kiiiiiiiiiiiiiiigggggggghhhhhhWWWWwwwvwiiiiihkkkkhhk......',
    '.....kiiiiiiiiiigggggggggggggggggggghWWiiiiiiiiiihhhhhhhhgk.....',
    '....kiiiiiiiiigggggggggKKKKKKggggggggWiiiiiiiiiihhhhhhhhgggk....',
    '...kiiiiiiiiggggKKKKKKKKKKKKKKKKKKKKggiiiiiiiihhhhhhhhhggggk....',
    '...kiiiiiiigggKKKAAAAAAAAAAAAAAAAAAKKKiiiiiihhhhhhhhhhggggggk...',
    '...kiiiiiiigKKAAAAAAAAAAAAAAAAAAAAAAAiiiiihhhhhhhhhhhggggggggk..',
    '...khiiiiiiKAAAAAAAAAAAAAAAAAAAAAAAAihhhhhhhhhhhhhhgggggggggggk.',
    '....khhhhhhhAAAAAAAAAAAAAAAAAAAAAAAAhhhhhhhhhhhhhhggggggggggggk.',
    '.....khhhhhhhhAAAAAAAAAAAAAAAAAAAAAAhhhhhhhhhhhgggggggggggggggk.',
    '......khhhhhhhhhAAAAAAAAAAAAAAAAAAAAgghhhhhhggggggggggggggggggk.',
    '.......kkhhhhhhhhhhhggAAAAAAAAgggggggggggggggggggggggggggggggk..',
    '.........kkgggggggggggggggggggggggggggggggggggggggggggggggggk...',
    '...........kkkggggggggggggggggggggggggkggggggggggggggggggggk....',
    '..............kkkkkggggggggggggggkkkkk.kggggggggggggggggggk.....',
    '...................kkkkkkkkkkkkkk.......kkkggggggggggggkkk......',
    '...........................................kkkkkkkkkkkk.........',
    '................................................................',
    '................................................................',
    '................................................................',
  ],
};
