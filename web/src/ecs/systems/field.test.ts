import { describe, expect, it } from 'vite-plus/test';
import { kitFor } from '../../players/kit';
import { TEAM_COLOURS } from '../../teams/colours';
import { coloursOf, nextZoom, unitKits } from './field';

describe('the field', () => {
  it('zooms a level at a time and stops at the ends', () => {
    expect([nextZoom(16, 1), nextZoom(16, -1), nextZoom(8, -1), nextZoom(5, -1)]).toEqual([
      16, 8, 5, 5,
    ]);
  });

  it('dresses the home team at home and the visitors away, whoever has the ball', () => {
    const [home, away] = [TEAM_COLOURS.MON!, TEAM_COLOURS.CAP!];
    const homeBall = unitKits(home, away, 'home');
    const awayBall = unitKits(home, away, 'away');
    expect(homeBall('offense', 2)).toEqual(kitFor(home, 'home', 2));
    expect(homeBall('defense', 2)).toEqual(kitFor(away, 'away', 2));
    expect(awayBall('offense', 0)).toEqual(kitFor(away, 'away', 0));
    expect(awayBall('defense', 0)).toEqual(kitFor(home, 'home', 0));
  });

  it('finds a team`s colours by its abbreviation, else a stand-in', () => {
    const team = { city: 'C', nickname: 'N', abbr: 'MON' };
    expect(coloursOf(team, 'CAP')).toBe(TEAM_COLOURS.MON);
    expect(coloursOf({ ...team, abbr: 'ZZZ' }, 'CAP')).toBe(TEAM_COLOURS.CAP);
    expect(coloursOf(null, 'CAP')).toBe(TEAM_COLOURS.CAP);
  });
});
