/**
 * Lab page (?page=players): the overhead player (src/players/), at 16 px per
 * yard, on real grass. Three views:
 *   - the sheet: every state in all eight facings, animated, and each
 *     state's frames side by side facing E;
 *   - a formation: two teams lined up on the field, home against away, in a
 *     640x360 window (the camera's view);
 *   - the playground: one player follows the pointer, so turning and
 *     striding can be judged; keys start the one-shot actions.
 *   - markers: the discs that stand in for players at 5 and 8 px per yard,
 *     and the formation on the field at each.
 * Pick team, opponent, build, skin, hand and scale from the bar; G toggles
 * grayscale. Composited here in plain 2D canvas: shadows step the grass
 * under them one darker along its ramp (pixel-art.md 4), never alpha.
 */

import { GAME_HEIGHT, GAME_WIDTH } from '../core/frame';
import { drawField, fieldGeometry, midY, yardX } from '../field/field';
import { darker, ramp } from '../gfx/palette';
import type { Pixmap } from '../gfx/pixmap';
import { ANCHOR, FACINGS, type Facing } from '../players/body';
import { type Kit, SKINS, type Side, kitFor } from '../players/kit';
import { MARKER_LEVELS, type MarkerLevel, drawMarker } from '../players/markers';
import { CELL, type Lit } from '../players/light';
import {
  strideOf,
  gaitFor,
  sharpTurn,
  turnBy,
  facingOf,
  frameAt,
  stepHeading,
  strideFrame,
  type Heading,
} from '../players/motion';
import { BUILDS, type BuildName, LATER, STATES, type StateName } from '../players/poses';
import { type Hand, createSpriteCache } from '../players/sprite';
import { TEAM_COLOURS } from '../teams/colours';
import { ART, css, el, link } from './dom';

const YARD = 16;
const SCALES = [2, 3, 4, 6];

type Options = {
  team: string;
  opponent: string;
  side: Side;
  build: BuildName;
  skin: number;
  hand: Hand;
  scale: number;
};

export const playersHref = (o: Options): string =>
  `?page=players&team=${o.team}&opponent=${o.opponent}&side=${o.side}&build=${o.build}&skin=${o.skin}&hand=${o.hand}&scale=${o.scale}`;

export const playerOptions = (params: URLSearchParams): Options => {
  const teams = Object.keys(TEAM_COLOURS);
  const team = (params.get('team') ?? '').toUpperCase();
  const opponent = (params.get('opponent') ?? '').toUpperCase();
  const build = params.get('build') ?? '';
  const scale = Number(params.get('scale'));
  return {
    team: teams.includes(team) ? team : 'MON',
    opponent: teams.includes(opponent) ? opponent : 'CAP',
    side: params.get('side') === 'away' ? 'away' : 'home',
    build: build in BUILDS ? (build as BuildName) : 'normal',
    skin: Math.abs(Number.parseInt(params.get('skin') ?? '', 10) || 0) % SKINS.length,
    hand: params.get('hand') === 'left' ? 'left' : 'right',
    scale: SCALES.includes(scale) ? scale : 3,
  };
};

// ---- compositing ------------------------------------------------------------

const rgba = (c: number): number =>
  (0xff000000 | ((c & 0xff) << 16) | (c & 0xff00) | ((c >> 16) & 0xff)) >>> 0;

/** Something drawn at (x, y): a sprite (anchor ANCHOR) or a marker (its own anchor). */
type Placed = { lit: Pick<Lit, 'pixmap' | 'shadow'>; anchor?: number; x: number; y: number };

/**
 * A window of `w` x `h` art px onto a ground pixmap at (gx, gy), shown at
 * `scale` device px per art px. `draw` composites sprites anchored at
 * window coordinates.
 */
