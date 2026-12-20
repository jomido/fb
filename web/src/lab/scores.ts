/**
 * THE SCORES PAGE (`?page=scores`): how games' scores went, a grid of them to scan. Picks
 * N games of the library at random (by seed, so a link shows the same games), those whose
 * final scores are in the bands asked; each a chart of the margin against the game clock
 * (lab/scorelines.ts has the maths), or the two teams' tracks of scores joined in the
 * order scored (`view=tracks`), and its scores in order. Reads `scores.json`, which
 * `fb library` writes. SVG in palette colours: a dev view, not the game's art.
 *
 * A star marks a game notable, with a note; `notable only` shows every marked game.
 * The list is notable.json beside the library, kept by the dev server
 * (scripts/notable.ts), so it outlasts the browser.
 */

import {
  EMPTY,
  NOTABLE_FILE,
  type Notable,
  isMarked,
  noteOf,
  notableOf,
  toggle,
  withNote,
} from '../../scripts/notable';
import { ramp } from '../gfx/palette';
import { css, el, link, typing } from './dom';
import {
  type Band,
  type GameScores,
  type LibraryScores,
  MODES,
  type Mode,
  N_MAX,
  REGULATION,
  QUARTER,
  type ScoresQuery,
  VIEWS,
  type View,
  clockLabel,
  dotsOf,
  elapsed,
  finalOf,
  knotsOf,
  labelOf,
  linesOf,
  marginExtent,
  matching,
  overtimeRoom,
  queryParams,
  runsOf,
  sample,
  sampleCurve,
  scoreExtent,
  spreadOf,
  wentToOvertime,
  xOf,
} from './scorelines';
import { LIBRARY, load } from './situation';

const MODE_NAMES: Record<Mode, string> = {
  split: 'mirrored',
  lead: 'leader climbs',
  cross: 'home up, away down',
};

const VIEW_NAMES: Record<View, string> = { margin: 'margin', tracks: 'tracks' };

const COLOURS = {
  home: ramp('sky', 3),
  away: ramp('flame', 1),
  level: ramp('plum', 3),
  homeGap: ramp('sky', 1),
  awayGap: ramp('brick', 0),
  ground: ramp('ink', 0),
  overtime: ramp('ink', 1),
  grid: ramp('ink', 1),
  zero: ramp('ash', 0),
  faint: ramp('ash', 1),
  text: ramp('ash', 3),
  path: ramp('ash', 1),
  star: ramp('flame', 4),
  track: ramp('ink', 2),
};

// The chart, in SVG units.
const REG_W = 272;
const OT_GAP = 4;
const OT_W = 44;
const W = REG_W + OT_GAP + OT_W;
const H = 128;
const PAD = 4;
const LINE = 1.5;
/** Seconds between samples of the curve: about one unit of width. */
const STEP = Math.round(REGULATION / REG_W);

const SVG = 'http://www.w3.org/2000/svg';
const svgEl = (tag: string, attrs: Record<string, string | number>): SVGElement => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};

const pointsAttr = (pts: readonly (readonly [number, number])[]): string =>
  pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

