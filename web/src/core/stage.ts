/**
 * THE STAGE: the Pixi application, its canvas sized in PHYSICAL pixels, and
 * a root container integer-scaled to fit (core/frame.ts).
 *
 * The canvas's backing store is its box in DEVICE pixels with renderer
 * resolution 1, so to Pixi a pixel IS a physical pixel and one art pixel is
 * a whole number of them on every display: no smoothing at fractional
 * devicePixelRatios, no ratio to thread through filters.
 */

import { Application, Container, Graphics, TextureSource } from 'pixi.js';
import { ramp } from '../gfx/palette';
import { GAME_HEIGHT, GAME_WIDTH, fitFrame } from './frame';

export type StageOptions = {
  width?: number;
  height?: number;
  background?: number;
  parent?: HTMLElement;
};

export type Stage = {
  readonly app: Application;
  /** Everything drawn in art pixels goes under this. */
  readonly root: Container;
  readonly width: number;
  readonly height: number;
  destroy: () => void;
};

/** A measured device-pixel size, accepted only where it agrees with the ratio
 * (an emulated ratio leaves the box reporting the real display's). */
const physical = (box: number | undefined, css: number, dpr: number): number =>
  Math.max(1, Math.round(box !== undefined && Math.abs(box - css * dpr) <= 1 ? box : css * dpr));

export const createStage = async (options: StageOptions = {}): Promise<Stage> => {
  const width = options.width ?? GAME_WIDTH;
  const height = options.height ?? GAME_HEIGHT;
  const background = options.background ?? ramp('ink', 0);
  const parent = options.parent ?? document.body;

  TextureSource.defaultOptions.scaleMode = 'nearest';
  const app = new Application();
  await app.init({
    preference: 'webgl',
    background,
    antialias: false,
    roundPixels: true,
    accessibilityOptions: { activateOnTab: false },
  });

  const canvas = app.canvas;
  Object.assign(canvas.style, {
    display: 'block',
    width: '100vw',
    height: '100vh',
    imageRendering: 'pixelated',
  });
  parent.appendChild(canvas);

  const root = new Container();
  const mask = new Graphics().rect(0, 0, width, height).fill(0xffffff); // palette-exempt: a mask is never drawn
  root.addChild(new Graphics().rect(0, 0, width, height).fill(background));
  root.mask = mask;
  app.stage.addChild(root, mask);

  const layout = (): void => {
    const fit = fitFrame(app.screen.width, app.screen.height, width, height);
    for (const c of [root, mask]) {
      c.scale.set(fit.scale);
      c.position.set(fit.x, fit.y);
    }
  };

  const fit = (boxW?: number, boxH?: number): void => {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = physical(boxW, rect.width, dpr);
    const h = physical(boxH, rect.height, dpr);
    if (canvas.width === w && canvas.height === h) return;
    app.renderer.resize(w, h, 1);
    layout();
    app.render(); // a resized canvas is cleared; redraw now or a drag flickers
  };

  const observer = new ResizeObserver((entries) => {
    const box = entries[0]?.devicePixelContentBoxSize?.[0];
    fit(box?.inlineSize, box?.blockSize);
  });
  const onWindowResize = (): void => fit();
  try {
    observer.observe(canvas, { box: 'device-pixel-content-box' });
  } catch {
    observer.observe(canvas);
  }
  window.addEventListener('resize', onWindowResize);

  // The ratio itself can change with no box change (window dragged to
  // another display, emulation): a property read per frame catches it.
  let ratio = window.devicePixelRatio;
  const watchRatio = (): void => {
    if (window.devicePixelRatio === ratio) return;
    ratio = window.devicePixelRatio;
    fit();
  };
  app.ticker.add(watchRatio);

  fit();
  layout();

  return {
    app,
    root,
    width,
    height,
    destroy: () => {
      observer.disconnect();
      window.removeEventListener('resize', onWindowResize);
      app.ticker.remove(watchRatio);
      app.destroy({ removeView: true }, { children: true });
    },
  };
};