const createView = (
  ground: Pixmap,
  gx: number,
  gy: number,
  w: number,
  h: number,
  scale: number,
): { canvas: HTMLCanvasElement; draw: (sprites: readonly Placed[]) => void } => {
  const base = new Uint32Array(w * h);
  const shaded = new Uint32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [fx, fy] = [gx + x, gy + y];
      const inside = fx >= 0 && fy >= 0 && fx < ground.width && fy < ground.height;
      const c = (inside ? ground.pixels[fy * ground.width + fx] : null) ?? ramp('ink', 0);
      base[y * w + x] = rgba(c);
      shaded[y * w + x] = rgba(darker(c));
    }
  const small = document.createElement('canvas');
  [small.width, small.height] = [w, h];
  const sctx = small.getContext('2d')!;
  const image = sctx.createImageData(w, h);
  const out = new Uint32Array(image.data.buffer);
  const canvas = el('canvas', {
    width: `${(w * scale) / devicePixelRatio}px`,
    height: `${(h * scale) / devicePixelRatio}px`,
    imageRendering: 'pixelated',
    display: 'block',
  });
  [canvas.width, canvas.height] = [w * scale, h * scale];
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return {
    canvas,
    draw: (sprites) => {
      out.set(base);
      for (const { lit, x, y, anchor = ANCHOR } of sprites)
        for (const [sx, sy] of lit.shadow) {
          const [px, py] = [x - anchor + sx, y - anchor + sy];
          if (px >= 0 && py >= 0 && px < w && py < h) out[py * w + px] = shaded[py * w + px]!;
        }
      for (const { lit, x, y, anchor = ANCHOR } of sprites)
        lit.pixmap.pixels.forEach((c, i) => {
          if (c === null) return;
          const pw = lit.pixmap.width;
          const [px, py] = [x - anchor + (i % pw), y - anchor + Math.floor(i / pw)];
          if (px >= 0 && py >= 0 && px < w && py < h) out[py * w + px] = rgba(c);
        });
      sctx.putImageData(image, 0, 0);
      ctx.drawImage(small, 0, 0, canvas.width, canvas.height);
    },
  };
};

// ---- animation --------------------------------------------------------------

const cache = createSpriteCache();
const kitName = (team: string, side: Side, skin: number): string => `${team}/${side}/${skin}`;

/** The frame of a state `ticks` in, for a player who has travelled `px`. */
const frameOf = (state: StateName, build: BuildName, ticks: number, px = 0): number => {
  const s = STATES[state];
  const frames = s.frames(BUILDS[build]);
  if (s.stride && px > 0) return strideFrame(px, frames.length, strideOf(state));
  return frameAt(
    frames.map((f) => f.ticks),
    ticks,
    s.loop,
  );
};

/** A tick of the page: `draw` is true on the last tick before a screen refresh. */
type Step = (tick: number, draw: boolean) => void;

