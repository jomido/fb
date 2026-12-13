import { Container } from 'pixi.js';
import { describe, expect, it } from 'vite-plus/test';
import { Position, View } from '../components';
import type { GameEvent } from '../events';
import { createWorld } from '../world';
import { attachViewCleanup, between, renderSystem } from './render';

describe('between', () => {
  it('tweens and snaps to whole pixels', () => {
    expect(between({ ox: 0, oy: 0, x: 10, y: 3 }, 0.5)).toEqual({ x: 5, y: 2 });
    expect(between({ ox: 0, oy: 0, x: 10, y: 3 }, 0)).toEqual({ x: 0, y: 0 });
  });
});

describe('renderSystem', () => {
  it('adopts views and interpolates between steps', () => {
    const w = createWorld<GameEvent>();
    const layer = new Container();
    const view = new Container();
    const e = w.create();
    w.add(e, Position, { x: 0, y: 0 });
    w.add(e, View, { view });
    const r = renderSystem(w, layer);
    r.update(0);
    expect(view.parent).toBe(layer);
    w.need(e, Position).x = 10;
    r.update(0);
    r.render(0.5);
    expect(view.x).toBe(5);
  });

  it('snaps teleports', () => {
    const w = createWorld<GameEvent>();
    const view = new Container();
    const e = w.create();
    w.add(e, Position, { x: 0, y: 0 });
    w.add(e, View, { view });
    const r = renderSystem(w, new Container());
    r.update(0);
    w.need(e, Position).x = 500;
    r.update(0);
    r.render(0.5);
    expect(view.x).toBe(500);
  });

  it('destroys views with their entity', () => {
    const w = createWorld<GameEvent>();
    attachViewCleanup(w);
    const view = new Container();
    const e = w.create();
    w.add(e, View, { view });
    w.destroy(e);
    expect(view.destroyed).toBe(true);
  });
});
