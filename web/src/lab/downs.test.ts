import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vite-plus/test';
import { downsHref, downsOptions, found, names, realLabel, slug } from './downs';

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

  it('gives every contract play its own slug', () => {
    const path = new URL('../../../server/src/fb/nfl/contract.json', import.meta.url);
    const ids = (JSON.parse(readFileSync(path, 'utf8')) as { id: string }[]).map((p) => p.id);
    expect(new Set(ids.map(slug)).size).toBe(ids.length);
  });
});
