/**
 * Cambridge Captains: a ship's wheel: a wooden rim with a brass inlay, eight spokes
 * ending in turned handles, a brass hub. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const CAPTAINS: Logo = {
  city: 'Cambridge',
  nickname: 'Captains',
  legend: {
    k: ramp('ink', 0), // outline
    g: ramp('ink', 2), // wood, shade
    h: ramp('ink', 3), // wood
    i: ramp('ink', 4), // wood, lit
    l: ramp('flame', 2), // brass, shade
    L: ramp('flame', 3), // brass
    y: ramp('flame', 4), // brass, lit
  },
  rows: [
    '................................................................',
    '................................................................',
    '...............................kk...............................',
    '..............................kihk..............................',
    '.............................kiihhk.............................',
    '.............................kihhgk.............................',
    '.............................khhggk.............................',
    '.............................kiggik.............................',
    '.............................kiiiik.............................',
    '.............................kiiiik.............................',
    '............kkk..............kiiiik..............kkk............',
    '...........kiihk.............kiiiik.............kiihk...........',
    '..........kiihhgk.........kkkkiiikkkkk.........kiiihgk..........',
    '..........kihhhgk......kkkiiiiiiiiiiiikkk......khihhgk..........',
    '..........khhggiik....kiiiiiiyyyyyyiiihhhk....khhhhggk..........',
    '...........kggiiiik.kkiiiiyyyyiiiiyyyyhhhhkk.khhhhggk...........',
    '............kkiiiiikiiiyyyiiiiiiiiiiihLLLhhhkhhhhhkk............',
    '..............kiiiiiiiyyiiiiikiiikkiihhhLLhhhhhhhk..............',
    '...............kiiiiiyiiiikkkkiiiikkkkhhhhLhhhhhk...............',
    '................kiiyyiiikk...kiiiik...kkhhhLLhhk................',
    '...............kiiiyiiik.....kiiiik.....khhhLhhhk...............',
    '...............kiiyiiiiik....kiiiik....khhhhhLhhk...............',
    '..............kiiyiiiiiiik...kiiiik...khhhhhhhLhhk..............',
    '.............kiiyyiikiiiiik..kiiihk..khhhhhkhhLLhhk.............',
    '.............kiiyiik.kiiiiik.kiihhk.khhhhhk.khhLhhk.............',
    '.............kiiyiik..kiiiiikkiihhkkhhhhhk..khhLhhk.............',
    '............kiiyiik....kiiiiigggggghhhhhk....khhLhgk............',
    '............kiiyiik.....kiiggiiiihhghhhk.....khhLggk............',
    '............kiiyiik......kigiiyyyLhhghk......khhLggk............',
    '....kkkkkkkkkiyyikkkkkkkkkgiiyyyyLLhhgkkkkkkkkkhllgkkkkkkkkk....',
    '...kiihiiiiiiiyiiiiiiiiiiigiyyyyLLLlgghhhhhhhhhhglgggggggiihk...',
    '..kiihhgiiiiiiyiiiiiiiiiihgiyyyyLLllgghhhhhhhhhgglggggggiihhgk..',
    '..khhhhgiiiiiiyiiiiiiiihhhgiLyLLLLllgghhhhhhhhggglgggggghhhhgk..',
    '...khggiiiiiiiyiiiiiiihhhhghLLLLLlllgghhhhhhhhggglggggggghggk...',
    '....kkkkkkkkkiyyikkkkkkkkkghhLLllllgggkkkkkkkkkgllgkkkkkkkkk....',
    '............kiiyihk......khghhllllggghk......kgglggk............',
    '............khhLhhk.....khhgggggggggghhk.....kgglggk............',
    '............khhLhhk....khhhhhgggggghhhhhk....kgglggk............',
    '.............khhLhhk..khhhhhkkhhhhkkhhhhhk..kgglggk.............',
    '.............khhLhhk.khhhhhk.khhhhk.khhhggk.kgglggk.............',
    '.............khhLLhhkhhhhhk..khhhhk..khggggkggllggk.............',
    '..............khhLhhhhhhhk...khhhhk...kggggggglggk..............',
    '...............khhLhhhhhk....khhhhk....kggggglggk...............',
    '...............khhhLhhhk.....khhhhk.....kggglgggk...............',
    '................khhLLhhhkk...khhhhk...kkgggllggk................',
    '...............khhhhhLhhhhkkkkhhhgkkkkgggglgggggk...............',
    '..............khhhhhhhLLhhhhhkhgggkgggggllgggggggk..............',
    '............kkhhhhhkhhhLLLhhhggggggggglllgggkgggggkk............',
    '...........kiihhhhk.kkhhhhLlllggggllllggggkk.kggggihk...........',
    '..........kiiihhhk....khhggggllllllggggggk....kggiihhk..........',
    '..........kiihhgk......kkkggggggggggggkkk......kiihhgk..........',
    '..........khhhggk.........kkkkggggkkkk.........khhhhgk..........',
    '...........kgggk.............kggggk.............kgggk...........',
    '............kkk..............kggggk..............kkk............',
    '.............................kggggk.............................',
    '.............................kggggk.............................',
    '.............................kgihgk.............................',
    '.............................kiihhk.............................',
    '.............................kihhgk.............................',
    '.............................khhggk.............................',
    '..............................kggk..............................',
    '...............................kk...............................',
    '................................................................',
    '................................................................',
  ],
};
