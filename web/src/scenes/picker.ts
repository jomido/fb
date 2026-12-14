/**
 * What the bare URL shows: the selected games, up/down to choose, left/right
 * for pace, T for down time in full, Enter to watch (or click a game), ? for help.
 * Starting a game is the shell's `start(search)`, which navigates.
 */

import { Container } from 'pixi.js';
import { type Keys, justPressed } from '../core/keys';
import { m5x7, m6x11 } from '../gfx/fonts';
import { type Label, createLabel } from '../gfx/label';
import { ramp } from '../gfx/palette';
import {
  type Game,
  type Picker,
  createPicker,
  gameTitle,
  moveCursor,
  paceLine,
  startSearch,
  stepSpeed,
  toggleTrim,
  windowStart,
} from '../live/picker';
import { PICKER_HELP } from '../ui/help';
import { createHelpOverlay } from '../ui/overlay';
import type { Scene } from './scene';

export type PickerDeps = {
  width: number;
  height: number;
  keys: Keys;
  /** null: the server could not be reached. */
  games: readonly Game[] | null;
  start: (search: string) => void;
};

const MARGIN = 16;
const LIST_TOP = 40;
const EMPTY_HINT =
  'No games selected yet.\n\nIn a terminal:\n  fb candidates --season 2025\n  fb select <game id>\n\nthen reload this page.';

type Row = { normal: Label; lit: Label };

const OFFLINE_HINT =
  "Can't reach the game server.\n\nStart both halves with  vp run dev\nthen reload this page.";

export const createPickerScene = ({
  width,
  height,
  keys,
  games: found,
  start,
}: PickerDeps): Scene => {
  const games = found ?? [];
  const container = new Container();
  const rowsFit = Math.floor((height - LIST_TOP - MARGIN * 2) / m5x7.lineHeight);
  let picker: Picker = createPicker(games);

  const title = createLabel(m6x11, 'Pick a game', { color: ramp('ash', 4) });
  title.view.position.set(MARGIN, MARGIN);
  const hint = createLabel(
    m5x7,
    games.length ? 'up/down  choose      enter  watch' : found ? EMPTY_HINT : OFFLINE_HINT,
    {
      color: ramp('ash', 2),
    },
  );
  hint.view.position.set(MARGIN, games.length ? height - MARGIN - m5x7.lineHeight * 2 : LIST_TOP);
  const pace = createLabel(m5x7, '', { color: ramp('olive', 4) });
  pace.view.position.set(MARGIN, height - MARGIN - m5x7.lineHeight);
  pace.view.visible = games.length > 0;
  container.addChild(title.view, hint.view, pace.view);

  const rows: Row[] = Array.from({ length: Math.min(rowsFit, games.length) }, (_, i) => {
    const row: Row = {
      normal: createLabel(m5x7, '', { color: ramp('ash', 3) }),
      lit: createLabel(m5x7, '', { color: ramp('flame', 4) }),
    };
    for (const label of [row.normal, row.lit]) {
      label.view.position.set(MARGIN, LIST_TOP + i * m5x7.lineHeight);
      label.view.eventMode = 'static';
      label.view.cursor = 'pointer';
      label.view.on('pointertap', () => {
        picker = { ...picker, index: windowStart(picker.index, games.length, rows.length) + i };
        go();
      });
      container.addChild(label.view);
    }
    return row;
  });

  const paint = (): void => {
    const first = windowStart(picker.index, games.length, rows.length);
    rows.forEach((row, i) => {
      const g = games[first + i]!;
      const lit = first + i === picker.index;
      row.normal.set(`  ${gameTitle(g)}`);
      row.lit.set(`> ${gameTitle(g)}`);
      row.normal.view.visible = !lit;
      row.lit.view.visible = lit;
    });
    pace.set(paceLine(picker));
  };

  const go = (): void => {
    const search = startSearch(picker);
    if (search) start(search);
  };

  const help = createHelpOverlay(keys, width, height, PICKER_HELP);
  container.addChild(help.view);

  paint();
  return {
    container,
    step: () => {
      if (help.step()) return;
      const before = picker;
      if (justPressed(keys, 'ArrowUp', 'KeyW')) picker = moveCursor(picker, -1);
      if (justPressed(keys, 'ArrowDown', 'KeyS')) picker = moveCursor(picker, 1);
      if (justPressed(keys, 'ArrowLeft', 'KeyA')) picker = stepSpeed(picker, -1);
      if (justPressed(keys, 'ArrowRight', 'KeyD')) picker = stepSpeed(picker, 1);
      if (justPressed(keys, 'KeyT')) picker = toggleTrim(picker);
      if (picker !== before) paint();
      if (justPressed(keys, 'Enter', 'Space')) go();
    },
    render: () => {},
    destroy: () => container.destroy({ children: true }),
  };
};
