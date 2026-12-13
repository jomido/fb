import type { Inbox } from '../../net/inbox';
import type { NetEvent } from '../../net/messages';
import type { GameWorld } from '../events';
import type { System } from '../system';

/**
 * THE NETWORK'S DOOR INTO THE SIM. Socket callbacks never touch the world:
 * they push into an inbox (net/inbox.ts), and this system drains it at the
 * top of a step, turning each arrival into a world event. The sim stays a
 * function of its steps.
 */
export const netSystem = (world: GameWorld, inbox: Inbox<NetEvent>): System => ({
  name: 'net',
  update: () => {
    for (const event of inbox.take()) world.emit(event);
  },
});
