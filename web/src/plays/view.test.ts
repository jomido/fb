import { describe, expect, it } from 'vite-plus/test';
import { FACINGS } from '../players/body';
import { rgba } from '../gfx/frame';
import { ramp } from '../gfx/palette';
import { kitFor } from '../players/kit';
import { TEAM_COLOURS } from '../teams/colours';
import { type ActionStrip, type BallPose, type Pose, SET, type Track, sample } from './strip';
import { createDownView, depthOf, turned, ZOOMS } from './view';

const SIZE = [640, 360] as const;
const TICKS = 240;
const WHISTLE = 200;
const CATCH = 160;

/** A man set at `at` until the snap, then running `v` (yd per tick) each way. */
const man = (at: readonly [number, number], v: readonly [number, number]): Pose[] =>
  Array.from({ length: TICKS }, (_, t) => {
    const run = Math.max(0, Math.min(t, WHISTLE) - SET);
    return {
      x: at[0] + v[0] * run,
      y: at[1] + v[1] * run,
      facing: v[0] >= 0 ? 'E' : 'W',
      state: run > 0 && t < WHISTLE ? 'run' : 'idle',
      frame: run > 0 && t < WHISTLE ? Math.floor(t / 4) % 6 : 0,
      hand: 'right',
    };
  });

/** A hand-made down: the QB runs right with it, then throws to a receiver downfield. */
const TRACKS: Track[] = [
  {
    actor: { kind: 'player', id: 'QB', team: 'offense', pos: 'QB', build: 'normal', skin: 0 },
    poses: man([-5, 0], [0.12, 0.02]),
  },
  {
    actor: { kind: 'player', id: 'WR', team: 'offense', pos: 'WR', build: 'light', skin: 1 },
    poses: man([0, 4], [0.15, -0.01]),
  },
  {
    actor: { kind: 'player', id: 'CB', team: 'defense', pos: 'CB', build: 'light', skin: 2 },
    poses: man([6, 5], [0.12, -0.01]),
  },
  {
    actor: { kind: 'official', id: 'R', skin: 3 },
    poses: man([-12, 0], [0, 0]).map((p) => ({ ...p, state: 'idle' as const })),
  },
];
const at = (id: string, t: number): Pose<string> =>
  TRACKS.find((k) => k.actor.id === id)!.poses[t]!;
const THROW = CATCH - 10;
const ball = (t: number): BallPose => {
  if (t < THROW || t >= CATCH) {
    const holder = t < THROW ? 'QB' : 'WR';
    return { x: at(holder, t).x, y: at(holder, t).y, height: 0, holder, flight: null };
  }
  // In the air: from where he let it go to where it is caught.
  const [from, to, k] = [at('QB', THROW), at('WR', CATCH), (t - THROW) / (CATCH - THROW)];
  return {
    x: from.x + (to.x - from.x) * k,
    y: from.y + (to.y - from.y) * k,
    height: 1,
    holder: null,
    flight: { kind: 'bullet', tick: t - THROW, facing: 'E' },
  };
};
const STRIP_BASE: ActionStrip = {
  ticks: TICKS,
  snap: SET,
  whistle: WHISTLE,
  tracks: TRACKS,
  ball: [],
  flags: [],
  feats: [{ kind: 'burst', label: 'BREAKAWAY', by: 'QB', from: 60, to: 100 }],
  failures: [],
  events: [],
};
const STRIP: ActionStrip = {
  ...STRIP_BASE,
  ball: Array.from({ length: TICKS }, (_, t) => ball(t)),
};

const view = (left: boolean, strip = STRIP) =>
  createDownView({
    strip,
    spot: { yardline: 40, hash: 0 },
    size: SIZE,
    kits: 'test',
    kitOf: (unit, skin) =>
      kitFor(
        TEAM_COLOURS[unit === 'offense' ? 'MON' : 'CAP']!,
        unit === 'offense' ? 'home' : 'away',
        skin,
      ),
    left,
  });