/** One rAF loop for the page, in 60 Hz ticks. */
const run = (step: Step): void => {
  const start = performance.now();
  let last = -1;
  const frame = (now: number): void => {
    const tick = Math.floor(((now - start) * 60) / 1000);
    for (let t = Math.max(last + 1, tick - 3); t <= tick; t++) step(t, t === tick);
    last = tick;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
};

// ---- views ------------------------------------------------------------------

const heading = (text: string, sub: string): HTMLElement[] => [
  el('h2', { fontSize: '15px', margin: '24px 0 2px' }, text),
  el('div', { margin: '0 0 8px', color: css(ramp('ash', 2)) }, sub),
];

const sheet = (o: Options, ground: Pixmap, kit: Kit, steps: Step[]): HTMLElement => {
  const table = el('table', { borderCollapse: 'collapse' });
  const head = el('tr');
  head.append(
    el('th'),
    ...FACINGS.map((f) => el('th', { fontWeight: 'normal', color: css(ramp('ash', 2)) }, f)),
  );
  head.append(
    el(
      'th',
      { fontWeight: 'normal', color: css(ramp('ash', 2)), textAlign: 'left', paddingLeft: '16px' },
      'frames, facing E',
    ),
  );
  table.append(head);
  const name = kitName(o.team, o.side, o.skin);
  // Plain turf: between two yard lines, and between the numbers and the hashes.
  const g = fieldGeometry(YARD);
  const [gx, gy] = [yardX(g, 46) + 4, midY(g) - 100];
  for (const state of Object.keys(STATES) as StateName[]) {
    const row = el('tr');
    row.append(el('td', { paddingRight: '12px', whiteSpace: 'nowrap' }, STATES[state].title));
    for (const facing of FACINGS) {
      const view = createView(ground, gx, gy, CELL, CELL, o.scale);
      const td = el('td', { padding: '1px' });
      td.append(view.canvas);
      row.append(td);
      steps.push((t, draw) => {
        if (!draw) return;
        const frame = frameOf(state, o.build, STATES[state].loop ? t : t % 150);
        view.draw([
          {
            lit: cache.get({ state, frame, facing, build: o.build, hand: o.hand }, name, kit),
            x: ANCHOR,
            y: ANCHOR,
          },
        ]);
      });
    }
    const strip = el('td', { paddingLeft: '16px' });
    const frames = STATES[state].frames(BUILDS[o.build]);
    const cells = el('div', { display: 'flex', gap: '2px' });
    frames.forEach((_, frame) => {
      const view = createView(ground, gx, gy, CELL, CELL, o.scale);
      view.draw([
        {
          lit: cache.get({ state, frame, facing: 'E', build: o.build, hand: o.hand }, name, kit),
          x: ANCHOR,
          y: ANCHOR,
        },
      ]);
      cells.append(view.canvas);
    });
    strip.append(cells);
    row.append(strip);
    table.append(row);
  }
  return table;
};

type Spot = {
  yards: readonly [x: number, y: number];
  build: BuildName;
  state: StateName;
  facing: Facing;
  skin: number;
};

/** An offense facing E against a defense facing W, x in yards from the line of scrimmage, y in yards from the middle. */
const OFFENSE: readonly Spot[] = [
  ...[-3, -1.5, 0, 1.5, 3].map((y, i) => ({
    yards: [-0.7, y] as const,
    build: 'heavy' as const,
    state: 'stance3' as const,
    facing: 'E' as const,
    skin: i,
  })),
  { yards: [-0.9, 4.6], build: 'normal', state: 'stance3', facing: 'E', skin: 2 },
  { yards: [-1.6, 0], build: 'normal', state: 'underCenter', facing: 'E', skin: 3 },
  { yards: [-6.5, 0], build: 'light', state: 'stance2', facing: 'E', skin: 1 },
  { yards: [-0.9, -9], build: 'light', state: 'stance2', facing: 'E', skin: 0 },
  { yards: [-1.8, 8.5], build: 'light', state: 'stance2', facing: 'E', skin: 2 },
];
const DEFENSE: readonly Spot[] = [
  ...[-3.6, -0.8, 0.9, 3.6].map((y, i) => ({
    yards: [1, y] as const,
    build: 'heavy' as const,
    state: 'stance3' as const,
    facing: 'W' as const,
    skin: i + 1,
  })),
  ...[-3.5, 0, 3.5].map((y, i) => ({
    yards: [5, y] as const,
    build: 'normal' as const,
    state: 'stance2' as const,
    facing: 'W' as const,
    skin: i,
  })),
  { yards: [6, -9], build: 'light', state: 'stance2', facing: 'W', skin: 3 },
  { yards: [6, 8.5], build: 'light', state: 'stance2', facing: 'W', skin: 1 },
  { yards: [12, -4.5], build: 'light', state: 'idle', facing: 'W', skin: 0 },
  { yards: [12, 5], build: 'light', state: 'idle', facing: 'SW', skin: 2 },
];
const LOS = 35;
/** Where a field that fits the frame sits, as on the field page: room above for the scoreboard. */
const MARKER_FIELD_Y = 64;

const fieldWindow = (
  o: Options,
  ground: Pixmap,
): {
  canvas: HTMLCanvasElement;
  draw: (s: readonly Placed[]) => void;
  origin: [number, number];
} => {
  const g = fieldGeometry(YARD);
  const origin: [number, number] = [yardX(g, LOS) - 260, midY(g) - GAME_HEIGHT / 2];
  return { ...createView(ground, origin[0], origin[1], GAME_WIDTH, GAME_HEIGHT, o.scale), origin };
};

const formation = (o: Options, ground: Pixmap, steps: Step[]): HTMLElement => {
  const g = fieldGeometry(YARD);
  const view = fieldWindow(o, ground);
  const other: Side = o.side === 'home' ? 'away' : 'home';
  const teams: [Spot[], string, Side][] = [
    [[...OFFENSE], o.team, o.side],
    [[...DEFENSE], o.opponent, other],
  ];
  const placed = teams.flatMap(([spots, team, side]) =>
    spots.map((s, i) => ({
      ...s,
      team,
      side,
      offset: i * 17,
      x: Math.round(yardX(g, LOS) + s.yards[0] * YARD) - view.origin[0],
      y: Math.round(midY(g) + s.yards[1] * YARD) - view.origin[1],
    })),
  );
  steps.push((t, draw) => {
    if (!draw) return;
    view.draw(
      placed.map((p) => {
        const kit = kitFor(TEAM_COLOURS[p.team]!, p.side, p.skin);
        const frame = frameOf(p.state, p.build, t + p.offset);
        return {
          lit: cache.get(
            { state: p.state, frame, facing: p.facing, build: p.build, hand: 'right' },
            kitName(p.team, p.side, p.skin),
            kit,
          ),
          x: p.x,
          y: p.y,
        };
      }),
    );
  });
  return view.canvas;
};

/** The formation as markers, on the field drawn at a marker level: the whole field at 5, a window at 8. */
const markerField = (o: Options, level: MarkerLevel): HTMLElement => {
  const g = fieldGeometry(level);
  const ground = drawField(g, 1);
  const fits = ground.width <= GAME_WIDTH;
  const origin: [number, number] = fits
    ? [-Math.floor((GAME_WIDTH - ground.width) / 2), -MARKER_FIELD_Y]
    : [yardX(g, LOS) - 260, midY(g) - GAME_HEIGHT / 2];
  const view = createView(ground, origin[0], origin[1], GAME_WIDTH, GAME_HEIGHT, o.scale);
  const other: Side = o.side === 'home' ? 'away' : 'home';
  const teams: [readonly Spot[], string, Side][] = [
    [OFFENSE, o.team, o.side],
    [DEFENSE, o.opponent, other],
  ];
  view.draw(
    teams.flatMap(([spots, team, side]) =>
      spots.map((s) => {
        const m = drawMarker(
          { level, build: s.build, facing: s.facing, ball: s.state === 'underCenter' },
          kitFor(TEAM_COLOURS[team]!, side, 0),
        );
        return {
          lit: m,
          anchor: m.anchor,
          x: Math.round(yardX(g, LOS) + s.yards[0] * level) - origin[0],
          y: Math.round(midY(g) + s.yards[1] * level) - origin[1],
        };
      }),
    ),
  );
  return view.canvas;
};

/** Every marker for the picked team: each level, build and facing, without and with the ball. */
const markerSheet = (o: Options, ground: Pixmap): HTMLElement => {
  const box = el('div', { display: 'flex', flexDirection: 'column', gap: '4px' });
  const g = fieldGeometry(YARD);
  const kits: [string, Kit][] = (['home', 'away'] as Side[]).map((side) => [
    `${o.team} ${side}`,
    kitFor(TEAM_COLOURS[o.team]!, side, 0),
  ]);
  const step = 14;
  for (const [label, kit] of kits)
    for (const level of MARKER_LEVELS) {
      const row = el('div', { display: 'flex', alignItems: 'center', gap: '12px' });
      const placed: Placed[] = [];
      let x = 8;
      for (const ball of [false, true])
        for (const build of Object.keys(BUILDS) as BuildName[]) {
          for (const facing of level === 8 ? FACINGS : (['E'] as const)) {
            const m = drawMarker({ level, build, facing, ball }, kit);
            placed.push({ lit: m, anchor: m.anchor, x, y: 9 });
            x += step;
          }
          x += 6;
        }
      const view = createView(ground, yardX(g, 46) + 4, midY(g) - 100, x, 18, o.scale);
      view.draw(placed);
      row.append(el('span', { minWidth: '150px' }, `${label}, ${level} px/yd`), view.canvas);
      box.append(row);
    }
  return box;
};

/** One step of an action: a state, held `ticks` if it loops (else played through once). */
type Beat = { state: StateName; ticks?: number };
type Action = {
  beats: readonly Beat[];
  /** Keeps moving toward the pointer while it plays. */
  moves: boolean;
  /** Carrying the ball afterwards: true, false, or unchanged (undefined). */
  ball?: boolean;
};

const ACTIONS: Readonly<Record<string, Action>> = {
  t: { beats: [{ state: 'throw' }], moves: false, ball: false },
  h: { beats: [{ state: 'handoff' }], moves: false, ball: false },
  k: { beats: [{ state: 'takeHandoff' }], moves: true, ball: true },
  c: { beats: [{ state: 'catch' }], moves: true, ball: true },
  j: { beats: [{ state: 'jumpCatch' }], moves: false, ball: true },
  d: { beats: [{ state: 'diveCatch' }, { state: 'getUp' }], moves: false, ball: true },
  a: { beats: [{ state: 'stiffArm', ticks: 60 }], moves: true, ball: true },
  x: { beats: [{ state: 'tackle' }], moves: true },
  z: { beats: [{ state: 'diveTackle' }, { state: 'getUp' }], moves: false },
  f: {
    beats: [{ state: 'tackled' }, { state: 'down', ticks: 60 }, { state: 'getUp' }],
    moves: false,
  },
  v: { beats: [{ state: 'batDown' }], moves: false },
  s: { beats: [{ state: 'spike' }], moves: false, ball: false },
  n: { beats: [{ state: 'kneel', ticks: 90 }], moves: false },
  p: { beats: [{ state: 'punt' }], moves: false, ball: false },
  l: { beats: [{ state: 'kick' }], moves: false, ball: false },
  e: { beats: [{ state: 'celebrate', ticks: 120 }], moves: false },
};

const beatTicks = (beat: Beat, build: BuildName): number =>
  beat.ticks ?? STATES[beat.state].frames(BUILDS[build]).reduce((a, f) => a + f.ticks, 0);

/** Two flips make no flip: a left-hander shuffling left draws the right-hand shuffle. */
const flipBoth = (a: Hand, b: Hand): Hand => (a === b ? 'right' : 'left');

const playground = (o: Options, ground: Pixmap, kit: Kit, steps: Step[]): HTMLElement => {
  const view = fieldWindow(o, ground);
  const name = kitName(o.team, o.side, o.skin);
  let [x, y] = [260, GAME_HEIGHT / 2];
  let target: [number, number] = [x, y];
  let head: Heading = { facing: 'E', hold: 0 };
  let travelled = 0;
  let ball = false;
  let upfield = false;
  /** The action playing: its beats, which beat, when that beat began; a cut also carries its side. */
  let playing: { action: Action; beat: number; start: number; cut?: Hand } | null = null;
  let still = 0;
  let now = 0;
  view.canvas.addEventListener('pointermove', (e) => {
    const r = view.canvas.getBoundingClientRect();
    target = [
      ((e.clientX - r.left) / r.width) * GAME_WIDTH,
      ((e.clientY - r.top) / r.height) * GAME_HEIGHT,
    ];
  });
  addEventListener('keyup', (e) => {
    if (e.key === 'Shift') upfield = false;
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Shift') upfield = true;
    const k = e.key.toLowerCase();
    if (k === 'b') ball = !ball;
    const action = ACTIONS[k];
    if (action) playing = { action, beat: 0, start: now };
  });
  const CUT: Action = { beats: [{ state: 'cut' }], moves: true };
  steps.push((t, draw) => {
    now = t;
    // Advance the action: next beat, or done (a cut lands two facings round).
    if (playing) {
      const beat = playing.action.beats[playing.beat]!;
      if (t - playing.start >= beatTicks(beat, o.build)) {
        if (playing.cut)
          head = { facing: turnBy(head.facing, playing.cut === 'left' ? 2 : -2), hold: 0 };
        if (playing.beat + 1 < playing.action.beats.length)
          playing = { ...playing, beat: playing.beat + 1, start: t };
        else {
          if (playing.action.ball !== undefined) ball = playing.action.ball;
          playing = null;
        }
      }
    }
    const [dx, dy] = [target[0] - x, target[1] - y];
    const dist = Math.hypot(dx, dy);
    const moving = playing === null || playing.action.moves;
    const fast = (7 * YARD) / 60;
    const speed =
      !moving || dist < 3 ? 0 : dist < 28 && !upfield ? 0.6 : upfield ? fast * 0.6 : fast;
    let gait: { state: StateName; hand: Hand } = { state: ball ? 'carry' : 'run', hand: 'right' };
    if (speed > 0) {
      if (upfield) {
        head = stepHeading(head, 'E');
        gait = gaitFor(head.facing, dx, dy);
      } else {
        const want = facingOf(dx, dy);
        const cut = speed === fast && playing === null ? sharpTurn(head.facing, want) : null;
        if (cut) playing = { action: CUT, beat: 0, start: t, cut };
        else if (!playing?.cut) head = stepHeading(head, want);
      }
      const move = Math.min(speed, dist);
      [x, y] = [x + (dx / dist) * move, y + (dy / dist) * move];
      travelled += move;
      still = 0;
    } else still++;
    let state: StateName;
    let frame: number;
    let hand: Hand = o.hand;
    if (playing) {
      state = playing.action.beats[playing.beat]!.state;
      frame = frameOf(state, o.build, t - playing.start, STATES[state].stride ? travelled : 0);
      if (playing.cut) hand = flipBoth(o.hand, playing.cut);
    } else if (speed === 0) {
      state = 'idle';
      frame = frameOf('idle', o.build, still);
    } else {
      state = speed < 1 ? 'walk' : gait.state === 'run' && ball ? 'carry' : gait.state;
      frame = frameOf(state, o.build, t, travelled);
      hand = flipBoth(o.hand, gait.hand);
    }
    if (!draw) return;
    const lit = cache.get({ state, frame, facing: head.facing, build: o.build, hand }, name, kit);
    view.draw([{ lit, x: Math.round(x), y: Math.round(y) }]);
  });
  return view.canvas;
};

// ---- the page ---------------------------------------------------------------

const choices = <T extends string | number>(
  label: string,
  values: readonly T[],
  current: T,
  href: (v: T) => string,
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

export const renderPlayers = (root: HTMLElement, o: Options): void => {
  const ground = drawField(fieldGeometry(YARD), 1);
  const kit = kitFor(TEAM_COLOURS[o.team]!, o.side, o.skin);
  const steps: Step[] = [];
  const teams = Object.keys(TEAM_COLOURS);
  const bar = el('div', { marginBottom: '8px' });
  bar.append(
    choices('team', teams, o.team, (team) => playersHref({ ...o, team })),
    choices('opponent', teams, o.opponent, (opponent) => playersHref({ ...o, opponent })),
    choices('side', ['home', 'away'] as Side[], o.side, (side) => playersHref({ ...o, side })),
    choices('build', Object.keys(BUILDS) as BuildName[], o.build, (build) =>
      playersHref({ ...o, build }),
    ),
    choices(
      'skin',
      SKINS.map((_, i) => i),
      o.skin,
      (skin) => playersHref({ ...o, skin }),
    ),
    choices('hand', ['right', 'left'] as Hand[], o.hand, (hand) => playersHref({ ...o, hand })),
    choices('scale', SCALES, o.scale, (scale) => playersHref({ ...o, scale })),
  );
  const art = el('div');
  art.id = ART;
  art.append(
    ...heading(
      'Sheet',
      `${o.team} ${o.side}, ${o.build} build: every state in the 8 facings, animated; then its frames facing E`,
    ),
    sheet(o, ground, kit, steps),
    ...heading(
      'Formation',
      `${o.team} (${o.side}) on offense, facing E, against ${o.opponent} on defense: heavy linemen, normal QB, TE and LBs, light backs, receivers and DBs`,
    ),
    formation(o, ground, steps),
    ...heading(
      'Playground',
      'the player follows the pointer: turns sweep through each facing; a sharp turn at speed is a cut · hold Shift to keep facing E (upfield): backpedal and shuffle · B ball on/off · T throw · H hand off · K take a handoff · C catch · J jumping catch · D diving catch · A stiff arm · X tackle · Z diving tackle · F tackled, down, up · V bat a pass · S spike · N kneel · P punt · L place kick · E celebrate',
    ),
    playground(o, ground, kit, steps),
    ...heading(
      'Markers',
      'players at the far zoom levels: a disc in the kit (jersey with a trim dot; the ball colour for the carrier) · at 8 px per yard lit, larger for linemen, with a nub for the facing · plain at 5 · light, normal, heavy; then the same carrying the ball',
    ),
    markerSheet(o, ground),
    ...heading('Formation at 5 px per yard', 'the whole field in the frame'),
    markerField(o, 5),
    ...heading('Formation at 8 px per yard', 'a window onto the field'),
    markerField(o, 8),
    ...heading('Still to draw', 'the second list'),
    el('div', { columns: '2', maxWidth: '520px' }, LATER.join(' · ')),
  );
  root.append(
    el('h1', { fontSize: '18px', margin: '0 0 4px' }, 'Players'),
    el(
      'div',
      { marginBottom: '12px', color: css(ramp('ash', 2)) },
      'overhead, at 16 px per yard · each pose is drawn facing E and NE as an unlit mask; the other facings are exact turns of it, lit from the top left afterwards · G toggles grayscale',
    ),
    bar,
    art,
  );
  run((t, draw) => {
    for (const s of steps) s(t, draw);
  });
};
