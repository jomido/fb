import { describe, expect, it } from 'vite-plus/test';
import { createKeys, pressKey } from '../../core/keys';
import { Player, Velocity } from '../components';
import type { GameEvent } from '../events';
import { createWorld } from '../world';
import { playerSystem, steer } from './player';

describe('steer', () => {
  it('stands still with no input', () => {
    expect(steer(0, 0, 100)).toEqual({ x: 0, y: 0 });
  });
  it('normalises diagonals', () => {
    const v = steer(1, 1, 100);
    expect(Math.hypot(v.x, v.y)).toBeCloseTo(100);
  });
});

it('drives the player from keys', () => {
  const w = createWorld<GameEvent>();
  const keys = createKeys();
  const e = w.create();
  w.add(e, Player, { speed: 50 });
  w.add(e, Velocity, { x: 0, y: 0 });
  pressKey(keys, 'KeyD');
  playerSystem(w, keys).update(1 / 60);
  expect(w.get(e, Velocity)).toEqual({ x: 50, y: 0 });
});
