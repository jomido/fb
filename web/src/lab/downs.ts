/**
 * Lab page (?page=downs): one down at a time, drawn from its ActionStrip
 * (src/plays/, plans/current.md). Pick a hand-written call; the
 * choreographer bakes it once, and the page only reads the strip, so it can
 * play, pause, step and scrub. A 640x360 camera (or 960x540, on trial:
 * `frame=960`) centres on the ball, moving off it only to take in every
 * player when they all fit, at 16 px per yard; a player beyond the frame
 * is a pointer on its edge in his jersey (ui/offscreen.ts). The offense
 * (team, home kit) goes left to right against the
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

import { drawField, fieldGeometry, midY, yardX } from '../field/field';
import { dissolve } from '../gfx/dither';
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
import {
  type Marker,
  type MarkerKey,
  type MarkerLevel,
  drawBallMarker,
  drawMarker,
} from '../players/markers';
import type { OfficialStateName } from '../players/officials';
import type { StateName } from '../players/poses';
import {
  HALO,
  type Ring,
  type RingLevel,
  drawRing,
  haloOf,
  ringFrame,
} from '../players/possession';
import { ANCHOR } from '../players/body';
import type { Pixmap } from '../gfx/pixmap';
import { createSpriteCache } from '../players/sprite';
import { type PlayCall, provenance } from '../plays/call';
import { choreograph } from '../plays/choreo';
import { EXAMPLES } from '../plays/examples';
import { type ActionStrip, HZ, sample } from '../plays/strip';
import { TEAM_COLOURS } from '../teams/colours';
import { type Direction, drawPointer, pointers } from '../ui/offscreen';
import { type Placed, createCamera, createGlow, createScreen } from './compose';
import { ART, css, el, link } from './dom';

const YARD = 16;
const SCALES = [2, 3, 4];
const SEEDS = [1, 2, 3, 4, 5, 6];
/**
 * The frame, by its width: the game's 640x360, or 960x540 on trial (Jon, 2026-12-13), which
 * shows 33.75 yd across the field at 16 px per yard, so a whole formation fits.
 */
/** The zoom levels, px per yard (field/field.ts FIELD_SCALES): discs at 5 and 8, players at 16. */
const ZOOMS = [5, 8, 16] as const;
type Zoom = (typeof ZOOMS)[number];
/** How long the dither between two levels lasts, ms. */
const CUT_MS = 400;
const FRAMES: Readonly<Record<number, readonly [number, number]>> = {
  640: [640, 360],
  960: [960, 540],
};

type Options = {
  play: string;
  /** A real partial call's id (the contract's), completed by the server; else `play`. */
  real?: string;
  seed: number;
  team: string;
  opponent: string;
  scale: number;
  /** The frame's width: a key of FRAMES. */
  frame: number;
  /** The zoom level it opens at. */
  zoom: Zoom;
  tick?: number;
};

export const downsHref = (o: Options): string =>
  `?page=downs&play=${o.play}&team=${o.team}&opponent=${o.opponent}&scale=${o.scale}` +
  (o.frame !== 640 ? `&frame=${o.frame}` : '') +
  (o.zoom !== 16 ? `&zoom=${o.zoom}` : '') +
  (o.real ? `&real=${encodeURIComponent(o.real)}&seed=${o.seed}` : '');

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

/** Px kept around the outermost players when the camera fits them all: half a sprite. */
const FIT_MARGIN = 16;

/**
 * The camera's top left on the field, per tick: on the ball (the QB until he lets it go),
 * moved off it only as far as takes every player in, and only when they all fit. So the
 * play is centred where it happens, and nobody is cut off who need not be. Eased; inside
 * the field.
 */
