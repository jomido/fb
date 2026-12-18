import { describe, expect, it } from 'vite-plus/test';
import { createRng } from '../core/rng';
import { FIXTURE } from './fixture';
import { buildOf, groupOf, menOf } from './men';

describe('the men', () => {
  it('are grouped by position, or by unit when there is none', () => {
    expect(groupOf({ pos: 'FS', unit: 'defense' })).toBe('DB');
    expect(groupOf({ pos: 'C', unit: 'offense' })).toBe('OL');
    expect(groupOf({ pos: null, unit: 'offense' })).toBe('WR');
    expect(groupOf({ pos: null, unit: 'defense' })).toBe('LB');
  });

  it('are built by their weight when the record has it', () => {
    expect(buildOf({ pos: 'WR', weight: 300 }, 'WR')).toBe('heavy');
    expect(buildOf({ pos: 'T', weight: 200 }, 'OL')).toBe('light');
    expect(buildOf({ pos: 'T', weight: null }, 'OL')).toBe('heavy');
  });

  it('keep their skin from down to down, whatever the seed', () => {
    const down = FIXTURE.find((f) => f.down.players.some((m) => m.person))!.down;
    const [a, b] = [menOf(down, createRng(1)), menOf(down, createRng(99))];
    a.forEach((m, i) => {
      if (!m.id.startsWith('u')) expect(m.skin).toBe(b[i]!.skin);
    });
  });
});
