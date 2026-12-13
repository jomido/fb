import { type Keys, axis } from '../../core/keys';
import { Player, Velocity } from '../components';
import type { GameWorld } from '../events';
import type { System } from '../system';

const LEFT = ['ArrowLeft', 'KeyA'];
const RIGHT = ['ArrowRight', 'KeyD'];
const UP = ['ArrowUp', 'KeyW'];
const DOWN = ['ArrowDown', 'KeyS'];

/** Velocity from a direction pair: diagonals no faster than straights. Pure. */
export const steer = (dx: number, dy: number, speed: number): { x: number; y: number } => {
  if (dx === 0 && dy === 0) return { x: 0, y: 0 };
  const n = speed / Math.hypot(dx, dy);
  return { x: dx * n, y: dy * n };
};

export const playerSystem = (world: GameWorld, keys: Keys): System => ({
  name: 'player',
  update: () =>
    world.each([Player, Velocity], (_e, player, vel) => {
      const v = steer(axis(keys, LEFT, RIGHT), axis(keys, UP, DOWN), player.speed);
      vel.x = v.x;
      vel.y = v.y;
    }),
});