/** One game's chart: `extent` margin points from level to the top, shared by the grid. */
const chart = (g: GameScores, mode: Mode, extent: number): SVGElement => {
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%' });
  svg.style.display = 'block';
  const stage = g.game.stage;
  const otRoom = overtimeRoom(g);
  const x = (t: number): number => xOf(t, REG_W, OT_W, otRoom) + (t > REGULATION ? OT_GAP : 0);
  const half = H / 2 - PAD;
  const reach = extent * spreadOf(mode);
  const y = (v: number): number => H / 2 - (v / reach) * half;

  svg.append(svgEl('rect', { x: 0, y: 0, width: REG_W, height: H, fill: css(COLOURS.ground) }));
  svg.append(
    svgEl('rect', { x: REG_W + OT_GAP, y: 0, width: OT_W, height: H, fill: css(COLOURS.overtime) }),
  );
  if (!wentToOvertime(g)) {
    const t = svgEl('text', {
      x: REG_W + OT_GAP + OT_W / 2,
      y: H / 2 + 3,
      fill: css(COLOURS.faint),
      'font-size': 8,
      'text-anchor': 'middle',
    });
    t.textContent = 'no OT';
    svg.append(t);
  }
  for (let q = 1; q < 4; q++) {
    const qx = (q * QUARTER * REG_W) / REGULATION;
    svg.append(
      svgEl('line', { x1: qx, x2: qx, y1: 0, y2: H, stroke: css(COLOURS.grid), 'stroke-width': 1 }),
    );
  }
  for (let m = 7; m <= extent; m += 7) {
    for (const v of [m, -m]) {
      const gy = y(v * spreadOf(mode));
      svg.append(
        svgEl('line', {
          x1: 0,
          x2: W,
          y1: gy,
          y2: gy,
          stroke: css(COLOURS.grid),
          'stroke-width': 0.5,
        }),
      );
    }
  }
  svg.append(
    svgEl('line', {
      x1: 0,
      x2: W,
      y1: H / 2,
      y2: H / 2,
      stroke: css(COLOURS.zero),
      'stroke-width': 0.75,
      'stroke-dasharray': '2 2',
    }),
  );

  const samples = sampleCurve(knotsOf(g), STEP);
  const at = (d: number): { home: number; away: number } => linesOf(d, mode);
  // Level where the gap is narrower than a line: the lines show as one, purple.
  const unitGap = ((at(1).home - at(1).away) / reach) * half;
  const runs = runsOf(samples, LINE / unitGap);
  for (const run of runs) {
    if (run.lead === 0) continue;
    const top = run.knots.map((k) => [x(k.t), y(at(k.d).home)] as const);
    const bottom = run.knots.map((k) => [x(k.t), y(at(k.d).away)] as const).reverse();
    svg.append(
      svgEl('polygon', {
        points: pointsAttr([...top, ...bottom]),
        fill: css(run.lead > 0 ? COLOURS.homeGap : COLOURS.awayGap),
      }),
    );
  }
  const line = (side: 'home' | 'away'): SVGElement =>
    svgEl('polyline', {
      points: pointsAttr(samples.map((k) => [x(k.t), y(at(k.d)[side])] as const)),
      fill: 'none',
      stroke: css(COLOURS[side]),
      'stroke-width': LINE,
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round',
    });
  svg.append(line('away'), line('home'));
  for (const run of runs) {
    if (run.lead !== 0) continue;
    const ends = run.knots.length < 2 ? [run.knots[0]!, run.knots[0]!] : run.knots;
    svg.append(
      svgEl('polyline', {
        points: pointsAttr(
          ends.map((k) => [x(k.t), y((at(k.d).home + at(k.d).away) / 2)] as const),
        ),
        fill: 'none',
        stroke: css(COLOURS.level),
        'stroke-width': LINE + 0.5,
        'stroke-linecap': 'round',
      }),
    );
  }

  // A dot on the scorer's line at each score, its moment and the score on hover.
  const { home, away } = g.game;
  for (let i = 1; i < g.points.length; i++) {
    const p = g.points[i]!;
    const before = g.points[i - 1]!;
    const side = p.home !== before.home ? 'home' : p.away !== before.away ? 'away' : null;
    if (side === null) continue;
    const d = p.home - p.away;
    const dot = svgEl('circle', {
      cx: x(elapsed(p, stage)),
      cy: y(at(d)[side]),
      r: 2,
      fill: css(COLOURS[side]),
      stroke: css(COLOURS.ground),
      'stroke-width': 0.75,
    });
    const title = svgEl('title', {});
    title.textContent = `${clockLabel(p)}  ${home.abbr} ${p.home} - ${p.away} ${away.abbr}`;
    dot.append(title);
    svg.append(dot);
  }
  return svg;
};

/**
 * One game's tracks: home's on the left, away's on the right, its score up from the
 * bottom row (`top` at the top, shared by the grid); a dot at each score on the scorer's
 * track and a line from each dot to the next, bowed out beside the track between two
 * scores in a row by one team. Overtime's dots are ringed in purple.
 */
