/**
 * A down as seen: the frame at any tick of its ActionStrip, at any zoom level,
 * as RGBA words (gfx/frame.ts). The lab's Downs page and the live game both
 * draw through this; neither touches the strip's drawing rules.
 *
 * - **Levels** (field/field.ts FIELD_SCALES): discs at 5 and 8 px per yard
 *   (players/markers.ts), players drawn whole at 16. Each level is its own
 *   field and camera; the field of a level is drawn once and shared by every
 *   down.
 * - **Camera:** on the ball (the QB until he lets it go), moved off it toward
 *   taking every player in, never so far the ball leaves the middle of the
 *   frame; eased; inside the field.
 * - **Pointers:** a player out of sight is a pointer on the frame's edge in
 *   his jersey (ui/offscreen.ts).
 * - **Possession:** whoever has the ball is circled by it, under everyone,
 *   and wears a gold halo just under his drawing; the halo is returned so a
 *   shell can glow it (players/possession.ts).
 * - **Feats:** a man bursting trails wind lines; when a feat ends, a star
 *   pops up over him with its name, on top of everything; a failure that
 *   decided the down drops a down arrow there instead (plays/feats.ts).
 * - **Flags:** a flag in flight trails a streak at every level, is a small
 *   square at the far ones, and its thrower blinks in its colour (plays/flag.ts).
 * - **Marks:** a shell may outline men in a colour (two pixels round their drawing, over the
 *   carrier's halo) or put a dot of a colour over their heads, on top of everything: the
 *   lab marks who breaks a rule (plays/rules.ts) and the men it follows. The game marks none.
 * - **Direction:** a call sees the field from its offense, going right. A
 *   down going `left` is turned half round: positions and facings, never the
 *   art (pixel-art.md: no engine rotation or mirroring on lit art).
 */

import { drawField, fieldGeometry, midY, yardX } from '../field/field';
import { type Placed, createFrame } from '../gfx/frame';
import { ramp } from '../gfx/palette';
import type { Pixmap } from '../gfx/pixmap';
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
import { ANCHOR, FACINGS, type Facing } from '../players/body';
import { type Kit, officialKit } from '../players/kit';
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
import { createSpriteCache } from '../players/sprite';
import { type Direction, drawPointer, pinned, pointers } from '../ui/offscreen';
import type { PlayCall } from './call';
import { choreograph } from './choreo';
import {
  ARROW,
  FAILURE_INK,
  STARS,
  WIND_AFTER,
  arrowAt,
  labelPixmap,
  starAt,
  windPixmap,
  windTicks,
} from './feats';
import { flagMarker, streakPixmap, streakPoints, thrower } from './flag';
import { type ActionStrip, sample } from './strip';

/** The zoom levels, px per yard (field/field.ts FIELD_SCALES): discs at 5 and 8, players at 16. */
export const ZOOMS = [5, 8, 16] as const;
export type Zoom = (typeof ZOOMS)[number];
export type Unit = 'offense' | 'defense';

/** The carrier's halo, where it lies in the frame (art px, its top left): for a glow. */
export type Halo = { readonly pixmap: Pixmap; readonly x: number; readonly y: number };

export type DownViewOptions = {
  readonly call: PlayCall;
  /** The call's strip, if already choreographed. */
  readonly strip?: ActionStrip;
  /** The frame, art px. */
  readonly size: readonly [number, number];
  /** Each unit's kit, by skin. */
  readonly kitOf: (unit: Unit, skin: number) => Kit;
  /** A name for what `kitOf` gives, unique to it: drawings are kept by it. */
  readonly kits: string;
  /** The offense goes right to left: the down is turned half round. */
  readonly left?: boolean;
};

/** Men to mark in a frame, by slot: an outline or a dot over him, each a palette colour. */
export type Marks = {
  readonly outline?: ReadonlyMap<string, number>;
  readonly dot?: ReadonlyMap<string, number>;
};

