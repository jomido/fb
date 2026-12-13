/**
 * Lincoln Lambs: a lamb's head, facing out: a woolly crown with a clover tucked in,
 * soft ears, a rose bow under the chin. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const LAMBS: Logo = {
  city: 'Lincoln',
  nickname: 'Lambs',
  legend: {
    k: ramp('ink', 0), // outline, eyes, mouth
    h: ramp('ink', 3), // face, shade
    i: ramp('ink', 4), // face
    v: ramp('ash', 2), // wool, shade
    w: ramp('ash', 3), // wool
    W: ramp('ash', 4), // wool, lit; catchlights
    n: ramp('leaf', 2), // clover
    N: ramp('leaf', 3), // clover, lit
    J: ramp('rose', 1), // bow, shade
    Q: ramp('rose', 2), // bow, nose
    S: ramp('rose', 3), // bow lit, inner ears, cheeks
  },
  rows: [
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '............................k...................................',
    '......kkkkk..............kkkWkkk...kkkkk........................',
    '.....kNNNNnk............kWWWWWWwk.kWWWWwk.......................',
    '.....kNNNnnk...........kWWWWWWWwwkWWWWWwwk......................',
    '.....kNNnnnk..........kWWWWWWWWwwWWWWWWwwwk.....................',
    '...kkkNnnnnk.....kkkkkkWWWWWWWWwWWWWWWWwwwvk....................',
    '..kNNNnnnnnkk...kWWWWWWWWWWWWWwwWWWWWWWwwwvkkkkk................',
    '.kNNNNnkNNNNnk.kWWWWWWWWWWWWWWwwWWWWWWwwwwWWWWwwk...............',
    '.kNNNnnkNNNnnkkWWWWWWWWWWWWWWwWWWWWWWwwwwWWWWWwwwk..............',
    '.kNNnnnkNNnnnkkWWWWWWWwWWWWwWWWWWWwwwwwwWWWWWwwwwvk.............',
    '.kNnnnnkNnnnnkkWWWWWWWwwwwwWWWWWWWwwwwwwWWWWWwwwvvk.............',
    '..knnnkknnnnnkkWWWWWWWWWWwwWWWWWWWwwwwWWWWwwwwwwvvk.............',
    '...kkk..kknnk.kWWWWWWWWWWWWWWWWWWwwwwWWWWWwwwwwvvvk.............',
    '..........knnkkwWwWWWWWWWwWWWWWWwwwwWWWWWwwwwvvvvvkkk...........',
    '..........kWnnWWwwWWWWWWWwWWWWWwwwwwWWWWWwwwwvvWWwwwwk..........',
    '.........kWWWnnWWwWWWWWWwwwWWWwwwwwvWWWWwwwwvvWWWwwwwvk.........',
    '........kWWWWWWWwwWWWWWwwwwwwwwwwwvvWWwwwwwvvvWWwwwwwvvk........',
    '........kWWWWWWWwwWWWwwWWWwwwwwwwvvvWWWwwwvvvvWwwwwwvvvk........',
    '........kWWWWWWwwwwwwwWWWWWwwWWWWwwvWWWwwwvvvvwwwwwvvvvk........',
    '........kWWWWWwwwwvwwWWWWWwwWWWWWwwwWWWwwwvvvwwwwwwvvvvk........',
    '........kwWwwwwwwvvkWWWWWWwWWWWWWwwwvWwwwwvvkwwwwvvvvvvk........',
    '........kwwwwwwwvvvkWWWWWwwWWWWWwwwwvwwwwvvvkvwvvvvvvvvk........',
    '.........kwwwwvvvvkkwWWwwwwWWWWwwwwvvwwwwvvvkkvvvvvvvvk.........',
    '....kkkkk.kvvvvvvk.kwwwwwwwwwwwwwwvvvwwvvvvvk.kvvvvvvk.kkkkk....',
    '..kkiiiiikkkkkkkk...kwwwwvvwwwwwwvvvvwvvvvvk...kkkkkkkkhhhhhkk..',
    '.kiiiiiiiiiiikk......kvvvvvwwwwwvvvvvvvvvvk......kkhhhhhhhhhhhk.',
    'kiiiiiiiiiiiiiik.....kivvvvivvvvvvvvivvvvik.....khhhhhhhhhhhhhhk',
    'kiiiiiSSSiiiiiiik....kiiiiiiivvvvvviiiiiiik....khhhhhhhSSShhhhhk',
    '.kiiiSSSSSSSiiiiik..kiiiiiiiiiiiiiiiiiiiiihk..khhhhhSSSSSSShhhk.',
    '..kiiiSSSSSSSSiiiik.kiiiiiiiiiiiiiiiiiiiiihk.khhhhSSSSSSSShhhk..',
    '...kiiiiSSSSSSSiiiikkiiiiiWkiiiiiiiiiWkiiihkkhhhhSSSSSSShhhhk...',
    '....kiiiiiSSSSSSiiikiiiiiikkiiiiiiiiikkiiihhkhhhSSSSSShhhhhk....',
    '.....kkiiiiiiiiiiikkiiiiiikkiiiiiiiiikkiiihhkkhhhhhhhhhhhkk.....',
    '.......kkkkiiiiikk.kiiiiiikkiiiiiiiiikkiihhhk.kkhhhhhkkkk.......',
    '...........kkkkk...kiiiiiiiiiiiiiiiiiiiiihhhk...kkkkk...........',
    '...................kiiiiiiiiiiiiiiiiiiiihhhhk...................',
    '...................kiiiSSiiiiiiiiiiiiiiiSShhk...................',
    '...................kiiiiiiiiiiiiiiiiiiihhhhhk...................',
    '...................kiiiiiiiiiiiiiiiiiiihhhhhk...................',
    '....................kiiiiiiiiiiiiiiiiihhhhhk....................',
    '....................kiiiiiiiiiiiiiiiihhhhhhk....................',
    '....................kiiiiiiiiQQQQQiiihhhhhhk....................',
    '.....................kiiiiiiiiQQQiiihhhhhhk.....................',
    '.....................kiiiiiiiiiQiiihhhhhhhk.....................',
    '......................kiiiiiiiiikhhhhhhhhk......................',
    '......................kiiiiiiiiikhhhhhhhhk......................',
    '.....................kSkhiiiiikkhkkhhhhhkQk.....................',
    '.....................kSSShhhhhhhhhhhhhhQQQk.....................',
    '.....................kSSSSSQhhSSSQhhQQQQQJk.....................',
    '.....................kSSQQQQQSSSQQJQQQJJJJk.....................',
    '....................kQQQQQQQQSSQQQJJJJJJJJk.....................',
    '....................kQQQQQJJJQQQQJJJJJJJJJJk....................',
    '....................kQQJJJJkkkJJJJkkkJJJJJJk....................',
    '....................kJJJJkk...kkkk...kkJJJJk....................',
    '....................kJkkk..............kkkJk....................',
    '.....................k....................k.....................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
  ],
};
