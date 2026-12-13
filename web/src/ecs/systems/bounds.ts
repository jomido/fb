import { Bouncer, Box, Confined, Position, Velocity } from '../components';
import type { GameWorld } from '../events';
import type { System } from '../system';

export type Reflected = { pos: number; vel: number; hit: boolean };

/** One axis of a box of `size` moving in [0, limit]: mirrored back inside
 * on contact, velocity pointed away from the wall it touched. Pure. */
export const reflect = (pos: number, vel: number, size: number, limit: number): Reflected => {
  const max = limit - size;
  if (pos < 0) return { pos: Math.min(max, -pos), vel: Math.abs(vel), hit: true };
  if (pos > max) return { pos: Math.max(0, 2 * max - pos), vel: -Math.abs(vel), hit: true };
  return { pos, vel, hit: false };
};

/** One axis clamped into [0, limit - size]. Pure. */
export const clamp = (pos: number, size: number, limit: number): number =>
  Math.min(Math.max(0, pos), Math.max(0, limit - size));

export const bounceSystem = (world: GameWorld, width: number, height: number): System => ({
  name: 'bounce',
  update: () =>
    world.each([Bouncer, Position, Velocity, Box], (e, _b, pos, vel, box) => {
      const x = reflect(pos.x, vel.x, box.w, width);
      const y = reflect(pos.y, vel.y, box.h, height);
      pos.x = x.pos;
      vel.x = x.vel;
      pos.y = y.pos;
      vel.y = y.vel;
      if (x.hit) world.emit({ type: 'bounce', entity: e, axis: 'x' });
      if (y.hit) world.emit({ type: 'bounce', entity: e, axis: 'y' });
    }),
});

export const confineSystem = (world: GameWorld, width: number, height: number): System => ({
  name: 'confine',
  update: () =>
    world.each([Confined, Position, Box], (_e, _c, pos, box) => {
      pos.x = clamp(pos.x, box.w, width);
      pos.y = clamp(pos.y, box.h, height);
    }),
});
