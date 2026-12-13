/**
 * Baltimore Bullmen: a bull's head, facing out: wide ivory horns, a curly brow, a stern
 * look, a broad pink muzzle with a gold ring. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const BULLMEN: Logo = {
  city: 'Baltimore',
  nickname: 'Bullmen',
  legend: {
    k: ramp('ink', 0), // outline, eyes, nostrils
    g: ramp('ink', 2), // hide, shade; brows
    h: ramp('ink', 3), // hide
    i: ramp('ink', 4), // hide, lit; curls
    v: ramp('ash', 2), // horns, shade
    w: ramp('ash', 3), // horns
    W: ramp('ash', 4), // horns, lit; catchlights
    O: ramp('olive', 1), // ring, shade
    p: ramp('olive', 2), // ring
    J: ramp('rose', 1), // muzzle, shade; inner ears
    Q: ramp('rose', 2), // muzzle
  },
  rows: [
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '.....kk..................................................kk.....',
    '....kwwk................................................kvvk....',
    '...kwwwk................................................kvvvk...',
    '...kwwwk................................................kvvvk...',
    '...kwwwk................................................kvvvk...',
    '...kwwwk................................................kvvvk...',
    '...kwwwk................................................kvvvk...',
    '...kwwwwk..............................................kvvvvk...',
    '...kwwwwk..............................................kvvvvk...',
    '...kwwwwk..............................................kvvvvk...',
    '...kwwwwwk............................................kvvvvvk...',
    '...kWWWWWWk..........................................kwwwwwwk...',
    '...kWWWWWWWkkk.......kk..................kk.......kkkwwwwwwwk...',
    '....kWWWWWWWWWkkkkkkkWWkk.kkkkkkkkkkkk.kkwwkkkkkkkwwwwwwwwwk....',
    '....kWWWWWWWWWWWWWWWWWWWWkiiiiiiiihhhhkwwwwwwwwwwwwwwwwwwwwk....',
    '.....kWWWWWWWWWWWWWWWWWWiiiiiiiiiihiihhhwwwwwwwwwwwwwwwwwwk.....',
    '.....kWWWWWWWWWWWWWWWWWiiiiiiiiiiiiiiihhhwwwwwwwwwwwwwwwwwk.....',
    '......kWWWWWWWWWWWWWWiiiiiiiiiiiiiiihhhhhhhwwwwwwwwwwwwwwk......',
    '.......kWWWWWWWWWWWWiiiiiiiiiiiiiiiihhhhhhhhwwwwwwwwwwwwk.......',
    '........kkWWWWWWWWWWiiiiiiiiiiiiiiiihhhhhhhhwwwwwwwwwwkk........',
    '..........kkWWWWWWWiiiiiiiiiiiiiiihhhhhhhhhhhwwwwwwwkk..........',
    '............kkWWWWiiiiiiiiiiiiiihihhhhhhhhhhhgwwwwkk............',
    '......kkkkkkk.kkkkiiiiiiiiiiiiihhhhhhhhhhhhhggkkkk.kkkkkkk......',
    '.....khhhhhhhkk..kiiiiiiiiiiiihhhhhhhhhhhhhhggk..kkgggggggk.....',
    '....khhhhhhhhhhkkiiigiiiiiiiiihhhhhhhhhhhhhggggkkggggggggggk....',
    '....khhhhhJhhhhhhiiigggiiiiiihhhhhhhhhhhhggggggggggggJgggggk....',
    '....khhhhJJJJJJhhiiiiiggggiihhhhhhhhhhgggghggggggJJJJJJggggk....',
    '.....khhhhJJJJJJhiiiiiiiiggghhhhhhhhggghhhggggggJJJJJJggggk.....',
    '......khhhhJJJJJJiiiiiiiiihhhhhhhhhhhhhhhhgggggJJJJJJggggk......',
    '.......kkhhhhhhJhiiiiiiiWkhhhhhhhhhhhhhWkgggggggJggggggkk.......',
    '.........kkhhhhhhhiiiiihkkhhhhhhhhhhhhhkkggggggggggggkk.........',
    '...........kkkkkkkiihhhhhhhhhhhhhhhhhhhhggggggkkkkkkk...........',
    '.................khhhhhhhhhhhhhhhhhhhhhgggggggk.................',
    '..................khhhhhhhhhhhhhhhhhhhhggggggk..................',
    '...................khhhhhhhhhhhhhhhhhhggggggk...................',
    '...................khhhhhhhhhhhhhhhhhgggggggk...................',
    '....................khhhhhhhQQQQQQQQgggggggk....................',
    '...................khhhhhQQQQQQQQQQQQQQgggggk...................',
    '..................khhhhhQQQQQQQQQQQQQQQJgggggk..................',
    '..................khhhhQQQQQQQQQQQQQQQQJJggggk..................',
    '..................khhhQQQQQQQQQQQQQQQQJJJJgggk..................',
    '..................khhQQQQQkkQQQQQQQQkkJJJJJggk..................',
    '..................khhQQQQkkkkQQQQQQkkkkJJJJggk..................',
    '..................khhQQQQkkkkQQQQQQkkkkJJJJggk..................',
    '..................kggQQQQQkkQQQQQJJJkkJJJJJggk..................',
    '..................kggQQQQQQQQQQJJJJJJJJJJJJggk..................',
    '...................kggQQQQQQJJJJJJJJJJJJJJggk...................',
    '....................kggJJJJJJJJJJJJJJJJJJggk....................',
    '.....................kggJJJJppJJJJOOJJJJggk.....................',
    '......................kkgJJJpJJJJJJOJJJgkk......................',
    '........................kkggpJJJJJJOggkk........................',
    '..........................kkppkkkkOOkk..........................',
    '...........................kpppkkOOOk...........................',
    '............................kOOOOOOk............................',
    '.............................kkkkkk.............................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
  ],
};