describe('a down as seen', () => {
  const right = view(false);

  it('fills the frame at every level, opaque', () => {
    for (const zoom of ZOOMS) {
      const { pixels } = right.frameAt(zoom, right.strip.snap ?? 0);
      expect(pixels).toHaveLength(SIZE[0] * SIZE[1]);
      expect(pixels.every((p) => p >>> 24 === 0xff)).toBe(true);
    }
  });

  it('haloes whoever holds the ball, and nobody when it is in the air', () => {
    const s = right.strip;
    const held = s.ball.findIndex((b, t) => t > (s.snap ?? 0) && b.holder !== null);
    const loose = s.ball.findIndex((b) => b.holder === null);
    expect(right.frameAt(16, held).halo).not.toBeNull();
    if (loose >= 0) expect(right.frameAt(16, loose).halo).toBeNull();
  });

  it('outlines and dots the men it is told to, at every level, and nobody else', () => {
    const t = (right.strip.snap ?? 0) + 30;
    const colour = ramp('plum', 4);
    const count = (pixels: Uint32Array) => pixels.filter((p) => p === rgba(colour)).length;
    for (const zoom of ZOOMS) {
      const plain = Uint32Array.from(right.frameAt(zoom, t).pixels);
      const one = new Map([['QB', colour]]);
      const outlined = count(right.frameAt(zoom, t, { outline: one }).pixels);
      const dotted = count(right.frameAt(zoom, t, { dot: one }).pixels);
      expect(outlined, `outline at ${zoom}`).toBeGreaterThan(count(plain) + 8);
      expect(dotted, `dot at ${zoom}`).toBeGreaterThan(count(plain));
      expect(right.frameAt(zoom, t).pixels).toEqual(plain);
    }
  });

  it('turns a down going left half round: the same down through the middle of the frame', () => {
    const left = view(true);
    for (const zoom of ZOOMS)
      for (let t = 0; t < right.strip.ticks; t += 25) {
        const b = sample(right.strip, t).ball;
        const [rx, ry] = right.screenAt(zoom, t, b.x, b.y);
        const [lx, ly] = left.screenAt(zoom, t, b.x, b.y);
        expect(Math.abs(rx + lx - SIZE[0])).toBeLessThanOrEqual(2);
        expect(Math.abs(ry + ly - SIZE[1])).toBeLessThanOrEqual(2);
      }
  });

  it('pops a star and the name of the feat over him once it ends, above him and nowhere else', () => {
    const down = view(false);
    const plain = view(false, { ...STRIP, feats: [] });
    const [f] = down.strip.feats;
    const t = f!.to + 30;
    for (const zoom of ZOOMS) {
      const p = sample(down.strip, t).actors.find((a) => a.track.actor.id === f!.by)!.pose;
      const [, y] = down.screenAt(zoom, t, p.x, p.y);
      const a = Uint32Array.from(down.frameAt(zoom, t).pixels);
      const b = plain.frameAt(zoom, t).pixels;
      const rows = new Set<number>();
      a.forEach((c, i) => c !== b[i] && rows.add(Math.floor(i / SIZE[0])));
      expect(rows.size, `at ${zoom}`).toBeGreaterThan(10);
      expect(Math.max(...rows), `at ${zoom}`).toBeLessThan(y);
    }
  });

  it('turns facings half round', () => {
    expect(FACINGS.map(turned)).toEqual(['W', 'SW', 'S', 'SE', 'E', 'NE', 'N', 'NW']);
  });
});

describe('draw order overhead', () => {
  it('puts the ground under the standing, and the air over them, whatever the row', () => {
    expect(depthOf(300, 'down')).toBeLessThan(depthOf(100, 'run'));
    expect(depthOf(100, 'hurdle')).toBeGreaterThan(depthOf(300, 'run'));
    expect(depthOf(100, 'run')).toBeLessThan(depthOf(101, 'run')); // else by the row
  });
});

describe('the camera', () => {
  // Fitting the players in or not is no switch: as they spread past what fits, it eases on
  // without a swing (it moved up to 19 px a tick when it was).
  it('never swings', () => {
    const v = view(false);
    let [last, most] = [v.screenAt(16, 0, 0, 0), 0];
    for (let t = 1; t < v.strip.ticks; t++) {
      const p = v.screenAt(16, t, 0, 0);
      most = Math.max(most, Math.abs(p[0] - last[0]), Math.abs(p[1] - last[1]));
      last = p;
    }
    expect(most).toBeLessThanOrEqual(8);
  });
});
