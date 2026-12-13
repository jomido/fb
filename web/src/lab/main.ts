/**
 * THE LAB (dev only, never shipped): a page for judging art before it goes
 * in the game. `vp dev`, then /lab.html. The production build takes only
 * index.html, so nothing here reaches players.
 *
 * The front page is every team logo in a grid at its smallest size (one
 * device pixel per art pixel), under the team's city and nickname. Clicking
 * one (?team=<abbr>) shows it in detail: whole multiples of the device pixel
 * (as the stage scales), on backgrounds the game will put it on, with the
 * colours it uses. G toggles grayscale everywhere, for the value check.
 * Plain DOM and 2D canvas: a quarantined view, not the game.
 */

import { RAMPS, type RampName, ramp } from '../gfx/palette';
import { type Pixmap, colourCounts, parsePixmap, pixmapRgba } from '../gfx/pixmap';
import { TEAM_COLOURS } from '../teams/colours';
import { LOGOS } from '../teams/logos/logo';

const SCALES = [1, 2, 4, 8];
const BACKDROPS: [string, number][] = [
  ['grass', ramp('leaf', 2)],
  ['dark UI', ramp('ink', 0)],
  ['light UI', ramp('ash', 4)],
  ['path', ramp('clay', 4)],
];

const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
const homeOf = (c: number): string => {
  for (const [name, colours] of Object.entries(RAMPS) as [RampName, readonly number[]][]) {
    const step = colours.indexOf(c);
    if (step >= 0) return `${name} ${step}`;
  }
  return '?';
};

const el = <K extends keyof HTMLElementTagNameMap>(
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
const drawMap = (map: Pixmap, scale: number): HTMLCanvasElement => {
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

const swatch = (c: number, label: string): HTMLElement => {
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

const ART = 'art';

const link = (href: string): HTMLAnchorElement => {
  const a = el('a', { color: 'inherit', textDecoration: 'none' });
  a.href = href;
  return a;
};

/** Every logo at its smallest, each under its city (small, quiet) and nickname (larger, bright). */
const renderGrid = (root: HTMLElement): void => {
  const grid = el('div', {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
    gap: '16px',
  });
  grid.id = ART;
  for (const [abbr, logo] of Object.entries(LOGOS)) {
    const card = link(`?team=${abbr}`);
    Object.assign(card.style, {
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: '2px',
      padding: '12px 8px',
      background: css(ramp('ink', 0)),
    });
    card.append(
      el('div', { fontSize: '11px', color: css(ramp('ash', 2)) }, logo.city),
      el(
        'div',
        { fontSize: '15px', fontWeight: 'bold', color: css(ramp('ash', 4)) },
        logo.nickname,
      ),
      el('div', { height: '8px' }),
      drawMap(parsePixmap(logo.rows, logo.legend), 1),
    );
    grid.append(card);
  }
  const head = el('h1', { fontSize: '18px', margin: '0 0 4px' }, 'Team logos');
  const sub = el(
    'div',
    { marginBottom: '12px', color: css(ramp('ash', 2)) },
    `${Object.keys(LOGOS).length} logos at one device pixel per art pixel · click one for detail · G toggles grayscale`,
  );
  root.append(head, sub, grid);
};

const renderDetail = (root: HTMLElement, abbr: string): void => {
  const logo = LOGOS[abbr]!;
  const map = parsePixmap(logo.rows, logo.legend);
  const team = TEAM_COLOURS[abbr];

  const back = link('?');
  Object.assign(back.style, { color: css(ramp('ash', 3)), display: 'block', marginBottom: '12px' });
  back.textContent = '< all teams';

  const art = el('div', {});
  art.id = ART;
  for (const [name, bg] of BACKDROPS) {
    const row = el('div', {
      display: 'flex',
      alignItems: 'flex-end',
      flexWrap: 'wrap',
      gap: '24px',
      padding: '16px',
      background: css(bg),
    });
    const ink = bg === ramp('ink', 0) ? ramp('ash', 3) : ramp('ink', 0);
    row.append(el('span', { color: css(ink), minWidth: '72px', alignSelf: 'flex-start' }, name));
    for (const s of SCALES) row.append(drawMap(map, s));
    art.append(row);
  }

  const used = colourCounts(map);
  const info = el('div', { marginTop: '16px', columns: '2', maxWidth: '520px' });
  info.append(el('div', { fontWeight: 'bold' }, `${used.length} colours`));
  for (const [c, n] of used) info.append(swatch(c, `${homeOf(c)}: ${n} px`));

  const head = el(
    'h1',
    { fontSize: '18px', margin: '0 0 4px' },
    `${logo.city} ${logo.nickname} (${abbr})`,
  );
  const sub = el(
    'div',
    { marginBottom: '12px', color: css(ramp('ash', 2)) },
    `team colours: ${team ? `${team.primary} / ${team.secondary}` : 'none'} · scales are device pixels per art pixel (×${SCALES.join(', ×')}) · G toggles grayscale`,
  );
  root.append(back, head, sub, art, info);
};

const main = (): void => {
  Object.assign(document.body.style, {
    margin: '0',
    padding: '16px',
    background: css(ramp('ink', 1)),
    color: css(ramp('ash', 4)),
    font: '13px ui-monospace, monospace',
  });
  const root = el('div');
  document.body.append(root);
  const asked = new URLSearchParams(location.search).get('team')?.toUpperCase() ?? '';
  if (asked in LOGOS) renderDetail(root, asked);
  else renderGrid(root);
  let gray = false;
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'g') return;
    gray = !gray;
    const art = document.getElementById(ART);
    if (art) art.style.filter = gray ? 'grayscale(1)' : '';
  });
};

main();
