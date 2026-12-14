import { describe, expect, it } from 'vite-plus/test';
import {
  type Game,
  createPicker,
  gameTitle,
  moveCursor,
  paceLine,
  startSearch,
  stepSpeed,
  toggleTrim,
  windowStart,
} from './picker';

const game = (ref: string, over: Partial<Game> = {}): Game => ({
  ref,
  season: 2025,
  week: 5,
  stage: 'regular',
  home: { city: 'Burrford', nickname: 'Drovers', abbr: 'BRR' },
  away: { city: 'Marshport', nickname: 'Smiths', abbr: 'MSH' },
  stadium: null,
  ...over,
});

describe('picker', () => {
  it('moves the cursor round the list', () => {
    const p = createPicker([game('a'), game('b'), game('c')]);
    expect(moveCursor(p, 1).index).toBe(1);
    expect(moveCursor(p, -1).index).toBe(2);
    expect(moveCursor(createPicker([]), 1).index).toBe(0);
  });

  it('builds the start URL with pace, down time short unless T', () => {
    let p = createPicker([game('a'), game('b c')]);
    expect(startSearch(p)).toBe('?game=a');
    p = toggleTrim(stepSpeed(stepSpeed(moveCursor(p, 1), 1), 1));
    expect(startSearch(p)).toBe('?game=b%20c&speed=4&trim=0');
    expect(paceLine(p)).toContain('down time in full');
    expect(stepSpeed(p, -10).speed).toBe(0);
    expect(stepSpeed(p, 99).speed).toBe(6);
    expect(paceLine(p)).toContain('x4');
    expect(startSearch(createPicker([]))).toBeNull();
  });

  it('titles games without scores', () => {
    expect(gameTitle(game('a'))).toBe('2025 wk5  Marshport Smiths @ Burrford Drovers');
    expect(gameTitle(game('a', { stage: 'playoff' }))).toMatch(/^2025 playoffs /);
  });

  it('keeps the cursor in view', () => {
    expect(windowStart(0, 50, 10)).toBe(0);
    expect(windowStart(20, 50, 10)).toBe(15);
    expect(windowStart(49, 50, 10)).toBe(40);
    expect(windowStart(2, 3, 10)).toBe(0);
  });
});