export type DownView = {
  readonly strip: ActionStrip;
  /** The frame at a level for a tick (clamped to the strip), with any marks: its pixels, and any halo. */
  readonly frameAt: (
    zoom: Zoom,
    tick: number,
    marks?: Marks,
  ) => { pixels: Uint32Array; halo: Halo | null };
  /** Where a field point (yards, the call's view) shows in the frame at a tick. */
  readonly screenAt: (zoom: Zoom, tick: number, x: number, y: number) => [number, number];
};

/** Px per yard the ball's height is measured in, for its shadow (players/ball.ts). */
const HEIGHT_PX = 16;
/** Px kept around the outermost players when the camera fits them all: half a sprite. */
const FIT_MARGIN = 16;
/** How fast the camera closes on where it wants to be, per tick. */
const EASE = 0.06;
/** The ball is never nearer an edge of the frame than this share of it. */
const BALL_KEEP = 0.25;

const grounds = new Map<Zoom, Pixmap>();
/** A level's field, drawn once. */
const groundAt = (zoom: Zoom): Pixmap => {
  let g = grounds.get(zoom);
  if (!g) {
    g = drawField(fieldGeometry(zoom), 1);
    grounds.set(zoom, g);
  }
  return g;
};

/** A facing turned half round. */
export const turned = (f: Facing): Facing => FACINGS[(FACINGS.indexOf(f) + 4) % 8]!;

/** Flights that leave the players behind: once the ball is kicked, the camera goes with it. */
const KICKED: ReadonlySet<string> = new Set([
  'fieldGoal',
  'shortKick',
  'punt',
  'kickoff',
  'skyKick',
]);

/**
 * The camera's top left on the field, per tick: on the ball, moved off it toward taking
 * every player in (all of them when they fit, else as many as keeps one end of the play
 * in), never so far the ball leaves the middle of the frame. So the play is centred where
 * it happens, nobody is cut off who need not be, and the camera never jumps. Once the ball is kicked it is on the
 * ball alone, to the end (the posts, the officials' signal). Eased; inside the field (a
 * field smaller than the frame sits in its middle).
 */
export const cameraPath = (
  strip: ActionStrip,
  toPx: (x: number, y: number) => [number, number],
  [w, h]: readonly [number, number],
  width: number,
  height: number,
): [number, number][] => {
  const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
  /**
   * The top left along one axis: centred on `ball`, shifted toward taking in `lo..hi`: all
   * of it if it fits, else as near the ball as keeps one end of it in. The two meet where
   * it just fits, so the camera never jumps as the players spread and close. The ball stays
   * in the middle of the frame (BALL_KEEP from each edge) either way.
   */
  const axis = (ball: number, lo: number, hi: number, size: number): number => {
    const [a, b] = [hi + FIT_MARGIN - size, lo - FIT_MARGIN];
    const fit = clamp(ball - size / 2, Math.min(a, b), Math.max(a, b));
    return clamp(fit, ball - size * (1 - BALL_KEEP), ball - size * BALL_KEEP);
  };
  const players = strip.tracks.filter((t) => t.actor.kind === 'player');
  const out: [number, number][] = [];
  let cam: [number, number] | null = null;
  let kicked = false;
  strip.ball.forEach((b, t) => {
    kicked ||= b.flight !== null && KICKED.has(b.flight.kind);
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of kicked ? [] : players) {
      const [px, py] = toPx(p.poses[t]!.x, p.poses[t]!.y);
      [x0, y0, x1, y1] = [Math.min(x0, px), Math.min(y0, py), Math.max(x1, px), Math.max(y1, py)];
    }
    const [bx, by] = toPx(b.x, b.y);
    const want: [number, number] = [axis(bx, x0, x1, w), axis(by, y0, y1, h)];
    cam = cam ? [cam[0] + (want[0] - cam[0]) * EASE, cam[1] + (want[1] - cam[1]) * EASE] : want;
    const inside = (v: number, room: number): number =>
      Math.round(room < 0 ? room / 2 : clamp(v, 0, room));
    out.push([inside(cam[0], width - w), inside(cam[1], height - h)]);
  });
  return out;
};

