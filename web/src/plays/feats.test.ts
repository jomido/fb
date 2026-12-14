import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vite-plus/test';
import type { PlayCall } from './call';
import { problems } from './call';
import { BURST_GAIN, BURST_MAX, SET, choreograph, paced } from './choreo';
import { EXAMPLES } from './examples';
import { WIND, windPixmap, windTicks } from './feats';

const PATH = [
  [10, 0],
  [30, 4],
] as const;
const speeds = (legs: ReturnType<typeof paced>): number[] => {
  let [at, t] = [[0, 0] as readonly [number, number], 0];
  return legs.map((l) => {
    const v = (Math.hypot(l.to![0] - at[0], l.to![1] - at[1]) / (l.end - t)) * 60;
    [at, t] = [l.to!, l.end];
    return v;
  });
};

describe('a burst', () => {
  it('keeps the run to its end, quicker in the burst than out of it', () => {
    const legs = paced([0, 0], PATH, 0, 300, [120, 180]);
    expect(legs.at(-1)).toMatchObject({ end: 300, to: [30, 4] });
    const v = speeds(legs);
    const inBurst = v[legs.findIndex((l) => l.end > 120)]!;
    expect(Math.max(...v)).toBeCloseTo(inBurst, 0);
    expect(inBurst / Math.min(...v)).toBeGreaterThan(BURST_GAIN - 0.05);
  });

  it('never runs past its top, and leaves a run it cannot quicken even', () => {
    expect(Math.max(...speeds(paced([0, 0], PATH, 0, 220, [60, 120])))).toBeLessThanOrEqual(
      BURST_MAX + 0.2,
    );
    const outside = paced([0, 0], PATH, 0, 300, [400, 500]);
    const v = speeds(outside);
    expect(Math.max(...v) - Math.min(...v)).toBeLessThan(0.1);
  });

  it('names a man in the call', () => {
    const c = EXAMPLES[0]!;
    expect(
      problems({ ...c, feats: [{ kind: 'burst', by: 'NOBODY', start: 1, end: 2 }] }),
    ).toContain('burst by unknown NOBODY');
  });

  it('trails wind: two lines either side of him close in, one far off', () => {
    const track: [number, number][] = Array.from({ length: 10 }, (_, i) => [i * 3, 20]);
    const two = windPixmap(track, 4)!;
    const rows = new Set<number>();
    two.pixmap.pixels.forEach((c, i) => c !== null && rows.add(Math.floor(i / two.pixmap.width)));
    expect([...rows].sort((a, b) => a - b)).toEqual([0, 8]);
    for (const c of two.pixmap.pixels) if (c !== null) expect(WIND).toContain(c);
    expect(windPixmap(track, 0)!.pixmap.height).toBe(1);
    expect(
      windPixmap(
        [
          [0, 0],
          [1, 0],
        ],
        4,
      ),
    ).toBeNull(); // standing: no wind
    expect(windTicks(5)[1]).toBeGreaterThan(windTicks(16)[1]);
  });

  it('a chase-down: the tackler comes from behind the carrier, then makes his tackle', () => {
    const all = JSON.parse(readFileSync(new URL('./completed.json', import.meta.url), 'utf8')) as {
      call: PlayCall;
    }[];
    const { call } = all.find(({ call: c }) =>
      (c.feats ?? []).some((f) => c.beats.some((b) => b.kind === 'tackle' && b.by[0] === f.by)),
    )!;
    const burst = call.feats![0]!;
    const s = choreograph(call);
    const pose = (id: string, t: number) => s.tracks.find((x) => x.actor.id === id)!.poses[t]!;
    const carrier = s.ball[SET + Math.round(burst.start * 60)]!.holder!;
    const t0 = SET + Math.round(burst.start * 60);
    const [c0, c1, me] = [pose(carrier, t0 - 6), pose(carrier, t0), pose(burst.by, t0)];
    const ahead = (me.x - c1.x) * (c1.x - c0.x) + (me.y - c1.y) * (c1.y - c0.y);
    expect(ahead, 'behind him as the burst starts').toBeLessThan(0);
    expect(s.feats).toContainEqual(expect.objectContaining({ by: burst.by, kind: 'burst' }));
  });
});
