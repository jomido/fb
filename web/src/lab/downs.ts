/**
 * Lab page (?page=downs): one down at a time, drawn from its ActionStrip
 * (src/plays/, plans/current.md). Pick a hand-written call; the
 * choreographer bakes it once, and the page only reads the strip, so it can
 * play, pause, step and scrub. A 640x360 camera follows the ball at 16 px
 * per yard; the offense (team, home kit) goes left to right against the
 * opponent (away kit), with the seven officials.
 *
 * Real plays: with the server in dev (`vp run dev` sets FB_DEV=1), the
 * page lists the contract's real partial calls (server/src/fb/nfl/
 * contract.json) and completes the one picked through `/api/lab/complete`
 * with the seed in the URL, so a change to completion shows on reload.
 *
 * Keys: Space play or pause · Left and Right step a tick (Shift: ten) · 0
 * from the start · S slow motion. Beside the field: the call, each field
 * marked fact (from the record), part (some of it), or fill (chosen), and
 * the events so far.
 */

import { GAME_HEIGHT, GAME_WIDTH } from '../core/frame';
import { drawField, fieldGeometry, midY, yardX } from '../field/field';
import { ramp } from '../gfx/palette';
import type { components } from '../net/schema';
import {
  BIG_ABOVE,
  type BallKey,
  FLIGHTS,
  SPIN_TICKS,
  ballShadow,
  ballSprite,
  flightAt,
  spinFrames,
} from '../players/ball';
import { kitFor, officialKit } from '../players/kit';
import type { OfficialStateName } from '../players/officials';
import type { StateName } from '../players/poses';
import { createSpriteCache } from '../players/sprite';
import { type PlayCall, provenance } from '../plays/call';
import { choreograph } from '../plays/choreo';
import { EXAMPLES } from '../plays/examples';
import { type ActionStrip, HZ, sample } from '../plays/strip';
import { TEAM_COLOURS } from '../teams/colours';
import { type Placed, createCamera } from './compose';
import { ART, css, el, link } from './dom';

const YARD = 16;
const SCALES = [2, 3, 4];
const SEEDS = [1, 2, 3, 4, 5, 6];

type Options = {
  play: string;
  /** A real partial call's id (the contract's), completed by the server; else `play`. */
  real?: string;
  seed: number;
  team: string;
  opponent: string;
  scale: number;
  tick?: number;
};

export const downsHref = (o: Options): string =>
  `?page=downs&play=${o.play}&team=${o.team}&opponent=${o.opponent}&scale=${o.scale}` +
  (o.real ? `&real=${encodeURIComponent(o.real)}&seed=${o.seed}` : '');

export const downsOptions = (params: URLSearchParams): Options => {
  const teams = Object.keys(TEAM_COLOURS);
  const team = (params.get('team') ?? '').toUpperCase();
  const opponent = (params.get('opponent') ?? '').toUpperCase();
  const play = params.get('play') ?? '';
  const scale = Number(params.get('scale'));
  return {
    play: EXAMPLES.some((c) => c.id === play) ? play : EXAMPLES[0]!.id,
    team: teams.includes(team) ? team : 'MON',
    opponent: teams.includes(opponent) ? opponent : 'CAP',
    scale: SCALES.includes(scale) ? scale : 2,
    seed: Math.max(1, Number.parseInt(params.get('seed') ?? '', 10) || 1),
    ...(params.get('real') ? { real: params.get('real')! } : {}),
    ...(params.has('tick') ? { tick: Math.max(0, Number(params.get('tick')) || 0) } : {}),
  };
};

const cache = createSpriteCache();
const balls = new Map<string, ReturnType<typeof ballSprite>>();
const ballLit = (key: BallKey): ReturnType<typeof ballSprite> => {
  const id = `${key.object}|${key.spin}|${key.facing}|${key.frame}|${key.big}|${key.shadow}`;
  let lit = balls.get(id);
  if (!lit) {
    lit = ballSprite(key);
    balls.set(id, lit);
  }
  return lit;
};

