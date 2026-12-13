import { describe, expect, it } from 'vite-plus/test';
import { Bouncer, Box, Confined, Position, Velocity } from '../components';
import type { GameEvent } from '../events';
import { createWorld } from '../world';
import { bounceSystem, clamp, confineSystem, reflect } from './bounds';

describe('reflect', () => {
  it('leaves an inside box alone', () => {
    expect(reflect(5, 3, 2, 10)).toEqual({ pos: 5, vel: 3, hit: false });
  });
  it('mirrors off the near wall', () => {
    expect(reflect(-2, -3, 2, 10)).toEqual({ pos: 2, vel: 3, hit: true });
  });
  it('mirrors off the far wall', () => {
    expect(reflect(9, 3, 2, 10)).toEqual({ pos: 7, vel: -3, hit: true });
  });
  it('never escapes on a huge overshoot', () => {
    const r = reflect(100, 3, 2, 10);
    expect(r.pos).toBeGreaterThanOrEqual(0);
    expect(r.pos).toBeLessThanOrEqual(8);
  });
});

describe('clamp', () => {
  it('holds a box inside', () => {
    expect(clamp(-1, 2, 10)).toBe(0);
    expect(clamp(9, 2, 10)).toBe(8);
    expect(clamp(4, 2, 10)).toBe(4);
  });
});

describe('bounceSystem', () => {
  it('reflects and emits', () => {
    const w = createWorld<GameEvent>();
    const e = w.create();
    w.add(e, Position, { x: 99, y: 5 });
    w.add(e, Velocity, { x: 10, y: 0 });
    w.add(e, Box, { w: 2, h: 2 });
    w.add(e, Bouncer, {});
    bounceSystem(w, 100, 50).update(1 / 60);
    w.endStep();
    expect(w.get(e, Velocity)?.x).toBe(-10);
    expect(w.events()).toEqual([{ type: 'bounce', entity: e, axis: 'x' }]);
  });
});

describe('confineSystem', () => {
  it('clamps confined entities only', () => {
    const w = createWorld<GameEvent>();
    const held = w.create();
    w.add(held, Position, { x: -5, y: 60 });
    w.add(held, Box, { w: 4, h: 4 });
    w.add(held, Confined, {});
    const free = w.create();
    w.add(free, Position, { x: -5, y: 60 });
    w.add(free, Box, { w: 4, h: 4 });
    confineSystem(w, 100, 50).update(0);
    expect(w.get(held, Position)).toEqual({ x: 0, y: 46 });
    expect(w.get(free, Position)).toEqual({ x: -5, y: 60 });
  });
});
