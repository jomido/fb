/**
 * Gresham Greenbrokes: a green-broke horse's head and neck in profile, facing left: ears up,
 * eye rolled white, nostril flared, mane flying, in a sage rope halter
 * it has only just learned to wear. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const GREENBROKES: Logo = {
  city: 'Gresham',
  nickname: 'Greenbrokes',
  legend: {
    k: ramp('ink', 0), // outline, nostril, pupil
    j: ramp('ink', 1), // mane
    g: ramp('ink', 2), // mane, lit
    w: ramp('ash', 3), // halter ring
    W: ramp('ash', 4), // eye white
    c: ramp('clay', 0), // coat, deep shade
    d: ramp('clay', 1), // coat, shade
    r: ramp('clay', 2), // coat
    T: ramp('sage', 1), // rope, shade
    u: ramp('sage', 2), // rope
    U: ramp('sage', 3), // rope, lit
  },
  rows: [
    '................................................................',
    '................................k...............................',
    '...............................krk..............................',
    '...............................krk......k....kk.................',
    '..............................krrk.....kdk..kggk................',
    '..............................krcrk...kddk.kgggk...k............',
    '..............................krcrk...kddkkgggk...kjk...........',
    '..............................krcrrkkkdddggggk..kkjjk...........',
    '..............................kggggggggggggggkkkjjjk............',
    '............................kkgggjjgggggggggkkjjjjk.............',
    '...........................kggggjjjjgjjjjjjjjjjjjjk....kk.......',
    '..........................kgggggjjjjrrjjjjjjjjjjjk....kggk......',
    '........................kkgggggjjjjrrrrrjjjjjjjjk...kkggk.......',
    '.......................krrggggjjjjrrrrrrrjjjjjjkkkkkgggk........',
    '......................krrrgggrjjUurrrrrrrrgggggggggggggk........',
    '.....................krrrgggrrjTUurrrrrrrrrgggggggggggk.........',
    '.....................krrrggrrrjTuurrrrrrrrrrgggggggggk...kk.....',
    '....................krrrggrrrjUTurrrrrrrrrrrrggggggkk..kkjjk....',
    '...................krrrrggrrrUUTrdrrrrrrrrrrrdggggkkkkkjjjk.....',
    '...................krrrrrrrrrUuTdddrrrrrrrrrrdjjjjjjjjjjjk......',
    '..................krrrrrrrrrUUurdddrrrrrrrrrrddjjjjjjjjjk.......',
    '.................krrrrWWWWWUTuudddddrrrrrrrrdddjjjjjjjjk........',
    '.................krrrWWWkkWUTudddddddrrrrrrrdddjjjjjjjk....k....',
    '................krrrrWWWkkTUTddddddddrrrrrrdddddjjjjjk...kkgk...',
    '................krrrrWWWkkTuTddddddddrrrrrrdddddjjjkk.kkkgggk...',
    '...............krrrrrrrrrUTudddddddddrrrrrddddddggggkkgggggk....',
    '..............krrrrrrrrrUUTddddddddddrrrrrdddddddgggggggggk.....',
    '..............krrrrrrrrrUuuddddddddddrrrrddddddddggggggggk......',
    '.............krrrrrrrrrTUudddddddddddrrrrddddddddgggggggk.......',
    '............krrrrrrrrrrTuudddddddddddrrrddddddddddgggggk..kk....',
    '............krrrrrrrrdUTuddddddddddddrrrddddddddddgggkkkkkjjk...',
    '...........krrrrrrrrdUUTdddddddddddddrrdddddddddddjjkkkjjjjjk...',
    '........kkkrrrrrrrdddUuTddddddddddddrrddddddddddddjjjjjjjjjk....',
    '.......kUukrrrrrrdddTUuddddddddddddrrrddddddddddddjjjjjjjjk.....',
    '.......kUTurrrrddddUTuuddddddddddddrrddddddddddddddjjjjjjk......',
    '.......kUUuTdddddddUTuddddddddddddrrdddddddddddddddjjjjkk..k....',
    '.......krTTuddddddUUTdddddddddddrrrddddddddddddddddjjjk..kkgk...',
    '.......kddUuTdddddUuTdddddddddkrrrdddddddddddddddddggkkkkgggk...',
    '......kkkddUuudddUUuddddddddkkrrrddddddddddddddddddgggggggggk...',
    '.....kdkkkdUTTddUTuddddddddk.krrdddddddddddddddddddggggggggk....',
    '.....kdkkkddUuudUTudddddddk..krddddddddddddddddddddgggggggk.....',
    '....kdddkkdddTuuUTddddddkk...kddddddddddddddddddddddggggkk......',
    '....kddddddddUUTdwwddddk.....kddddddddddddddddddddddggkk........',
    '....kdddddddddTUwwwwdkk.....kdddddddddddddddddddddddkk..........',
    '....kddddddddddUwwwwk.......kdddddddddddddddddddddddk...........',
    '.....kdddddddddUUUuk........kdddddddddddddddddddddddk...........',
    '.....kdcccccccddTUTk........kdddddddddddddddddddddddk...........',
    '......kddddddddccUuTk.......kdddddddddddddddddddddddk...........',
    '.......kkccckkcckUUuk.......kddddddddddddddddddddddcck..........',
    '.........kkk..kk.kUTk........kdddddddddddddddddddddcck..........',
    '.................kUuTk.......kddddddddddddddddddddccck..........',
    '.................kTUuk.......kdddddddddddddddddddcccck..........',
    '..................kuukk......kdddddddddddddddddddcccck..........',
    '..................kTTTTk.....kddddddddddddddddddccccck..........',
    '...................kUUuuk....kdddddddddddddddddcccccck..........',
    '....................kUUTTk...kddddddddddddddddcccccccck.........',
    '.....................kUUuuk...kddddddddddddddccccccccck.........',
    '......................kUUuTk..kdddddddddddddcccccccccck.........',
    '.......................kkUUk..kddddddddddddccccccccckk..........',
    '.........................kk....kkkddddddddcccccckkkk............',
    '..................................kkkkkkccccckkk................',
    '........................................kkkkk...................',
    '................................................................',
    '................................................................',
  ],
};
