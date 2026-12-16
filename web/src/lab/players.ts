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
import { ramp } from '../gfx/palette';
import type { Pixmap } from '../gfx/pixmap';
import { ANCHOR, FACINGS, type Facing } from '../players/body';
import { type Kit, SKINS, type Side, kitFor, officialKit } from '../players/kit';
import { MARKER_LEVELS, type MarkerLevel, drawMarker } from '../players/markers';
import {
  BIG_ABOVE,
  type BallKey,
  FLIGHTS,
  type FlightKind,
  type Point2,
  SPIN_TICKS,
  ballShadow,
  ballSprite,
  flightAt,
  flightTicks,
  spinFrames,
} from '../players/ball';
import {
  OFFICIAL_BUILD,
  OFFICIAL_STATES,
  type Official,
  type OfficialStateName,
} from '../players/officials';
import { CELL } from '../players/light';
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
import { type Hand, type SpriteKey, createSpriteCache } from '../players/sprite';
import { TEAM_COLOURS } from '../teams/colours';
import { type Placed, createGrid, createView } from './compose';
import { ART, css, el, link, typing } from './dom';

const YARD = 16;
const SCALES = [2, 3, 4, 6];

/** The page's views: one at a time, so only one animates. */
const VIEWS = {
  sheet: 'Sheet',
  officials: 'Officials',
  field: 'Formation',
  playground: 'Playground',
  ball: 'Ball',
  markers: 'Markers',
} as const;
type View = keyof typeof VIEWS;

type Options = {
  view: View;
  team: string;
  opponent: string;
  side: Side;
  build: BuildName;
  skin: number;
  hand: Hand;
  scale: number;
};

export const playersHref = (o: Options): string =>
  `?page=players&view=${o.view}&team=${o.team}&opponent=${o.opponent}&side=${o.side}&build=${o.build}&skin=${o.skin}&hand=${o.hand}&scale=${o.scale}`;

