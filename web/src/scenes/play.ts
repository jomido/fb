/**
 * The scaffold's demo scene: a player block (arrows / WASD) among bouncing
 * pixels, and a connection dot fed by the server's socket. It exists to
 * show the shape: build a world, spawn, compose systems in order, and run
 * them per fixed step. Replace freely.
 */

import { Container } from 'pixi.js';
import type { Keys } from '../core/keys';
import { createRng } from '../core/rng';
import type { GameWorld } from '../ecs/events';
import { type System, runSystems } from '../ecs/system';
import { bounceSystem, confineSystem } from '../ecs/systems/bounds';
import { hudSystem } from '../ecs/systems/hud';
import { lifetimeSystem, motionSystem } from '../ecs/systems/motion';
import { liveSystem } from '../ecs/systems/live';
import { netSystem } from '../ecs/systems/net';
import { playerSystem } from '../ecs/systems/player';
import { attachViewCleanup, renderSystem } from '../ecs/systems/render';
import { createWorld } from '../ecs/world';
import type { Inbox } from '../net/inbox';
import type { NetEvent } from '../net/messages';
import { spawnBouncer, spawnPlayer } from './prefabs';
import type { Scene } from './scene';

export type PlayDeps = {
  width: number;
  height: number;
  keys: Keys;
  inbox: Inbox<NetEvent>;
  seed?: number;
};

export const createPlayScene = ({ width, height, keys, inbox, seed = 1 }: PlayDeps): Scene => {
  const container = new Container();
  const entities = new Container();
  const hud = new Container();
  container.addChild(entities, hud);

  const world: GameWorld = createWorld();
  const detachCleanup = attachViewCleanup(world);
  const rng = createRng(seed);

  spawnPlayer(world, width / 2 - 4, height / 2 - 4);
  for (let i = 0; i < 48; i++) spawnBouncer(world, rng, width, height);

  const render = renderSystem(world, entities);
  // ORDER IS THE DESIGN: inputs in, intent, motion, constraints, outputs.
  const systems: readonly System[] = [
    netSystem(world, inbox),
    playerSystem(world, keys),
    motionSystem(world),
    bounceSystem(world, width, height),
    confineSystem(world, width, height),
    lifetimeSystem(world),
    hudSystem(world, hud, width),
    liveSystem(world, hud, width, height),
    render,
  ];

  return {
    container,
    step: (dt) => {
      runSystems(systems, dt);
      world.endStep();
    },
    render: (alpha) => render.render(alpha),
    destroy: () => {
      for (const e of world.query()) world.destroy(e);
      detachCleanup();
      container.destroy({ children: true });
    },
  };
};
