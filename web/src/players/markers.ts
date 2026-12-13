/**
 * MARKERS: players on the zoomed-out field (5 and 8 px per yard), where a
 * sprite won't fit. A marker is a disc in the player's kit: jersey colour
 * with a dot of trim (home: primary with a secondary dot; away: white with
 * a primary dot), a 1 px ink outline, and the ball's colour for the dot when
 * the player carries it.
 *
 * At 8 px per yard the disc is lit (a step lighter on its top-left rim, a
 * step darker bottom right), linemen wear a larger one, and a nub on the
 * rim shows the facing. At 5 there's room for only the disc. Discs are
 * light-symmetric, so nothing is turned: the nub is placed per facing.
 * Pure; drawn into pixmaps with the kit's colours (kit.ts).
 */

import { ramp } from '../gfx/palette';
import type { Pixmap } from '../gfx/pixmap';
import { FACINGS, type Facing } from './body';
import { type Kit, OUTLINE } from './kit';
import type { BuildName } from './poses';

/** The zoom levels that show markers, in px per yard. */
export const MARKER_LEVELS = [5, 8] as const;
export type MarkerLevel = (typeof MARKER_LEVELS)[number];

export type Marker = {
  readonly pixmap: Pixmap;
  /** The anchor's pixel: the middle. */
  readonly anchor: number;
  /** Pixels (in the marker's own frame, some past its edge) where the cast shadow falls. */
  readonly shadow: readonly (readonly [x: number, y: number])[];
};

/** Fill radius (pixel centres within it are inside), by level and build. */
export const markerRadius = (level: MarkerLevel, build: BuildName): number =>
  level === 5 ? 1.5 : build === 'heavy' ? 3.5 : 2.5;

const SHADOW = 1;

export type MarkerKey = {
  readonly level: MarkerLevel;
  readonly build: BuildName;
  readonly facing: Facing;
  readonly ball: boolean;
  /** An official: the disc striped in the kit's jersey and trim (white and black), no dot. */
  readonly striped?: boolean;
};

export const drawMarker = (key: MarkerKey, kit: Kit): Marker => {
  const r = markerRadius(key.level, key.build);
  const nub = key.level === 8;
  const reach = Math.floor(r) + (nub ? 1 : 0) + 1;
  const size = reach * 2 + 1;
  const c = reach;
  const body = new Set<string>();
  for (let y = -reach; y <= reach; y++)
    for (let x = -reach; x <= reach; x++) if (x * x + y * y <= r * r) body.add(`${x},${y}`);
  if (nub) {
    // Facing k is k * 45 degrees counter-clockwise from east; screen y runs down.
    const a = (FACINGS.indexOf(key.facing) * Math.PI) / 4;
    for (const d of [r + 0.5, r - 0.5])
      body.add(`${Math.round(Math.cos(a) * d)},${Math.round(-Math.sin(a) * d)}`);
  }
  const has = (x: number, y: number): boolean => body.has(`${x},${y}`);
  const dot = (x: number, y: number): boolean =>
    key.build === 'heavy' && nub ? Math.abs(x) + Math.abs(y) <= 1 : x === 0 && y === 0;
  const paint = (p: Kit[keyof Kit], d: number): number => ramp(p.ramp, Math.max(0, p.step + d));
  const pixels: (number | null)[] = [];
  const shadow: [number, number][] = [];
  for (let y = -c; y <= c; y++)
    for (let x = -c; x <= c; x++) {
      if (!has(x, y)) {
        const edge = has(x - 1, y) || has(x + 1, y) || has(x, y - 1) || has(x, y + 1);
        pixels.push(edge ? OUTLINE : null);
        continue;
      }
      if (key.striped && ((x % 2) + 2) % 2 === 1) {
        pixels.push(paint(kit.trim, 0));
        continue;
      }
      if (!key.striped && dot(x, y)) {
        pixels.push(key.ball ? paint(kit.ball, 0) : paint(kit.trim, 0));
        continue;
      }
      let d = 0;
      if (nub) {
        if (!has(x - 1, y) || !has(x, y - 1)) d = 1;
        else if (!has(x + 1, y) || !has(x, y + 1)) d = -1;
      }
      pixels.push(paint(kit.jersey, d));
    }
  // The shadow: the outlined shape, offset down-right, wherever the marker itself isn't.
  pixels.forEach((p, i) => {
    if (p === null) return;
    const [sx, sy] = [(i % size) + SHADOW, Math.floor(i / size) + SHADOW];
    if (sx >= size || sy >= size || pixels[sy * size + sx] === null) shadow.push([sx, sy]);
  });
  return { pixmap: { width: size, height: size, pixels }, anchor: c, shadow };
};

/** The ball in flight at a far level: a short dash along its path, outlined, its shadow away by its height. */
export const drawBallMarker = (
  level: MarkerLevel,
  facing: Facing,
  height16: number,
  kit: Kit,
): Marker => {
  // One pixel at 5 px per yard; three along the path at 8.
  const k = FACINGS.indexOf(facing);
  const [ux, uy] = [
    Math.round(Math.cos((k * Math.PI) / 4)),
    -Math.round(Math.sin((k * Math.PI) / 4)),
  ];
  const body =
    level === 5
      ? [[0, 0]]
      : [
          [-ux, -uy],
          [0, 0],
          [ux, uy],
        ];
  const size = 5;
  const c = 2;
  const has = (x: number, y: number): boolean => body.some(([bx, by]) => bx === x && by === y);
  const pixels: (number | null)[] = [];
  for (let y = -c; y <= c; y++)
    for (let x = -c; x <= c; x++) {
      if (has(x, y)) pixels.push(ramp(kit.ball.ramp, kit.ball.step + 1));
      else if (has(x - 1, y) || has(x + 1, y) || has(x, y - 1) || has(x, y + 1))
        pixels.push(OUTLINE);
      else pixels.push(null);
    }
  // The same rule as at 16 px per yard, on this level's heights.
  const off = Math.ceil(Math.max(0, (height16 * level) / 16) / 8);
  const shadow: [number, number][] = [];
  pixels.forEach((p, i) => {
    if (p === null) return;
    const [sx, sy] = [(i % size) + off, Math.floor(i / size) + off];
    if (sx >= size || sy >= size || pixels[sy * size + sx] === null) shadow.push([sx, sy]);
  });
  return { pixmap: { width: size, height: size, pixels }, anchor: c, shadow };
};
