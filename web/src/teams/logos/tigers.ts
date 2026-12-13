/**
 * Tennessee Tigers: a tiger's head, facing out, green-eyed. Orange fur, white ruff,
 * muzzle and brows, dark stripes, red nose. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const TIGERS: Logo = {
  city: 'Tennessee',
  nickname: 'Tigers',
  legend: {
    k: ramp('ink', 0), // outline, pupils, mouth
    j: ramp('ink', 1), // stripes, inner ear
    w: ramp('ash', 3), // white fur, shade
    W: ramp('ash', 4), // white fur, catchlights
    f: ramp('flame', 0), // nose
    F: ramp('flame', 1), // nose, lit
    l: ramp('flame', 2), // fur, shade
    L: ramp('flame', 3), // fur
    y: ramp('flame', 4), // fur, lit
    n: ramp('leaf', 2), // eyes
    N: ramp('leaf', 3), // eyes, lit
  },
  rows: [
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '.........kkkkkkk................................kkkkkkk.........',
    '........kLLLLLLLkk............................kkLllllllk........',
    '.......kLLLLLLLLLLk..........................kLLllllllllk.......',
    '......kLLLLLLLLLLLk..........................kLllllllllllk......',
    '......kLLLLLLLLLyyyk.......kkkkkkkkkk.......kLLLlllllllllk......',
    '.....kLLLLLLLjjyyyyyk..kkkkyyyyjjLLLLkkkk..kLLLLLjjlllllllk.....',
    '.....kLLLLLLjjjjjyyykkkyyjjyyyyjjLLLLjjLLkkkLLLjjjjjllllllk.....',
    '.....kLLLLLjjjjjjjyykyyyyjjyyyyjjLLLLjjLLLLkLLjjjjjjjlllllk.....',
    '.....kLLLLLjjjjjjjyyyyyyyjjjyyyjjLLLjjjLLLLLLLjjjjjjjlllllk.....',
    '.....kLLLLLjjjjjjyyyyyyyyyjjyyyjjLLLjjLLLLLLLLLjjjjjjlllllk.....',
    '.....kLLLLyjjjjjyyjjyyyyyyjjjyyjjLLjjjLLLLLLjjLLjjjjjlllllk.....',
    '......kLLyyjjjjyyyjjjyyyyyyjjyyjjLLjjLLLLLLjjjLLLjjjjllllk......',
    '.......kyyyyjjyyyyyjjjyyyyyjjjyjjLjjjLLLLLjjjLLLLLjjllllk.......',
    '.......kyyyyyyyyyyyyjjjyyyyjjjLjjLjjjLLLLjjjLLLLLLLlllllk.......',
    '........kkyyyyyyyyyyyjjjyyyyyLLjjLLLLLLLjjjLLLLLLLLlllkk........',
    '..........kkyyyyyyyyyyjjyyyyyLLLLLLLLLLLjjLLLLLLLLLlkk..........',
    '..........kyyyyyyyyyyyyyyyyyLLLLLLLLLLLLLLLLLLLLLLlllk..........',
    '..........kyyyyyyyyyyyyyyyyLLLLLLLLLLLLLLLLLLLLLLLlllk..........',
    '.........kyyyyyWWWyyyyyyyLLLLLLLLLLLLLLLLLLLLLWWWLllllk.........',
    '.........kyyyyyWWWWWWWWWLLLLLLLLLLLLLLLLWWWWWWWWWlllllk.........',
    '.........kjjjyyWWWWWWWWWWWWLLLLLLLLLLWWWWWWWWWWWWlljjjk.........',
    '........kjjjjjjjyyyWWWWWWWWLLLLLLLLLLWWWWWWWWLLLjjjjjjjk........',
    '........kLLjjjjjjjyWkkkkkkLLLLLLLLLLLLkkkkkkWLjjjjjjjllk........',
    '........kLLLLLjjjjkkkkNNNkkkLLLLLLLLkkkNNNkkkkjjjjlllllk........',
    '........kLLLLWWWWkknWkkNNNkkLLLLLLLLkkNNNWkknkkWWWWllllk........',
    '........kLWWWWWWkknnnkknnnkkLLLLLLLLkknnnnkknnkkWWWWwwlk........',
    '.......kWWWWWWWWkknnnkknnnkLLLLLLLLLLknnnnkknnkkWWWWwwwk........',
    '......kWWWWWWWWWkknnnkknkkLLLLLLLLLLLLkknnkknnkkWWWWwwwwk.......',
    '.....kWWWWWWWWWWWWkkkkkkLLLLLLLLLLLLLLLLkkkkkkWWWWWwwwwwwk......',
    '....kWWWWWWWWWWWWWWWWWLLLLLLLLLLLLLLLLLLLWWWWWWWWWWwwwwwwwk.....',
    '...kWWWWWWWWWWWWWWWWWWWLLLLLLLLLLLLLLLLLlWWWWWWWWWwwwwwwwwwk....',
    '..kWWWWWWWWWWWWWWWWWWWWLLLLfFFFFfffffLLllWWWWWWWWwwwwwwwwwwwk...',
    '...kWWWWWWWWWWWWWWWWWWWLLLLLfFFfffffLLllWWWWWWWWWwwwwwwwwwwwk...',
    '....kkWWWWWWWWWWWWWWWWWWLWWWWffffffWWWWlWWWWWWWWwwwwwwwwwwkk....',
    '.....kWWWWWWWWWWWWWWWWWWWWWWWWffffWWWWWwwWWWWWwwwwwwwwwwwk......',
    '....kjjjjWWWWWWWWWWWWWWWWWWWWWWffWWWWWWwwwWWWwwwwwwwwwwjjjk.....',
    '...kjjjjjjjjjjWWWWWWWWWWWWWWWWWWWWWWWWwwwwWwwwwwwwjjjjjjjjjk....',
    '..kWWWWWjjjjjjWWWWWWWWWWWWWWWWWkkWWWWwwwwwwwwwwwwwjjjjjjwwwwk...',
    '.kWWWWWWWWWWWWWWWWWWWwWWWWWWkWWkkWWkwwwwwwwwwwwwwwwwwwwwwwwwwk..',
    '..kWWWWWWWWWWWWWWWWWwwWWWWWWWkkWWkkwwwwwwwwwwwwwwwwwwwwwwwwwk...',
    '...kkkWWWWWWWWWWWWWwwwWWWWWWWWWWWWwwwwwwwwwwwwwwwwwwwwwwwkkk....',
    '......kkWWjjjjjjWWwwwwwWWWWWWWWWwwwwwwwwwwwwwwwwjjjjjjwwk.......',
    '......kjjjjjjjjjwwwwwwwwwWWWWWwwwwwwwwwwwwwwwwwwjjjjjjjjjk......',
    '.....kjjjjjjWWwwwwwwwwwwWwwwwwwwwwwwwwwwwwwwwwwwwwwwjjjjjk......',
    '.....kwwwwwwwwwwwwwwwwwkkkwwwwwwwwwwwwkkkwwwwwwwwwwwwwwwwwk.....',
    '....kwwwwwwwwwwwwwwwwwwk.kwwwwwwwwwwwwk.kwwwwwwwwwwwwwwwwwwk....',
    '.....kkkkkkkwwwwwwwwwwk...kwwwwwwwwwwk...kwwwwwwwwwwkkkkkkk.....',
    '...........kwwwwwwwwwk.....kkwwwwwwkk.....kwwwwwwwwwk...........',
    '...........kwwwwwwwkk........kkkkkk........kkwwwwwwk............',
    '............kwwwkkk..........................kkkwwwk............',
    '............kwkk................................kkwk............',
    '.............k....................................k.............',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
  ],
};
