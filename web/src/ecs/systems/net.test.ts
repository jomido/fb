import { expect, it } from 'vite-plus/test';
import { createInbox } from '../../net/inbox';
import type { NetEvent } from '../../net/messages';
import type { GameEvent } from '../events';
import { createWorld } from '../world';
import { latestConnection } from './hud';
import { netSystem } from './net';

it('drains the inbox into next step’s events', () => {
  const w = createWorld<GameEvent>();
  const inbox = createInbox<NetEvent>();
  inbox.push({ type: 'connection', state: 'open' });
  inbox.push({ type: 'net', message: { type: 'pong', t: 1 } });
  netSystem(w, inbox).update(0);
  w.endStep();
  expect(w.events()).toHaveLength(2);
  expect(inbox.size).toBe(0);
  expect(latestConnection(w.events())).toBe('open');
});

it('latestConnection takes the last state', () => {
  expect(
    latestConnection([
      { type: 'connection', state: 'connecting' },
      { type: 'connection', state: 'closed' },
    ]),
  ).toBe('closed');
  expect(latestConnection([])).toBeUndefined();
});
