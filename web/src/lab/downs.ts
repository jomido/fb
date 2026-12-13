/**
 * Lab page (?page=downs): one down at a time, drawn from its ActionStrip
 * (src/plays/, plans/current.md). Pick a hand-written call; the
 * choreographer bakes it once, and the page only reads the strip, so it can
 * play, pause, step and scrub. A 640x360 camera follows the ball at 16 px
 * per yard; the offense (team, home kit) goes left to right against the
 * opponent (away kit), with the seven officials.
 *
 * Keys: Space play or pause · Left and Right step a tick (Shift: ten) · 0
 * from the start · S slow motion. Beside the field: the call, each field
 * marked fact (from the record) or fill (chosen), and the events so far.
 */

import { GAME_HEIGHT, GAME_WIDTH } from '../core/frame';
import { drawField, fieldGeometry, midY, yardX } from '../field/field';
import { ramp } from '../gfx/palette';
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
import type { PlayCall } from '../plays/call';
import { choreograph } from '../plays/choreo';
import { EXAMPLES } from '../plays/examples';
import { type ActionStrip, HZ, sample } from '../plays/strip';
import { TEAM_COLOURS } from '../teams/colours';
import { type Placed, createCamera } from './compose';
import { ART, css, el, link } from './dom';

const YARD = 16;
const SCALES = [2, 3, 4];

type Options = { play: string; team: string; opponent: string; scale: number; tick?: number };

export const downsHref = (o: Options): string =>
  `?page=downs&play=${o.play}&team=${o.team}&opponent=${o.opponent}&scale=${o.scale}`;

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

const summary = (c: PlayCall): HTMLElement => {
  const box = el('div', { maxWidth: '560px', lineHeight: '1.5' });
  /** A fact covers its own path and everything under it. */
  const fact = (path: string): boolean =>
    c.facts.some((f) => path === f || path.startsWith(`${f}.`));
  const mark = (text: string, path: string): HTMLElement =>
    el('span', { color: css(fact(path) ? ramp('flame', 4) : ramp('ash', 3)) }, text);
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
      'orange: a fact from the record · grey: filled to fit it',
    ),
  );
  row('situation', [
    mark(`${s.down} & ${s.distance} at own ${s.yardline}, hash ${s.hash}`, 'situation'),
  ]);
  row('offense', [mark(`${c.offense.personnel} personnel, ${c.offense.formation}`, 'offense')]);
  row('defense', [mark(`${c.defense.front}, ${c.defense.coverage}`, 'defense')]);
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
  return box;
};

export const renderDowns = (root: HTMLElement, o: Options): void => {
  const call = EXAMPLES.find((c) => c.id === o.play)!;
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
    a.style.color = css(c.id === o.play ? ramp('ash', 4) : ramp('ash', 2));
    if (c.id === o.play) a.style.textDecoration = 'underline';
    plays.append(a);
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
  side.append(summary(call), log);
  root.append(
    el('h1', { fontSize: '18px', margin: '0 0 4px' }, 'Downs'),
    el(
      'div',
      { marginBottom: '8px', color: css(ramp('ash', 2)) },
      'one down from its action strip: every pose baked per tick from the call, then read back · tick=N in the URL opens paused there · Space play or pause · Left and Right step (Shift: ten) · 0 the start · S slow motion · G grayscale',
    ),
    plays,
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
