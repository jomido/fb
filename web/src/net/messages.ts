/**
 * WebSocket wire messages. The shapes come from the server's pydantic
 * models via the generated schema (net/schema.ts, `vp run gen:api`).
 */

import type { components } from './schema';

type Schemas = components['schemas'];

export type ServerMessage = Schemas['ServerMessage'];
export type ClientMessage = Schemas['ClientMessage'];

export type ConnectionState = 'connecting' | 'open' | 'closed';

/** What the socket shell hands the sim (via the inbox). */
export type NetEvent =
  | { type: 'net'; message: ServerMessage }
  | { type: 'connection'; state: ConnectionState };

const SERVER_TYPES: ReadonlySet<string> = new Set<ServerMessage['type']>([
  'hello',
  'save_written',
  'pong',
  'session',
  'play',
  'clock',
  'break',
  'speed',
  'session_ended',
  'error',
]);

/** A server frame, or null when it is not one we know. The server is the
 * schema's source of truth, so this checks the discriminator only. Pure. */
export const parseServerMessage = (text: string): ServerMessage | null => {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const type = (value as { type?: unknown }).type;
  return typeof type === 'string' && SERVER_TYPES.has(type) ? (value as ServerMessage) : null;
};
