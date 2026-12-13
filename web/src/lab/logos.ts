/** Lab page: every team logo in a grid; one in detail (?team=<abbr>). Rules: pixel-art.md section 10. */

import { ramp } from '../gfx/palette';
import { colourCounts, parsePixmap } from '../gfx/pixmap';
import { TEAM_COLOURS } from '../teams/colours';
import { LOGOS } from '../teams/logos/logo';
import { ART, css, drawMap, el, homeOf, link, swatch } from './dom';

const SCALES = [1, 2, 4, 8];
const BACKDROPS: [string, number][] = [
  ['grass', ramp('leaf', 2)],
  ['dark UI', ramp('ink', 0)],
  ['light UI', ramp('ash', 4)],
  ['path', ramp('clay', 4)],
];

/** Every logo at its smallest, each under its city (small, quiet) and nickname (larger, bright). */
export const renderGrid = (root: HTMLElement): void => {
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

export const renderDetail = (root: HTMLElement, abbr: string): void => {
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
