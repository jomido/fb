/**
 * Fresno Fauns: a fawn's head, facing out: big cupped ears with furred hollows and
 * dark tips, a broad brow tapering to a short muzzle, large dark eyes in
 * pale rings, a shiny black nose over a white muzzle, a spotted neck.
 * Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const FAUNS: Logo = {
  city: 'Fresno',
  nickname: 'Fauns',
  legend: {
    k: ramp('ink', 0), // outline, eyes, nose
    j: ramp('ink', 1), // ear tips
    g: ramp('ink', 2), // nose shine
    w: ramp('ash', 3), // ear hollows, muzzle
    W: ramp('ash', 4), // ear fur, spots, catchlights
    d: ramp('clay', 1), // fur, deep shade
    r: ramp('clay', 2), // fur, shade
    R: ramp('clay', 3), // fur
    s: ramp('clay', 4), // fur, lit, eye rings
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
    '...........kkkk..................................kkkk...........',
    '.....kkkkkksssskkkk..........................kkkkrrrrkkkkkk.....',
    '...kkjjsssssssssssskk......................kkrrrrrrrrrrrrjjkk...',
    '..kjjjjssssssssssssssk....................krrrrrrrrrrrrrrjjjjk..',
    '...kjjRwwwwwwwssssssssk.....kkkkkkkk.....krrrrrrrrwwwwwwwdjjk...',
    '...kjRwwWwwwwwwwsssssssk.kkkssRRRRRRkkk.krrrrrrrwwwwwwwWwwdjk...',
    '...kRRRwWWWWwwwwwsssssssksssssRRRRRRRRRkrrrrrrrwwwwwWWWWwdddk...',
    '....kRRwWWWWWWwwwwsssssssssssRRrrrrRRRRrrrrrrrwwwwWWWWWWwddk....',
    '.....kRRWWWWWWWwwwwssssssssRRRRrrrrrrRRrrrrrrwwwwWWWWWWWddk.....',
    '.....kRRwwWwwWwwwwwsssssssRRRRRrrrrrrrRrrrrrrwwwwwWwwWwwddk.....',
    '......kRRwwwwwwwwwwsssssssRRRRRrrrrrrrrrrrrrrwwwwwwwwwwddk......',
    '.......kRRwwwwwwwwwRssssssRRRRRrrrrrrrrrrrrrdwwwwwwwwwddk.......',
    '........kRRRwwwwwwRsssssssRRRRRrrrrrrrrrrrrrddwwwwwwdddk........',
    '.........kkRRRRRRRRssssssRRRRRRrrrrrrrrrrrrrdddddddddkk.........',
    '...........kRRRRRRRssssssRRRRRRrrrrrrrrrrrrrddddddddk...........',
    '............kkRRRRkssssRRRRRRRRrrrrrrrrrrrrddkddddkk............',
    '..............kkRRksssRRRRRRRRRrrrrRrrrrrrrddkddkk..............',
    '................kkkssRRRRRRRRRRsRRRrrrrrrrrddkkk................',
    '..................kssssRRRRRRRRsRRRrrrrrrssssk..................',
    '.................kskkkkssRRRRRRsRRrrrrrsskkkksk.................',
    '................kskWWkkkksRRRRRsRrrrrrskWWkkkksk................',
    '................kskWkkkkksRRRRRsRrrrrrskWkkkkksk................',
    '................kRkkkkkkkRRRRRRsRrrrrrRkkkkkkkRk................',
    '................kRkkkkkkkRRRRRRsRrrrrrRkkkkkkkRk................',
    '.................kRRkkkkRRRRRRrsRrrrrrrRkkkkRRk.................',
    '..................kkRRRRRRRRrrrsRrrrrrrdRRRRkk..................',
    '...................kRRRRRRRrrrrsRrrrrrddddddk...................',
    '....................kRRRRRrrrrrsRrrrrrdddddk....................',
    '.....................kRRrrrrrrrsRrrrrdddddk.....................',
    '......................krrrrrrrrsRrrrdddddk......................',
    '.......................krrrrrrrsRrrdddddk.......................',
    '.......................krrrrrrrsRrddddddk.......................',
    '........................krrrrrrrrddddddk........................',
    '........................krrrrkkkkkkddddk........................',
    '.........................krrkgggkkkkddk.........................',
    '.........................krkkkgkkkkkkdk.........................',
    '........................krddkkkkkkkkdddk........................',
    '.......................krrdwwkkkkkkwwddk........................',
    '.......................krrwwwwwwwwwwwwddk.......................',
    '.......................krrrwwwwwkwwwwdddk.......................',
    '......................krrrrrwwwkwkwwddddk.......................',
    '......................krrrrrrrwwwwdddddddk......................',
    '......................krrrrrrrrrrddddddddk......................',
    '.....................krrrrrrrrrrrddddddddk......................',
    '.....................krWWrrrrrrrrdddddddWWk.....................',
    '.....................krrrrrrrrrrrdddddddddk.....................',
    '....................krrrrrrrrrrrrdddddddddk.....................',
    '....................krrrrrrWWrrrrdddWWdddddk....................',
    '....................krrrrrrrrrrrrddddddddddk....................',
    '...................krrrrrrrrrrrrrddddddddddk....................',
    '...................krWWrrrrrrrrWWdddddddddWWk...................',
    '...................krrrrrrrrrrrrrdddddddddddk...................',
    '..................krrrrrrWWrrrrrrdddddWWddddk...................',
    '..................krrrrrrrrrrrrrrddddddddddddk..................',
    '...................kkkkkkkkkkkkkkkkkkkkkkkkkk...................',
    '................................................................',
  ],
};
