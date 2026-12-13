import { Lifetime, Position, Velocity } from '../components';
import type { GameWorld } from '../events';
import type { System } from '../system';

export const motionSystem = (world: GameWorld): System => ({
  name: 'motion',
  update: (dt) =>
    world.each([Position, Velocity], (_e, pos, vel) => {
      pos.x += vel.x * dt;
      pos.y += vel.y * dt;
    }),
});

export const lifetimeSystem = (world: GameWorld): System => ({
  name: 'lifetime',
  update: (dt) =>
    world.each([Lifetime], (e, life) => {
      life.remaining -= dt;
      if (life.remaining <= 0) world.destroy(e);
    }),
});