// Drawings, kept for every down: they depend only on their keys.
const sprites = createSpriteCache();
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
const rings = new Map<string, Ring>();
const ringOf = (zoom: RingLevel, frame: number): Ring => {
  const key = `${zoom}/${frame}`;
  let ring = rings.get(key);
  if (!ring) {
    ring = drawRing(zoom, frame);
    rings.set(key, ring);
  }
  return ring;
};
const halos = new WeakMap<Pixmap, Map<string, Placed['lit']>>();
const haloLit = (pixmap: Pixmap, colour = HALO, width = 1): Placed['lit'] => {
  let byKind = halos.get(pixmap);
  if (!byKind) {
    byKind = new Map();
    halos.set(pixmap, byKind);
  }
  const key = `${colour}/${width}`;
  let lit = byKind.get(key);
  if (!lit) {
    lit = { pixmap: haloOf(pixmap, colour, width), shadow: [] };
    byKind.set(key, lit);
  }
  return lit;
};
/** A mark's outline, px round the drawing. */
const OUTLINE_PX = 2;
/** A mark's dot: its colour, ringed in ink, a size for each level. */
const DOT: Record<Zoom, number> = { 5: 3, 8: 5, 16: 7 };
const dotLits = new Map<string, Placed['lit']>();
const dotLit = (zoom: Zoom, colour: number): Placed['lit'] => {
  const key = `${zoom}/${colour}`;
  let lit = dotLits.get(key);
  if (!lit) {
    const n = DOT[zoom];
    const pixels: (number | null)[] = [];
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const corner = (x === 0 || x === n - 1) && (y === 0 || y === n - 1);
        const edge = x === 0 || y === 0 || x === n - 1 || y === n - 1;
        pixels.push(corner ? null : edge ? ramp('ink', 0) : colour);
      }
    lit = { pixmap: { width: n, height: n, pixels }, shadow: [] };
    dotLits.set(key, lit);
  }
  return lit;
};
const markers = new Map<string, Marker>();
const flagLits = new Map<number, Placed['lit'] & { anchor: number }>();
const flagLit = (zoom: number): Placed['lit'] & { anchor: number } => {
  let lit = flagLits.get(zoom);
  if (!lit) {
    const pixmap = flagMarker(zoom);
    lit = { pixmap, shadow: [], anchor: Math.floor(pixmap.width / 2) };
    flagLits.set(zoom, lit);
  }
  return lit;
};
const pointerLits = new Map<string, Placed['lit']>();
const starLits = STARS.map((pixmap) => ({ pixmap, shadow: [] }));
const arrowLit = { pixmap: ARROW, shadow: [] };
const labelLits = new Map<string, Placed['lit']>();
const labelLit = (text: string, failure = false): Placed['lit'] => {
  const key = `${failure}|${text}`;
  let lit = labelLits.get(key);
  if (!lit) {
    lit = { pixmap: failure ? labelPixmap(text, FAILURE_INK) : labelPixmap(text), shadow: [] };
    labelLits.set(key, lit);
  }
  return lit;
};
/** How far over a man's middle the star's foot pops, px, by level: clear of his drawing. */
const STAR_LIFT: Record<Zoom, number> = { 5: 5, 8: 7, 16: 15 };
/** Px between the star's top and its name. */
const LABEL_GAP = 2;

type Level = {
  toPx: (x: number, y: number) => [number, number];
  cam: [number, number][];
  frame: ReturnType<typeof createFrame>;
};
type Now = ReturnType<typeof sample>;
type Drawn = Placed & { depth: number };

