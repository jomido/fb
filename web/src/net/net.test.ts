import { describe, expect, it } from 'vite-plus/test';
import { createInbox } from './inbox';
import { parseServerMessage } from './messages';
import { backoffMs, socketUrl } from './socket';

describe('parseServerMessage', () => {
  it('accepts known types', () => {
    expect(parseServerMessage('{"type":"pong","t":2}')).toEqual({ type: 'pong', t: 2 });
  });
  it('rejects junk', () => {
    expect(parseServerMessage('nope')).toBeNull();
    expect(parseServerMessage('null')).toBeNull();
    expect(parseServerMessage('{"type":"other"}')).toBeNull();
    expect(parseServerMessage('[]')).toBeNull();
  });
});

describe('socket helpers', () => {
  it('backs off doubling to a cap', () => {
    expect([0, 1, 2, 3].map(backoffMs)).toEqual([250, 500, 1000, 2000]);
    expect(backoffMs(30)).toBe(8000);
  });
  it('builds the socket url from the page', () => {
    expect(socketUrl({ protocol: 'http:', host: 'localhost:5173' })).toBe(
      'ws://localhost:5173/api/ws',
    );
    expect(socketUrl({ protocol: 'https:', host: 'x.dev' })).toBe('wss://x.dev/api/ws');
  });
});

describe('inbox', () => {
  it('takes everything once and caps', () => {
    const box = createInbox<number>(2);
    box.push(1);
    box.push(2);
    box.push(3);
    expect(box.take()).toEqual([1, 2]);
    expect(box.take()).toEqual([]);
  });
});
