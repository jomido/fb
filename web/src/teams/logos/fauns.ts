/**
 * Fresno Fauns: a fawn's head and neck, facing out: tall pointed ears, a long face
 * tapering to a dark nose, almond eyes, a pale chin, spots down the neck.
 * Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const FAUNS: Logo = {
  city: 'Fresno',
  nickname: 'Fauns',
  legend: {
    k: ramp('ink', 0), // outline, eyes, nose
    g: ramp('ink', 2), // nose shine
    w: ramp('ash', 3), // inner ears, chin
    W: ramp('ash', 4), // spots, catchlights
    d: ramp('clay', 1), // neck, ear tips; deep shade
    r: ramp('clay', 2), // fur, shade
    R: ramp('clay', 3), // fur
    s: ramp('clay', 4), // fur, lit
  },
  rows: [
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '..................kkkkkk................kkkkkk..................',
    '................kkRRRRRRk..............krrrrrrkk................',
    '..............kkRRRRRRRRRk............krrrrrrrrrkk..............',
    '............kkRRRRRRRRRRRk............krrrrrrrrrrrkk............',
    '...........kRRRRRRRRRwRRRk............krrrwrrrrrrrrrk...........',
    '..........kRRRRRRRwwwwRRk...kkkkkkkk...krrwwwwrrrrrrrk..........',
    '.........kRRRRRRwwwwwwRRk.kkssssRRRRkk.krrwwwwwwrrrrrrk.........',
    '........kRRRRRRwwwwwwRRkkkssssssRRRRRRkkkrrwwwwwwrrrrrrk........',
    '.......kRRRRRwwwwwwwRRkkssssssssRRRRRRRRkkrrwwwwwwwrrrrrk.......',
    '......kRRRRRwwwwwwwRRkksssssssssRRRRRRRRRkkrrwwwwwwwrrrrrk......',
    '......kRRRRwwwwwwwRRkkssssssssssRRRRRRRRRrkkrrwwwwwwwrrrrk......',
    '.....kRRRRRwwwwwRRRkksssssssssssRRRRRRRRRrrkkrrrwwwwwrrrrrk.....',
    '.....kRRRRRwwwRRRkk.ksssssssssssRRRRRRRRRrrk.kkrrrwwwrrrrrk.....',
    '.....kRRRRRRRRRkk..kssssssssssssRRRRRRRRRrrrk..kkrrrrrrrrrk.....',
    '......kRRRRRRkk....kssssssssssssRRRRRRRRrrrrk....kkrrrrrrk......',
    '.......kkkkkk......ksssssssssRssRRRRRRRRrrrrk......kkkkkk.......',
    '...................kssssssssRRssRRRRRRRRrrrrk...................',
    '...................kssssssssRRssRRRRRRRRrrrrk...................',
    '...................kskkkkssRRRssRRRRRRRkkkkrk...................',
    '....................kkkkkkRRRRssRRRRRRkkkkkk....................',
    '....................kkWWkkkRRRssRRRRRkkWWkkk....................',
    '....................kkkkkkkRRRssRRRRRkkkkkkk....................',
    '.....................kkkkkkRRRssRRRRRkkkkkk.....................',
    '......................kkkkRRRRssRRRRRrkkkk......................',
    '.....................kRRRRRRRRssRRRRrrrrrrk.....................',
    '......................kRRRRRRRssRRRRrrrrrk......................',
    '......................kRRRRRRRssRRRrrrrrrk......................',
    '......................kRRRRRRRssRRrrrrrrk.......................',
    '.......................kRRRRRRssRRrrrrrrk.......................',
    '.......................kRRRRRRssRRrrrrrrk.......................',
    '........................kRRRRRRrrrrrrrrk........................',
    '........................kRRRRRrrrrrrrrrk........................',
    '........................kRRRRrrrrrrrrrrk........................',
    '........................krRrrrkkkkrrrrdk........................',
    '........................krrrrkggkkkrrrdk........................',
    '........................krrrkkkkkkkkrrdk........................',
    '.......................krrrrrkkkkkkrrrddk.......................',
    '.......................krrrrrrkkkkrrrrddk.......................',
    '.......................krrrrrrwwkwrrrrddk.......................',
    '......................krrrrrwwwwwwwwrddddk......................',
    '......................krrrrrwwwwwwwwdddddk......................',
    '.....................krrrrrrrrrrrdddddddddk.....................',
    '.....................krrWWrrrrrrrddddWWdddk.....................',
    '.....................krrWWrrrrrrrddddWWdddk.....................',
    '....................krrrrrrrrrrrrddddddddddk....................',
    '....................krrrrrrrWWrrrddddddddddk....................',
    '...................krrrrrrrrWWrrrdWWddddddddk...................',
    '...................krrrrrrrrrrrrrdWWddddddddk...................',
    '...................krrrWWrrrrrrrrddddddWWdddk...................',
    '..................krrrrWWrrrrrrrrddddddWWddddk..................',
    '..................krrrrrrrrrrrrrrddddddddddddk..................',
    '..................krrrrrrrrrrrrrrddddddddddddk..................',
    '.................krrrrrrrrrrrrrrrdddddddddddddk.................',
    '..................kkkkkkkkkkkkkkkkkkkkkkkkkkkk..................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
  ],
};
