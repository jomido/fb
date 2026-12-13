/**
 * Austin Alamos: a lone cottonwood (alamo): a broad crown of leaf clumps on a short
 * forked trunk, a tuft of dry grass at its foot. Lit from the top left.
 */

import { ramp } from '../../gfx/palette';
import type { Logo } from './logo';

export const ALAMOS: Logo = {
  city: 'Austin',
  nickname: 'Alamos',
  legend: {
    k: ramp('ink', 0), // outline
    g: ramp('ink', 2), // bark, shade
    h: ramp('ink', 3), // bark
    i: ramp('ink', 4), // bark, lit
    p: ramp('olive', 2), // dry grass, shade
    P: ramp('olive', 3), // dry grass
    e: ramp('leaf', 0), // leaves, deep shade
    G: ramp('leaf', 1), // leaves, shade
    N: ramp('leaf', 3), // leaves, lit
    m: ramp('leaf', 4), // leaves, highlight
  },
  rows: [
    '................................................................',
    '..................................kkkkkkkk......................',
    '.....................kkkkkk..kkkkkmmmNNNNGk.....................',
    '...................kkNNNNNGkkmNNNmmmmmNNNGGk....................',
    '..................kmmmmNNNNmmmmNNGGmmmNNNGGGk...................',
    '.................kmmmmmmNNmmmmmNNGGemNNNNGGGek..................',
    '................kmmmmmmNNNmmmmNNNGGemNNNNGGGeek.................',
    '................kmmmmmmNNNmmmNNNNGGeeNNNGGGGeek.................',
    '...............kNmmmmmNNNNNNNNNNGGeeeNNNGGGeeek.................',
    '...............kNmmmmNNNNNNNNNNGGGeeeNNGGGGeeek.................',
    '...............kNNNNNNNNNGNNNGGGGeeeeNGGGGeeeek.................',
    '...............kNNNNNNNNGGGGGGGGeeeemmmNNNNGeekkkkkkk...........',
    '..........kkkkkkNNNNNNNNNGGGGGeeeemmmmmNNNNNGGkNNNNNGkk.........',
    '........kkNNNNNGGGmmmmNNNNGGeeeeemmmmmmmNNNNGGemmNNNNGGk........',
    '.......kmmmmNNNNGmmmmmmNNNNGGeeemmmmmmmNNNNNGGGemmNNNGGek.......',
    '......kmmmmmmNNNmmmmmmNNNNNGGeekmmmmmmmNNNNGGGGemNNNNGGGek......',
    '.....kmmmmmmNNNmmmmmmmNNNNGGGeemmmmmmmNNNNNGGGeeeNNNNGGGek......',
    '.....kmmmmmmNNNmmmmmmNNNNNGGGeeNmmmmmNNNNNNGGGeeeNNNGGGeeek.....',
    '....kNmmmmmNNNNmmmmmNNNNNGGGNNNNNGmNNNNNNNGGGGeeeNNNGGGeeek.....',
    '....kNmmmmNNNNNmmmmNNNNNNGmmmmNNNNGGNNNNNGGGGeeeeNNGGGeeeek.....',
    '....kNNNNNNNNNNNNNNNNNNNGmmmmmmNNNNGGNNNGGGGeeeeeNGGGGeeeek.....',
    '....kNNNNNNNNGNNNNNNNNNGmmmmmmNNNNNGGeNGGGGGeeeeeGGGGeeeeek.....',
    '....kNNNNNNNGGNNNNNNNNGmmmmmmmNNNNGGGeeGGGGeeeeeeGGGeeeeeek.....',
    '....kGGNNGGGGGNNNNNGGGGmmmmmmNNNNNGGGeeGGGeNNNNNGGGeeeeeek......',
    '.....kGGGGGGmmmmNNNNGGNmmmmmNNNNNGGGGeeeemmmmNNNNGGeeeeeek......',
    '...kkmmNNNGmmmmmmNNNGGNmmmmNNNNNNGGGeeeemmmmmmNNNGGeeemNNNkk....',
    '..kmmmmmNNmmmmmmNNNNGGNNNNNNNNNNGGGGeeemmmmmmNNNNGGGemmmNNGGk...',
    '..kmmmmNNNmmmmmmNNNNGGNNNNNNNNNGGGGeeeemmmmmmNNNNGGGemmmNNGGek..',
    '.kmmmmmNNNmmmmmNNNNGGGNNNNNNNNGGGGeeeeNmmmmmNNNNGGGeeemNNNGGek..',
    '.kmmmmNNNNmmmmNNNNNGGGGNNNNNGGGGGeeeeeNmmmmNNNNNGGGeeeNNNNGGeek.',
    '.kNNNNNNNNNNNNNNNNGGGeemmNNNGGGGeeemmNNNGNNNNNNGGGeeeeNNNGGeeek.',
    '.kNNNNNNGNNNNNNNNGGGGmmmmmNNNGeeemmmmmNNNGGNNNGGGGeeeeNNGGGeeek.',
    '.kNNNNGGGNNNNNNNGGGGemmmmNNNGGGeemmmmNNNGGGNNGGGGeeeeeGGGGeeeek.',
    '.kGGGGGGGGGNNGGGGGGemmmmmNNNGGeemmmmmNNNGGeeGGGGeeeeeeGGGeeeek..',
    '..kGGGGeeeGGGGGGGGeemmmmNNNNGGeemmmmNNNNGGeeGGGeeeeeeGGeeeeeek..',
    '..keeeeeeeeGGGGGeeeeNNNNNNNGGGeeNNNNNNNGGGeeGeeeeeeeeeeeeeeek...',
    '...kkeeeeeeeeeeeeeeeNNNNNNGGGeeeNNNNNNGGGeeeeeeeeeeekkeeeekk....',
    '.....kkkkkkkeeeeeeeeNNNNGGGGeeeeNNNNGGGGeeeeeeeeeeek..kkkk......',
    '............kkeeeeeeGGGGGGGeeeeeGGGGGGGeeeeeeeeeekk.............',
    '..............kkkkkkkGGGGeeeeeeggGGGGeeeeeekkkkkk...............',
    '....................keeeeeeeeeeggeeeeeeeeeek....................',
    '.....................kkeeeeeehhhgggeeeeeekk.....................',
    '.......................kkkkkkhhhggkkkkkkk.......................',
    '............................khhhggk.............................',
    '............................khhhggk.............................',
    '............................khhhggk.............................',
    '............................khhhggk.............................',
    '............................khhhggk.............................',
    '............................khhhggk.............................',
    '............................khhhggk.............................',
    '............................khhhggk.............................',
    '.......................k....khhhggk...kk........................',
    '......................kPk..kihhhggk..kppk.......................',
    '...................k..kPPk.kihhhggkk.kppk.......................',
    '..................kpk.kPPk.kihhhggPPkkppk.kk....................',
    '..................kppkkPPkkpihhhggPPkppk.kPPk...................',
    '..................kppkkPPkkpihhhggPPkppk.kPPk...................',
    '...................kppkPPkkpphhhggPkkppkkPPk....................',
    '...................kppkkPkkppkkkkkPkkppkPPPk....................',
    '...................kppkkPPipphhhgPPgppkkPPk.....................',
    '....................kppkPPipphhhgPPgppkPPk......................',
    '....................kppkPPkppkkkkPPkppkPPk......................',
    '.....................kk.kk.kk....kk.kk.kk.......................',
    '................................................................',
  ],
};
