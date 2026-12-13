/** Entity recipes: data in, components out. Views are made here, drawn by renderSystem. */

import { Graphics } from 'pixi.js';
import type { Rng } from '../core/rng';
import { ramp } from '../gfx/palette';
import { Bouncer, Box, Confined, Player, Position, Velocity, View } from '../ecs/components';
import type { GameWorld } from '../ecs/events';
import type { Entity } from '../ecs/world';

const block = (w: number, h: number, color: number): Graphics =>
  new Graphics().rect(0, 0, w, h).fill(color);

export const spawnPlayer = (world: GameWorld, x: number, y: number): Entity => {
  const e = world.create();
  world.add(e, Position, { x, y });
  world.add(e, Velocity, { x: 0, y: 0 });
  world.add(e, Box, { w: 8, h: 8 });
  world.add(e, Player, { speed: 120 });
  world.add(e, Confined, {});
  world.add(e, View, { view: block(8, 8, ramp('ash', 3)) });
  return e;
};

const BOUNCER_COLORS = [ramp('sky', 2), ramp('sky', 4), ramp('clay', 2), ramp('sage', 3)] as const;

export const spawnBouncer = (world: GameWorld, rng: Rng, width: number, height: number): Entity => {
  const size = rng.int(2, 5);
  const angle = rng.range(0, Math.PI * 2);
  const speed = rng.range(30, 90);
  const e = world.create();
  world.add(e, Position, { x: rng.range(0, width - size), y: rng.range(0, height - size) });
  world.add(e, Velocity, { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed });
  world.add(e, Box, { w: size, h: size });
  world.add(e, Bouncer, {});
  world.add(e, View, { view: block(size, size, rng.pick(BOUNCER_COLORS)) });
  return e;
};
