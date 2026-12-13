import { expect, it } from 'vite-plus/test';
import { Lifetime, Position, Velocity } from '../components';
import type { GameEvent } from '../events';
import { createWorld } from '../world';
import { lifetimeSystem, motionSystem } from './motion';

it('integrates velocity', () => {
  const w = createWorld<GameEvent>();
  const e = w.create();
  w.add(e, Position, { x: 0, y: 0 });
  w.add(e, Velocity, { x: 60, y: -30 });
  const s = motionSystem(w);
  for (let i = 0; i < 60; i++) s.update(1 / 60);
  expect(w.get(e, Position)?.x).toBeCloseTo(60);
  expect(w.get(e, Position)?.y).toBeCloseTo(-30);
});

it('expires lifetimes', () => {
  const w = createWorld<GameEvent>();
  const e = w.create();
  w.add(e, Lifetime, { remaining: 0.05 });
  const s = lifetimeSystem(w);
  s.update(1 / 60);
  s.update(1 / 60);
  expect(w.isAlive(e)).toBe(true);
  s.update(1 / 60);
  s.update(1 / 60);
  expect(w.isAlive(e)).toBe(false);
});
