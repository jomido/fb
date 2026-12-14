import { describe, expect, it } from 'vite-plus/test';
import { celebration } from './celebrate';
import { SET, choreograph } from './choreo';
import { EXAMPLES } from './examples';
import { HZ, sample } from './strip';

describe('a down marked, not drawn', () => {
  const drawn = choreograph(EXAMPLES[0]!);
  const marked = celebration(drawn, 4);

  it('keeps a drawn down`s timing: set, then the ball live, then set', () => {
    expect(marked.snap).toBe(SET);
    expect(marked.whistle).toBe(SET + 4 * HZ);
    expect(marked.ticks).toBeGreaterThan(marked.whistle);
  });

  it('stands everyone where he was set, players celebrating while the ball is live', () => {
    const set = sample(drawn, 0).actors;
    for (const tick of [0, SET, SET + 100, marked.ticks - 1]) {
      const now = sample(marked, tick).actors;
      now.forEach(({ track, pose }, i) => {
        expect([pose.x, pose.y, pose.facing]).toEqual([
          set[i]!.pose.x,
          set[i]!.pose.y,
          set[i]!.pose.facing,
        ]);
        const live = tick >= SET && tick < marked.whistle && track.actor.kind === 'player';
        expect(pose.state === 'celebrate').toBe(live);
      });
    }
  });

  it('does not celebrate in unison, and leaves the ball on the ground', () => {
    const frames = new Set(sample(marked, SET + 10).actors.map(({ pose }) => pose.frame));
    expect(frames.size).toBeGreaterThan(1);
    expect(sample(marked, SET + 10).ball).toMatchObject({ holder: null, height: 0, flight: null });
  });
});
