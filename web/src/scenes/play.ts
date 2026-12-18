/**
 * The play scene: a live game's field, under its scoreboard and feed, and
 * the connection dot.
 * Without a live game it shows the scaffold's demo (a player block on arrows
 * / WASD among bouncing pixels), which exists to show the shape: build a
 * world, spawn, compose systems in order, and run them per fixed step.
 */

import { Container } from 'pixi.js';
import { type Keys, clearKeys } from '../core/keys';
import { createRng } from '../core/rng';
import { createDrawings } from '../live/drawing';
import { choreograph } from '../plays/choreograph';
import type { GameWorld } from '../ecs/events';
import { type System, runSystems } from '../ecs/system';
import { bounceSystem, confineSystem } from '../ecs/systems/bounds';
import { fieldSystem } from '../ecs/systems/field';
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
import { DEMO_HELP, LIVE_HELP } from '../ui/help';
import { createHelpOverlay } from '../ui/overlay';
import type { Scene } from './scene';

export type PlayDeps = {
  width: number;
  height: number;
  keys: Keys;
  inbox: Inbox<NetEvent>;
  /** A live game is playing: leave out the demo player and bouncers, which would cross the feed. */
  live?: boolean;
  seed?: number;
};

export const createPlayScene = ({
  width,
  height,
  keys,
  inbox,
  live = false,
  seed = 1,
}: PlayDeps): Scene => {
  const container = new Container();
  const field = new Container();
  const entities = new Container();
  const hud = new Container();
  container.addChild(field, entities, hud);

  const world: GameWorld = createWorld();
  const detachCleanup = attachViewCleanup(world);
  const rng = createRng(seed);

  if (!live) {
    spawnPlayer(world, width / 2 - 4, height / 2 - 4);
    for (let i = 0; i < 48; i++) spawnBouncer(world, rng, width, height);
  }

  const render = renderSystem(world, entities);
  const drawings = createDrawings(choreograph);
  const liveNow = liveSystem(world, hud, width, height, drawings.whistleOf);
  // ORDER IS THE DESIGN: inputs in, intent, motion, constraints, outputs.
  const systems: readonly System[] = [
    netSystem(world, inbox),
    playerSystem(world, keys),
    motionSystem(world),
    bounceSystem(world, width, height),
    confineSystem(world, width, height),
    lifetimeSystem(world),
    hudSystem(world, hud, width),
    liveNow,
    fieldSystem(liveNow.state, drawings.drawingOf, field, keys, width, height),
    render,
  ];

  const help = createHelpOverlay(keys, width, height, live ? LIVE_HELP : DEMO_HELP);
  container.addChild(help.view);

  return {
    container,
    step: (dt) => {
      // The game runs on under the help; only the demo player waits.
      if (help.step() && !live) clearKeys(keys);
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
