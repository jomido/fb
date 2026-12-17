import { describe, expect, it } from 'vite-plus/test';
import type { Point } from './call';
import { choreograph } from './choreo';
import { EXAMPLES } from './examples';
import { type Bout, MAX_TURN, REACH, SPIN_SHARE, rng, seedOf, wrestle } from './line';

const bout = (blocker: string, rusher: string, y: number, pass: boolean): Bout => ({
  blocker,
  rusher,
  builds: ['heavy', 'heavy'],
  from: 60,
  to: 300,
  centre: (): Point => [0, y],
  gap: 1.4,
  pass,
});
const LINE = [-3, -1.5, 0, 1.5, 3].map((y, i) => bout(`O${i}`, `D${i}`, y, true));

describe('the struggle on the line', () => {
  it('is seeded: the same bouts wrestle the same way', () => {
    const a = wrestle(LINE, 'x');
    expect(JSON.stringify([...wrestle(LINE, 'x')].map(([k, m]) => [k, [...m]]))).toBe(
      JSON.stringify([...a].map(([k, m]) => [k, [...m]])),
    );
    expect(rng(seedOf('a'))()).not.toBe(rng(seedOf('b'))());
  });

  it('wanders within reach, twists at most 45 degrees, and releases on the plan', () => {
    const all = wrestle(LINE, 'reach');
    for (const b of LINE) {
      const o = all.get(b.blocker)!;
      const d = all.get(b.rusher)!;
      for (let t = b.from; t < b.to; t++) {
        const [p, q] = [o.get(t)!, d.get(t)!];
        // The contact point is the mean of the two offsets.
        const c = [(p.offset[0] + q.offset[0]) / 2, (p.offset[1] + q.offset[1]) / 2];
        expect(Math.hypot(c[0]!, c[1]!)).toBeLessThanOrEqual(REACH + 1e-9);
        const turn = Math.atan2(q.offset[1] - p.offset[1], b.gap + q.offset[0] - p.offset[0]);
        expect(Math.abs(turn)).toBeLessThanOrEqual(MAX_TURN + 1e-9);
      }
      const last = o.get(b.to - 1)!.offset;
      expect(Math.hypot(last[0], last[1])).toBeLessThan(0.1);
    }
  });

  it('visibly moves: the pairs shove each other about', () => {
    const all = wrestle(LINE, 'moves');
    for (const b of LINE) {
      const xs = [...all.get(b.blocker)!.values()].map((n) => n.offset[0]);
      const mean = xs.reduce((a, v) => a + v, 0) / xs.length;
      const sd = Math.sqrt(xs.reduce((a, v) => a + (v - mean) ** 2, 0) / xs.length);
      expect(sd, b.blocker).toBeGreaterThan(0.06);
    }
  });

  it('draws the struggle: driving, anchoring, rush moves and the hand fight all happen', () => {
    const seen = new Set<string>();
    for (const c of EXAMPLES)
      for (const t of choreograph(c).tracks) for (const p of t.poses) seen.add(p.state);
    for (const s of ['drive', 'anchor', 'rushMove', 'block']) expect(seen, s).toContain(s);
  }, 30_000); // every example drawn: slow under the whole suite
});

describe('decided bouts', () => {
  const strip = (id: string) => choreograph(EXAMPLES.find((c) => c.id === id)!);
  const states = (id: string, slot: string): string[] =>
    strip(id)
      .tracks.find((t) => t.actor.id === slot)!
      .poses.map((p) => p.state);

  it('the sacker engages his blocker, unbalances him and breaks through', () => {
    const de = states('sack', 'DE2');
    const rt = states('sack', 'RT');
    const engaged = de.findIndex((s) => ['block', 'drive', 'anchor', 'rushMove'].includes(s));
    expect(engaged).toBeGreaterThan(0);
    expect(rt.slice(engaged)).toContain('offBalance');
    expect(de.lastIndexOf('rushMove')).toBeLessThan(de.indexOf('tackle'));
  });

  it('a tackler who was blocked sheds his man first', () => {
    const dt = states('run-loss', 'DT2');
    expect(dt.indexOf('block') >= 0 || dt.indexOf('drive') >= 0).toBe(true);
    expect(states('run-loss', 'RG')).toContain('offBalance');
    expect(dt).toContain('tackle');
  });

  it('a pancake drives the man back and puts him down', () => {
    const de = states('run-outside', 'DE1');
    expect(de).toContain('offBalance');
    expect(de).toContain('down');
    expect(states('run-outside', 'LT')).toContain('drive');
  });

  it('wins a pass rush with a swim or, for some, a full spin past his man', () => {
    const won = Array.from({ length: 40 }, (_, i) => ({
      ...bout(`O${i}`, `D${i}`, 0, true),
      winner: 'rusher' as const,
      decide: 120,
      side: 1 as const,
    }));
    let spins = 0;
    for (const b of won) {
      const d = wrestle([b], 'win').get(b.rusher)!;
      const facings = new Set(Array.from({ length: 24 }, (_, k) => d.get(b.decide + k)!.facing));
      if (facings.size === 8) {
        spins++;
        expect(d.get(b.decide + 30)!.state).not.toBe('rushMove');
      } else expect(d.get(b.decide + 2)!.state).toBe('rushMove');
    }
    expect(spins).toBeGreaterThan(40 * SPIN_SHARE * 0.4);
    expect(spins).toBeLessThan(40 * SPIN_SHARE * 1.8);
  });
});