const cameraPath = (
  strip: ActionStrip,
  toPx: (x: number, y: number) => [number, number],
  [w, h]: readonly [number, number],
  width: number,
  height: number,
): [number, number][] => {
  const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
  /** The top left along one axis: centred on `ball`, shifted to fit `lo..hi` if it can. */
  const axis = (ball: number, lo: number, hi: number, size: number): number => {
    const [least, most] = [hi + FIT_MARGIN - size, lo - FIT_MARGIN];
    return least <= most ? clamp(ball - size / 2, least, most) : ball - size / 2;
  };
  const players = strip.tracks.filter((t) => t.actor.kind === 'player');
  const out: [number, number][] = [];
  let cam: [number, number] | null = null;
  strip.ball.forEach((b, t) => {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of players) {
      const [px, py] = toPx(p.poses[t]!.x, p.poses[t]!.y);
      [x0, y0, x1, y1] = [Math.min(x0, px), Math.min(y0, py), Math.max(x1, px), Math.max(y1, py)];
    }
    const [bx, by] = toPx(b.x, b.y);
    const want: [number, number] = [axis(bx, x0, x1, w), axis(by, y0, y1, h)];
    cam = cam ? [cam[0] + (want[0] - cam[0]) * 0.06, cam[1] + (want[1] - cam[1]) * 0.06] : want;
    // Inside the field; a field smaller than the frame sits in its middle.
    const inside = (v: number, room: number): number =>
      Math.round(room < 0 ? room / 2 : clamp(v, 0, room));
    out.push([inside(cam[0], width - w), inside(cam[1], height - h)]);
  });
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
  const size = FRAMES[o.frame]!;
  /** A zoom level's field, camera path and camera, made when first shown. */
  type Level = {
    toPx: (x: number, y: number) => [number, number];
    cam: [number, number][];
    camera: ReturnType<typeof createCamera>;
  };
  const levels = new Map<Zoom, Level>();
  const levelOf = (zoom: Zoom): Level => {
    let level = levels.get(zoom);
    if (!level) {
      const g = fieldGeometry(zoom);
      const ground = drawField(g, 1);
      const los = yardX(g, call.situation.yardline);
      const toPx = (x: number, y: number): [number, number] => [
        Math.round(los + x * zoom),
        Math.round(midY(g) + (call.situation.hash + y) * zoom),
      ];
      level = {
        toPx,
        cam: cameraPath(strip, toPx, size, ground.width, ground.height),
        camera: createCamera(ground, size[0], size[1], o.scale),
      };
      levels.set(zoom, level);
    }
    return level;
  };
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

  const xy = ([x, y]: [number, number]): { x: number; y: number } => ({ x, y });
  const pointerLits = new Map<string, Placed['lit']>();
  const markerLits = new Map<string, Marker>();
  const pointerOf = (direction: Direction, team: 'offense' | 'defense'): Placed['lit'] => {
    const key = `${direction}/${team}`;
    let lit = pointerLits.get(key);
    if (!lit) {
      const { jersey } = kitOf(team, 0);
      lit = { pixmap: drawPointer(direction, ramp(jersey.ramp, jersey.step)), shadow: [] };
      pointerLits.set(key, lit);
    }
    return lit;
  };

  /** Whoever has the ball is circled by it: an arc and a football orbiting him, under every player (possession.ts). */
  const rings = new Map<string, Ring>();
  const ringAt = (
    now: ReturnType<typeof sample>,
    zoom: RingLevel,
    toPx: Level['toPx'],
    gx: number,
    gy: number,
  ): Placed[] => {
    const holder = now.actors.find(({ track }) => track.actor.id === now.ball.holder);
    if (!holder) return [];
    const key = `${zoom}/${ringFrame(now.tick)}`;
    let ring = rings.get(key);
    if (!ring) {
      ring = drawRing(zoom, ringFrame(now.tick));
      rings.set(key, ring);
    }
    const [x, y] = toPx(holder.pose.x, holder.pose.y);
    return [{ lit: ring, anchor: ring.anchor, x: x - gx, y: y - gy }];
  };

  /**
   * The carrier's halo: gold, a pixel out from his drawing, just under it (sorted a hair
   * before him); kept as `glowing` for the glow drawn over the frame.
   */
  const halos = new WeakMap<Pixmap, Placed['lit']>();
  let glowing: { pixmap: Pixmap; x: number; y: number } | null = null;
  const enshrine = (
    pixmap: Pixmap,
    anchor: number,
    x: number,
    y: number,
    depth: number,
  ): Placed & { depth: number } => {
    let lit = halos.get(pixmap);
    if (!lit) {
      lit = { pixmap: haloOf(pixmap), shadow: [] };
      halos.set(pixmap, lit);
    }
    glowing = { pixmap: lit.pixmap, x: x - anchor - 1, y: y - anchor - 1 };
    return { lit, anchor: anchor + 1, x, y, depth: depth - 0.001 };
  };

  /** The sprites of the closest level, 16 px per yard: the players drawn whole. */
  const spritesAt = (now: ReturnType<typeof sample>, { toPx, cam }: Level): Placed[] => {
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
      if (track.actor.id === now.ball.holder)
        placed.push(enshrine(lit.pixmap, ANCHOR, x - gx, y - gy, y));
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
    return [...ringAt(now, 16, toPx, gx, gy), ...placed, ...extra];
  };

  /** The discs of a far level (5 or 8 px per yard): markers, never shrunken sprites. */
  const markersAt = (
    now: ReturnType<typeof sample>,
    zoom: MarkerLevel,
    { toPx, cam }: Level,
  ): Placed[] => {
    const [gx, gy] = cam[now.tick]!;
    const out: (Placed & { depth: number })[] = [];
    for (const { track, pose } of now.actors) {
      const [x, y] = toPx(pose.x, pose.y);
      const official = track.actor.kind === 'official';
      const key: MarkerKey = {
        level: zoom,
        build: track.actor.kind === 'player' ? track.actor.build : 'light',
        facing: pose.facing,
        ball: now.ball.holder === track.actor.id,
        ...(official ? { striped: true } : {}),
      };
      const owner =
        track.actor.kind === 'official'
          ? `official/${track.actor.id === 'R'}`
          : `${track.actor.team}/${track.actor.skin}`;
      const id = `${owner}/${key.level}/${key.build}/${key.facing}/${key.ball}`;
      let m = markerLits.get(id);
      if (!m) {
        m = drawMarker(
          key,
          track.actor.kind === 'official'
            ? officialKit(track.actor.id === 'R', 0)
            : kitOf(track.actor.team, track.actor.skin),
        );
        markerLits.set(id, m);
      }
      out.push({ lit: m, anchor: m.anchor, x: x - gx, y: y - gy, depth: y });
      if (track.actor.id === now.ball.holder)
        out.push(enshrine(m.pixmap, m.anchor, x - gx, y - gy, y));
    }
    out.sort((p, q) => p.depth - q.depth);
    out.unshift(...ringAt(now, zoom, toPx, gx, gy).map((r) => ({ ...r, depth: -Infinity })));
    const b = now.ball;
    if (!b.holder) {
      const [x, y] = toPx(b.x, b.y);
      const m = drawBallMarker(zoom, b.flight?.facing ?? 'E', b.height * YARD, kitOf('offense', 0));
      out.push({ lit: m, anchor: m.anchor, x: x - gx, y: y - gy, depth: y });
    }
    return out;
  };

  /** One level's frame for a tick, drawn into its camera; its pixels to show or mix. */
  const glows = new Map<Zoom, typeof glowing>();
  const frameAt = (zoom: Zoom, tick: number): Uint32Array => {
    const level = levelOf(zoom);
    const now = sample(strip, tick);
    const [gx, gy] = level.cam[now.tick]!;
    glowing = null;
    const drawn = zoom === 16 ? spritesAt(now, level) : markersAt(now, zoom, level);
    glows.set(zoom, glowing);
    // Players beyond the frame: a pointer on its edge in his jersey (ui/offscreen.ts).
    const off = pointers(
      now.actors.flatMap(({ track, pose }) =>
        track.actor.kind === 'player'
          ? [{ ...xy(level.toPx(pose.x, pose.y)), of: track.actor.team }]
          : [],
      ),
      { x: gx, y: gy, w: size[0], h: size[1] },
    ).map((p) => ({ lit: pointerOf(p.direction, p.of), anchor: 0, x: p.x, y: p.y }));
    level.camera.draw(gx, gy, [...drawn, ...off]);
    return level.camera.pixels;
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
    glow.draw(glows.get(at) ?? null, 0.5 + 0.5 * Math.sin((tick / HZ) * Math.PI * 2));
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
