import type { Container } from 'pixi.js';
import { Position, View } from '../components';
import type { GameWorld } from '../events';
import type { Entity } from '../world';
import type { System } from '../system';

/**
 * Pixel-snapped, interpolated rendering. The sim runs at a fixed 60Hz but
 * frames arrive at the display's rate; drawing raw step positions judders.
 * So `update` (last in each step) records each entity's previous and current
 * position, and `render(alpha)` (once per frame) draws between them, rounded
 * to whole art pixels to keep the grid.
 */

/** Moves longer than this in one step are teleports: snapped, not tweened. */
const TELEPORT = 32;

export type Trail = { ox: number; oy: number; x: number; y: number };

/** The tweened, pixel-snapped point between a trail's two positions. Pure. */
export const between = (t: Trail, alpha: number): { x: number; y: number } => ({
  x: Math.round(t.ox + (t.x - t.ox) * alpha),
  y: Math.round(t.oy + (t.y - t.oy) * alpha),
});

export type RenderSystem = System & { render: (alpha: number) => void };

export const renderSystem = (world: GameWorld, layer: Container): RenderSystem => {
  const trails = new Map<Entity, Trail>();
  const seen = new Set<Entity>();

  return {
    name: 'render',
    update: () => {
      seen.clear();
      world.each([Position, View], (e, pos, { view }) => {
        if (!view.parent) layer.addChild(view);
        const t = trails.get(e);
        if (!t || Math.abs(pos.x - t.x) > TELEPORT || Math.abs(pos.y - t.y) > TELEPORT) {
          trails.set(e, { ox: pos.x, oy: pos.y, x: pos.x, y: pos.y });
        } else {
          t.ox = t.x;
          t.oy = t.y;
          t.x = pos.x;
          t.y = pos.y;
        }
        seen.add(e);
      });
      for (const e of trails.keys()) if (!seen.has(e)) trails.delete(e);
    },
    render: (alpha) => {
      for (const [e, t] of trails) {
        const ref = world.get(e, View);
        if (!ref) continue;
        const p = between(t, alpha);
        ref.view.position.set(p.x, p.y);
      }
    },
  };
};

/** Destroy a view whenever its View component leaves (destroy included). */
export const attachViewCleanup = (world: GameWorld): (() => void) =>
  world.onRemoved(View, (_e, { view }) => view.destroy({ children: true }));
