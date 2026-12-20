/**
 * THE LAB (dev only, never shipped): pages for judging art before it goes
 * in the game. `vp dev`, then /lab.html. The production build takes only
 * index.html, so nothing here reaches players.
 *
 * Pages, picked by ?page= from the nav: team logos (the default; logos.ts),
 * the field (field.ts), the players (players.ts), any down of the library (downs.ts) and how its
 * games' scores went (scores.ts). Art is shown at whole multiples
 * of the device pixel, as the stage scales it. G toggles grayscale everywhere, for the
 * value check. Plain DOM and 2D canvas: a quarantined view, not the game.
 */

import { ramp } from '../gfx/palette';
import { LOGOS } from '../teams/logos/logo';
import { ART, css, el, link, typing } from './dom';
import { fieldHref, renderField } from './field';
import { renderDetail, renderGrid } from './logos';
import { renderDowns } from './downs';
import { queryOf } from './scorelines';
import { renderScores } from './scores';
import { parseParams } from './playback';
import { playerOptions, renderPlayers } from './players';

const PAGES = {
  logos: 'Logos',
  field: 'Field',
  players: 'Players',
  downs: 'Downs',
  scores: 'Scores',
} as const;
type Page = keyof typeof PAGES;

const nav = (current: Page): HTMLElement => {
  const bar = el('div', { display: 'flex', gap: '16px', marginBottom: '16px' });
  for (const [page, title] of Object.entries(PAGES) as [Page, string][]) {
    const a = link(page === 'logos' ? '?' : `?page=${page}`);
    a.textContent = title;
    a.style.color = css(page === current ? ramp('ash', 4) : ramp('ash', 2));
    if (page === current) a.style.textDecoration = 'underline';
    bar.append(a);
  }
  return bar;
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
  const params = new URLSearchParams(location.search);
  const wanted = params.get('page') ?? '';
  const page: Page = wanted in PAGES ? (wanted as Page) : 'logos';
  root.append(nav(page));
  if (page === 'players') renderPlayers(root, playerOptions(params));
  else if (page === 'downs') void renderDowns(root, parseParams(params));
  else if (page === 'scores') void renderScores(root, queryOf(params));
  else if (page === 'field') {
    const asked = Number(params.get('scale'));
    const scale = [1, 2, 3].includes(asked) ? asked : 2;
    const seed = Number.parseInt(params.get('seed') ?? '', 10) || 1;
    renderField(root, scale, seed);
    addEventListener('keydown', (e) => {
      if (typing(e)) return;
      if (e.key.toLowerCase() === 'r') location.search = fieldHref(scale, seed + 1);
    });
  } else {
    const asked = params.get('team')?.toUpperCase() ?? '';
    if (asked in LOGOS) renderDetail(root, asked);
    else renderGrid(root);
  }
  let gray = false;
  addEventListener('keydown', (e) => {
    if (typing(e)) return;
    if (e.key.toLowerCase() !== 'g') return;
    gray = !gray;
    const art = document.getElementById(ART);
    if (art) art.style.filter = gray ? 'grayscale(1)' : '';
  });
};

main();
