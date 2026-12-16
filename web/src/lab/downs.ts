/**
 * Lab page (?page=downs): one down at a time, drawn from its ActionStrip
 * (src/plays/, plans/current.md). Pick a hand-written call; the
 * choreographer bakes it once, and the page only reads the strip, so it can
 * play, pause, step and scrub. The frames are the game's (plays/view.ts):
 * 640x360 (or 960x540, on trial: `frame=960`), at 5, 8 or 16 px per yard.
 * The offense (team, home kit) goes left to right against the opponent
 * (away kit), with the seven officials; `dir=left` turns the down round,
 * as the game does in even quarters.
 *
 * Real plays: with the server in dev (`vp run dev` sets FB_DEV=1), the
 * page lists the contract's real partial calls (server/src/fb/nfl/
 * contract.json) and completes the one picked through `/api/lab/complete`
 * with the seed in the URL, so a change to completion shows on reload. A
 * box above the list cuts it to the plays whose label has every word typed
 * (`find=` keeps them); a chained down is tagged if its id does not say so.
 *
 * Keys: Space play or pause · Left and Right step a tick (Shift: ten) · 0
 * from the start · S slow motion. Beside the field: the call, each field
 * marked fact (from the record), part (some of it), or fill (chosen), and
 * the events so far.
 */

import { dissolve } from '../gfx/dither';
import { ramp } from '../gfx/palette';
import type { components } from '../net/schema';
import { kitFor } from '../players/kit';
import { HALO } from '../players/possession';
import { type PlayCall, provenance } from '../plays/call';
import { EXAMPLES } from '../plays/examples';
import { HZ } from '../plays/strip';
import { type Halo, ZOOMS, type Zoom, createDownView } from '../plays/view';
import { TEAM_COLOURS } from '../teams/colours';
import { breathAt } from '../gfx/glow';
import { createGlow, createScreen } from './compose';
import { ART, css, el, link, typing } from './dom';

const SCALES = [2, 3, 4];
const SEEDS = [1, 2, 3, 4, 5, 6];
/** How long the dither between two levels lasts, ms. */
const CUT_MS = 400;
/**
 * The frame, by its width: the game's 640x360, or 960x540 on trial (Jon, 2026-12-13), which
 * shows 33.75 yd across the field at 16 px per yard, so a whole formation fits.
 */
const FRAMES: Readonly<Record<number, readonly [number, number]>> = {
  640: [640, 360],
  960: [960, 540],
};

type Options = {
  play: string;
  /** A real partial call's id (the contract's), completed by the server; else `play`. */
  real?: string;
  /** Words the real plays' list is cut down to (`find=` in the URL). */
  find?: string;
  seed: number;
  team: string;
  opponent: string;
  scale: number;
  /** The frame's width: a key of FRAMES. */
  frame: number;
  /** The zoom level it opens at. */
  zoom: Zoom;
  /** The offense goes right to left, as in the game's even quarters (plays/view.ts). */
  left: boolean;
  tick?: number;
};

