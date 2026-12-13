/**
 * Hartford Heroes: a hero's laurel wreath: two leafy branches curving up and round,
 * tied at the foot with a pink ribbon. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const HEROES: Logo = {
  city: 'Hartford',
  nickname: 'Heroes',
  legend: {
    k: ramp('ink', 0), // outline
    e: ramp('leaf', 0), // stems, leaves in deep shade
    G: ramp('leaf', 1), // leaves, shade
    N: ramp('leaf', 3), // leaves
    m: ramp('leaf', 4), // leaves, lit
    '+': ramp('blush', 1), // ribbon, shade
    '=': ramp('blush', 2), // ribbon
    '*': ramp('blush', 3), // ribbon, lit
  },
  rows: [
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '.....................k....................k.....................',
    '....................kek..................kek....................',
    '...................kmmek................kmmek...................',
    '................k.kmmmek................kmmmek.k................',
    '...............kekkmmekkk..............kkkmmekkek...............',
    '..............kmmekmmNNNek............kmmmemekmmek..............',
    '..............kmmekeNNNNNek..........kemmmmeekmmek..............',
    '............k.kmmekkeeeeek............keeeeekkmmek.k............',
    '...........kekkmmNNNNekkk..............kkkmmmmemekkek...........',
    '..........kmmekmNNNNNek..................kemmmmeekNNek..........',
    '..........kmmekeeeeeek....................keeeeeekNNek..........',
    '..........kmmekkNNekk......................kkmmekkNNek..........',
    '..........kmmeNNNNek........................kemmmeNNek..........',
    '........kkkemNNNNek..........................kemmmeNekkk........',
    '.......kmmekeNNeek............................keemeekNNek.......',
    '.......kmmekkeeek..............................kmeekkNNek.......',
    '.......kmmmeNNNek..............................kmmmeNNNek.......',
    '.......kemmeNNNek..............................kemmeNNNek.......',
    '.......kkemNNNek................................kemmeNekk.......',
    '......kekkeeeeek................................kNeeeekkek......',
    '.....kmmekkkmmek................................kNNekkkGGek.....',
    '.....kemmekmmmek................................kNNNekGGGek.....',
    '......kmmmemmmek................................keNNeGGGek......',
    '......kemmmmmek..................................keNNeGGek......',
    '.......kemememek................................kNNeNeGek.......',
    '......kekeeemmek................................kNNeeeekek......',
    '.....kmmmekmmmek................................kNNNekGGGek.....',
    '.....kemmmemmmek................................keNNeGGGGek.....',
    '......kemmmmmemek..............................kNNNNeGGGek......',
    '.......kemmememek..............................kNNeNeGGek.......',
    '........keeeemmek..............................kNNNeeeek........',
    '.......kmekkmmmek..............................kNNNekkGek.......',
    '......kmmmmeemmeek............................kNNNNeGGGGek......',
    '......kemmmmmmmemek..........................kNNNNeGGGGGek......',
    '.......keemmmememmek........................kNNNeNeGGGeek.......',
    '........kkeeeeemmmeek......................kGNNNeeeeeekk........',
    '..........kkkkkmmmemek....................kGGNNNekkkkk..........',
    '.........kmmmmmemmemmekk................kkGGGNNNeGGGGek.........',
    '.........kmmmmmmememmemek..............kGGGGGeNeGGGGGek.........',
    '.........keemmmmmeemmmemekkkkkk..kkkkkkGGGGGGeeGGGGGeek.........',
    '..........kkeeeeekkmmmemme=====kk+++++GGGGGGekkeeeeekk..........',
    '............kkkNNNNeemem=======kk+++++++GeGeeGGGekkk............',
    '.............kNNNNNNNee=======***=+++++++eeGGGGGGek.............',
    '.............keNNNNNeek======***==+++++++keeGGGGGek.............',
    '..............keeeeekNN==========++++++++Gekeeeeek..............',
    '...............kkkkkNNN=====kk=+++kk+++++GGekkkkk...............',
    '..................kNNNNNNekk***kk===kkeGGGGGek..................',
    '..................keeeeeekk****kk====kkeeeeeek..................',
    '...................kkkkkk******kk======kkkkkk...................',
    '.......................k*******kk=======k.......................',
    '......................k********kk========k......................',
    '.......................k***k**k..k==k===k.......................',
    '........................k*k.k*k..k=k.k=k........................',
    '.........................k...k....k...k.........................',
    '................................................................',
    '................................................................',
    '................................................................',
  ],
};