export const playerOptions = (params: URLSearchParams): Options => {
  const teams = Object.keys(TEAM_COLOURS);
  const team = (params.get('team') ?? '').toUpperCase();
  const opponent = (params.get('opponent') ?? '').toUpperCase();
  const build = params.get('build') ?? '';
  const scale = Number(params.get('scale'));
  const view = params.get('view') ?? '';
  return {
    view: view in VIEWS ? (view as View) : 'sheet',
    team: teams.includes(team) ? team : 'MON',
    opponent: teams.includes(opponent) ? opponent : 'CAP',
    side: params.get('side') === 'away' ? 'away' : 'home',
    build: build in BUILDS ? (build as BuildName) : 'normal',
    skin: Math.abs(Number.parseInt(params.get('skin') ?? '', 10) || 0) % SKINS.length,
    hand: params.get('hand') === 'left' ? 'left' : 'right',
    scale: SCALES.includes(scale) ? scale : 3,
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

/** A row of a sheet: one state, in every facing, animated; then its frames facing E. */
type Row = {
  title: string;
  loop: boolean;
  durations: readonly number[];
  key: (frame: number, facing: Facing) => SpriteKey;
};

/** Most frames any state has: the width of the strip after the facings. */
const stripOf = (rows: readonly Row[]): number => Math.max(...rows.map((r) => r.durations.length));

const sheetTable = (
  rows: readonly Row[],
  name: string,
  kit: Kit,
  ground: Pixmap,
  scale: number,
  steps: Step[],
): HTMLElement => {
  // Plain turf: between two yard lines, and between the numbers and the hashes.
  const g = fieldGeometry(YARD);
  const strip = stripOf(rows);
  const cols = FACINGS.length + 1 + strip;
  const grid = createGrid(ground, yardX(g, 46) + 4, midY(g) - 100, cols, rows.length, CELL, scale);
  const cssCell = (grid.pitch * scale) / devicePixelRatio;
  const quiet = { color: css(ramp('ash', 2)) };
  const head = el('div', { display: 'flex', marginLeft: '200px' });
  for (const f of FACINGS)
    head.append(el('div', { ...quiet, width: `${cssCell}px`, textAlign: 'center' }, f));
  head.append(el('div', { ...quiet, width: `${cssCell}px` }), el('div', quiet, 'frames, facing E'));
  const titles = el('div', { width: '200px', flex: 'none' });
  for (const r of rows)
    titles.append(
      el('div', { height: `${cssCell}px`, display: 'flex', alignItems: 'center' }, r.title),
    );
  const body = el('div', { display: 'flex' });
  body.append(titles, grid.canvas);
  // The strip of frames, facing E, never changes.
  rows.forEach((r, row) =>
    r.durations.forEach((_, frame) =>
      grid.set(FACINGS.length + 1 + frame, row, [
        { lit: cache.get(r.key(frame, 'E'), name, kit), x: ANCHOR, y: ANCHOR },
      ]),
    ),
  );
  steps.push((t, draw) => {
    if (!draw) return;
    rows.forEach((r, row) => {
      const frame = frameAt(r.durations, r.loop ? t : t % 150, r.loop);
      FACINGS.forEach((facing, col) =>
        grid.set(col, row, [
          { lit: cache.get(r.key(frame, facing), name, kit), x: ANCHOR, y: ANCHOR },
        ]),
      );
    });
    grid.flush();
  });
  const box = el('div');
  box.append(head, body);
  return box;
};

const sheet = (o: Options, ground: Pixmap, kit: Kit, steps: Step[]): HTMLElement =>
  sheetTable(
    (Object.keys(STATES) as StateName[]).map((state) => ({
      title: STATES[state].title,
      loop: STATES[state].loop,
      durations: STATES[state].frames(BUILDS[o.build]).map((f) => f.ticks),
      key: (frame, facing) => ({ state, frame, facing, build: o.build, hand: o.hand }),
    })),
    kitName(o.team, o.side, o.skin),
    kit,
    ground,
    o.scale,
    steps,
  );

const officialSheet = (o: Options, ground: Pixmap, referee: boolean, steps: Step[]): HTMLElement =>
  sheetTable(
    (Object.keys(OFFICIAL_STATES) as OfficialStateName[]).map((state) => ({
      title: OFFICIAL_STATES[state].title,
      loop: OFFICIAL_STATES[state].loop,
      durations: OFFICIAL_STATES[state].frames(OFFICIAL_BUILD).map((f) => f.ticks),
      key: (frame, facing) => ({ actor: 'official', state, frame, facing, hand: o.hand }),
    })),
    `official/${referee ? 'R' : 'U'}/${o.skin}`,
    officialKit(referee, o.skin),
    ground,
    o.scale,
    steps,
  );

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
/** The officials at the snap, by position; the referee wears the white cap. */
const OFFICIAL_SPOTS: readonly {
  who: Official;
  yards: readonly [number, number];
  facing: Facing;
  skin: number;
}[] = [
  { who: 'R', yards: [-12, 3], facing: 'E', skin: 1 },
  { who: 'U', yards: [-8, -4.5], facing: 'E', skin: 3 },
  { who: 'DJ', yards: [0, 27.5], facing: 'N', skin: 0 },
  { who: 'LJ', yards: [0, -27.5], facing: 'S', skin: 2 },
  { who: 'SJ', yards: [17, -10], facing: 'W', skin: 1 },
  { who: 'FJ', yards: [17, 10], facing: 'W', skin: 2 },
  { who: 'BJ', yards: [22, 1], facing: 'W', skin: 0 },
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
      kit: kitFor(TEAM_COLOURS[team]!, side, s.skin),
      x: Math.round(yardX(g, LOS) + s.yards[0] * YARD) - view.origin[0],
      y: Math.round(midY(g) + s.yards[1] * YARD) - view.origin[1],
    })),
  );
  const officials = OFFICIAL_SPOTS.map((s) => ({
    ...s,
    x: Math.round(yardX(g, LOS) + s.yards[0] * YARD) - view.origin[0],
    y: Math.round(midY(g) + s.yards[1] * YARD) - view.origin[1],
  }));
  steps.push((t, draw) => {
    if (!draw) return;
    const zebras = officials.map((p) => ({
      lit: cache.get(
        {
          actor: 'official',
          state: 'idle',
          frame: frameAt([70, 30, 50, 30], t + p.skin * 23, true),
          facing: p.facing,
          hand: 'right',
        },
        `official/${p.who}/${p.skin}`,
        officialKit(p.who === 'R', p.skin),
      ),
      x: p.x,
      y: p.y,
    }));
    view.draw([
      ...zebras,
      ...placed.map((p) => {
        const kit = p.kit;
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
    ]);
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
  const zebras = OFFICIAL_SPOTS.map((p) => {
    const m = drawMarker(
      { level, build: 'light', facing: p.facing, ball: false, striped: true },
      officialKit(p.who === 'R', 0),
    );
    return {
      lit: m,
      anchor: m.anchor,
      x: Math.round(yardX(g, LOS) + p.yards[0] * level) - origin[0],
      y: Math.round(midY(g) + p.yards[1] * level) - origin[1],
    };
  });
  view.draw([
    ...zebras,
    ...teams.flatMap(([spots, team, side]) =>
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
  ]);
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

// ---- the ball -----------------------------------------------------------------

const BALL_KEYS: readonly FlightKind[] = [
  'bullet',
  'touch',
  'lob',
  'snap',
  'pitch',
  'punt',
  'fieldGoal',
  'kickoff',
  'skyKick',
  'onside',
  'blocked',
  'loose',
  'flag',
];

/** Ball sprites, cached by key. */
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

/** The ball (or flag) `tick` ticks into a flight, drawn at its ground point. */
const ballAt = (kind: FlightKind, from: Point2, to: Point2, tick: number): Placed => {
  const { x, y, height, done } = flightAt(kind, from, to, YARD, tick);
  const spin = FLIGHTS[kind].spin;
  const lit = ballLit({
    object: kind === 'flag' ? 'flag' : 'ball',
    spin: done ? 'spiral' : spin,
    facing: facingOf(to[0] - from[0], to[1] - from[1]),
    frame: done ? 0 : Math.floor(tick / SPIN_TICKS) % spinFrames(spin),
    big: height > BIG_ABOVE * YARD,
    shadow: ballShadow(height),
  });
  return { lit, x: Math.round(x), y: Math.round(y) };
};

/**
 * A QB in the shotgun throws (or kicks) whichever kind is picked to where you
 * click, again and again; a snap comes from the line to him. Shows each
 * drawing too: every facing, small and large, and the tumble.
 */
const ballSection = (o: Options, ground: Pixmap, kit: Kit, steps: Step[]): HTMLElement => {
  const view = fieldWindow(o, ground);
  const name = kitName(o.team, o.side, o.skin);
  const qb: Point2 = [260 - 5 * YARD, GAME_HEIGHT / 2];
  const line: Point2 = [260, GAME_HEIGHT / 2];
  let kind: FlightKind = 'lob';
  let target: Point2 = [260 + 22 * YARD, GAME_HEIGHT / 2 - 7 * YARD];
  let start = 0;
  let now = 0;
  const label = el('div', { margin: '0 0 6px', color: css(ramp('ash', 3)) });
  const show = (): void => {
    label.textContent = BALL_KEYS.map(
      (k, i) => `${(i + 1) % 10} ${FLIGHTS[k].title}${k === kind ? ' ◂' : ''}`,
    ).join(' · ');
  };
  show();
  view.canvas.addEventListener('click', (e) => {
    const r = view.canvas.getBoundingClientRect();
    target = [
      ((e.clientX - r.left) / r.width) * GAME_WIDTH,
      ((e.clientY - r.top) / r.height) * GAME_HEIGHT,
    ];
    start = now;
  });
  addEventListener('keydown', (e) => {
    if (typing(e)) return;
    const i = '1234567890'.indexOf(e.key);
    if (i < 0 || i >= BALL_KEYS.length) return;
    kind = BALL_KEYS[i]!;
    start = now;
    show();
  });
  steps.push((t, draw) => {
    now = t;
    const [from, to] = kind === 'snap' ? [line, qb] : [qb, target];
    const n = flightTicks(kind, from, to, YARD);
    if (t - start > n + 60) start = t;
    if (!draw) return;
    const qbLit = cache.get(
      { state: 'shotgun', frame: 0, facing: 'E', build: 'normal', hand: 'right' },
      name,
      kit,
    );
    view.draw([{ lit: qbLit, x: qb[0], y: qb[1] }, ballAt(kind, from, to, t - start)]);
  });
  // Every drawing, on grass.
  const g = fieldGeometry(YARD);
  const placed: Placed[] = [];
  let x = 12;
  for (const big of [false, true]) {
    for (const facing of FACINGS) {
      placed.push({
        lit: ballLit({
          object: 'ball',
          spin: 'spiral',
          facing,
          frame: 0,
          big,
          shadow: big ? 6 : 1,
        }),
        x,
        y: 14,
      });
      x += 14;
    }
    x += 8;
  }
  for (let frame = 0; frame < spinFrames('tumble'); frame++) {
    placed.push({
      lit: ballLit({ object: 'ball', spin: 'tumble', facing: 'E', frame, big: false, shadow: 2 }),
      x,
      y: 14,
    });
    x += 14;
  }
  x += 8;
  for (let frame = 0; frame < spinFrames('flutter'); frame++) {
    placed.push({
      lit: ballLit({ object: 'flag', spin: 'flutter', facing: 'E', frame, big: false, shadow: 2 }),
      x,
      y: 14,
    });
    x += 14;
  }
  const strip = createView(ground, yardX(g, 46) + 4, midY(g) - 100, x, 30, o.scale);
  strip.draw(placed);
  const box = el('div');
  box.append(label, view.canvas, el('div', { height: '8px' }), strip.canvas);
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
  u: {
    beats: [{ state: 'heldUp', ticks: 60 }, { state: 'tackled' }, { state: 'down', ticks: 40 }],
    moves: false,
    ball: true,
  },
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
    if (typing(e)) return;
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
  const views: Record<View, () => HTMLElement[]> = {
    sheet: () => [
      ...heading(
        'Sheet',
        `${o.team} ${o.side}, ${o.build} build: every state in the 8 facings, animated; then its frames facing E`,
      ),
      sheet(o, ground, kit, steps),
      ...heading('Notes', ''),
      el('div', { maxWidth: '720px' }, LATER.join(' · ')),
    ],
    officials: () => [
      ...heading(
        'Officials',
        'the referee (white cap), then the other six (black caps): standing, moving, and the signals that read from above · signals to one side are drawn to the right; to the left is the flip (hand)',
      ),
      officialSheet(o, ground, true, steps),
      el('div', { height: '8px' }),
      officialSheet(o, ground, false, steps),
    ],
    field: () => [
      ...heading(
        'Formation',
        `${o.team} (${o.side}) on offense, facing E, against ${o.opponent} on defense, with the officials: heavy linemen, normal QB, TE and LBs, light backs, receivers and DBs`,
      ),
      formation(o, ground, steps),
    ],
    playground: () => [
      ...heading(
        'Playground',
        'the player follows the pointer: turns sweep through each facing; a sharp turn at speed is a cut · hold Shift to keep facing E (upfield): backpedal and shuffle · B ball on/off · T throw · H hand off · K take a handoff · C catch · J jumping catch · D diving catch · A stiff arm · X tackle · U held up, driven, down · Z diving tackle · F tackled, down, up · V bat a pass · S spike · N kneel · P punt · L place kick · E celebrate',
      ),
      playground(o, ground, kit, steps),
    ],
    ball: () => [
      ...heading(
        'The ball in flight',
        'click to throw or kick to that spot; keys pick the kind · height shows as the shadow, offset ceil(h / 8) px with no cap, and the ball is drawn larger above 3 yd · kicks tumble end over end · then every drawing: small and large in each facing, the tumble, the flag',
      ),
      ballSection(o, ground, kit, steps),
    ],
    markers: () => [
      ...heading(
        'Markers',
        'players at the far zoom levels: a disc in the kit (jersey with a trim dot; the ball colour for the carrier) · at 8 px per yard lit, larger for linemen, with a nub for the facing · plain at 5 · officials striped · light, normal, heavy; then the same carrying the ball',
      ),
      markerSheet(o, ground),
      ...heading('Formation at 5 px per yard', 'the whole field in the frame'),
      markerField(o, 5),
      ...heading('Formation at 8 px per yard', 'a window onto the field'),
      markerField(o, 8),
    ],
  };
  art.append(...views[o.view]());
  const tabs = el('div', { display: 'flex', gap: '14px', margin: '4px 0 8px', fontWeight: 'bold' });
  for (const [view, title] of Object.entries(VIEWS) as [View, string][]) {
    const a = link(playersHref({ ...o, view }));
    a.textContent = title;
    a.style.color = css(view === o.view ? ramp('ash', 4) : ramp('ash', 2));
    if (view === o.view) a.style.textDecoration = 'underline';
    tabs.append(a);
  }
  root.append(
    el('h1', { fontSize: '18px', margin: '0 0 4px' }, 'Players'),
    el(
      'div',
      { marginBottom: '12px', color: css(ramp('ash', 2)) },
      'overhead, at 16 px per yard · each pose is drawn facing E and NE as an unlit mask; the other facings are exact turns of it, lit from the top left afterwards · G toggles grayscale',
    ),
    tabs,
    bar,
    art,
  );
  run((t, draw) => {
    for (const s of steps) s(t, draw);
  });
};
