import { Graphics, type Container } from 'pixi.js';
import { ramp } from '../../gfx/palette';
import type { ConnectionState } from '../../net/messages';
import type { GameEvent, GameWorld } from '../events';
import type { System } from '../system';

export const CONNECTION_COLORS: Record<ConnectionState, number> = {
  connecting: ramp('flame', 4),
  open: ramp('leaf', 2),
  closed: ramp('flame', 1),
};

/** The latest connection state among a step's events, or none. Pure. */
export const latestConnection = (events: readonly GameEvent[]): ConnectionState | undefined => {
  let state: ConnectionState | undefined;
  for (const ev of events) if (ev.type === 'connection') state = ev.state;
  return state;
};

/** A 4px dot in the corner, coloured by the server connection. */
export const hudSystem = (world: GameWorld, layer: Container, width: number): System => {
  const dot = new Graphics();
  dot.position.set(width - 8, 4);
  layer.addChild(dot);
  const paint = (state: ConnectionState): void => {
    dot.clear().rect(0, 0, 4, 4).fill(CONNECTION_COLORS[state]);
  };
  paint('connecting');
  return {
    name: 'hud',
    update: () => {
      const state = latestConnection(world.events());
      if (state) paint(state);
    },
  };
};
