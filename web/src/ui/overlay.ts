/**
 * The help overlay: a '? help' button in the bottom-right corner, and a
 * full-frame panel that ? (or a click) opens and ? or Esc closes. While it is
 * open the scene should ignore its own keys (`step` says so).
 */

import { Container, Graphics } from 'pixi.js';
import { type Keys, justPressed } from '../core/keys';
import { m5x7, m6x11 } from '../gfx/fonts';
import { createLabel } from '../gfx/label';
import { ramp } from '../gfx/palette';
import { lineWidth } from '../gfx/text';
import { type HelpSection, helpColumns } from './help';

const MARGIN = 16;
const GAP = 16;

export type HelpOverlay = {
  readonly view: Container;
  /** Handle ? and Esc for this step; true while the help is open. */
  step: () => boolean;
};

export const createHelpOverlay = (
  keys: Keys,
  width: number,
  height: number,
  sections: readonly HelpSection[],
): HelpOverlay => {
  const view = new Container();

  const button = createLabel(m5x7, '? help', { color: ramp('ash', 2) });
  button.view.position.set(width - MARGIN - button.view.width, height - MARGIN - m5x7.lineHeight);
  button.view.eventMode = 'static';
  button.view.cursor = 'pointer';

  const panel = new Container();
  const backdrop = new Graphics().rect(0, 0, width, height).fill(ramp('ink', 0));
  const title = createLabel(m6x11, 'Help', { color: ramp('ash', 4) });
  title.view.position.set(MARGIN, MARGIN);
  const columns = helpColumns(sections);
  const keyCol = createLabel(m5x7, columns.keys, { color: ramp('olive', 4) });
  const doesCol = createLabel(m5x7, columns.does, { color: ramp('ash', 3) });
  const keyWidth = Math.max(...columns.keys.split('\n').map((l) => lineWidth(m5x7, l)));
  keyCol.view.position.set(MARGIN, MARGIN + m6x11.lineHeight + 8);
  doesCol.view.position.set(MARGIN + keyWidth + GAP, MARGIN + m6x11.lineHeight + 8);
  const close = createLabel(m5x7, '? or esc to close', { color: ramp('ash', 2) });
  close.view.position.set(MARGIN, height - MARGIN - m5x7.lineHeight);
  panel.addChild(backdrop, title.view, keyCol.view, doesCol.view, close.view);
  panel.eventMode = 'static'; // a click on the panel closes it, and goes no further
  panel.visible = false;

  view.addChild(button.view, panel);

  let open = false;
  const show = (next: boolean): void => {
    open = next;
    panel.visible = open;
    button.view.visible = !open;
  };
  button.view.on('pointertap', () => show(true));
  panel.on('pointertap', () => show(false));

  return {
    view,
    step: () => {
      if (justPressed(keys, 'Slash')) show(!open);
      else if (open && justPressed(keys, 'Escape')) show(false);
      return open;
    },
  };
};
