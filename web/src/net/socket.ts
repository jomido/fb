/**
 * The WebSocket shell: connects, reconnects with backoff, and reports
 * everything as NetEvents through one callback. It never touches the world.
 */

import { type ClientMessage, type NetEvent, parseServerMessage } from './messages';

/** Delay before reconnect attempt `n` (0-based): doubling from 250ms, capped at 8s. Pure. */
export const backoffMs = (attempt: number): number =>
  Math.min(8000, 250 * 2 ** Math.max(0, attempt));

/** ws(s)://host/api/ws for the page's own origin. Pure. */
export const socketUrl = (location: { protocol: string; host: string }, path = '/api/ws'): string =>
  `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}${path}`;

export type Socket = { send: (message: ClientMessage) => boolean; close: () => void };

/** `greet` is sent on every open, reconnects included (e.g. a session join,
 * which the server answers with everything so far). */
export const createSocket = (
  url: string,
  emit: (event: NetEvent) => void,
  greet: () => readonly ClientMessage[] = () => [],
): Socket => {
  let ws: WebSocket | undefined;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  const connect = (): void => {
    emit({ type: 'connection', state: 'connecting' });
    ws = new WebSocket(url);
    ws.addEventListener('open', () => {
      attempt = 0;
      emit({ type: 'connection', state: 'open' });
      for (const m of greet()) ws?.send(JSON.stringify(m));
    });
    ws.addEventListener('message', (e) => {
      const message = typeof e.data === 'string' ? parseServerMessage(e.data) : null;
      if (message) emit({ type: 'net', message });
    });
    ws.addEventListener('close', () => {
      emit({ type: 'connection', state: 'closed' });
      if (!closed) timer = setTimeout(connect, backoffMs(attempt++));
    });
  };

  connect();
  return {
    send: (message) => {
      if (ws?.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify(message));
      return true;
    },
    close: () => {
      closed = true;
      clearTimeout(timer);
      ws?.close();
    },
  };
};
