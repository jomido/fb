import { describe, expect, it } from 'vite-plus/test';
import { fitFrame } from './frame';

describe('fitFrame', () => {
  it('scales whole and centres', () => {
    expect(fitFrame(1920, 1080)).toEqual({ scale: 3, x: 0, y: 0 });
    expect(fitFrame(2000, 1200)).toEqual({ scale: 3, x: 40, y: 60 });
  });
  it('takes the tighter axis', () => {
    expect(fitFrame(3000, 800)).toEqual({ scale: 2, x: 860, y: 40 });
  });
  it('never drops below 1', () => {
    expect(fitFrame(300, 200).scale).toBe(1);
  });
});
