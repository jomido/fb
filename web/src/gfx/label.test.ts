import { describe, expect, it } from 'vite-plus/test';
import { m5x7 } from './fonts';
import { createLabel, maskPixels } from './label';
import { ramp } from './palette';
import { lineWidth } from './text';

describe('maskPixels', () => {
  it('paints ink in the colour, alpha 0 or 255 only', () => {
    const px = maskPixels({ width: 2, height: 1, bits: new Uint8Array([1, 0]) }, ramp('ash', 4));
    expect([...px]).toEqual([255, 255, 255, 255, 0, 0, 0, 0]);
  });
  it('refuses off-palette colours', () => {
    expect(() => maskPixels({ width: 1, height: 1, bits: new Uint8Array([1]) }, 0x123456)).toThrow(
      /palette/,
    );
  });
});

describe('createLabel', () => {
  it('sizes to the text and re-renders on change', () => {
    const label = createLabel(m5x7, 'hi', { color: ramp('ash', 4) });
    const first = label.view.texture;
    expect(first.width).toBe(lineWidth(m5x7, 'hi'));
    expect(first.height).toBe(m5x7.ascent + m5x7.descent);
    label.set('hi');
    expect(label.view.texture).toBe(first);
    label.set('hello');
    expect(label.view.texture).not.toBe(first);
    expect(label.text).toBe('hello');
    label.destroy();
  });
  it('scales only by whole numbers', () => {
    expect(createLabel(m5x7, 'x', { color: ramp('ash', 4), scale: 3 }).view.scale.x).toBe(3);
    expect(() => createLabel(m5x7, 'x', { color: ramp('ash', 4), scale: 1.5 })).toThrow(
      /whole number/,
    );
  });
});
