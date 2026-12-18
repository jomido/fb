import { describe, expect, it } from 'vite-plus/test';
import { choreograph, kindOf, seedOf } from './choreograph';
import { FIXTURE } from './fixture';
import { CROSSBAR, UPRIGHT } from './kicks';

const named = (name: string) => FIXTURE.find((f) => f.name === name)!.down;

describe('kicks', () => {
  it('take field goals, punts and kickoffs that end clean, and leave muffs and blocks loose', () => {
    expect(kindOf(named('2023 field goal good'))).toBe('fieldGoal');
    expect(kindOf(named('2023 extra point wide right'))).toBe('fieldGoal');
    expect(kindOf(named('2023 punt return tackled'))).toBe('punt');
    expect(kindOf(named('2023 kickoff fair catch'))).toBe('kickoff');
    expect(kindOf(named('2023 punt muffed, lost'))).toBe('loose');
    expect(kindOf(named('2023 field goal blocked, fallen on'))).toBe('loose');
    expect(kindOf(named('2023 onside kick, recovered by the receivers'))).toBe('loose');
  });

  it('send a good field goal between the uprights, over the bar', () => {
    const down = named('2023 field goal good');
    const s = choreograph(down, seedOf('fixture', down))!;
    const goal = 100 - (down.yardline ?? 0) + 10;
    const at = s.ball.filter((b) => b.flight?.kind === 'fieldGoal').at(-1)!;
    expect(Math.abs(at.x - goal)).toBeLessThan(0.5);
    expect(Math.abs(at.y + (down.hash ?? 0))).toBeLessThan(UPRIGHT);
    expect(at.height).toBeGreaterThan(CROSSBAR);
  });
});
