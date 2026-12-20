import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import { libraryFile, libraryRoot, notableBody } from './library';
import { EMPTY, isMarked, noteOf, notableOf, toggle, withNote } from './notable';

describe('the library the dev server serves', () => {
  it('names only the index, the scores and game records', () => {
    expect(libraryFile('index.json')).toBe('index.json');
    expect(libraryFile('scores.json')).toBe('scores.json');
    expect(libraryFile('notable.json')).toBe('notable.json');
    expect(libraryFile('games/9926a5cfeddc.json')).toBe('games/9926a5cfeddc.json');
    for (const bad of ['library.db', 'games/../library.db', '../x.json', 'games/A.json', ''])
      expect(libraryFile(bad)).toBeNull();
  });

  it('lives where fb library writes it', () => {
    expect(libraryRoot({ FB_LIBRARY: '/x/lib' })).toBe('/x/lib');
    expect(libraryRoot({})).toMatch(new RegExp(`${join('.local', 'share', 'fb', 'library')}$`));
  });
});

describe('the notable games', () => {
  const entry = {
    game: 'abc123',
    label: 'FAU 23 - LAM 29, 2023 week 4, OT',
    note: '',
    marked: '2026-12-20',
  };

  it('marks, notes and unmarks a game', () => {
    const one = toggle(EMPTY, entry);
    expect(isMarked(one, 'abc123')).toBe(true);
    const noted = withNote(one, 'abc123', 'comeback from 0-23');
    expect(noteOf(noted, 'abc123')).toBe('comeback from 0-23');
    expect(withNote(noted, 'fff', 'x')).toEqual(noted);
    expect(toggle(noted, entry)).toEqual(EMPTY);
  });

  it('takes only a whole list, each game once, nothing extra kept', () => {
    expect(notableOf({ games: [{ ...entry, extra: 1 }] })).toEqual({ games: [entry] });
    expect(notableOf({ games: [entry, entry] })).toBeNull();
    expect(notableOf({ games: [{ ...entry, game: '../x' }] })).toBeNull();
    expect(notableOf({ games: [{ ...entry, note: 3 }] })).toBeNull();
    expect(notableOf([])).toBeNull();
    expect(notableBody('{')).toBe('not JSON');
    expect(notableBody('{"games": 1}')).toBe('not a notable list');
    expect(notableBody(JSON.stringify({ games: [entry] }))).toEqual({ games: [entry] });
    expect(notableBody(' '.repeat(300 * 1024))).toBe('too big');
  });
});
