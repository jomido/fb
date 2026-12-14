import { describe, expect, it } from 'vite-plus/test';
import { AFTERMATH_SECONDS, aftermath } from './aftermath';
import { choreograph } from './choreo';
import { EXAMPLES } from './examples';
import { HZ, sample } from './strip';

describe('after the play', () => {
  const call = EXAMPLES[0]!;
  const strip = choreograph(call);
  const after = aftermath(strip, call.situation.hash);
  const last = sample(after, after.ticks - 1);
  const spot = strip.ball[strip.ticks - 1]!;

  it('keeps the play as it was and runs on past it', () => {
    expect(after.ticks).toBe(strip.ticks + AFTERMATH_SECONDS * HZ);
    const t = strip.ticks - 1;
    expect(sample(after, t).actors.map((a) => a.pose)).toEqual(
      sample(strip, t).actors.map((a) => a.pose),
    );
  });

  it('huddles the offense behind the spot, the defense past it', () => {
    for (const { track, pose } of last.actors) {
      if (track.actor.kind !== 'player') continue;
      if (track.actor.team === 'offense') {
        expect(pose.state).toBe('huddle');
        expect(pose.x).toBeLessThan(spot.x - 4);
      } else expect(pose.x).toBeGreaterThan(spot.x);
    }
  });

  it('walks there, never runs', () => {
    const states = new Set(
      after.tracks.flatMap((t) => t.poses.slice(strip.ticks).map((p) => p.state)),
    );
    expect(states.has('run') || states.has('carry')).toBe(false);
    expect(states.has('walk')).toBe(true);
  });

  it('spots the ball on the ground, carried by nobody', () => {
    expect(last.ball).toMatchObject({ x: spot.x, y: spot.y, height: 0, holder: null });
  });

  it('is the same every time', () => {
    expect(aftermath(strip, call.situation.hash)).toEqual(after);
  });
});
