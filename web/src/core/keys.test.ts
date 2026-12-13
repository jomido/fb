import { describe, expect, it } from 'vite-plus/test';
import {
  axis,
  clearKeys,
  createKeys,
  endKeyStep,
  isDown,
  justPressed,
  pressKey,
  releaseKey,
} from './keys';

describe('keys', () => {
  it('tracks held keys', () => {
    const k = createKeys();
    pressKey(k, 'KeyA');
    expect(isDown(k, 'KeyA')).toBe(true);
    releaseKey(k, 'KeyA');
    expect(isDown(k, 'KeyA')).toBe(false);
  });
  it('reports a press to exactly one step', () => {
    const k = createKeys();
    pressKey(k, 'Space');
    expect(justPressed(k, 'Space')).toBe(true);
    endKeyStep(k);
    expect(justPressed(k, 'Space')).toBe(false);
    expect(isDown(k, 'Space')).toBe(true);
  });
  it('does not re-press a held key', () => {
    const k = createKeys();
    pressKey(k, 'Space');
    endKeyStep(k);
    pressKey(k, 'Space');
    expect(justPressed(k, 'Space')).toBe(false);
  });
  it('combines an axis', () => {
    const k = createKeys();
    pressKey(k, 'ArrowRight');
    expect(axis(k, ['ArrowLeft'], ['ArrowRight'])).toBe(1);
    pressKey(k, 'ArrowLeft');
    expect(axis(k, ['ArrowLeft'], ['ArrowRight'])).toBe(0);
  });
  it('clears everything', () => {
    const k = createKeys();
    pressKey(k, 'KeyA');
    clearKeys(k);
    expect(isDown(k, 'KeyA') || justPressed(k, 'KeyA')).toBe(false);
  });
});
