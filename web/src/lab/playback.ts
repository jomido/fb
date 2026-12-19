/**
 * The Downs page's playback and its URL, pure: where a down's strip is (a tick, fractional
 * while it plays), whether it plays, and how fast; and what the page's URL holds, so a
 * link shows exactly one frame.
 */

import { HZ } from '../plays/strip';
import { ZOOMS, type Zoom } from '../plays/view';
import { type Search, searchOf, searchParams } from './search';

/** Slow motion and full speed, slowest first. */
export const SPEEDS = [0.1, 0.25, 0.5, 1] as const;
export type Speed = (typeof SPEEDS)[number];

export type Playback = {
  /** Ticks into the strip; whole when paused. */
  readonly tick: number;
  readonly playing: boolean;
  readonly speed: Speed;
  /** The strip's length in ticks: the last tick is `ticks - 1`. */
  readonly ticks: number;
};

export const startOf = (ticks: number, speed: Speed = 1, playing = true): Playback => ({
  tick: 0,
  playing: playing && ticks > 1,
  speed,
  ticks,
});

const last = (p: Playback): number => Math.max(0, p.ticks - 1);

/** `dt` real seconds on: playing moves the tick at the speed, and stops at the end. */
export const advance = (p: Playback, dt: number): Playback => {
  if (!p.playing) return p;
  const tick = p.tick + dt * HZ * p.speed;
  return tick >= last(p) ? { ...p, tick: last(p), playing: false } : { ...p, tick };
};

/** Pause at a whole tick, or play on (from the start, if at the end). */
export const toggle = (p: Playback): Playback =>
  p.playing
    ? { ...p, playing: false, tick: Math.floor(p.tick) }
    : { ...p, playing: true, tick: p.tick >= last(p) ? 0 : p.tick };

/** Paused at a tick, clamped to the strip. */
export const seek = (p: Playback, tick: number): Playback => ({
  ...p,
  playing: false,
  tick: Math.max(0, Math.min(last(p), Math.round(tick))),
});

/** `n` ticks on (or back), paused. */
export const stepTicks = (p: Playback, n: number): Playback => seek(p, Math.floor(p.tick) + n);

/** The tick to draw. */
export const shownTick = (p: Playback): number => Math.floor(p.tick);

/** Which way the down goes on screen: as in the game, or turned to one side. */
export type Direction = 'game' | 'right' | 'left';

/** What the URL holds. A missing part is the page's default. */
export type DownsParams = {
  readonly game: string | null;
  readonly seq: number | null;
  /** Paused at this tick; null plays from the start. */
  readonly tick: number | null;
  /** The choreographer's seed; null is the game's own (plays/choreograph.ts seedOf). */
  readonly seed: number | null;
  /** A second seed to draw the same down with, beside the first; null draws one. */
  readonly seed2: number | null;
  readonly zoom: Zoom;
  readonly dir: Direction;
  readonly speed: Speed;
  /** The search the previous and next down walk through (lab/search.ts). */
  readonly search: Search;
};

export const DEFAULT_ZOOM: Zoom = 16;

const intOf = (v: string | null): number | null => {
  if (v === null || v.trim() === '') return null;
  const n = Number(v);
  return Number.isInteger(n) ? n : null;
};

export const parseParams = (q: URLSearchParams): DownsParams => {
  const zoom = Number(q.get('zoom'));
  const speed = Number(q.get('speed'));
  const dir = q.get('dir');
  return {
    game: q.get('game') || null,
    seq: intOf(q.get('seq')),
    tick: intOf(q.get('tick')),
    seed: intOf(q.get('seed')),
    seed2: intOf(q.get('seed2')),
    zoom: (ZOOMS as readonly number[]).includes(zoom) ? (zoom as Zoom) : DEFAULT_ZOOM,
    dir: dir === 'right' || dir === 'left' ? dir : 'game',
    speed: (SPEEDS as readonly number[]).includes(speed) ? (speed as Speed) : 1,
    search: searchOf(q),
  };
};

/** The page's query: `page=downs` and every part that is not its default. */
export const formatParams = (p: DownsParams): string => {
  const q = new URLSearchParams({ page: 'downs' });
  if (p.game) q.set('game', p.game);
  if (p.seq !== null) q.set('seq', String(p.seq));
  if (p.tick !== null) q.set('tick', String(p.tick));
  if (p.seed !== null) q.set('seed', String(p.seed));
  if (p.seed2 !== null) q.set('seed2', String(p.seed2));
  if (p.zoom !== DEFAULT_ZOOM) q.set('zoom', String(p.zoom));
  if (p.dir !== 'game') q.set('dir', p.dir);
  if (p.speed !== 1) q.set('speed', String(p.speed));
  for (const [k, v] of searchParams(p.search)) q.set(k, v);
  return `?${q}`;
};
