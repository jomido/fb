import { describe, expect, it, vi } from 'vite-plus/test';
import { createWorld, defineComponent } from './world';

const A = defineComponent<{ n: number }>('A');
const B = defineComponent<{ s: string }>('B');
type Ev = { type: 'ping'; n: number };

describe('world', () => {
  it('creates, reads and destroys', () => {
    const w = createWorld<Ev>();
    const e = w.create();
    w.add(e, A, { n: 1 });
    expect(w.get(e, A)).toEqual({ n: 1 });
    expect(w.has(e, A)).toBe(true);
    expect(w.entityCount).toBe(1);
    w.destroy(e);
    expect(w.isAlive(e)).toBe(false);
    expect(w.get(e, A)).toBeUndefined();
    expect(w.count(A)).toBe(0);
  });

  it('refuses components on dead entities', () => {
    const w = createWorld<Ev>();
    const e = w.create();
    w.destroy(e);
    w.add(e, A, { n: 1 });
    expect(w.count(A)).toBe(0);
  });

  it('need throws when absent', () => {
    const w = createWorld<Ev>();
    expect(() => w.need(w.create(), A)).toThrow(/has no A/);
  });

  it('queries by every component', () => {
    const w = createWorld<Ev>();
    const both = w.create();
    const onlyA = w.create();
    w.add(both, A, { n: 1 });
    w.add(both, B, { s: 'x' });
    w.add(onlyA, A, { n: 2 });
    expect(w.query(A, B)).toEqual([both]);
    expect(w.query(A).toSorted((a, b) => a - b)).toEqual([both, onlyA].toSorted((a, b) => a - b));
    expect(w.query(B, A)).toEqual([both]);
    expect(w.first(A, B)).toBe(both);
    expect(w.query()).toHaveLength(2);
  });

  it('each passes values in order', () => {
    const w = createWorld<Ev>();
    const e = w.create();
    w.add(e, A, { n: 3 });
    w.add(e, B, { s: 'y' });
    const seen: unknown[] = [];
    w.each([B, A], (id, b, a) => seen.push(id, b.s, a.n));
    expect(seen).toEqual([e, 'y', 3]);
  });

  it('each survives destroying while walking', () => {
    const w = createWorld<Ev>();
    for (let i = 0; i < 10; i++) w.add(w.create(), A, { n: i });
    w.each([A], (e) => w.destroy(e));
    expect(w.count(A)).toBe(0);
  });

  it('each and query on a missing store yield nothing', () => {
    const w = createWorld<Ev>();
    const fn = vi.fn();
    w.each([A], fn);
    expect(fn).not.toHaveBeenCalled();
    expect(w.query(A)).toEqual([]);
    expect(w.first(A)).toBeUndefined();
  });

  it('double-buffers events by step', () => {
    const w = createWorld<Ev>();
    w.emit({ type: 'ping', n: 1 });
    expect(w.events()).toEqual([]);
    w.endStep();
    expect(w.events()).toEqual([{ type: 'ping', n: 1 }]);
    w.endStep();
    expect(w.events()).toEqual([]);
  });

  it('caps events per step', () => {
    const w = createWorld<Ev>();
    for (let i = 0; i < 1000; i++) w.emit({ type: 'ping', n: i });
    w.endStep();
    expect(w.events().length).toBe(256);
  });

  it('runs removal hooks on remove and destroy, until unsubscribed', () => {
    const w = createWorld<Ev>();
    const hook = vi.fn();
    const off = w.onRemoved(A, hook);
    const e1 = w.create();
    w.add(e1, A, { n: 1 });
    w.remove(e1, A);
    const e2 = w.create();
    w.add(e2, A, { n: 2 });
    w.destroy(e2);
    expect(hook.mock.calls).toEqual([
      [e1, { n: 1 }],
      [e2, { n: 2 }],
    ]);
    off();
    const e3 = w.create();
    w.add(e3, A, { n: 3 });
    w.destroy(e3);
    expect(hook).toHaveBeenCalledTimes(2);
  });
});
