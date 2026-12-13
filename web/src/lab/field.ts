/**
 * Lab page (?page=field): the football field, overhead (field/field.ts), at
 * each zoom level on trial. Each level is its own drawing at x1, shown in a
 * 640x360 window, the camera's view: scroll it to pan. The widest level
 * fits whole, placed in the frame where a live game would show it. `scale`
 * (?scale=1|2|3) is device pixels per art pixel, as the stage scales;
 * `seed` (?seed=) picks the grass, and R draws new grass.
 */

import { GAME_HEIGHT, GAME_WIDTH } from '../core/frame';
import {
  FIELD_SCALES,
  type FieldGeometry,
  drawField,
  fieldGeometry,
  midY,
  yardX,
} from '../field/field';
import { ramp } from '../gfx/palette';
import { type Pixmap, colourCounts } from '../gfx/pixmap';
import { ART, css, drawMap, el, homeOf, link, swatch } from './dom';

/** Where a field that fits sits in the frame: on a tile line, the space above for the scoreboard and feed. */
const FIELD_Y = 64;
const SCALES = [1, 2, 3];

const inFrame = (field: Pixmap): Pixmap => {
  const pixels: (number | null)[] = Array.from({ length: GAME_WIDTH * GAME_HEIGHT }, () =>
    ramp('ink', 0),
  );
  for (let y = 0; y < field.height; y++)
    for (let x = 0; x < field.width; x++)
      pixels[(FIELD_Y + y) * GAME_WIDTH + x] = field.pixels[y * field.width + x] ?? null;
  return { width: GAME_WIDTH, height: GAME_HEIGHT, pixels };
};

/** A frame-sized window onto a drawing, scrolled so (cx, cy) in art pixels starts in the middle. */
const camera = (map: Pixmap, scale: number, cx: number, cy: number): HTMLElement => {
  const css1 = scale / devicePixelRatio;
  const view = el('div', {
    width: `${GAME_WIDTH * css1}px`,
    height: `${GAME_HEIGHT * css1}px`,
    overflow: 'auto',
    outline: `1px solid ${css(ramp('ink', 2))}`,
  });
  view.append(drawMap(map, scale));
  requestAnimationFrame(() => {
    view.scrollLeft = (cx - GAME_WIDTH / 2) * css1;
    view.scrollTop = (cy - GAME_HEIGHT / 2) * css1;
  });
  return view;
};

const level = (g: FieldGeometry, scale: number, seed: number): HTMLElement => {
  const field = drawField(g, seed);
  const fits = field.width <= GAME_WIDTH && field.height + FIELD_Y <= GAME_HEIGHT;
  const shown = Math.round((GAME_WIDTH / g.yard) * 10) / 10;
  const box = el('div', { margin: '0 0 28px' });
  box.append(
    el('div', { fontSize: '15px', fontWeight: 'bold' }, `${g.yard} px per yard`),
    el(
      'div',
      { margin: '2px 0 8px', color: css(ramp('ash', 2)) },
      [
        `${field.width}x${field.height} (${field.width / 16}x${field.height / 16} tiles)`,
        fits ? 'whole field on screen' : `${shown} yd across the screen; scroll to pan`,
        `lines ${g.line} px, numbers ${g.digits.width}x${g.digits.height}`,
        `${colourCounts(field).length} colours`,
      ].join(' · '),
    ),
    fits
      ? camera(inFrame(field), scale, GAME_WIDTH / 2, GAME_HEIGHT / 2)
      : camera(field, scale, yardX(g, 8), midY(g)),
  );
  return box;
};

/** The page's address for a scale and seed. */
export const fieldHref = (scale: number, seed: number): string =>
  `?page=field&scale=${scale}&seed=${seed}`;

export const renderField = (root: HTMLElement, scale: number, seed: number): void => {
  const geometries = FIELD_SCALES.map(fieldGeometry);
  const art = el('div');
  art.id = ART;
  art.append(...geometries.map((g) => level(g, scale, seed)));

  const pick = el('div', { display: 'flex', gap: '12px', marginBottom: '16px' });
  pick.append(el('span', { color: css(ramp('ash', 2)) }, 'device px per art px:'));
  for (const s of SCALES) {
    const a = link(fieldHref(s, seed));
    a.textContent = `x${s}`;
    a.style.color = css(s === scale ? ramp('ash', 4) : ramp('ash', 2));
    if (s === scale) a.style.textDecoration = 'underline';
    pick.append(a);
  }
  const reseed = link(fieldHref(scale, seed + 1));
  reseed.textContent = `seed ${seed}: new grass (R)`;
  reseed.style.color = css(ramp('ash', 3));
  reseed.style.marginLeft = '16px';
  pick.append(reseed);

  // The closest level draws the most; list its colours.
  const used = colourCounts(drawField(geometries.at(-1)!, seed));
  const info = el('div', { columns: '2', maxWidth: '520px' });
  info.append(
    el(
      'div',
      { fontWeight: 'bold' },
      `${used.length} colours (at ${FIELD_SCALES.at(-1)} px per yard)`,
    ),
  );
  for (const [c] of used) info.append(swatch(c, homeOf(c)));

  root.append(
    el('h1', { fontSize: '18px', margin: '0 0 4px' }, 'Field'),
    el(
      'div',
      { marginBottom: '12px', color: css(ramp('ash', 2)) },
      'the tactical region, overhead, at each zoom level on trial: each level is its own drawing at x1, never a scaled one · each window is the 640x360 frame · the seed puts each tuft and dandelion in the same place at every level · G toggles grayscale',
    ),
    pick,
    art,
    info,
  );
};