/** A real play's id as the URL has it: lower case, each run of anything else one dash. */
export const slug = (id: string): string =>
  id
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Whether `real` (from the URL: a slug, or an old link's whole id) names the play `id`. */
export const names = (real: string | undefined, id: string): boolean =>
  real !== undefined && (real === id || slug(real) === slug(id));

export const downsHref = (o: Options): string =>
  `?page=downs${o.real ? '' : `&play=${o.play}`}&team=${o.team}&opponent=${o.opponent}&scale=${o.scale}` +
  (o.frame !== 640 ? `&frame=${o.frame}` : '') +
  (o.zoom !== 16 ? `&zoom=${o.zoom}` : '') +
  (o.left ? '&dir=left' : '') +
  (o.real ? `&real=${slug(o.real)}&seed=${o.seed}` : '') +
  (o.find ? `&find=${encodeURIComponent(o.find).replace(/%20/g, '+')}` : '');

export const downsOptions = (params: URLSearchParams): Options => {
  const teams = Object.keys(TEAM_COLOURS);
  const team = (params.get('team') ?? '').toUpperCase();
  const opponent = (params.get('opponent') ?? '').toUpperCase();
  const play = params.get('play') ?? '';
  const scale = Number(params.get('scale'));
  const frame = Number(params.get('frame'));
  const zoom = ZOOMS.find((z) => z === Number(params.get('zoom'))) ?? 16;
  return {
    play: EXAMPLES.some((c) => c.id === play) ? play : EXAMPLES[0]!.id,
    team: teams.includes(team) ? team : 'MON',
    opponent: teams.includes(opponent) ? opponent : 'CAP',
    scale: SCALES.includes(scale) ? scale : 2,
    frame: frame in FRAMES ? frame : 640,
    zoom,
    left: params.get('dir') === 'left',
    seed: Math.max(1, Number.parseInt(params.get('seed') ?? '', 10) || 1),
    ...(params.get('real') ? { real: params.get('real')! } : {}),
    ...(params.get('find') ? { find: params.get('find')! } : {}),
    ...(params.has('tick') ? { tick: Math.max(0, Number(params.get('tick')) || 0) } : {}),
  };
};

const summary = (c: PlayCall, notes: readonly string[]): HTMLElement => {
  const box = el('div', { maxWidth: '560px', lineHeight: '1.5' });
  const colour = { fact: ramp('flame', 4), part: ramp('flame', 2), fill: ramp('ash', 3) };
  const mark = (text: string, path: string): HTMLElement =>
    el('span', { color: css(colour[provenance(c.facts, path)]) }, text);
  const row = (label: string, parts: HTMLElement[]): void => {
    const r = el('div');
    r.append(
      el('span', { color: css(ramp('ash', 2)), display: 'inline-block', width: '96px' }, label),
    );
    parts.forEach((p, i) => r.append(...(i > 0 ? [el('span', {}, ', ')] : []), p));
    box.append(r);
  };
  const s = c.situation;
  box.append(
    el(
      'div',
      { color: css(ramp('ash', 2)), marginBottom: '4px' },
      'orange: a fact from the record · red: part of it is · grey: filled to fit it',
    ),
  );
  row('situation', [
    mark(`${s.down} & ${s.distance}`, 'situation.down'),
    mark(`own ${s.yardline}`, 'situation.yardline'),
    mark(`hash ${s.hash}`, 'situation.hash'),
  ]);
  row('offense', [
    mark(`${c.offense.personnel} personnel`, 'offense.personnel'),
    mark(c.offense.formation, 'offense.formation'),
    mark('players', 'offense.players'),
  ]);
  row('defense', [
    mark(`${c.defense.personnel} personnel`, 'defense.personnel'),
    mark(c.defense.front, 'defense.front'),
    mark(c.defense.coverage, 'defense.coverage'),
    mark('players', 'defense.players'),
  ]);
  row('concept', [mark(c.concept, 'concept')]);
  for (const b of c.beats) {
    const { kind, ...rest } = b;
    row(
      kind,
      Object.entries(rest).map(([k, v]) =>
        mark(`${k} ${Array.isArray(v) ? JSON.stringify(v) : String(v)}`, `beats.${kind}.${k}`),
      ),
    );
  }
  for (const n of notes)
    box.append(el('div', { color: css(ramp('flame', 2)), marginTop: '4px' }, `note: ${n}`));
  return box;
};

type Schemas = components['schemas'];
type PartialCall = Schemas['PartialCall'];
/** The page's play: a hand-written call, or a real one the server completed (with its notes). */
type Down = { call: PlayCall; notes: readonly string[] };

// Plain fetch, typed by the schema: openapi-fetch's response types turn tuples into arrays.
const json = async <T>(path: string, body?: unknown): Promise<T | undefined> => {
  const res = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return res.ok ? ((await res.json()) as T) : undefined;
};

/** A real play's name in the list: its id, tagged `[chain]` when it has a chain its id does not name. */
export const realLabel = (p: Pick<PartialCall, 'id' | 'chain'>): string =>
  p.chain.length > 0 && !/chain/i.test(p.id) ? `${p.id} [chain]` : p.id;

/** Whether a label has every word of `find`, in any order and case. */
export const found = (label: string, find: string): boolean => {
  const text = label.toLowerCase();
  return find
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => text.includes(w));
};

