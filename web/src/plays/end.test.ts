import { describe, expect, it } from 'vite-plus/test';
import { choreograph } from './choreo';
import { EXAMPLES } from './examples';

describe('the end of a down', () => {
  it('takes the tackler down with the man he tackles, and gets him up first', () => {
    let seen = 0;
    for (const call of EXAMPLES) {
      const end = call.beats.find((b) => b.kind === 'tackle' || b.kind === 'sack');
      const by = end?.kind === 'tackle' ? end.by[0] : end?.kind === 'sack' ? end.by : undefined;
      if (!by || call.chain?.length || call.beats.some((b) => b.kind === 'fumble')) continue;
      const s = choreograph(call);
      const carrier = s.ball.findLast((b) => b.holder)?.holder;
      const mine = s.tracks.find((t) => t.actor.id === by)!.poses;
      const his = s.tracks.find((t) => t.actor.id === carrier)!.poses;
      const down = mine.findIndex((p) => p.state === 'down');
      expect(down, call.id).toBeGreaterThan(0);
      const up = (ps: typeof mine) => ps.findIndex((p, i) => i > down && p.state === 'getUp');
      expect(up(mine), call.id).toBeLessThan(up(his));
      seen++;
    }
    expect(seen).toBeGreaterThan(5);
  });

  it('breaks the nearest few on a thrown ball; the rest drift toward it', () => {
    const call = EXAMPLES.find((c) => c.beats.some((b) => b.kind === 'incomplete'))!;
    const s = choreograph(call);
    const pass = call.beats.find((b) => b.kind === 'throw')!;
    const t = Math.round(45 + (pass.t + 0.6) * 60);
    const speeds = s.tracks
      .filter((tr) => call.defense.players.some((p) => p.slot === tr.actor.id))
      .map((tr) => {
        const [a, b] = [tr.poses[t]!, tr.poses[t + 6]!];
        return Math.hypot(b.x - a.x, b.y - a.y) * 10;
      })
      .sort((x, y) => y - x);
    // A few flat out; most no faster than a jog.
    expect(speeds.filter((v) => v > 5).length).toBeLessThanOrEqual(5);
    expect(speeds.filter((v) => v <= 5).length).toBeGreaterThanOrEqual(5);
  });
});
