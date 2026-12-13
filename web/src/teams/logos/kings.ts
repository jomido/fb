/**
 * Kansas Kings: a crown, facing out: five gold points with balls, a purple velvet
 * cap, jewels on the band, an ermine trim. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const KINGS: Logo = {
  city: 'Kansas',
  nickname: 'Kings',
  legend: {
    k: ramp('ink', 0), // outline, ermine spots
    w: ramp('ash', 3), // ermine, shade
    W: ramp('ash', 4), // ermine, sparkle
    F: ramp('flame', 1), // gold, deep shade
    l: ramp('flame', 2), // gold, shade
    L: ramp('flame', 3), // gold
    y: ramp('flame', 4), // gold, lit
    A: ramp('plum', 0), // velvet, shade
    K: ramp('plum', 1), // velvet
    M: ramp('plum', 2), // velvet, lit; jewel shade
    V: ramp('plum', 3), // jewel
    '9': ramp('plum', 4), // jewel, lit
  },
  rows: [
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '...............................kk...............................',
    '..............................kyLk..............................',
    '.............................kyyyLk.............................',
    '............................kyyyLLlk............................',
    '..................kk........kyyLLLlk........kk..................',
    '.................kyLk.......kLLLLllk.......kyLk.................',
    '................kyyyLk.......kLlllk.......kyyyLk................',
    '...............kyyyLLlk.......kllk.......kyyyLLlk...............',
    '...............kyyLLLlk.......kyLk.......kyyLLLlk...............',
    '......kk.......kLLLLllk.......kyLk.......kLLLLllk.......kk......',
    '.....kyLk.......kLlllk........kyLk........kLlllk.......kyLk.....',
    '....kyyyLk.......kllk.........kyLk.........kllk.......kyyyLk....',
    '...kyyyLLlk.......kLk.........kyLk.........kLk.......kyyyLLlk...',
    '...kyyLLLlk.......kLk........kyyLLk........kLk.......kyyLLLlk...',
    '...kLLLLllk......kyLLk.......kyyLLk.......kLLlk......kLLLLllk...',
    '....kLlllk.......kyyLk.......kyyLLk.......kLllk.......kLlllk....',
    '.....kllk........kyyLk.....kkkyyLLkkk.....kLllk........kllk.....',
    '......kLk........kyyLLk.kkkMMyyyLLLKKkkk.kLLllk........klk......',
    '......kyLk.......kyyLLkkMMMMMyyyLLLKKKKKkkLLllk.......kLlk......',
    '......kyLk.......kyyLLMMMMMMMyyyLLLKKKKKKKLLllk.......kLlk......',
    '.....kyyLLk......kyyLLLMMMMMMyyyLLLKKKKKKLLLllk......kLLllk.....',
    '.....kyyLLk.....kyyyLLLMMMMMMyyyLLLKKKKKKLLLlllk.....kLLllk.....',
    '.....kyyLLLk....kyyyLLLMMMMMyyyyLLLLKKKKKLLLlllk....kLLlllk.....',
    '.....kyyyLLk...kMyyyLLLLMMMMyyyyLLLLKKKKLLLLlllAk...kLLlllk.....',
    '.....kyyyLLLk.kMMyyyLLLLMMMMyyyyLLLLKKKKLLLLlllAAk.kLLLlllk.....',
    '.....kyyyLLLkkMMMyyyyLLLMMMMyyyyLLLLKKKKLLLllllAAAkkLLLlllk.....',
    '.....kyyyLLLLkMMMyyyyLLLLMMyyyyyLLLLLKKLLLLllllAAAkLLLLlllk.....',
    '.....kyyyLLLLMMMMyyyyLLLLMMyyyyyLLLLLKKLLLLllllAAAALLLllllk.....',
    '.....kyyyyLLLLMMyyyyyLLLLMMyyyyyLLLLLKKLLLLlllllAALLLLllllk.....',
    '.....kyyyyLLLLMMyyyyyLLLLLMyyyyyLLLLLKLLLLLlllllAALLLLllllk.....',
    '....kyyyyyLLLLLMyyyyyLLLLLyyyyyyLLLLLKLLLLLlllllALLLLLlllllk....',
    '....kyyyyyLLLLLMyyyyyLLLLLyyyyyyLLLLLLLLLLLlllllALLLLLlllllk....',
    '....kyyyyyLLLLLLyyyyyLLLLLyyyyyyLLLLLLLLLLLlllllLLLLLllllllk....',
    '....kyyyyyyLLLLLyyyyyLLLLLyyyyyyLLLLLLLLLLLlllllLLLLLllllllk....',
    '....kyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyLLLLLLLLLLLLLLLlllk....',
    '.....kkkyyyyyyyyyyLLLLLLLLLLLFFFFFFLLLLLLlllllllllllllllkkk.....',
    '.......kyyyyyyyyyFFFFLLLLLLLFF9VVVFFLLLLLllFFFFlllllllllk.......',
    '.......kyyyyyyyyF99VVFLLLLLF9W9VVVVMFLLLLlF99VVFllllllllk.......',
    '.......kyyyyyyyFVWVVVMFLLLLF99VVVVVMFLLLLFVWVVVMFlllllllk.......',
    '.......kyyyyyyyFVVVVVMFLLLFVVVVVVVVMMFLLLFVVVVVMFlllllllk.......',
    '.......kyyyyyyyFVVVVMMFLLLLFVVVVVVMMFLLLLFVVVVMMFlllllllk.......',
    '.......kyyyyyyyyFVMMMFLLLLLFVVVVMMMMFLLLLlFVMMMFllllllllk.......',
    '.......kyyyyyyyyyFFFFLLLLLLLFFMMMMFFLLLLLllFFFFlllllllllk.......',
    '.......kyyyyyyyyyyLLLLLLLLLLLFFFFFFLLLLLLlllllllllllllllk.......',
    '......kkFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFk.......',
    '.....kWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWwwwwwwwwwk......',
    '....kWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWwwwwwwwwwwwwk.....',
    '....kWWWWWWWWkWWWWWWWWkWWWWWWWWWkWWWWWWWWkWwwwwwwwkwwwwwwwk.....',
    '...kWWWWWWWWkkkWWWWWWkkkWWWWWWWkkkWWWWWwkkkwwwwwwkkkwwwwwwwk....',
    '....kWWWWWWWWkWWWWWWWWkWWWWWWWWWkWwwwwwwwkwwwwwwwwkwwwwwwwk.....',
    '....kwwWWWWWWWWWWWWWWWWWWWWWwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwk.....',
    '.....kwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwk......',
    '......kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk.......',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
    '................................................................',
  ],
};
