import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import { libraryFile, libraryRoot } from './library';

describe('the library the dev server serves', () => {
  it('names only the index, the scores and game records', () => {
    expect(libraryFile('index.json')).toBe('index.json');
    expect(libraryFile('scores.json')).toBe('scores.json');
    expect(libraryFile('games/9926a5cfeddc.json')).toBe('games/9926a5cfeddc.json');
    for (const bad of ['library.db', 'games/../library.db', '../x.json', 'games/A.json', ''])
      expect(libraryFile(bad)).toBeNull();
  });

  it('lives where fb library writes it', () => {
    expect(libraryRoot({ FB_LIBRARY: '/x/lib' })).toBe('/x/lib');
    expect(libraryRoot({})).toMatch(new RegExp(`${join('.local', 'share', 'fb', 'library')}$`));
  });
});
