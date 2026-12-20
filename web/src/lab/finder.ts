/**
 * The Downs page's search panel (DOM): a list for each facet of lab/search.ts, by group,
 * each value with its count under the other picks; words for the play's text; and the
 * downs found, which a click shows. The search itself is pure (lab/search.ts).
 */

import { ramp } from '../gfx/palette';
import { css, el } from './dom';
import {
  FACETS,
  GAME_FACET,
  GROUPS,
  type Found,
  type Search,
  optionsOf,
  prepare,
  run,
  searching,
} from './search';
import { type DownEntry, type GameOut, gameLabel } from './situation';
import { clockText, downText, quarterText } from '../live/state';

/** Downs listed at once: the rest are walked to with previous and next. */
const LISTED = 400;

export type Finder = {
  readonly element: HTMLElement;
  /** The downs the search finds, in the library's order (all of them with no search). */
  readonly hits: () => readonly DownEntry[];
  /** Mark the down shown, if it was found. */
  readonly showing: (game: string, seq: number) => void;
  /** Search for this game's downs, the other picks kept. */
  readonly searchGame: (game: string) => void;
};

const boxStyle = {
  background: css(ramp('ink', 2)),
  color: css(ramp('ash', 4)),
  border: `1px solid ${css(ramp('ink', 3))}`,
  font: 'inherit',
};

/** A found down in the list: 'wk 3 KIN@CAP  Q2 3:12  3rd & 4  the play'. */
const hitLabel = (e: DownEntry, game: GameOut | undefined): string => {
  const when =
    e.qtr === null ? '' : `${quarterText(e.qtr)} ${e.clock === null ? '' : clockText(e.clock)}`;
  const down = e.down.down === null ? '' : downText(e.down.down, e.down.distance);
  return [game ? gameLabel(game).replace('  ', ' ') : e.game, when, down, e.text]
    .filter(Boolean)
    .join('  ');
};

export const createFinder = (
  entries: readonly DownEntry[],
  games: readonly GameOut[],
  start: Search,
  /** The search changed (to keep it in the URL). */
  onSearch: (s: Search) => void,
  /** A found down was picked. */
  onPick: (e: DownEntry) => void,
): Finder => {
  const prepared = prepare(entries);
  const gameOf = new Map(games.map((g) => [g.ref, g]));
  const gameRank = new Map(games.map((g, i) => [g.ref, i]));
  /** A facet's value as offered: a game by its season, week and teams, not its ref. */
  const shown = (key: string, value: string): string => {
    const g = key === GAME_FACET ? gameOf.get(value) : undefined;
    return g ? `${g.season} ${gameLabel(g)}` : value;
  };
  let search = start;
  let found: Found = run(prepared, search);

  const element = el('div', { display: 'flex', flexDirection: 'column', gap: '6px' });
  const words = el('input', { ...boxStyle, width: '100%', boxSizing: 'border-box' });
  words.placeholder = "words in the play's text";
  words.value = search.text;
  const clear = el('button', { ...boxStyle, cursor: 'pointer', padding: '2px 8px' }, 'clear');
  const total = el('div', { color: css(ramp('ash', 3)) });
  const facets = el('div', { display: 'flex', flexDirection: 'column', gap: '4px' });
  const list = el('select', { ...boxStyle, width: '100%', flex: 'none' });
  list.size = 14;
  const head = el('div', { display: 'flex', gap: '8px', alignItems: 'center' });
  head.append(words, clear);
  element.append(head, total, list, facets);

  const pickers = new Map<string, HTMLSelectElement>();
  for (const { group, label } of GROUPS) {
    facets.append(el('div', { color: css(ramp('ash', 3)), marginTop: '6px' }, label));
    const grid = el('div', {
      display: 'grid',
      gridTemplateColumns: '11.5em 1fr',
      gap: '2px 8px',
      alignItems: 'center',
    });
    for (const f of FACETS.filter((x) => x.group === group)) {
      const s = el('select', { ...boxStyle, width: '100%' });
      s.addEventListener('change', () => {
        const picks = { ...search.picks };
        if (s.value === '') delete picks[f.key];
        else picks[f.key] = s.value;
        s.blur();
        update({ ...search, picks });
      });
      pickers.set(f.key, s);
      grid.append(el('span', { color: css(ramp('ash', 2)) }, f.label), s);
    }
    facets.append(grid);
  }

  const render = (): void => {
    for (const f of FACETS) {
      const s = pickers.get(f.key)!;
      const picked = search.picks[f.key] ?? null;
      const any = el('option', {}, 'any');
      any.value = '';
      const offered = optionsOf(f, found.counts.get(f.key) ?? new Map(), picked);
      if (f.key === GAME_FACET)
        // games in the library's order
        offered.sort((a, b) => (gameRank.get(a.value) ?? -1) - (gameRank.get(b.value) ?? -1));
      const options = offered.map((o) => {
        const opt = el('option', {}, `${shown(f.key, o.value)} (${o.count})`);
        opt.value = o.value;
        return opt;
      });
      s.replaceChildren(any, ...options);
      s.value = picked ?? '';
      s.style.color = css(picked === null ? ramp('ash', 4) : ramp('flame', 4));
    }
    const n = found.hits.length;
    total.textContent = searching(search)
      ? `${n} of ${entries.length} downs${n > LISTED ? `, the first ${LISTED} listed` : ''}`
      : `${entries.length} downs: pick to narrow`;
    list.replaceChildren(
      ...found.hits.slice(0, LISTED).map((i) => {
        const e = entries[i]!;
        const o = el('option', {}, hitLabel(e, gameOf.get(e.game)));
        o.value = String(i);
        return o;
      }),
    );
  };

  const update = (next: Search): void => {
    search = next;
    found = run(prepared, search);
    render();
    onSearch(search);
  };

  words.addEventListener('change', () => update({ ...search, text: words.value }));
  clear.addEventListener('click', () => {
    words.value = '';
    clear.blur();
    update({ picks: {}, text: '' });
  });
  list.addEventListener('change', () => {
    const e = entries[Number(list.value)];
    list.blur();
    if (e) onPick(e);
  });
  render();

  return {
    element,
    hits: () => found.hits.map((i) => entries[i]!),
    searchGame: (game) => update({ ...search, picks: { ...search.picks, [GAME_FACET]: game } }),
    showing: (game, seq) => {
      const i = found.hits.slice(0, LISTED).findIndex((h) => {
        const e = entries[h]!;
        return e.game === game && e.seq === seq;
      });
      list.selectedIndex = i;
    },
  };
};