const tracks = (g: GameScores, top: number): SVGElement => {
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%' });
  svg.style.display = 'block';
  const base = H - 14;
  const y = (score: number): number => base - (score / top) * (base - PAD - 2);
  const trackX = { home: W / 3, away: (2 * W) / 3 };
  svg.append(svgEl('rect', { x: 0, y: 0, width: W, height: H, fill: css(COLOURS.ground) }));
  for (let m = 0; m <= top; m += 7) {
    svg.append(
      svgEl('line', {
        x1: 18,
        x2: W,
        y1: y(m),
        y2: y(m),
        stroke: css(m === 0 ? COLOURS.zero : COLOURS.grid),
        'stroke-width': m === 0 ? 0.75 : 0.5,
      }),
    );
    const label = svgEl('text', {
      x: 14,
      y: y(m) + 3,
      fill: css(COLOURS.faint),
      'font-size': 8,
      'text-anchor': 'end',
    });
    label.textContent = String(m);
    svg.append(label);
  }
  for (const side of ['home', 'away'] as const) {
    svg.append(
      svgEl('line', {
        x1: trackX[side],
        x2: trackX[side],
        y1: PAD,
        y2: base,
        stroke: css(COLOURS.track),
        'stroke-width': 1,
      }),
    );
    const name = svgEl('text', {
      x: trackX[side],
      y: H - 3,
      fill: css(COLOURS[side]),
      'font-size': 9,
      'font-weight': 'bold',
      'text-anchor': 'middle',
    });
    name.textContent = g.game[side].abbr;
    svg.append(name);
  }
  const dots = dotsOf(g);
  // From each dot to the next: straight across, or bowed out from its own track when a
  // team scores twice in a row, so the step shows beside the track instead of on it.
  const outward = { home: -1, away: 1 };
  let path = '';
  dots.forEach((d, i) => {
    const x = trackX[d.side];
    const dy = y(d.score);
    const prev = i > 0 ? dots[i - 1] : undefined;
    if (prev === undefined) path += `M${x.toFixed(1)},${dy.toFixed(1)}`;
    else if (prev.side !== d.side) path += ` L${x.toFixed(1)},${dy.toFixed(1)}`;
    else {
      const py = y(prev.score);
      const bow = Math.min(12, 3 + (py - dy) * 0.4);
      const cx = x + outward[d.side] * bow * 2; // a quadratic peaks halfway to its control
      path += ` Q${cx.toFixed(1)},${((py + dy) / 2).toFixed(1)} ${x.toFixed(1)},${dy.toFixed(1)}`;
    }
  });
  svg.append(
    svgEl('path', {
      d: path,
      fill: 'none',
      stroke: css(COLOURS.path),
      'stroke-width': 1,
      'stroke-linejoin': 'round',
    }),
  );
  const { home, away } = g.game;
  dots.forEach((d, i) => {
    const dot = svgEl('circle', {
      cx: trackX[d.side],
      cy: y(d.score),
      r: 2.5,
      fill: css(COLOURS[d.side]),
      stroke: css(d.at.qtr > 4 ? COLOURS.level : COLOURS.ground),
      'stroke-width': d.at.qtr > 4 ? 1.25 : 0.75,
    });
    const title = svgEl('title', {});
    title.textContent = `${i + 1}. ${clockLabel(d.at)}  ${home.abbr} ${d.at.home} - ${d.at.away} ${away.abbr}`;
    dot.append(title);
    svg.append(dot);
  });
  return svg;
};

/** A card's star and note, and what marking it does. */
type Marking = {
  readonly marked: boolean;
  readonly note: string;
  readonly onToggle: () => void;
  readonly onNote: (note: string) => void;
};

const card = (g: GameScores, drawn: SVGElement, mark: Marking): HTMLElement => {
  const box = el('div', {
    background: css(COLOURS.ground),
    padding: '6px 8px 8px',
    outline: `1px solid ${css(ramp('ink', 2))}`,
  });
  const f = finalOf(g);
  const head = el('div', {
    display: 'flex',
    gap: '8px',
    alignItems: 'baseline',
    marginBottom: '4px',
  });
  const team = (abbr: string, score: number, colour: number): HTMLElement =>
    el('span', { color: css(colour), fontWeight: 'bold' }, `${abbr} ${score}`);
  // Its downs, the search narrowed to the game so the list holds only them.
  const to = link(`?page=downs&game=${g.game.ref}&f.game=${g.game.ref}`);
  to.title = 'its downs';
  to.append(
    team(g.game.home.abbr, f.home, COLOURS.home),
    el('span', { color: css(COLOURS.faint) }, ' - '),
    team(g.game.away.abbr, f.away, COLOURS.away),
  );
  const star = el(
    'button',
    {
      background: 'none',
      border: 'none',
      padding: '0',
      cursor: 'pointer',
      font: 'inherit',
      color: css(mark.marked ? COLOURS.star : COLOURS.faint),
    },
    mark.marked ? '★' : '☆',
  );
  star.title = mark.marked ? 'notable: unmark' : 'mark notable';
  star.addEventListener('click', mark.onToggle);
  head.append(
    star,
    to,
    el(
      'span',
      { color: css(COLOURS.faint), marginLeft: 'auto' },
      `${g.game.stage === 'regular' ? `week ${g.game.week}` : g.game.stage}${wentToOvertime(g) ? ' · OT' : ''}`,
    ),
  );
  box.append(head);
  if (mark.marked) {
    const note = el('input', {
      width: '100%',
      boxSizing: 'border-box',
      marginBottom: '4px',
      background: css(ramp('ink', 1)),
      color: css(COLOURS.text),
      border: `1px solid ${css(ramp('ink', 2))}`,
      font: 'inherit',
    });
    note.placeholder = 'why it is notable';
    note.value = mark.note;
    note.addEventListener('change', () => mark.onNote(note.value.trim()));
    box.append(note);
  }
  box.append(drawn);
  const changes = g.points.slice(0, -1).map((p) => `${p.home}-${p.away}`);
  box.append(
    el(
      'div',
      { color: css(COLOURS.text), marginTop: '4px', lineHeight: '1.4' },
      changes.join(' · '),
    ),
  );
  return box;
};

