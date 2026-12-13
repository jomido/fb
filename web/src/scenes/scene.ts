/** A scene: a Pixi container, a fixed-step update and a per-frame render. */

import type { Container } from 'pixi.js';

export type Scene = {
  readonly container: Container;
  step: (dt: number) => void;
  render: (alpha: number) => void;
  destroy: () => void;
};
