import { describe, expect, it } from 'vite-plus/test';
import { centred } from './live';

describe('the down-time banner', () => {
  it('sits centred on a whole pixel', () => {
    expect(centred(640, 100)).toBe(270);
    expect(centred(640, 101)).toBe(269);
  });
});
