import { describe, expect, it } from 'vite-plus/test';
import { type Agent, simulate } from './sim';
import { HZ } from './strip';

const runner = (mind: Agent['mind']): Agent => ({
  actor: { kind: 'player', id: 'a', team: 'offense', pos: 'WR', build: 'light', skin: 0 },
  start: [0, 0],
  facing: 'E',
  mind,
  top: 8,
  accel: 6,
});

describe('the simulation', () => {
  it('speeds up and slows down like a man, and stops where he means to', () => {
    const [track] = simulate([runner(() => ({ to: [10, 0] }))], 6 * HZ);
    const xs = track!.poses.map((p) => p.x);
    const v = xs.slice(1).map((x, i) => (x - xs[i]!) * HZ);
    const a = v.slice(1).map((s, i) => Math.abs(s - v[i]!) * HZ);
    expect(Math.max(...a)).toBeLessThanOrEqual(6.01);
    expect(Math.max(...v)).toBeLessThanOrEqual(8.01);
    expect(xs.at(-1)).toBeCloseTo(10, 1);
    expect(track!.poses.at(-1)!.state).toBe('idle');
  });

  it('turns a facing at a time to where he goes', () => {
    const [track] = simulate([runner(() => ({ to: [-5, 0] }))], HZ);
    const facings = [...new Set(track!.poses.map((p) => p.facing))];
    expect(facings[0]).toBe('E');
    expect(facings.at(-1)).toBe('W');
    expect(facings.length).toBeGreaterThan(2);
  });

  it('walks slow, runs fast, and plays an act standing', () => {
    const [walk] = simulate([runner(() => ({ to: [10, 0], pace: 1.5 }))], HZ);
    expect(walk!.poses.at(-1)!.state).toBe('walk');
    const [run] = simulate([runner(() => ({ to: [30, 0] }))], 2 * HZ);
    expect(run!.poses.at(-1)!.state).toBe('run');
    const [kneel] = simulate([runner(() => ({ act: { state: 'kneel', since: 0 } }))], 10);
    expect(kneel!.poses.every((p) => p.state === 'kneel' && p.x === 0)).toBe(true);
  });
});
