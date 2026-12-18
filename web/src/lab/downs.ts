/**
 * Lab page (?page=downs): one down at a time, drawn from its ActionStrip
 * (src/plays/). Pick a hand-written call; the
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
 * A sweep's down (`sample=g1-708`): drawn exactly as the sweep drew it, from
 * the `fb sample` file the server's FB_LAB_SAMPLE names (`/api/lab/sample`).
 *
 * Keys: Space play or pause · Left and Right step a tick (Shift: ten) · 0
 * from the start · S slow motion. Beside the field: the call, each field
 * marked fact (from the record), part (some of it), or fill (chosen), the
 * events so far, and the rules the strip breaks (plays/rules.ts), each a
 * link to where it starts, lit while it is broken; a man's breaks of one rule
 * are one line. Whoever is breaking one is outlined in red on the field. The
 * men ticked in the track list each get a colour of their own and a dot of it
 * over them from start to end (`track=` keeps them); clicking a man on the
 * field ticks or unticks him.
 */

import { dissolve } from '../gfx/dither';
import { ramp } from '../gfx/palette';
import type { components } from '../net/schema';
import { kitFor } from '../players/kit';
import { HALO } from '../players/possession';
import { type PlayCall, provenance } from '../plays/call';
import { EXAMPLES } from '../plays/examples';
import { type Broken, RULES, type RuleId, broken } from '../plays/rules';
import { HZ } from '../plays/strip';
import { type Halo, type Marks, ZOOMS, type Zoom, createDownView } from '../plays/view';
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
  /** A sweep sample's down (`g1:708`), as the sample completed it; before `real` and `play`. */
  sample?: string;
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
  /** Men followed by a dot: slot to its colour's place in TRACK_COLOURS. */
  track?: Readonly<Record<string, number>>;
};

/** The outline on whoever is breaking a rule. */
const BREAKING = ramp('flame', 1);
/** The followed men's colours, in the order they are handed out: none red, gold or grass. */
export const TRACK_COLOURS: readonly number[] = [
  ramp('ash', 4),
  ramp('sky', 3),
  ramp('plum', 3),
  ramp('olive', 4),
  ramp('sea', 4),
  ramp('rose', 3),
  ramp('clay', 2),
  ramp('sky', 1),
];

/** The first colour nobody followed has. */
export const freeColour = (track: Readonly<Record<string, number>>): number => {
  const taken = new Set(Object.values(track));
  const free = TRACK_COLOURS.findIndex((_, i) => !taken.has(i));
  return free >= 0 ? free : Object.keys(track).length % TRACK_COLOURS.length;
};

/** The men followed with `slot` ticked or unticked: a new man gets the first free colour. */
export const toggled = (
  track: Readonly<Record<string, number>>,
  slot: string,
): Record<string, number> =>
  slot in track
    ? Object.fromEntries(Object.entries(track).filter(([s]) => s !== slot))
    : { ...track, [slot]: freeColour(track) };

/** How far from a man's middle a click still picks him, art px, by zoom. */
export const PICK_REACH: Readonly<Record<Zoom, number>> = { 5: 5, 8: 6, 16: 12 };

/** The man nearest a point (art px), if one is within `reach`. */
export const nearest = (
  men: readonly { slot: string; x: number; y: number }[],
  [x, y]: readonly [number, number],
  reach: number,
): string | undefined => {
  let best: { slot: string; d: number } | undefined;
  for (const m of men) {
    const d = Math.hypot(m.x - x, m.y - y);
    if (d <= reach && (!best || d < best.d)) best = { slot: m.slot, d };
  }
  return best?.slot;
};

/** `track=QB:0,RB:2` to and from the URL. */
export const trackParam = (track: Readonly<Record<string, number>>): string =>
  Object.entries(track)
    .map(([slot, c]) => `${slot}:${c}`)
    .join(',');
export const parseTrack = (param: string): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const part of param.split(',')) {
    const [slot, c] = part.split(':');
    const n = Number(c);
    if (slot && Number.isInteger(n) && n >= 0 && n < TRACK_COLOURS.length) out[slot] = n;
  }
  return out;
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
  `?page=downs${o.real || o.sample ? '' : `&play=${o.play}`}&team=${o.team}&opponent=${o.opponent}&scale=${o.scale}` +
  (o.frame !== 640 ? `&frame=${o.frame}` : '') +
  (o.zoom !== 16 ? `&zoom=${o.zoom}` : '') +
  (o.left ? '&dir=left' : '') +
  (o.sample ? `&sample=${slug(o.sample)}` : '') +
  (o.real && !o.sample ? `&real=${slug(o.real)}&seed=${o.seed}` : '') +
  (o.find ? `&find=${encodeURIComponent(o.find).replace(/%20/g, '+')}` : '') +
  (o.track && Object.keys(o.track).length > 0 ? `&track=${trackParam(o.track)}` : '');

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
    ...(params.get('sample') ? { sample: params.get('sample')! } : {}),
    ...(params.has('tick') ? { tick: Math.max(0, Number(params.get('tick')) || 0) } : {}),
    ...(params.get('track') ? { track: parseTrack(params.get('track')!) } : {}),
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
    ...(c.offense.pattern ? [mark(c.offense.pattern, 'offense.pattern')] : []),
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

