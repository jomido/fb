/** Lab helpers: plain DOM and 2D canvas, a quarantined view (never the game's renderer). */

import { RAMPS, type RampName, ramp } from '../gfx/palette';
import { type Pixmap, pixmapRgba } from '../gfx/pixmap';

/** Whether a key went to a text box or list, which keeps its keys (a page's shortcuts wait). */
export const typing = (e: KeyboardEvent): boolean =>
  e.target instanceof HTMLInputElement ||
  e.target instanceof HTMLSelectElement ||
  e.target instanceof HTMLTextAreaElement;

export const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
export const homeOf = (c: number): string => {
  for (const [name, colours] of Object.entries(RAMPS) as [RampName, readonly number[]][]) {
    const step = colours.indexOf(c);
    if (step >= 0) return `${name} ${step}`;
  }
  return '?';
};

export const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  style: Partial<CSSStyleDeclaration> = {},
  text = '',
): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  Object.assign(e.style, style);
  e.textContent = text;
  return e;
};

/** One device pixel per canvas pixel: the canvas is drawn at `scale`, then sized down by the DPR in CSS. */
export const drawMap = (map: Pixmap, scale: number): HTMLCanvasElement => {
  const canvas = el('canvas', {
    width: `${(map.width * scale) / devicePixelRatio}px`,
    height: `${(map.height * scale) / devicePixelRatio}px`,
    imageRendering: 'pixelated',
    display: 'block',
  });
  canvas.width = map.width * scale;
  canvas.height = map.height * scale;
  const small = document.createElement('canvas');
  small.width = map.width;
  small.height = map.height;
  small
    .getContext('2d')!
    .putImageData(
      new ImageData(new Uint8ClampedArray(pixmapRgba(map)), map.width, map.height),
      0,
      0,
    );
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(small, 0, 0, canvas.width, canvas.height);
  return canvas;
};

export const swatch = (c: number, label: string): HTMLElement => {
  const row = el('div', { display: 'flex', alignItems: 'center', gap: '8px', margin: '2px 0' });
  row.append(
    el('span', {
      width: '16px',
      height: '16px',
      background: css(c),
      outline: `1px solid ${css(ramp('ink', 2))}`,
    }),
    el('span', {}, label),
  );
  return row;
};

export const ART = 'art';

export const link = (href: string): HTMLAnchorElement => {
  const a = el('a', { color: 'inherit', textDecoration: 'none' });
  a.href = href;
  return a;
};