/** Poses on the ground, drawn under everyone standing; and in the air, over everyone. */
const GROUND: ReadonlySet<string> = new Set([
  'down',
  'diveTackle',
  'diveCatch',
  'diveBat',
  'diveOver',
]);
const AIR: ReadonlySet<string> = new Set(['hurdle']);
/** Draw order overhead: the ground, then the standing by how far down the screen, then the air. */
export const depthOf = (y: number, state: string): number =>
  y + (GROUND.has(state) ? -1e4 : AIR.has(state) ? 1e4 : 0);

export const createDownView = (o: DownViewOptions): DownView => {
  const { call, size, kitOf, kits, left = false } = o;
  const strip = o.strip ?? choreograph(call);
  const face = (f: Facing): Facing => (left ? turned(f) : f);

  const levels = new Map<Zoom, Level>();
  const levelOf = (zoom: Zoom): Level => {
    let level = levels.get(zoom);
    if (!level) {
      const g = fieldGeometry(zoom);
      const ground = groundAt(zoom);
      const { yardline, hash } = call.situation;
      const los = yardX(g, left ? 100 - yardline : yardline);
      const k = left ? -zoom : zoom;
      const toPx = (x: number, y: number): [number, number] => [
        Math.round(los + x * k),
        Math.round(midY(g) + (hash + y) * k),
      ];
      level = {
        toPx,
        cam: cameraPath(strip, toPx, size, ground.width, ground.height),
        frame: createFrame(ground, size[0], size[1]),
      };
      levels.set(zoom, level);
    }
    return level;
  };

  const pointerOf = (direction: Direction, unit: Unit): Placed['lit'] => {
    const key = `${kits}/${direction}/${unit}`;
    let lit = pointerLits.get(key);
    if (!lit) {
      const { jersey } = kitOf(unit, 0);
      lit = { pixmap: drawPointer(direction, ramp(jersey.ramp, jersey.step)), shadow: [] };
      pointerLits.set(key, lit);
    }
    return lit;
  };

  /** Whoever has the ball is circled by it: an arc and a football orbiting him. */
  const ringAt = (now: Now, zoom: RingLevel, toPx: Level['toPx'], gx: number, gy: number) => {
    const holder = now.actors.find(({ track }) => track.actor.id === now.ball.holder);
    if (!holder) return [];
    const ring = ringOf(zoom, ringFrame(now.tick));
    const [x, y] = toPx(holder.pose.x, holder.pose.y);
    return [{ lit: ring, anchor: ring.anchor, x: x - gx, y: y - gy }];
  };

  /** The carrier's halo: a pixel out from his drawing, sorted a hair before him. */
  let halo: Halo | null = null;
  const enshrine = (pixmap: Pixmap, anchor: number, x: number, y: number, depth: number) => {
    const lit = haloLit(pixmap);
    halo = { pixmap: lit.pixmap, x: x - anchor - 1, y: y - anchor - 1 };
    return { lit, anchor: anchor + 1, x, y, depth: depth - 0.001 };
  };

  /** A man marked with an outline: over the carrier's halo, under him. */
  let marks: Marks = {};
  const outline = (
    id: string,
    pixmap: Pixmap,
    anchor: number,
    x: number,
    y: number,
    depth: number,
  ) => {
    const colour = marks.outline?.get(id);
    return colour === undefined
      ? []
      : [
          {
            lit: haloLit(pixmap, colour, OUTLINE_PX),
            anchor: anchor + OUTLINE_PX,
            x,
            y,
            depth: depth - 0.0005,
          },
        ];
  };
  /** Dots over the marked men, on top of everything. */
  const dotsAt = (now: Now, zoom: Zoom, toPx: Level['toPx'], gx: number, gy: number): Placed[] =>
    now.actors.flatMap(({ track, pose }) => {
      const colour = marks.dot?.get(track.actor.id);
      if (colour === undefined) return [];
      const lit = dotLit(zoom, colour);
      const [x, y] = toPx(pose.x, pose.y);
      const n = lit.pixmap.width;
      return [{ lit, anchor: 0, x: x - gx - (n >> 1), y: y - gy - STAR_LIFT[zoom] - n }];
    });

  /** The official who threw a flag, while his blink is on: the halo, not glowed. */
  const blink = (pixmap: Pixmap, anchor: number, x: number, y: number, depth: number) => ({
    lit: haloLit(pixmap),
    anchor: anchor + 1,
    x,
    y,
    depth: depth - 0.001,
  });
  /** The streak behind a flag, on top of everything (its top left is its place). */
  const streakAt = (
    flag: Now['flags'][number]['flag'],
    ticks: number,
    zoom: Zoom,
    toPx: Level['toPx'],
    gx: number,
    gy: number,
  ): Placed[] => {
    const px = streakPoints(flag, ticks, zoom).map(([x, y]) => toPx(x, y));
    const s = streakPixmap(px, zoom === 16);
    return s
      ? [{ lit: { pixmap: s.pixmap, shadow: [] }, anchor: 0, x: s.x - gx, y: s.y - gy }]
      : [];
  };

  /** Wind behind whoever is bursting (plays/feats.ts), under everyone. */
  const windAt = (now: Now, zoom: Zoom, toPx: Level['toPx'], gx: number, gy: number) => {
    const out: Placed[] = [];
    const [near, far] = windTicks(zoom);
    for (const f of strip.feats) {
      if (f.kind !== 'burst' || now.tick < f.from || now.tick > f.to + WIND_AFTER) continue;
      const track = strip.tracks.find((t) => t.actor.id === f.by);
      if (!track) continue;
      const pts: [number, number][] = [];
      for (let k = far; k >= near; k--) {
        const p = track.poses[Math.max(0, now.tick - k)]!;
        pts.push(toPx(p.x, p.y));
      }
      const w = windPixmap(pts, zoom === 16 ? 4 : 0);
      if (w)
        out.push({ lit: { pixmap: w.pixmap, shadow: [] }, anchor: 0, x: w.x - gx, y: w.y - gy });
    }
    return out;
  };

  /**
   * The star and name over whoever has just made a feat, and the down arrow and name over
   * whoever has made a failure that decided the down (plays/feats.ts), on top.
   */
  const starsAt = (now: Now, zoom: Zoom, toPx: Level['toPx'], gx: number, gy: number) => {
    const out: Placed[] = [];
    // Each mark: who, its drawing, how far its foot is over him, and whether its name shows.
    const marks = [
      ...strip.feats.flatMap((f) => {
        const star = starAt(f.to, now.tick);
        if (!star) return [];
        const lift = Math.round(STAR_LIFT[zoom] * star.rise);
        return [{ f, lit: starLits[star.frame]!, lift, named: star.rise >= 1, failure: false }];
      }),
      ...strip.failures.flatMap((f) => {
        const arrow = f.called ? arrowAt(f.from, now.tick) : null;
        if (!arrow) return [];
        const lift = STAR_LIFT[zoom] + arrow.above;
        return [{ f, lit: arrowLit, lift, named: arrow.above === 0, failure: true }];
      }),
    ];
    for (const { f, lit, lift, named, failure } of marks) {
      const man = now.actors.find(({ track }) => track.actor.id === f.by);
      if (!man) continue;
      const [x, y] = toPx(man.pose.x, man.pose.y);
      const foot = y - gy - lift;
      const top = foot - lit.pixmap.height;
      const group: Placed[] = [{ lit, anchor: 0, x: x - gx - (lit.pixmap.width >> 1), y: top }];
      if (named) {
        const label = labelLit(f.label, failure);
        group.push({
          lit: label,
          anchor: 0,
          x: x - gx - (label.pixmap.width >> 1),
          y: top - LABEL_GAP - label.pixmap.height,
        });
      }
      // Pinned inside the frame when he is off it (ui/offscreen.ts), star and name together.
      const left = Math.min(...group.map((p) => p.x));
      const up = Math.min(...group.map((p) => p.y));
      const box = {
        x: left,
        y: up,
        w: Math.max(...group.map((p) => p.x + p.lit.pixmap.width)) - left,
        h: foot - up,
      };
      const [px, py] = pinned(box, { w: size[0], h: size[1] });
      out.push(...group.map((p) => ({ ...p, x: p.x + px - box.x, y: p.y + py - box.y })));
    }
    return out;
  };

  /** The closest level, 16 px per yard: the players drawn whole. */
  const spritesAt = (now: Now, { toPx, cam }: Level): Placed[] => {
    const [gx, gy] = cam[now.tick]!;
    const placed: Drawn[] = [];
    for (const { track, pose } of now.actors) {
      const [x, y] = toPx(pose.x, pose.y);
      const lit =
        track.actor.kind === 'official'
          ? sprites.get(
              {
                actor: 'official',
                state: pose.state as OfficialStateName,
                frame: pose.frame,
                facing: face(pose.facing),
                hand: pose.hand,
              },
              `official/${track.actor.id}/${track.actor.skin}`,
              officialKit(track.actor.id === 'R', track.actor.skin),
            )
          : sprites.get(
              {
                state: pose.state as StateName,
                frame: pose.frame,
                facing: face(pose.facing),
                build: track.actor.build,
                hand: pose.hand,
              },
              `${kits}/${track.actor.team}/${track.actor.skin}`,
              kitOf(track.actor.team, track.actor.skin),
            );
      const depth = depthOf(y, pose.state);
      placed.push({ lit, x: x - gx, y: y - gy, depth });
      placed.push(...outline(track.actor.id, lit.pixmap, ANCHOR, x - gx, y - gy, depth));
      if (track.actor.id === now.ball.holder)
        placed.push(enshrine(lit.pixmap, ANCHOR, x - gx, y - gy, depth));
      if (track.actor.kind === 'official' && thrower(strip.flags, track.actor.id, now.tick))
        placed.push(blink(lit.pixmap, ANCHOR, x - gx, y - gy, depth));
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
          facing: face(b.flight?.facing ?? 'E'),
          frame: b.flight ? Math.floor(b.flight.tick / SPIN_TICKS) % spinFrames(spin) : 0,
          big: b.height > BIG_ABOVE,
          shadow: ballShadow(b.height * HEIGHT_PX),
        }),
        x: x - gx,
        y: y - gy,
      });
    }
    for (const { flag, ticks } of now.flags) {
      extra.push(...streakAt(flag, ticks, 16, toPx, gx, gy));
      const f = flightAt('flag', flag.from, flag.to, 1, ticks);
      const [x, y] = toPx(f.x, f.y);
      extra.push({
        lit: ballLit({
          object: 'flag',
          spin: 'flutter',
          facing: 'E',
          frame: f.done ? 0 : Math.floor(ticks / SPIN_TICKS) % spinFrames('flutter'),
          big: false,
          shadow: ballShadow(f.height * HEIGHT_PX),
        }),
        x: x - gx,
        y: y - gy,
      });
    }
    return [
      ...windAt(now, 16, toPx, gx, gy),
      ...ringAt(now, 16, toPx, gx, gy),
      ...placed,
      ...extra,
      ...starsAt(now, 16, toPx, gx, gy),
      ...dotsAt(now, 16, toPx, gx, gy),
    ];
  };

  /** A far level (5 or 8 px per yard): markers, never shrunken sprites. */
  const markersAt = (now: Now, zoom: MarkerLevel, { toPx, cam }: Level): Placed[] => {
    const [gx, gy] = cam[now.tick]!;
    const out: Drawn[] = [];
    for (const { track, pose } of now.actors) {
      const [x, y] = toPx(pose.x, pose.y);
      const official = track.actor.kind === 'official';
      const key: MarkerKey = {
        level: zoom,
        build: track.actor.kind === 'player' ? track.actor.build : 'light',
        facing: face(pose.facing),
        ball: now.ball.holder === track.actor.id,
        ...(official ? { striped: true } : {}),
      };
      const owner =
        track.actor.kind === 'official'
          ? `official/${track.actor.id === 'R'}`
          : `${kits}/${track.actor.team}/${track.actor.skin}`;
      const id = `${owner}/${key.level}/${key.build}/${key.facing}/${key.ball}`;
      let m = markers.get(id);
      if (!m) {
        m = drawMarker(
          key,
          track.actor.kind === 'official'
            ? officialKit(track.actor.id === 'R', 0)
            : kitOf(track.actor.team, track.actor.skin),
        );
        markers.set(id, m);
      }
      const depth = depthOf(y, pose.state);
      out.push({ lit: m, anchor: m.anchor, x: x - gx, y: y - gy, depth });
      out.push(...outline(track.actor.id, m.pixmap, m.anchor, x - gx, y - gy, depth));
      if (track.actor.id === now.ball.holder)
        out.push(enshrine(m.pixmap, m.anchor, x - gx, y - gy, depth));
      if (official && thrower(strip.flags, track.actor.id, now.tick))
        out.push(blink(m.pixmap, m.anchor, x - gx, y - gy, depth));
    }
    out.sort((p, q) => p.depth - q.depth);
    out.unshift(
      ...[...windAt(now, zoom, toPx, gx, gy), ...ringAt(now, zoom, toPx, gx, gy)].map((r) => ({
        ...r,
        depth: -Infinity,
      })),
    );
    const b = now.ball;
    if (!b.holder) {
      const [x, y] = toPx(b.x, b.y);
      const facing = face(b.flight?.facing ?? 'E');
      const m = drawBallMarker(zoom, facing, b.height * HEIGHT_PX, kitOf('offense', 0));
      out.push({ lit: m, anchor: m.anchor, x: x - gx, y: y - gy, depth: y });
    }
    for (const { flag, ticks } of now.flags) {
      out.push(
        ...streakAt(flag, ticks, zoom, toPx, gx, gy).map((p) => ({ ...p, depth: Infinity })),
      );
      const f = flightAt('flag', flag.from, flag.to, 1, ticks);
      const [x, y] = toPx(f.x, f.y);
      const lit = flagLit(zoom);
      out.push({ lit, anchor: lit.anchor, x: x - gx, y: y - gy, depth: Infinity });
    }
    out.push(...starsAt(now, zoom, toPx, gx, gy).map((p) => ({ ...p, depth: Infinity })));
    out.push(...dotsAt(now, zoom, toPx, gx, gy).map((p) => ({ ...p, depth: Infinity })));
    return out;
  };

  const tickOf = (tick: number): number => Math.max(0, Math.min(strip.ticks - 1, tick));
  return {
    strip,
    screenAt: (zoom, tick, x, y) => {
      const { toPx, cam } = levelOf(zoom);
      const [px, py] = toPx(x, y);
      const [gx, gy] = cam[tickOf(tick)]!;
      return [px - gx, py - gy];
    },
    frameAt: (zoom, tick, given = {}) => {
      marks = given;
      const level = levelOf(zoom);
      const now = sample(strip, tickOf(tick));
      const [gx, gy] = level.cam[now.tick]!;
      halo = null;
      const drawn = zoom === 16 ? spritesAt(now, level) : markersAt(now, zoom, level);
      const off = pointers(
        now.actors.flatMap(({ track, pose }) => {
          if (track.actor.kind !== 'player') return [];
          const [x, y] = level.toPx(pose.x, pose.y);
          return [{ x, y, of: track.actor.team }];
        }),
        { x: gx, y: gy, w: size[0], h: size[1] },
      ).map((p) => ({ lit: pointerOf(p.direction, p.of), anchor: 0, x: p.x, y: p.y }));
      level.frame.draw(gx, gy, [...drawn, ...off]);
      return { pixels: level.frame.pixels, halo };
    },
  };
};
