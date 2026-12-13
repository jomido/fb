/**
 * Washington Wyatts: a lawman's six-point star with ball tips: bevelled gold facets, an
 * engraved ring round a raised boss. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const WYATTS: Logo = {
  city: 'Washington',
  nickname: 'Wyatts',
  legend: {
    k: ramp('ink', 0), // outline
    j: ramp('ink', 1), // engraved ring
    W: ramp('ash', 4), // glint
    l: ramp('flame', 2), // gold, shade
    L: ramp('flame', 3), // gold
    y: ramp('flame', 4), // gold, lit
    d: ramp('clay', 1), // gold, deep shade
  },
  rows: [
    '................................................................',
    '...............................kk...............................',
    '.............................kkLLkk.............................',
    '............................kyyyLLlk............................',
    '............................kyyyLLlk............................',
    '...........................kLyyLLlldk...........................',
    '...........................kLLLLllddk...........................',
    '............................kLlllddk............................',
    '............................kLlddddk............................',
    '.............................kkddkk.............................',
    '..............................kylk..............................',
    '.............................kyyllk.............................',
    '.............................kyyllk.............................',
    '............................kyyylllk............................',
    '.........k..................kyyylllk..................k.........',
    '.......kkLkk................kyyylllk................kkLkk.......',
    '......kyyyLlk..............kyyyyllllk..............kyyyLlk......',
    '.....kyyyLLldk.............kyyyyllllk.............kyyyLLldk.....',
    '.....kyyLLLldk............kyyyyylllllk............kyyLLLldk.....',
    '.....kLLLLlddkkkk.........kyyyyylllllk.........kkkkLLLLlddk.....',
    '.....klLlldddLLLLkkkkkkkkkyyyyyyllllllkkkkkkkkkyyyylLlllddk.....',
    '......klldddllLLLLLLLLLLLkyyyyyyllllllkyyyyyyyyyyyddlldddk......',
    '.......kkdkkklllLLLLLLLLLLLyyyyylllllyyyyyyyyyyydddkkkdkk.......',
    '.........k...klllLLLLLLLLLLyjjjjjjjjlyyyyyyyyyydddk...k.........',
    '.............klllllLLLLLLLjjjyyyLLLjjjyyyyyyydddddk.............',
    '..............kllllllLLLLjjyyyyyyLLLljjyyyyddddddk..............',
    '...............kllllllLLjjyyyyyyyLLLlljjyyddddddk...............',
    '................kllllllljyyyyyyyyLLLlldjdddddddk................',
    '................klllllljjyyyWWyyLLLLllljjddddddk................',
    '.................kllllljyyyyWyyLLLLLllldjdddddk.................',
    '..................klllljyyyyyyLLLLLlllddjddddk..................',
    '...................kllljLyyyyLLLLLLlllddjdddk...................',
    '...................kyyyjLLLLLLLLLLllllddjLLLk...................',
    '..................kyyyyjLLLLLLLLLlllldddjLLLLk..................',
    '.................kyyyyyjLLLLLLLlllllddddjLLLLLk.................',
    '................kyyyyyyjjLLLLllllllddddjjLLLLLLk................',
    '................kyyyyyyyjllllllllldddddjLLLLLLLk................',
    '...............kyyyyyyddjjllllllddddddjjllLLLLLLk...............',
    '..............kyyyyyyddddjjddddddddddjjllllLLLLLLk..............',
    '.............kyyyyydddddddjjjddddddjjjlllllllLLLLLk.............',
    '.........k...kyyyddddddddddyjjjjjjjjlllllllllllLLLk...k.........',
    '.......kkLkkkyyydddddddddddyyyyyllllllllllllllllLLLkkkLkk.......',
    '......kyyyLlyydddddddddddkyyyyyyllllllklllllllllllLLyyyLlk......',
    '.....kyyyLLldddddkkkkkkkkkyyyyyyllllllkkkkkkkkkllllyyyLLldk.....',
    '.....kyyLLLldkkkk.........kyyyyylllllk.........kkkkyyLLLldk.....',
    '.....kLLLLlddk............kyyyyylllllk............kLLLLlddk.....',
    '.....klLlldddk.............kyyyyllllk.............klLlllddk.....',
    '......klldddk..............kyyyyllllk..............klldddk......',
    '.......kkdkk................kyyylllk................kkdkk.......',
    '.........k..................kyyylllk..................k.........',
    '............................kyyylllk............................',
    '.............................kyyllk.............................',
    '.............................kyyllk.............................',
    '..............................kylk..............................',
    '.............................kkLLkk.............................',
    '............................kyyyLLlk............................',
    '............................kyyyLLlk............................',
    '...........................kLyyLLlldk...........................',
    '...........................kLLLLllddk...........................',
    '............................kLlllddk............................',
    '............................kdlddddk............................',
    '.............................kkddkk.............................',
    '...............................kk...............................',
    '................................................................',
  ],
};