/** One man's breaks of one rule, in order: the lab lists them as one line. */
export type BrokenGroup = { readonly rule: RuleId; readonly who: string; readonly spans: Broken[] };

/** Broken rules gathered by rule and man, in the order each first appears. */
export const groupBroken = (all: readonly Broken[]): BrokenGroup[] => {
  const groups = new Map<string, BrokenGroup>();
  for (const b of all) {
    const key = `${b.rule}/${b.who}`;
    const g = groups.get(key) ?? { rule: b.rule, who: b.who, spans: [] };
    g.spans.push(b);
    groups.set(key, g);
  }
  return [...groups.values()];
};

/** A group in a line: which, who, when (seconds from the snap; how often, if more than once), and what it asks. */
export const brokenLabel = (g: BrokenGroup, snap: number): string => {
  const at = (tick: number) => {
    const s = (tick - snap) / HZ;
    return `${s >= 0 ? '+' : ''}${s.toFixed(2)}`;
  };
  const [first, last] = [g.spans[0]!, g.spans.at(-1)!];
  const span =
    last.to > first.from ? `${at(first.from)} to ${at(last.to)} s` : `${at(first.from)} s`;
  const when = g.spans.length > 1 ? `${g.spans.length} times, ${span}` : span;
  return `${g.rule.padEnd(3)} ${g.who}  ${when}  ${RULES[g.rule]}`;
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

/** A sweep sample's down, or why there is none (the server's word for it). */
const loadSample = async (down: string): Promise<Down | string> => {
  try {
    const res = await fetch(`/api/lab/sample/${encodeURIComponent(down)}`);
    if (res.ok) return (await res.json()) as Schemas['LabCompleted'];
    const why = ((await res.json()) as { detail?: string }).detail;
    return `sample ${down}: ${why ?? res.status} (FB_LAB_SAMPLE, with vp run dev)`;
  } catch {
    return 'sample downs need the server running: vp run dev';
  }
};

export const renderDowns = (root: HTMLElement, o: Options): void => {
  void loadReal().then(async (real) => {
    if (o.sample) {
      const got = await loadSample(o.sample);
      if (typeof got !== 'string') return drawDowns(root, o, got, real);
      // None: the page as it would be without it, saying why.
      const fallback = { call: EXAMPLES.find((c) => c.id === o.play)!, notes: [] };
      return drawDowns(root, { ...o, sample: undefined, real: undefined }, fallback, got);
    }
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
  const rules = groupBroken(broken(strip, call));
  const players = [...call.offense.players, ...call.defense.players].map((p) => p.slot);
  let track: Record<string, number> = Object.fromEntries(
    Object.entries(o.track ?? {}).filter(([slot]) => players.includes(slot)),
  );
  /** Whoever is breaking a rule on a tick, in red; the followed, a dot each. */
  const marksAt = (tick: number): Marks => ({
    outline: new Map(
      rules
        .filter((g) => players.includes(g.who))
        .filter((g) => g.spans.some((b) => tick >= b.from && tick <= b.to))
        .map((g) => [g.who, BREAKING]),
    ),
    dot: new Map(Object.entries(track).map(([slot, c]) => [slot, TRACK_COLOURS[c]!])),
  });

  /** One level's frame for a tick; its halo kept for the glow. */
  const glows = new Map<Zoom, Halo | null>();
  const frameAt = (zoom: Zoom, tick: number): Uint32Array => {
    const { pixels, halo } = view.frameAt(zoom, tick, marksAt(tick));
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
    history.replaceState(null, '', downsHref({ ...o, zoom, track }));
  };

  // ---- controls ----
  const slider = el('input', { width: `${(size[0] * o.scale) / devicePixelRatio}px` });
  slider.type = 'range';
  slider.min = '0';
  slider.max = String(strip.ticks - 1);
  const clock = el('div', { color: css(ramp('ash', 3)), margin: '4px 0' });
  const log = el('div', { lineHeight: '1.5' });
  const ruled = el('div', { lineHeight: '1.5', whiteSpace: 'pre' });
  const ruleLinks = rules.map((g) => {
    const from = g.spans[0]!.from;
    const a = link(`${downsHref(o)}&tick=${from}`);
    a.textContent = brokenLabel(g, strip.snap ?? 0);
    a.addEventListener('click', (e) => {
      e.preventDefault();
      tick = from;
      playing = false;
      shown = -1;
      show();
      history.replaceState(null, '', `${downsHref({ ...o, zoom, track })}&tick=${from}`);
    });
    return { g, a };
  });
  ruled.append(
    el(
      'div',
      { color: css(ramp('ash', 2)) },
      rules.length ? `rules broken: ${rules.length}` : 'no rule broken',
    ),
    ...ruleLinks.map(({ a }) => {
      const row = el('div');
      row.append(a);
      return row;
    }),
  );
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
    for (const { g, a } of ruleLinks) {
      const lit = g.spans.some((b) => tick >= b.from && tick <= b.to);
      a.style.color = css(lit ? ramp('flame', 4) : ramp('ash', 2));
    }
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
    const a = link(downsHref({ ...o, sample: undefined, real: undefined, play: c.id }));
    a.textContent = c.id;
    a.title = c.title;
    const on = !o.real && !o.sample && c.id === o.play;
    a.style.color = css(on ? ramp('ash', 4) : ramp('ash', 2));
    if (on) a.style.textDecoration = 'underline';
    plays.append(a);
  }
  const reals = el('div', { margin: '2px 0 8px', color: css(ramp('ash', 2)) });
  if (o.sample)
    reals.append(
      el('span', { color: css(ramp('ash', 4)), marginRight: '12px' }, `sample down ${o.sample}`),
    );
  if (typeof real === 'string') reals.append(real);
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
      history.replaceState(null, '', downsHref({ ...o, zoom, track, find: find() }));
    });
    pick.addEventListener('change', () => {
      location.search = downsHref({
        ...o,
        sample: undefined,
        real: pick.value || undefined,
        seed: 1,
        find: find(),
      });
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
  // The men to follow: a box each, by side; ticked, a colour of his own and a dot over him.
  /** Each box and count in the track list, put right after the men followed change. */
  const listed: (() => void)[] = [];
  const setTrack = (next: Record<string, number>): void => {
    track = next;
    for (const refresh of listed) refresh();
    shown = -1;
    show();
    history.replaceState(null, '', downsHref({ ...o, zoom, track }));
  };
  const trackList = (): HTMLElement => {
    const box = el('details', { margin: '2px 0' });
    const head = el('summary', { color: css(ramp('ash', 2)), cursor: 'pointer' });
    const count = (): void => {
      const n = Object.keys(track).length;
      head.textContent = n ? `track players (${n})` : 'track players';
    };
    count();
    listed.push(count);
    const rows = el('div', { display: 'flex', gap: '24px', margin: '4px 0 0 72px' });
    for (const [side, units] of [
      ['offense', call.offense.players],
      ['defense', call.defense.players],
    ] as const) {
      const col = el('div', { lineHeight: '1.6' });
      col.append(el('div', { color: css(ramp('ash', 2)) }, side));
      for (const p of units) {
        const label = el('label', {
          display: 'flex',
          gap: '6px',
          alignItems: 'center',
          cursor: 'pointer',
        });
        const check = el('input');
        check.type = 'checkbox';
        check.checked = p.slot in track;
        const swatch = el('span', { width: '10px', height: '10px', display: 'inline-block' });
        const paint = (): void => {
          const c = track[p.slot];
          swatch.style.background = c === undefined ? 'transparent' : css(TRACK_COLOURS[c]!);
        };
        paint();
        listed.push(() => {
          check.checked = p.slot in track;
          paint();
        });
        check.addEventListener('change', () => setTrack(toggled(track, p.slot)));
        label.append(check, swatch, el('span', {}, `${p.slot} ${p.pos}`));
        col.append(label);
      }
      rows.append(col);
    }
    box.append(head, rows);
    return box;
  };
  const teams = Object.keys(TEAM_COLOURS);
  const art = el('div');
  art.id = ART;
  art.style.position = 'relative';
  art.style.width = 'fit-content';
  art.append(screen.canvas, glow.canvas);
  art.style.cursor = 'pointer';
  art.addEventListener('click', (e) => {
    const box = screen.canvas.getBoundingClientRect();
    const at: [number, number] = [
      ((e.clientX - box.left) * size[0]) / box.width,
      ((e.clientY - box.top) * size[1]) / box.height,
    ];
    const men = strip.tracks.flatMap((t) => {
      if (t.actor.kind !== 'player') return [];
      const pose = t.poses[Math.min(tick, t.poses.length - 1)]!;
      const [x, y] = view.screenAt(zoom, tick, pose.x, pose.y);
      return [{ slot: t.actor.id, x, y }];
    });
    const slot = nearest(men, at, PICK_REACH[zoom]);
    if (slot) setTrack(toggled(track, slot));
  });
  const side = el('div', {
    display: 'flex',
    gap: '32px',
    marginTop: '12px',
    alignItems: 'flex-start',
  });
  side.append(summary(call, notes), log, ruled);
  root.append(
    el('h1', { fontSize: '18px', margin: '0 0 4px' }, 'Downs'),
    el(
      'div',
      { marginBottom: '8px', color: css(ramp('ash', 2)) },
      'one down from its action strip: every pose baked per tick from the call, then read back · tick=N in the URL opens paused there · Space play or pause · Left and Right step (Shift: ten) · minus and plus zoom out and in · 0 the start · S slow motion · G grayscale',
    ),
    plays,
    reals,
    ...(o.real && !o.sample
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
    trackList(),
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
