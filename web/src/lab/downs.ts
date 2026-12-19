/**
 * THE DOWNS PAGE (`?page=downs`): any down of the library (`fb library`, served by the dev
 * server) looked at closely. Find downs by what they are (the panel, lab/finder.ts and
 * lab/search.ts), or pick a game and a down; it plays as the live field draws it,
 * through the choreographer (plays/choreograph.ts) and the same down view
 * (plays/view.ts) and glow, with the game situation at its snap above it and the play's
 * text and score at its whistle; under it, the timeline (the record's timed beats above
 * the drawn strip's events) and the record itself, true fills marked (lab/record.ts). Pause, replay, scrub, step a tick, slow motion; the
 * previous and next down (of the search's finds while searching, else of the game); levels and direction; the URL holds the game, the down, the
 * paused tick, the seed and the search, so a link shows one frame (lab/playback.ts).
 *
 * Keys: space play or pause; left and right a tick (shift: ten); up and down the previous
 * and next down; R replay; minus and plus a level.
 */

import { GAME_HEIGHT, GAME_WIDTH } from '../core/frame';
import { coloursOf, unitKits } from '../ecs/systems/field';
import { breathAt } from '../gfx/glow';
import { ramp } from '../gfx/palette';
import { goesLeft } from '../live/state';
import { HALO } from '../players/possession';
import { choreograph, seedOf } from '../plays/choreograph';
import { HZ, type ActionStrip } from '../plays/strip';
import { type DownView, type Halo, ZOOMS, type Zoom, createDownView } from '../plays/view';
import { TEAM_COLOURS } from '../teams/colours';
import { createGlow, createScreen } from './compose';
import { ART, css, el, typing } from './dom';
import { createFinder } from './finder';
import { type Mark, beatRows, factRows, lanes, marks, namer } from './record';
import {
  type Direction,
  type DownsParams,
  type Playback,
  SPEEDS,
  type Speed,
  advance,
  formatParams,
  seek,
  shownTick,
  startOf,
  stepTicks,
  toggle,
} from './playback';
import { searching, stepFound } from './search';
import {
  type DownEntry,
  type DownOut,
  type GameRecord,
  type LibraryIndex,
  type Situation,
  downLabel,
  drawable,
  gameLabel,
  load,
  situationAt,
  situationParts,
  stepDown,
} from './situation';

const [W, H] = [GAME_WIDTH, GAME_HEIGHT];
/** The search panel's width, CSS px, and the gap after it. */
const PANEL = 400;

/** The largest whole device scale at which the frame fits the window under the bars. */
const fitScale = (): number =>
  Math.max(
    1,
    Math.floor(
      Math.min(
        ((innerWidth - 40 - PANEL) * devicePixelRatio) / W,
        ((innerHeight - 230) * devicePixelRatio) / H,
      ),
    ),
  );

const button = (label: string, title: string, onClick: () => void): HTMLButtonElement => {
  const b = el(
    'button',
    {
      background: css(ramp('ink', 2)),
      color: css(ramp('ash', 4)),
      border: `1px solid ${css(ramp('ink', 3))}`,
      font: 'inherit',
      padding: '2px 8px',
      cursor: 'pointer',
    },
    label,
  );
  b.title = title;
  b.addEventListener('click', () => {
    onClick();
    b.blur(); // so space goes to the page, not the button again
  });
  return b;
};

const select = <T extends string | number>(
  options: readonly { value: T; label: string }[],
  chosen: T,
  onChange: (v: T) => void,
): HTMLSelectElement => {
  const s = el('select', {
    background: css(ramp('ink', 2)),
    color: css(ramp('ash', 4)),
    border: `1px solid ${css(ramp('ink', 3))}`,
    font: 'inherit',
    maxWidth: '640px',
  });
  for (const o of options) {
    const opt = el('option', {}, o.label);
    opt.value = String(o.value);
    opt.selected = o.value === chosen;
    s.append(opt);
  }
  s.addEventListener('change', () => {
    onChange(options[s.selectedIndex]!.value);
    s.blur();
  });
  return s;
};

const row = (): HTMLDivElement =>
  el('div', {
    display: 'flex',
    gap: '8px',
    alignItems: 'center',
    flexWrap: 'wrap',
    margin: '6px 0',
  });

/** Each team's three timeouts, left first: filled while left. */
const dots = (left: number | null): string =>
  left === null ? '' : [0, 1, 2].map((i) => (i < left ? '●' : '○')).join('');