const number = (value: number | null, min: number, max: number): HTMLInputElement => {
  const i = el('input', {
    width: '4em',
    background: css(ramp('ink', 0)),
    color: css(COLOURS.text),
    border: `1px solid ${css(ramp('ink', 2))}`,
    font: 'inherit',
  });
  i.type = 'number';
  i.min = String(min);
  i.max = String(max);
  i.value = value === null ? '' : String(value);
  return i;
};

const intOrNull = (s: string): number | null => {
  const n = Number.parseInt(s, 10);
  return Number.isFinite(n) ? Math.max(0, n) : null;
};

export const renderScores = async (root: HTMLElement, first: ScoresQuery): Promise<void> => {
  const status = el('div', { color: css(COLOURS.faint), margin: '6px 0' }, 'loading the library…');
  root.append(status);
  const library = await load<LibraryScores>('scores.json');
  if (typeof library === 'string') {
    status.textContent = `${library} (scores.json is new: run fb library)`;
    return;
  }
  let q = first;
  const kept = await load<unknown>(NOTABLE_FILE);
  let notable: Notable = typeof kept === 'string' ? EMPTY : (notableOf(kept) ?? EMPTY);
  const trouble = el('div', { color: css(COLOURS.away), margin: '6px 0' });
  if (typeof kept === 'string') trouble.textContent = `notable games unreadable: ${kept}`;
  else if (notableOf(kept) === null)
    trouble.textContent = `${NOTABLE_FILE} is not a notable list: marking would replace it`;
  const save = async (next: Notable): Promise<void> => {
    notable = next;
    const r = await fetch(`${LIBRARY}${NOTABLE_FILE}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(next),
    }).catch((e: unknown) => String(e));
    trouble.textContent =
      typeof r === 'string' || !r.ok
        ? `notable games not saved: ${typeof r === 'string' ? r : `${r.status} ${await r.text()}`}`
        : '';
  };

  const controls = el('div', {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '16px',
    alignItems: 'center',
    marginBottom: '8px',
  });
  const n = number(q.n, 1, N_MAX);
  const bandInputs = (label: string, band: Band, colour: number) => {
    const min = number(band.min, 0, 99);
    const max = number(band.max, 0, 99);
    const box = el('label', { display: 'flex', gap: '4px', alignItems: 'center' });
    box.append(el('span', { color: css(colour) }, label), min, el('span', {}, 'to'), max);
    return { box, min, max };
  };
  const homeBand = bandInputs('home final', q.home, COLOURS.home);
  const awayBand = bandInputs('away final', q.away, COLOURS.away);
  const mode = el('select', {
    background: css(ramp('ink', 0)),
    color: css(COLOURS.text),
    font: 'inherit',
  });
  for (const m of MODES) {
    const o = el('option', {}, MODE_NAMES[m]);
    o.value = m;
    mode.append(o);
  }
  mode.value = q.mode;
  const view = el('select', {
    background: css(ramp('ink', 0)),
    color: css(COLOURS.text),
    font: 'inherit',
  });
  for (const v of VIEWS) {
    const o = el('option', {}, VIEW_NAMES[v]);
    o.value = v;
    view.append(o);
  }
  view.value = q.view;
  const viewBox = el('label', { display: 'flex', gap: '4px', alignItems: 'center' });
  viewBox.append(el('span', {}, 'view'), view);
  const shuffle = el('button', { font: 'inherit' }, 'shuffle (R)');
  const nBox = el('label', { display: 'flex', gap: '4px', alignItems: 'center' });
  nBox.append(el('span', {}, 'games'), n);
  const modeBox = el('label', { display: 'flex', gap: '4px', alignItems: 'center' });
  modeBox.append(el('span', {}, 'lines'), mode);
  const only = el('input');
  only.type = 'checkbox';
  only.checked = q.notable;
  const onlyBox = el('label', { display: 'flex', gap: '4px', alignItems: 'center' });
  const onlyText = el('span', { color: css(COLOURS.star) });
  onlyBox.append(only, onlyText);
  controls.append(viewBox, onlyBox, nBox, homeBand.box, awayBand.box, modeBox, shuffle);

  const legend = el('div', { color: css(COLOURS.faint), marginBottom: '8px' });
  const legendOf = (v: View): void => {
    const purple = v === 'margin' ? 'level' : 'overtime';
    const words =
      v === 'margin'
        ? '. The gap is the margin, shaded for the leader; a faint line every 7 points; quarters marked, overtime in the strip at the right.'
        : " (ringed). A dot at each score on the scorer's track, its score up the axis; the line joins the dots in the order scored.";
    legend.replaceChildren(
      el('span', { color: css(COLOURS.home) }, 'home'),
      el('span', {}, ', '),
      el('span', { color: css(COLOURS.away) }, 'away'),
      el('span', {}, ', '),
      el('span', { color: css(COLOURS.level) }, purple),
      el(
        'span',
        {},
        `${words} Scores read home-away. Hover a dot for its moment; a title opens its downs.`,
      ),
    );
  };
  const grid = el('div', {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
    gap: '12px',
  });
  status.remove();
  root.append(controls, legend, trouble, status, grid);

  const draw = (): void => {
    history.replaceState(null, '', `?${queryParams(q).toString()}`);
    onlyText.textContent = `notable only (${notable.games.length})`;
    nBox.style.opacity = q.notable ? '0.4' : '1';
    let shown: GameScores[];
    if (q.notable) {
      const byRef = new Map(library.games.map((g) => [g.game.ref, g]));
      const marked = [...notable.games].reverse(); // newest first
      const gone = marked.filter((m) => !byRef.has(m.game));
      shown = matching(
        marked.flatMap((m) => byRef.get(m.game) ?? []),
        q,
      );
      status.textContent =
        `${shown.length} of ${notable.games.length} notable games with final scores in the bands, newest marked first` +
        (gone.length ? `; not in the library: ${gone.map((m) => m.label).join('; ')}` : '');
    } else {
      const found = matching(library.games, q);
      shown = sample(found, q.n, q.seed);
      status.textContent = `${shown.length} of ${found.length} games with final scores in the bands (${library.games.length} in the library), seed ${q.seed}`;
    }
    const markingOf = (g: GameScores): Marking => ({
      marked: isMarked(notable, g.game.ref),
      note: noteOf(notable, g.game.ref),
      onToggle: () => {
        const entry = {
          game: g.game.ref,
          label: labelOf(g),
          note: '',
          marked: new Date().toISOString(),
        };
        void save(toggle(notable, entry));
        draw();
      },
      onNote: (note) => void save(withNote(notable, g.game.ref, note)),
    });
    legendOf(q.view);
    modeBox.style.display = q.view === 'margin' ? 'flex' : 'none';
    if (q.view === 'tracks') {
      const top = scoreExtent(shown);
      grid.replaceChildren(...shown.map((g) => card(g, tracks(g, top), markingOf(g))));
    } else {
      const extent = marginExtent(shown);
      grid.replaceChildren(...shown.map((g) => card(g, chart(g, q.mode, extent), markingOf(g))));
    }
  };
  const read = (): void => {
    q = {
      ...q,
      n: Math.min(N_MAX, Math.max(1, intOrNull(n.value) ?? q.n)),
      home: { min: intOrNull(homeBand.min.value), max: intOrNull(homeBand.max.value) },
      away: { min: intOrNull(awayBand.min.value), max: intOrNull(awayBand.max.value) },
      mode: mode.value as Mode,
      view: view.value as View,
      notable: only.checked,
    };
    draw();
  };
  for (const i of [view, only, n, homeBand.min, homeBand.max, awayBand.min, awayBand.max, mode])
    i.addEventListener('change', read);
  const reshuffle = (): void => {
    q = { ...q, seed: q.seed + 1 };
    draw();
  };
  shuffle.addEventListener('click', reshuffle);
  addEventListener('keydown', (e) => {
    if (typing(e) || e.key.toLowerCase() !== 'r') return;
    reshuffle();
  });
  draw();
};
