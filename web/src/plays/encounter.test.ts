import { describe, expect, it } from 'vite-plus/test';
import { choreograph, seedOf } from './choreograph';
import { type Encounter, chooseKind, marksOf, sidestep, spanOf } from './encounter';
import { FIXTURE } from './fixture';
import { HALF_WIDTH } from './geometry';
import type { Carry } from './script';
import type { Body } from './sim';
import { ended } from './tackle';

const draws = (n: number) => Array.from({ length: n }, (_, i) => (i + 0.5) / n);

describe('what happens when a foe comes onto the carrier too soon', () => {
  it('is a block when a mate is near', () => {
    expect(chooseKind(() => 0.9, true, true, true, true)).toBe('block');
  });

  it('is a feat only on a carry that goes on, a hurdle only at a man in front', () => {
    const feats = ['juke', 'stiffArm', 'brokenTackle', 'hurdle'];
    const kinds = (goesOn: boolean, inFront: boolean, free: boolean) =>
      new Set(draws(200).map((r) => chooseKind(() => r, false, goesOn, inFront, free)));
    expect([...kinds(false, true, true)].some((k) => feats.includes(k))).toBe(false);
    expect([...kinds(true, true, false)].some((k) => feats.includes(k))).toBe(false);
    expect(kinds(true, false, true).has('hurdle')).toBe(false);
    expect(kinds(true, true, true).has('hurdle')).toBe(true);
    expect(kinds(true, true, true).has('juke')).toBe(true);
  });

  it('takes the foe out longer than the carrier is busy', () => {
    for (const k of ['juke', 'stiffArm', 'brokenTackle', 'hurdle'] as const) {
      const span = spanOf(k);
      expect(span.feat).toBeGreaterThan(0);
      expect(span.foe).toBeGreaterThan(span.feat!);
    }
  });
});

describe('the carrier', () => {
  const me: Body = { at: [0, 0], v: [6, 0], facing: 'E' };
  const mine = { to: [10, 0] as const, by: 100 };

  it('bends round a man on his line in front of him, as fast along it as he meant', () => {
    const out = sidestep(mine, 40, me, [[2, 0.3]]);
    const to = out.to!;
    expect(to[1]).toBeLessThan(0);
    const meant = (10 / 60) * 60;
    const along = (out.pace! * to[0]) / Math.hypot(to[0], to[1]);
    expect(along).toBeCloseTo(meant, 5);
  });

  it('goes as he meant past a man behind him or off his line', () => {
    expect(sidestep(mine, 40, me, [[-1, 0]])).toBe(mine);
    expect(sidestep(mine, 40, me, [[2, 2]])).toBe(mine);
  });

  it('never bends onto the sideline, unless he is going out there', () => {
    // On the ball's line, the sideline a yard to his right.
    const hash = HALF_WIDTH - 1;
    const nearLine = sidestep(mine, 40, me, [[2, -0.3]], hash);
    expect(nearLine.to![1] + hash).toBeCloseTo(HALF_WIDTH - 0.5, 9);
    // Going out past it, he bends as he would anywhere.
    const goingOut = { to: [10, 3] as const, by: 100 };
    const out = sidestep(goingOut, 40, me, [[2, 0.3]], hash);
    const anywhere = sidestep(goingOut, 40, me, [[2, 0.3]]).to!;
    expect(out.to![0]).toBeCloseTo(anywhere[0], 9);
    expect(out.to![1]).toBeCloseTo(anywhere[1], 9);
    expect(out).not.toBe(goingOut);
  });
});

describe('the marks', () => {
  const carry = (how: 'tackle' | 'score'): Carry => ({
    holder: 'p1',
    from: 0,
    finish: ended(how, [0, 0], [20, 0], [20, 0], 200, 200),
    tacklers: [],
  });
  const at = (kind: Encounter['kind'], foe: string, from: number): Encounter => ({
    kind,
    foe,
    carrier: 'p1',
    from,
    to: from + 40,
    feat: spanOf(kind).feat,
    at: [0, 0],
    way: [1, 0],
    him: [0, 0],
    going: [1, 0],
    carry: 0,
  });

  it('star the carrier for a feat, with the foe failing under it, and no mark for a block', () => {
    const { feats, failures } = marksOf(
      [at('juke', 'p20', 10), at('block', 'p21', 20)],
      [carry('tackle')],
    );
    expect(feats.map((f) => [f.kind, f.by, f.label])).toEqual([['juke', 'p1', 'JUKE']]);
    expect(failures.map((f) => [f.kind, f.by, f.called])).toEqual([['badAngle', 'p20', false]]);
  });

  it('call out the last failure on a carry that scores, and none on one that does not', () => {
    const happened = [at('slip', 'p20', 10), at('missedTackle', 'p21', 30), at('juke', 'p22', 50)];
    const scored = marksOf(happened, [carry('score')]).failures;
    expect(scored.filter((f) => f.called).map((f) => f.by)).toEqual(['p21']);
    expect(marksOf(happened, [carry('tackle')]).failures.some((f) => f.called)).toBe(false);
  });
});

describe('on the real downs', () => {
  it('a feat or failure is made by a man on the field, as the same seed makes it again', () => {
    for (const { down } of FIXTURE.slice(0, 60)) {
      const strip = choreograph(down, seedOf('fixture', down));
      if (!strip) continue;
      const ids = new Set(strip.tracks.map((t) => t.actor.id));
      for (const m of [...strip.feats, ...strip.failures]) expect(ids.has(m.by)).toBe(true);
      const again = choreograph(down, seedOf('fixture', down))!;
      expect(again.feats).toEqual(strip.feats);
      expect(again.failures).toEqual(strip.failures);
    }
  });
});