export const renderDowns = async (root: HTMLElement, start: DownsParams): Promise<void> => {
  let params = start;
  const status = el('div', { color: css(ramp('ash', 2)), margin: '6px 0' }, 'loading the library…');
  root.append(status);
  const index = await load<LibraryIndex>('index.json');
  if (typeof index === 'string') {
    status.textContent = index;
    return;
  }
  if (index.games.length === 0) {
    status.textContent = 'the library is empty: run fb library 2023';
    return;
  }
  status.textContent = '';

  const scale = fitScale();
  const pickers = row();
  const board = el('div', {
    display: 'flex',
    gap: '24px',
    alignItems: 'baseline',
    margin: '6px 0',
    fontSize: '15px',
    color: css(ramp('ash', 4)),
  });
  const screen = createScreen(W, H, scale);
  const glow = createGlow(W, H, scale, HALO);
  const stage = el('div', { position: 'relative', width: 'fit-content' });
  stage.id = ART;
  stage.append(screen.canvas, glow.canvas);
  const notice = el('div', {
    position: 'absolute',
    left: '0',
    top: '0',
    padding: '8px',
    color: css(ramp('ash', 4)),
    background: css(ramp('ink', 1)),
  });
  notice.hidden = true;
  stage.append(notice);
  const controls = row();
  const text = el('div', {
    minHeight: '2.6em',
    margin: '6px 0',
    maxWidth: `${(W * scale) / devicePixelRatio}px`,
  });
  const keys = el(
    'div',
    { color: css(ramp('ash', 2)), margin: '6px 0' },
    'space play/pause · ←/→ a tick (shift: 10) · ↑/↓ previous/next down · R replay · −/+ level · G grayscale',
  );
  const panel = el('div', {
    width: `${PANEL - 24}px`,
    flex: 'none',
    display: 'flex',
    flexDirection: 'column',
    maxHeight: 'calc(100vh - 80px)',
    overflowY: 'auto',
  });
  const main = el('div', { minWidth: '0' });
  const fieldWidth = (W * scale) / devicePixelRatio;
  const scrubRow = row();
  const timeline = el('div', { position: 'relative', width: `${fieldWidth}px`, margin: '0 0 6px' });
  const recordPanel = el('div', {
    display: 'flex',
    gap: '32px',
    alignItems: 'flex-start',
    margin: '6px 0',
  });
  main.append(pickers, board, stage, scrubRow, timeline, controls, text, recordPanel, keys);
  const columns = el('div', { display: 'flex', gap: '24px', alignItems: 'flex-start' });
  columns.append(panel, main);
  root.append(columns);

  let record: GameRecord | null = null;
  let downs: DownOut[] = [];
  let out: DownOut | null = null;
  let situation: Situation | null = null;
  let strip: ActionStrip | null = null;
  let view: DownView | null = null;
  let play: Playback = startOf(1);
  let drawn = '';
  let halo: Halo | null = null;

  const scrub = el('input', { width: `${fieldWidth}px`, margin: '0' });
  scrub.type = 'range';
  scrubRow.append(scrub);
  scrub.min = '0';
  scrub.addEventListener('input', () => {
    play = seek(play, Number(scrub.value));
    paint();
  });
  scrub.addEventListener('change', () => {
    scrub.blur();
    remember();
  });
  const playButton = button('▶', 'play or pause (space)', () => togglePlay());
  const where = el('span', { color: css(ramp('ash', 3)), minWidth: '11em' });

  /** The URL, as things stand: the tick only while paused. */
  const remember = (): void => {
    params = {
      ...params,
      game: record?.game.ref ?? params.game,
      seq: out?.seq ?? params.seq,
      tick: play.playing ? null : shownTick(play),
    };
    history.replaceState(null, '', formatParams(params));
  };

  const leftOf = (d: DownOut): boolean =>
    params.dir === 'game' ? goesLeft(d) : params.dir === 'left';

  /** The board: the score and timeouts as at the snap (after it, from the whistle on). */
  const showBoard = (): void => {
    board.replaceChildren();
    const s = situation;
    if (!s || !record) return;
    const done = strip !== null && shownTick(play) >= strip.whistle;
    const side = (k: 'home' | 'away') => {
      const t = s[k];
      const score = done ? s.after[k] : t.score;
      const has = s.possession === k;
      const span = el('span', { color: css(has ? ramp('flame', 4) : ramp('ash', 4)) });
      span.textContent = `${t.abbr} ${score} ${dots(t.timeouts)}`;
      return span;
    };
    board.append(side('away'), side('home'), el('span', {}, situationParts(s).join('   ')));
    text.textContent = done ? s.text : '';
  };

  /** Where a tick is along the scrubber, px: its thumb's travel stops half a thumb in. */
  const THUMB = 8;
  const xOf = (tick: number): number =>
    THUMB + (strip ? (tick / Math.max(1, strip.ticks - 1)) * (fieldWidth - 2 * THUMB) : 0);
  const playhead = el('div', {
    position: 'absolute',
    top: '0',
    bottom: '0',
    width: '1px',
    background: css(ramp('ash', 4)),
    pointerEvents: 'none',
  });

  /** The timeline under the scrubber: the record's timed beats above, the drawn events below. */
  const showTimeline = (ms: readonly Mark[]): void => {
    timeline.replaceChildren();
    const CHAR = 7.8;
    const LINE = 15;
    let top = 0;
    for (const timed of [true, false]) {
      const band = ms.filter((m) => m.record === timed);
      const rows = lanes(band.map((m) => ({ x: xOf(m.tick), width: m.label.length * CHAR + 4 })));
      const colour = css(timed ? ramp('flame', 4) : ramp('ash', 3));
      band.forEach((m, i) => {
        const mark = el(
          'div',
          {
            position: 'absolute',
            left: `${xOf(m.tick)}px`,
            top: `${top + rows[i]! * LINE}px`,
            borderLeft: `1px solid ${colour}`,
            paddingLeft: '3px',
            color: colour,
            lineHeight: `${LINE}px`,
            whiteSpace: 'nowrap',
            cursor: 'pointer',
          },
          m.label,
        );
        mark.title = `${timed ? 'the record times' : 'drawn at'} tick ${m.tick}: click to go there`;
        mark.addEventListener('click', () => {
          play = seek(play, m.tick);
          paint();
          remember();
        });
        timeline.append(mark);
      });
      const height = (Math.max(0, ...rows) + 1) * LINE;
      if (band.length) {
        const name = el(
          'div',
          {
            position: 'absolute',
            left: '100%',
            top: `${top}px`,
            paddingLeft: '6px',
            color: colour,
            lineHeight: `${LINE}px`,
            whiteSpace: 'nowrap',
          },
          timed ? 'record' : 'drawn',
        );
        timeline.append(name);
        top += height + 4;
      }
    }
    timeline.style.height = `${top}px`;
    timeline.append(playhead);
  };

  /** The down's record: its facts (true fills marked), and its beats with the men named. */
  const showRecord = (d: DownOut): void => {
    recordPanel.replaceChildren();
    if (!d.down || !record) return;
    const fill = css(ramp('sky', 4));
    const facts = el('div', {
      display: 'grid',
      gridTemplateColumns: 'max-content max-content',
      gap: '1px 12px',
    });
    for (const r of factRows(d.down)) {
      facts.append(
        el('span', { color: css(ramp('ash', 2)) }, r.label),
        el(
          'span',
          { color: r.filled ? fill : css(ramp('ash', 4)) },
          r.filled ? `${r.value} *` : r.value,
        ),
      );
    }
    const beats = el('div', {
      display: 'grid',
      gridTemplateColumns: 'repeat(5, max-content)',
      gap: '1px 12px',
    });
    for (const h of ['beat', 'when', 'who', 'where', ''])
      beats.append(el('span', { color: css(ramp('ash', 2)) }, h));
    for (const b of beatRows(d.down, namer(record))) {
      const cell = (v: string, filled = false) =>
        el('span', { color: filled ? fill : css(ramp('ash', 4)) }, filled ? `${v} *` : v);
      beats.append(
        cell(b.chain ? `| ${b.kind}` : b.kind),
        cell(b.when, b.filled.includes('t')),
        cell(b.who),
        cell(b.at, b.filled.includes('at')),
        cell(b.more),
      );
    }
    const right = el('div');
    right.append(
      beats,
      el(
        'div',
        { color: fill, marginTop: '8px' },
        '* a true fill: the record lacks it, so it is filled as the play surely had it',
      ),
    );
    recordPanel.append(facts, right);
  };

  const paint = (): void => {
    if (!view || !strip) return;
    const t = shownTick(play);
    const key = `${out?.seq}/${params.zoom}/${t}`;
    if (key !== drawn) {
      drawn = key;
      const frame = view.frameAt(params.zoom, t);
      screen.pixels.set(frame.pixels);
      screen.put();
      halo = frame.halo;
      showBoard();
    }
    scrub.value = String(t);
    playButton.textContent = play.playing ? '❚❚' : '▶';
    const since = strip.snap === null ? '' : ((t - strip.snap) / HZ).toFixed(2);
    const after = since === '' ? 'no snap' : `${since.startsWith('-') ? '' : '+'}${since} s`;
    where.textContent = `tick ${t}/${strip.ticks - 1}  ${after}`;
    playhead.style.left = `${xOf(t)}px`;
  };

  /** Draw the down `d` of the record, playing from the start or paused at `tick`. */
  const showDown = (d: DownOut, tick: number | null): void => {
    if (!record) return;
    out = d;
    situation = situationAt(record, d.seq);
    downPicker.value = String(d.seq);
    finder.showing(record.game.ref, d.seq);
    showRecord(d);
    const down = d.down!;
    const seed = params.seed ?? seedOf(record.game.ref, down);
    strip = choreograph(down, seed);
    drawn = '';
    if (!strip) {
      view = null;
      halo = null;
      timeline.replaceChildren();
      notice.hidden = false;
      notice.textContent = `the choreographer does not draw down #${d.seq} (seed ${seed})`;
      showBoard();
      remember();
      return;
    }
    notice.hidden = true;
    const home = coloursOf(record.game.home, 'MON');
    const away = coloursOf(record.game.away, home === TEAM_COLOURS.CAP ? 'MON' : 'CAP');
    const left = leftOf(d);
    view = createDownView({
      strip,
      spot: { yardline: down.yardline!, hash: down.hash ?? 0 },
      size: [W, H],
      kitOf: unitKits(home, away, d.offense),
      kits: `lab/${record.game.home.abbr}/${record.game.away.abbr}/${d.offense}`,
      left,
    });
    scrub.max = String(strip.ticks - 1);
    showTimeline(marks(down, strip));
    play = startOf(strip.ticks, params.speed, tick === null);
    if (tick !== null) play = seek(play, tick);
    paint();
    remember();
  };

  const downPicker = el('select', {
    background: css(ramp('ink', 2)),
    color: css(ramp('ash', 4)),
    border: `1px solid ${css(ramp('ink', 3))}`,
    font: 'inherit',
    maxWidth: '640px',
  });
  downPicker.addEventListener('change', () => {
    const d = downs.find((x) => String(x.seq) === downPicker.value);
    downPicker.blur();
    if (d) showDown(d, null);
  });

  /** Load a game's record and show its down `seq` (or its first). */
  const showGame = async (ref: string, seq: number | null, tick: number | null): Promise<void> => {
    status.textContent = 'loading the game…';
    const r = await load<GameRecord>(`games/${ref}.json`);
    if (typeof r === 'string') {
      status.textContent = r;
      return;
    }
    status.textContent = '';
    record = r;
    gamePicker.value = ref;
    downs = drawable(r);
    downPicker.replaceChildren(
      ...downs.map((d) => {
        const o = el('option', {}, `#${d.seq}  ${downLabel(r, d)}`);
        o.value = String(d.seq);
        return o;
      }),
    );
    const d = downs.find((x) => x.seq === seq) ?? downs[0];
    if (d) showDown(d, d.seq === seq ? tick : null);
  };

  /** Show a down of the library: its game first, if another. */
  const showEntry = (e: DownEntry): void => {
    if (record?.game.ref !== e.game) void showGame(e.game, e.seq, null);
    else {
      const d = downs.find((x) => x.seq === e.seq);
      if (d) showDown(d, null);
    }
  };
  const gameRank = new Map(index.games.map((g, i) => [g.ref, i]));
  /** The previous or next down: of the search's finds while searching, else of the game. */
  const step = (n: number): void => {
    if (!out || !record) return;
    if (searching(params.search)) {
      const e = stepFound(finder.hits(), (g) => gameRank.get(g) ?? -1, record.game.ref, out.seq, n);
      if (e && (e.game !== record.game.ref || e.seq !== out.seq)) showEntry(e);
      return;
    }
    const d = stepDown(downs, out.seq, n);
    if (d && d.seq !== out.seq) showDown(d, null);
  };
  const togglePlay = (): void => {
    play = toggle(play);
    paint();
    remember();
  };
  const replay = (): void => {
    play = startOf(play.ticks, params.speed);
    paint();
    remember();
  };
  const nudge = (n: number): void => {
    play = stepTicks(play, n);
    paint();
    remember();
  };
  const zoomBy = (n: 1 | -1): void => {
    const i = ZOOMS.indexOf(params.zoom) + n;
    if (i < 0 || i >= ZOOMS.length) return;
    params = { ...params, zoom: ZOOMS[i]! };
    zoomPicker.value = String(params.zoom);
    drawn = '';
    paint();
    remember();
  };
  /** Choreograph the down again: a seed or a direction changed. */
  const redo = (): void => {
    if (out) showDown(out, play.playing ? null : shownTick(play));
  };

  const games = index.games.map((g) => ({ value: g.ref, label: `${g.season} ${gameLabel(g)}` }));
  const first = index.games.find((g) => g.ref === params.game)?.ref ?? index.games[0]!.ref;
  const gamePicker = select(games, first, (ref) => void showGame(ref, null, null));
  const finder = createFinder(
    index.downs,
    index.games,
    params.search,
    (search) => {
      params = { ...params, search };
      remember();
    },
    showEntry,
  );
  panel.append(finder.element);
  pickers.append(
    gamePicker,
    downPicker,
    button('◀ prev', 'the previous down (↑): of the search while searching', () => step(-1)),
    button('next ▶', 'the next down (↓): of the search while searching', () => step(1)),
  );

  const zoomPicker = select(
    ZOOMS.map((z) => ({ value: z, label: `${z} px/yd` })),
    params.zoom,
    (z: Zoom) => {
      params = { ...params, zoom: z };
      drawn = '';
      paint();
      remember();
    },
  );
  const seedBox = el('input', {
    width: '7em',
    background: css(ramp('ink', 2)),
    color: css(ramp('ash', 4)),
    border: `1px solid ${css(ramp('ink', 3))}`,
    font: 'inherit',
  });
  seedBox.placeholder = "game's seed";
  seedBox.value = params.seed === null ? '' : String(params.seed);
  seedBox.addEventListener('change', () => {
    const n = Number(seedBox.value);
    params = { ...params, seed: seedBox.value.trim() && Number.isInteger(n) ? n : null };
    seedBox.blur();
    redo();
  });
  controls.append(
    playButton,
    button('⟲', 'replay (R)', replay),
    button('◁', 'a tick back (←)', () => nudge(-1)),
    button('▷', 'a tick on (→)', () => nudge(1)),
    where,
    select(
      SPEEDS.map((s) => ({ value: s, label: s === 1 ? 'full speed' : `${s}x` })),
      params.speed,
      (s: Speed) => {
        params = { ...params, speed: s };
        play = { ...play, speed: s };
        remember();
      },
    ),
    zoomPicker,
    select(
      (['game', 'right', 'left'] as const).map((d) => ({
        value: d,
        label: d === 'game' ? 'as in the game' : `going ${d}`,
      })),
      params.dir,
      (d: Direction) => {
        params = { ...params, dir: d };
        redo();
      },
    ),
    el('span', { color: css(ramp('ash', 3)) }, 'seed'),
    seedBox,
  );

  addEventListener('keydown', (e) => {
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    const handled = (() => {
      switch (e.key) {
        case ' ':
          togglePlay();
          return true;
        case 'ArrowLeft':
          nudge(e.shiftKey ? -10 : -1);
          return true;
        case 'ArrowRight':
          nudge(e.shiftKey ? 10 : 1);
          return true;
        case 'ArrowUp':
          step(-1);
          return true;
        case 'ArrowDown':
          step(1);
          return true;
        case 'r':
        case 'R':
          replay();
          return true;
        case '-':
          zoomBy(-1);
          return true;
        case '=':
        case '+':
          zoomBy(1);
          return true;
        default:
          return false;
      }
    })();
    if (handled) e.preventDefault();
  });

  let then = performance.now();
  const frame = (now: number): void => {
    const dt = Math.min(0.1, (now - then) / 1000);
    then = now;
    if (play.playing) {
      play = advance(play, dt);
      if (!play.playing) remember(); // came to the end: the URL holds the last frame
    }
    paint();
    // The glow breathes on even while the picture holds, as on the live field.
    glow.draw(halo, breathAt((now / 1000) * HZ));
    requestAnimationFrame(frame);
  };
  await showGame(first, params.seq, params.tick);
  requestAnimationFrame(frame);
};