/** The camera's top left on the field, per tick: eased toward the ball, ahead of it, inside the field. */
const cameraPath = (
  strip: ActionStrip,
  toPx: (x: number, y: number) => [number, number],
  width: number,
  height: number,
): [number, number][] => {
  const clamp = (v: number, hi: number): number => Math.max(0, Math.min(hi, v));
  const out: [number, number][] = [];
  let cam: [number, number] | null = null;
  for (const b of strip.ball) {
    const [px, py] = toPx(b.x, b.y);
    const want: [number, number] = [px - GAME_WIDTH / 2 + 60, py - GAME_HEIGHT / 2];
    cam = cam ? [cam[0] + (want[0] - cam[0]) * 0.06, cam[1] + (want[1] - cam[1]) * 0.06] : want;
    out.push([
      Math.round(clamp(cam[0], width - GAME_WIDTH)),
      Math.round(clamp(cam[1], height - GAME_HEIGHT)),
    ]);
  }
  return out;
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
    const partial = typeof real === 'string' ? undefined : real.find((p) => p.id === o.real);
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
  const strip = choreograph(call);
  const g = fieldGeometry(YARD);
  const ground = drawField(g, 1);
  const los = yardX(g, call.situation.yardline);
  const toPx = (x: number, y: number): [number, number] => [
    Math.round(los + x * YARD),
    Math.round(midY(g) + (call.situation.hash + y) * YARD),
  ];
  const cam = cameraPath(strip, toPx, ground.width, ground.height);
  const camera = createCamera(ground, GAME_WIDTH, GAME_HEIGHT, o.scale);
  const kits = new Map<string, ReturnType<typeof kitFor>>();
  const kitOf = (team: 'offense' | 'defense', skin: number): ReturnType<typeof kitFor> => {
    const key = `${team}/${skin}`;
    let kit = kits.get(key);
    if (!kit) {
      const offense = team === 'offense';
      kit = kitFor(TEAM_COLOURS[offense ? o.team : o.opponent]!, offense ? 'home' : 'away', skin);
      kits.set(key, kit);
    }
    return kit;
  };

  const draw = (tick: number): void => {
    const now = sample(strip, tick);
    const [gx, gy] = cam[now.tick]!;
    const placed: (Placed & { depth: number })[] = [];
    for (const { track, pose } of now.actors) {
      const [x, y] = toPx(pose.x, pose.y);
      const lit =
        track.actor.kind === 'official'
          ? cache.get(
              {
                actor: 'official',
                state: pose.state as OfficialStateName,
                frame: pose.frame,
                facing: pose.facing,
                hand: pose.hand,
              },
              `official/${track.actor.id}/${track.actor.skin}`,
              officialKit(track.actor.id === 'R', track.actor.skin),
            )
          : cache.get(
              {
                state: pose.state as StateName,
                frame: pose.frame,
                facing: pose.facing,
                build: track.actor.build,
                hand: pose.hand,
              },
              `${track.actor.team}/${track.actor.skin}/${o.team}/${o.opponent}`,
              kitOf(track.actor.team, track.actor.skin),
            );
      placed.push({ lit, x: x - gx, y: y - gy, depth: y });
    }
    placed.sort((a, b) => a.depth - b.depth);
    const extra: Placed[] = [];
    const b = now.ball;
    if (!b.holder) {
      const [x, y] = toPx(b.x, b.y);
      const spin = b.flight ? FLIGHTS[b.flight.kind].spin : 'spiral';
      extra.push({
        lit: ballLit({
          object: 'ball',
          spin,
          facing: b.flight?.facing ?? 'E',
          frame: b.flight ? Math.floor(b.flight.tick / SPIN_TICKS) % spinFrames(spin) : 0,
          big: b.height > BIG_ABOVE,
          shadow: ballShadow(b.height * YARD),
        }),
        x: x - gx,
        y: y - gy,
      });
    }
    for (const { flag, ticks } of now.flags) {
      const f = flightAt('flag', flag.from, flag.to, 1, ticks);
      const [x, y] = toPx(f.x, f.y);
      extra.push({
        lit: ballLit({
          object: 'flag',
          spin: 'flutter',
          facing: 'E',
          frame: f.done ? 0 : Math.floor(ticks / SPIN_TICKS) % spinFrames('flutter'),
          big: false,
          shadow: ballShadow(f.height * YARD),
        }),
        x: x - gx,
        y: y - gy,
      });
    }
    camera.draw(gx, gy, [...placed, ...extra]);
  };

  // ---- controls ----
  const slider = el('input', { width: `${(GAME_WIDTH * o.scale) / devicePixelRatio}px` });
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
    if (tick === shown) return;
    shown = tick;
    draw(tick);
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
    if (e.key === ' ') {
      e.preventDefault();
      playing = !playing;
      if (playing && tick >= strip.ticks - 1) tick = 0;
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      playing = false;
      const step = (e.shiftKey ? 10 : 1) * (e.key === 'ArrowRight' ? 1 : -1);
      tick = Math.max(0, Math.min(strip.ticks - 1, tick + step));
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
    const pick = el('select', { font: 'inherit' });
    pick.append(el('option', {}, `real plays (${real.length})`));
    for (const p of real) {
      const opt = el('option', {}, p.id);
      opt.value = p.id;
      opt.selected = p.id === o.real;
      pick.append(opt);
    }
    pick.addEventListener('change', () => {
      location.search = downsHref({ ...o, real: pick.value || undefined, seed: 1 });
    });
    reals.append(pick);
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
  const teams = Object.keys(TEAM_COLOURS);
  const art = el('div');
  art.id = ART;
  art.append(camera.canvas);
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
      'one down from its action strip: every pose baked per tick from the call, then read back · tick=N in the URL opens paused there · Space play or pause · Left and Right step (Shift: ten) · 0 the start · S slow motion · G grayscale',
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
