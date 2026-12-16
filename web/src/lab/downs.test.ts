import { describe, expect, it } from 'vite-plus/test';
import { downsHref, downsOptions, found, realLabel } from './downs';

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
    expect(downsHref(o)).toContain('&find=chain%20pick');
  });
});
