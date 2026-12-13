/**
 * PIXEL TEXT, the shell: a laid-out mask (gfx/text.ts) becomes a texture in
 * one palette colour, alpha 0 or 1, sampled nearest. Labels re-render only
 * when their text changes, and scale only by whole numbers.
 */

import { BufferImageSource, Sprite, Texture } from 'pixi.js';
import { inPalette } from './palette';
import { type PixelFont, type TextMask, type TextOptions, layoutText } from './text';

/** RGBA bytes for a mask in one colour. Pure. Throws on an off-palette colour. */
export const maskPixels = (mask: TextMask, color: number): Uint8Array => {
  if (!inPalette(color))
    throw new Error(`0x${color.toString(16).padStart(6, '0')} is not a palette colour`);
  const r = (color >> 16) & 0xff;
  const g = (color >> 8) & 0xff;
  const b = color & 0xff;
  const out = new Uint8Array(mask.bits.length * 4);
  for (let i = 0; i < mask.bits.length; i++) {
    if (!mask.bits[i]) continue;
    out[i * 4] = r;
    out[i * 4 + 1] = g;
    out[i * 4 + 2] = b;
    out[i * 4 + 3] = 255;
  }
  return out;
};

export const maskTexture = (mask: TextMask, color: number): Texture =>
  new Texture({
    source: new BufferImageSource({
      resource: maskPixels(mask, color),
      width: mask.width,
      height: mask.height,
      format: 'rgba8unorm',
      scaleMode: 'nearest',
    }),
  });

export type LabelOptions = TextOptions & {
  color: number;
  /** Whole-number scale, default 1. */
  scale?: number;
};

export type Label = {
  readonly view: Sprite;
  readonly text: string;
  set: (text: string) => void;
  destroy: () => void;
};

export const createLabel = (font: PixelFont, text: string, options: LabelOptions): Label => {
  const { color, scale = 1, ...layout } = options;
  if (!Number.isInteger(scale) || scale < 1)
    throw new Error(`label scale must be a whole number >= 1, got ${scale}`);
  const view = new Sprite();
  view.scale.set(scale);
  view.roundPixels = true;
  let current = '';

  const set = (next: string): void => {
    if (next === current && view.texture !== Texture.EMPTY) return;
    current = next;
    const old = view.texture;
    view.texture = maskTexture(layoutText(font, next, layout), color);
    if (old !== Texture.EMPTY) old.destroy(true);
  };

  set(text);
  return {
    view,
    get text() {
      return current;
    },
    set,
    destroy: () => {
      const tex = view.texture;
      view.destroy();
      if (tex !== Texture.EMPTY) tex.destroy(true);
    },
  };
};
