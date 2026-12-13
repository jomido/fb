import { Graphics, type Container } from 'pixi.js';
import { m5x7 } from '../../gfx/fonts';
import { createLabel } from '../../gfx/label';
import { ramp } from '../../gfx/palette';
import type { ConnectionState } from '../../net/messages';
import type { GameEvent, GameWorld } from '../events';
import type { System } from '../system';

export const CONNECTION_COLORS: Record<ConnectionState, number> = {
  connecting: ramp('flame', 4),
  open: ramp('leaf', 2),
  closed: ramp('flame', 1),
};

export const CONNECTION_WORDS: Record<ConnectionState, string> = {
  connecting: 'connecting...',
  open: 'online',
  closed: 'offline',
};

/** The latest connection state among a step's events, or none. Pure. */
export const latestConnection = (events: readonly GameEvent[]): ConnectionState | undefined => {
  let state: ConnectionState | undefined;
  for (const ev of events) if (ev.type === 'connection') state = ev.state;
  return state;
};

/** Top-right: the server connection as a word and a 4px dot. */
export const hudSystem = (world: GameWorld, layer: Container, width: number): System => {
  const dot = new Graphics();
  const label = createLabel(m5x7, '', { color: ramp('ash', 3), align: 'right' });
  layer.addChild(dot, label.view);
  const paint = (state: ConnectionState): void => {
    dot.clear().rect(0, 0, 4, 4).fill(CONNECTION_COLORS[state]);
    dot.position.set(width - 8, 4);
    label.set(CONNECTION_WORDS[state]);
    // The dot sits on the label's x-height; m5x7's line top is 3 rows above its capitals.
    label.view.position.set(width - 12 - label.view.width, 4 - (m5x7.ascent - 7) - 1);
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
