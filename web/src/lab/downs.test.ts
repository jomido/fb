import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vite-plus/test';
import {
  TRACK_COLOURS,
  brokenLabel,
  downsHref,
  freeColour,
  nearest,
  groupBroken,
  parseTrack,
  toggled,
  trackParam,
  downsOptions,
  found,
  names,
  realLabel,
  slug,
} from './downs';

describe('the real plays list', () => {
  it('tags a chained down only when its id does not say so', () => {
    expect(realLabel({ id: '2023 a pick pitched on', chain: [{ kind: 'lateral', who: [] }] })).toBe(
      '2023 a pick pitched on [chain]',
    );
    expect(
      realLabel({ id: '2023 chain: a pick, pitched', chain: [{ kind: 'lateral', who: [] }] }),
    ).toBe('2023 chain: a pick, pitched');
    expect(realLabel({ id: '2023 fumble run lost', chain: [] })).toBe('2023 fumble run lost');
  });

  it('finds a label with every word, in any order and case', () => {
    expect(found('2019 chain: a pick, pitched, hit', 'PITCHED 2019')).toBe(true);
    expect(found('2019 chain: a pick, pitched, hit', 'pitched 2023')).toBe(false);
    expect(found('anything', '  ')).toBe(true);
  });

  it('keeps the words in the URL', () => {
    const o = downsOptions(new URLSearchParams('page=downs&real=x&find=chain%20pick'));
    expect(o.find).toBe('chain pick');
    expect(downsHref(o)).toContain('&find=chain+pick');
  });

  it('names a real play by a readable slug, and still by the whole id an old link has', () => {
    const id = '2023 chain: a sack, fumbled and kept, hit (2)';
    expect(slug(id)).toBe('2023-chain-a-sack-fumbled-and-kept-hit-2');
    const href = downsHref({ ...downsOptions(new URLSearchParams()), real: id });
    expect(href).toContain('&real=2023-chain-a-sack-fumbled-and-kept-hit-2&');
    expect(href).not.toContain('play=');
    expect(names(slug(id), id)).toBe(true);
    expect(names(id, id)).toBe(true);
    expect(names('2023-chain-a-sack', id)).toBe(false);
  });

  it('keeps a sample down in the URL, before a real play or a hand-written one', () => {
    const o = downsOptions(new URLSearchParams('page=downs&sample=g1-708&real=x&seed=3'));
    expect(o.sample).toBe('g1-708');
    const href = downsHref(o);
    expect(href).toContain('&sample=g1-708');
    expect(href).not.toContain('real=');
    expect(href).not.toContain('play=');
    expect(downsHref({ ...o, sample: 'g1:708' })).toContain('&sample=g1-708');
  });

  it('gives every contract play its own slug', () => {
    const path = new URL('../../../server/src/fb/nfl/contract.json', import.meta.url);
    const ids = (JSON.parse(readFileSync(path, 'utf8')) as { id: string }[]).map((p) => p.id);
    expect(new Set(ids.map(slug)).size).toBe(ids.length);
  });
});

describe('the rules broken', () => {
  const b = { rule: 'R5', who: 'LG', from: 105, to: 135 } as const;

  it('reads each as which, who, when from the snap, and what it asks', () => {
    expect(brokenLabel({ ...b, spans: [b] }, 45)).toBe(
      'R5  LG  +1.00 to +1.50 s  blockers have a man',
    );
    const once = { ...b, to: 105 };
    expect(brokenLabel({ ...b, spans: [once] }, 45)).toBe('R5  LG  +1.00 s  blockers have a man');
  });

  it("gathers a man's breaks of one rule into a line, in the order they first appear", () => {
    const later = { ...b, from: 200, to: 210 };
    const other = { ...b, who: 'RG' };
    const groups = groupBroken([b, other, later, { ...b, rule: 'R9' }]);
    expect(groups.map((g) => `${g.rule} ${g.who} ${g.spans.length}`)).toEqual([
      'R5 LG 2',
      'R5 RG 1',
      'R9 LG 1',
    ]);
    expect(brokenLabel(groups[0]!, 45)).toBe(
      'R5  LG  2 times, +1.00 to +2.75 s  blockers have a man',
    );
  });
});

describe('the men followed', () => {
  it('hands out the first colour nobody has', () => {
    expect(freeColour({})).toBe(0);
    expect(freeColour({ QB: 0, RB: 2 })).toBe(1);
    const all = Object.fromEntries(TRACK_COLOURS.map((_, i) => [`M${i}`, i]));
    expect(freeColour(all)).toBe(0);
  });

  it('keeps them, and their colours, in the URL', () => {
    const o = downsOptions(new URLSearchParams('page=downs&track=QB:0,RB:2'));
    expect(o.track).toEqual({ QB: 0, RB: 2 });
    expect(downsHref(o)).toContain('&track=QB:0,RB:2');
    expect(parseTrack('QB:0,RB:99,:1,CB')).toEqual({ QB: 0 });
    expect(trackParam({})).toBe('');
  });
});

describe('clicking a man', () => {
  it('ticks him with the first free colour, and unticks him', () => {
    expect(toggled({ QB: 0, RB: 2 }, 'X')).toEqual({ QB: 0, RB: 2, X: 1 });
    expect(toggled({ QB: 0, RB: 2 }, 'QB')).toEqual({ RB: 2 });
  });

  it('picks the nearest man within reach, or nobody', () => {
    const men = [
      { slot: 'QB', x: 100, y: 100 },
      { slot: 'RB', x: 108, y: 100 },
    ];
    expect(nearest(men, [103, 100], 12)).toBe('QB');
    expect(nearest(men, [106, 101], 12)).toBe('RB');
    expect(nearest(men, [140, 100], 12)).toBeUndefined();
  });
});
