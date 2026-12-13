/** Every event a world may carry, one discriminated union. */

import type { ConnectionState, ServerMessage } from '../net/messages';
import type { Entity, World } from './world';

export type GameEvent =
  | { type: 'net'; message: ServerMessage }
  | { type: 'connection'; state: ConnectionState }
  | { type: 'bounce'; entity: Entity; axis: 'x' | 'y' };

export type GameWorld = World<GameEvent>;
