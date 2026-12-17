import { describe, expect, it } from 'vite-plus/test';
import { FACINGS } from '../players/body';
import { rgba } from '../gfx/frame';
import { ramp } from '../gfx/palette';
import { kitFor } from '../players/kit';
import { TEAM_COLOURS } from '../teams/colours';
import { beatOf } from './call';
import { EXAMPLES } from './examples';
import { sample } from './strip';
import { createDownView, depthOf, turned, ZOOMS } from './view';

const SIZE = [640, 360] as const;
const view = (id: string, left: boolean) =>
  createDownView({
    call: EXAMPLES.find((c) => c.id === id) ?? EXAMPLES[0]!,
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
  const call = EXAMPLES[0]!;
  const right = view(call.id, false);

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
    const left = view(call.id, true);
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
    const down = view('run-down', false);
    const plain = createDownView({
      call: EXAMPLES.find((c) => c.id === 'run-down')!,
      strip: { ...down.strip, feats: [] },
      size: SIZE,
      kits: 'test',
      kitOf: (unit, skin) =>
        kitFor(
          TEAM_COLOURS[unit === 'offense' ? 'MON' : 'CAP']!,
          unit === 'offense' ? 'home' : 'away',
          skin,
        ),
    });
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
  it('never swings, away from kicks', () => {
    const KICKS = ['punt', 'kickoff', 'attempt', 'onside'];
    for (const c of EXAMPLES.filter((e) => !e.beats.some((b) => KICKS.includes(b.kind)))) {
      const v = view(c.id, false);
      let [last, most] = [v.screenAt(16, 0, 0, 0), 0];
      for (let t = 1; t < v.strip.ticks; t++) {
        const p = v.screenAt(16, t, 0, 0);
        most = Math.max(most, Math.abs(p[0] - last[0]), Math.abs(p[1] - last[1]));
        last = p;
      }
      expect(most, c.id).toBeLessThanOrEqual(8);
    }
  });
});

describe('the camera on a kick', () => {
  it('goes with the ball to the posts, leaving the players behind', () => {
    const v = view('kick-good', false);
    const at = beatOf(
      EXAMPLES.find((c) => c.id === 'kick-good')!,
      'attempt',
    )!.at;
    const inFrame = ([x, y]: readonly [number, number]): boolean =>
      x >= 0 && x < SIZE[0] && y >= 0 && y < SIZE[1];
    expect(inFrame(v.screenAt(16, v.strip.whistle, at[0], at[1]))).toBe(true);
    expect(inFrame(v.screenAt(16, v.strip.whistle, 0, 0))).toBe(false); // the line, far behind
  });
});