/** The real partial calls, or why there are none. */
const loadReal = async (): Promise<PartialCall[] | string> => {
  try {
    const got = await json<PartialCall[]>('/api/lab/partials');
    return got ?? 'real plays need the server in dev: vp run dev (FB_DEV=1)';
  } catch {
    return 'real plays need the server running: vp run dev';
  }
};

export const renderDowns = (root: HTMLElement, o: Options): void => {
  void loadReal().then(async (real) => {
    const partial = typeof real === 'string' ? undefined : real.find((p) => names(o.real, p.id));
    let down: Down = { call: EXAMPLES.find((c) => c.id === o.play)!, notes: [] };
    if (partial) {
      const body: Schemas['LabCompleteIn'] = { partial, seed: `lab:${o.seed}` };
      down = (await json<Schemas['LabCompleted']>('/api/lab/complete', body)) ?? down;
    }
    drawDowns(root, partial ? o : { ...o, real: undefined }, down, real);
  });
};

const drawDowns = (
  root: HTMLElement,
  o: Options,
  { call, notes }: Down,
  real: PartialCall[] | string,
): void => {
  const size = FRAMES[o.frame]!;
  const kits = new Map<string, ReturnType<typeof kitFor>>();
  const view = createDownView({
    call,
    size,
    kits: `lab/${o.team}/${o.opponent}`,
    kitOf: (unit, skin) => {
      const key = `${unit}/${skin}`;
      let kit = kits.get(key);
      if (!kit) {
        const offense = unit === 'offense';
        kit = kitFor(TEAM_COLOURS[offense ? o.team : o.opponent]!, offense ? 'home' : 'away', skin);
        kits.set(key, kit);
      }
      return kit;
    },
    left: o.left,
  });
  const { strip } = view;

  /** One level's frame for a tick; its halo kept for the glow. */
  const glows = new Map<Zoom, Halo | null>();
  const frameAt = (zoom: Zoom, tick: number): Uint32Array => {
    const { pixels, halo } = view.frameAt(zoom, tick);
    glows.set(zoom, halo);
    return pixels;
  };

  // Zoom, live: a dither to the level picked; the URL keeps it for a reload.
  const zooms = el('div', { display: 'flex', gap: '10px', margin: '2px 0' });
  const zoomLinks = (): HTMLElement[] => [
    el('span', { color: css(ramp('ash', 2)), minWidth: '72px' }, 'zoom'),
    ...ZOOMS.map((z) => {
      const a = el(
        'a',
        {
          color: css(z === zoom ? ramp('ash', 4) : ramp('ash', 2)),
          cursor: 'pointer',
          textDecoration: z === zoom ? 'underline' : 'none',
        },
        `${z} px/yd`,
      );
      a.addEventListener('click', () => zoomTo(z));
      return a;
    }),
  ];

  // The screen shows one level, or, for CUT ticks after a change, the dither between two.
  const screen = createScreen(size[0], size[1], o.scale);
  const glow = createGlow(size[0], size[1], o.scale, HALO);
  let zoom: Zoom = o.zoom;
  let cut: { from: Zoom; at: number } | null = null;
  const draw = (tick: number, now: number): void => {
    const p = cut ? (now - cut.at) / CUT_MS : 1;
    if (cut && p < 1)
      dissolve(frameAt(cut.from, tick), frameAt(zoom, tick), screen.pixels, size[0], p);
    else {
      cut = null;
      screen.pixels.set(frameAt(zoom, tick));
    }
    screen.put();
    // The glow breathes once a second, on the strip's ticks; in a cut, the nearer level's.
    const at = cut && p < 0.5 ? cut.from : zoom;
    glow.draw(glows.get(at) ?? null, breathAt(tick));
  };
  const zoomTo = (next: Zoom): void => {
    if (next === zoom) return;
    cut = { from: zoom, at: performance.now() };
    zoom = next;
    zooms.replaceChildren(...zoomLinks());
    history.replaceState(null, '', downsHref({ ...o, zoom }));
  };

  // ---- controls ----
  const slider = el('input', { width: `${(size[0] * o.scale) / devicePixelRatio}px` });
  slider.type = 'range';
  slider.min = '0';
  slider.max = String(strip.ticks - 1);
  const clock = el('div', { color: css(ramp('ash', 3)), margin: '4px 0' });
  const log = el('div', { lineHeight: '1.5' });
  let tick = Math.min(strip.ticks - 1, o.tick ?? 0);
  let playing = o.tick === undefined;
  let slow = false;
  let shown = -1;
  const show = (): void => {
    if (tick === shown && !cut) return;
    shown = tick;
    draw(tick, performance.now());
    slider.value = String(tick);
    const snap = strip.snap ?? strip.whistle;
    const secs = (tick - snap) / HZ;
    clock.textContent = `tick ${tick} / ${strip.ticks - 1} · ${secs >= 0 ? '+' : ''}${secs.toFixed(2)} s from the ${strip.snap === null ? 'whistle' : 'snap'}${playing ? '' : ' · paused'}${slow ? ' · slow' : ''}`;
    log.replaceChildren(
      ...strip.events.map((e) =>
        el(
          'div',
          { color: css(e.tick <= tick ? ramp('ash', 4) : ramp('ash', 1)) },
          `${((e.tick - snap) / HZ).toFixed(2).padStart(6)} s  ${e.text}`,
        ),
      ),
    );
  };
  slider.addEventListener('input', () => {
    tick = Number(slider.value);
    playing = false;
    show();
  });
  addEventListener('keydown', (e) => {
    if (typing(e)) return;
    if (e.key === ' ') {
      e.preventDefault();
      playing = !playing;
      if (playing && tick >= strip.ticks - 1) tick = 0;
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      playing = false;
      const step = (e.shiftKey ? 10 : 1) * (e.key === 'ArrowRight' ? 1 : -1);
      tick = Math.max(0, Math.min(strip.ticks - 1, tick + step));
    } else if (e.key === '-' || e.key === '=' || e.key === '+') {
      const i = ZOOMS.indexOf(zoom) + (e.key === '-' ? -1 : 1);
      zoomTo(ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i))]!);
    } else if (e.key === '0') tick = 0;
    else if (e.key.toLowerCase() === 's') slow = !slow;
    else return;
    shown = -1;
    show();
  });

  // ---- the page ----
  const plays = el('div', { display: 'flex', gap: '12px', flexWrap: 'wrap', margin: '4px 0 8px' });
  for (const c of EXAMPLES) {
    const a = link(downsHref({ ...o, play: c.id }));
    a.textContent = c.id;
    a.title = c.title;
    const on = !o.real && c.id === o.play;
    a.style.color = css(on ? ramp('ash', 4) : ramp('ash', 2));
    if (on) a.style.textDecoration = 'underline';
    plays.append(a);
  }
  const reals = el('div', { margin: '2px 0 8px', color: css(ramp('ash', 2)) });
  if (typeof real === 'string') reals.textContent = real;
  else {
    const search = el('input', { font: 'inherit', width: '220px', marginRight: '8px' });
    search.type = 'search';
    search.placeholder = 'find: chain, pitched, 2019...';
    search.value = o.find ?? '';
    const pick = el('select', { font: 'inherit' });
    const fill = (): void => {
      const shown = real.filter((p) => found(realLabel(p), search.value));
      const head = el('option', {}, `real plays (${shown.length} of ${real.length})`);
      head.value = '';
      pick.replaceChildren(head);
      for (const p of shown) {
        const opt = el('option', {}, realLabel(p));
        opt.value = p.id;
        opt.selected = names(o.real, p.id);
        pick.append(opt);
      }
    };
    fill();
    const find = (): string | undefined => search.value.trim() || undefined;
    search.addEventListener('input', () => {
      fill();
      history.replaceState(null, '', downsHref({ ...o, find: find() }));
    });
    pick.addEventListener('change', () => {
      location.search = downsHref({ ...o, real: pick.value || undefined, seed: 1, find: find() });
    });
    reals.append(search, pick);
  }
  const choose = (
    label: string,
    values: readonly (string | number)[],
    current: string | number,
    href: (v: string | number) => string,
  ): HTMLElement => {
    const row = el('div', { display: 'flex', gap: '10px', flexWrap: 'wrap', margin: '2px 0' });
    row.append(el('span', { color: css(ramp('ash', 2)), minWidth: '72px' }, label));
    for (const v of values) {
      const a = link(href(v));
      a.textContent = String(v);
      a.style.color = css(v === current ? ramp('ash', 4) : ramp('ash', 2));
      if (v === current) a.style.textDecoration = 'underline';
      row.append(a);
    }
    return row;
  };
  zooms.replaceChildren(...zoomLinks());
  const teams = Object.keys(TEAM_COLOURS);
  const art = el('div');
  art.id = ART;
  art.style.position = 'relative';
  art.style.width = 'fit-content';
  art.append(screen.canvas, glow.canvas);
  const side = el('div', {
    display: 'flex',
    gap: '32px',
    marginTop: '12px',
    alignItems: 'flex-start',
  });
  side.append(summary(call, notes), log);
  root.append(
    el('h1', { fontSize: '18px', margin: '0 0 4px' }, 'Downs'),
    el(
      'div',
      { marginBottom: '8px', color: css(ramp('ash', 2)) },
      'one down from its action strip: every pose baked per tick from the call, then read back · tick=N in the URL opens paused there · Space play or pause · Left and Right step (Shift: ten) · minus and plus zoom out and in · 0 the start · S slow motion · G grayscale',
    ),
    plays,
    reals,
    ...(o.real
      ? [choose('seed', SEEDS, o.seed, (seed) => downsHref({ ...o, seed: Number(seed) }))]
      : []),
    choose('offense', teams, o.team, (team) => downsHref({ ...o, team: String(team) })),
    choose('defense', teams, o.opponent, (opponent) =>
      downsHref({ ...o, opponent: String(opponent) }),
    ),
    choose('scale', SCALES, o.scale, (scale) => downsHref({ ...o, scale: Number(scale) })),
    choose('frame', Object.keys(FRAMES).map(Number), o.frame, (frame) =>
      downsHref({ ...o, frame: Number(frame) }),
    ),
    zooms,
    el('h2', { fontSize: '15px', margin: '16px 0 6px' }, call.title),
    art,
    slider,
    clock,
    side,
  );

  const start = performance.now();
  let last = 0;
  let acc = 0;
  const frame = (now: number): void => {
    const dt = Math.min(0.1, (now - (last || start)) / 1000);
    last = now;
    if (playing) {
      acc += dt * HZ * (slow ? 0.25 : 1);
      const steps = Math.floor(acc);
      acc -= steps;
      if (steps > 0) {
        tick = Math.min(strip.ticks - 1, tick + steps);
        if (tick >= strip.ticks - 1) playing = false;
      }
    }
    show();
    requestAnimationFrame(frame);
  };
  show();
  requestAnimationFrame(frame);
};
