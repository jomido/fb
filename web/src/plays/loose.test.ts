import { describe, expect, it } from 'vite-plus/test';
import { choreograph, kindOf, seedOf } from './choreograph';
import { FIXTURE } from './fixture';
import { looseOf, sequenceOf } from './loose';

const named = (name: string) => FIXTURE.find((f) => f.name === name)!.down;
const kinds = (name: string) =>
  looseOf(named(name))!
    .base.beats.map((b) => b.kind)
    .join(' ');

describe('loose balls', () => {
  it('read the chain after the beats, fouls and bobbles aside', () => {
    const down = named('2023 chain: a pick, pitched, hit');
    expect(sequenceOf(down).map((b) => b.kind)).toEqual([
      'throw',
      'interception',
      'tackle',
      'lateral',
      'tackle',
    ]);
  });

  it('draw each break from a base its own kind draws', () => {
    expect(looseOf(named('2023 fumble run lost'))!.at).toBe('hit');
    expect(kinds('2023 fumble run lost')).toBe('handoff tackle');
    expect(looseOf(named('2023 punt muffed, lost'))!.at).toBe('catch');
    expect(kinds('2023 punt muffed, lost')).toBe('punt fielded tackle');
    expect(looseOf(named('2023 field goal blocked, fallen on'))!.at).toBe('kick');
    expect(looseOf(named('2023 onside kick, recovered by the receivers'))!.at).toBe('kick');
    expect(looseOf(named('2023 a scramble, then a lateral'))!.at).toBe('pitch');
    expect(kinds('2023 a scramble, then a lateral')).toBe('scramble tackle');
    expect(looseOf(named('2023 fumbled snap, lost'))!.at).toBe('catch');
    expect(looseOf(named('2023 snap bobbled, then handed off'))).toBeNull();
  });

  it('put the man who falls on it in on the hit', () => {
    const hit = looseOf(named('2023 fumble run lost'))!.base.beats.at(-1)!;
    expect(hit.who).toEqual(['p2', 'p3', 'p4']);
  });

  it('draw a wiped play as a plain one, with its flag', () => {
    const down = named('2023 foul');
    expect(kindOf(down)).toBe('run');
    const s = choreograph(down, seedOf('fixture', down))!;
    expect(s.flags).toHaveLength(1);
  });
});
