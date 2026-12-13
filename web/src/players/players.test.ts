import { describe, expect, it } from 'vite-plus/test';
import { inPalette, toOklab } from '../gfx/palette';
import { TEAM_COLOURS } from '../teams/colours';
import { ANCHOR, FACINGS, MASK, cellAt, flipSides, orient, rasterise, turnLeft } from './body';
import { type Kit, PLAYER_BUDGET, SKINS, kitFor } from './kit';
import { CELL, type Tone, toneColour } from './light';
import {
  facingOf,
  frameAt,
  gaitFor,
  sharpTurn,
  stepHeading,
  strideFrame,
  turnBy,
  turnToward,
} from './motion';
import { BUILDS, type BuildName, STATES, type StateName, figure } from './poses';
import { type Hand, frameCount, playerTones } from './sprite';

const STATE_NAMES = Object.keys(STATES) as StateName[];
const BUILD_NAMES = Object.keys(BUILDS) as BuildName[];
const HANDS: Hand[] = ['right', 'left'];

const KITS: Kit[] = Object.values(TEAM_COLOURS).flatMap((team) =>
  (['home', 'away'] as const).flatMap((side) => SKINS.map((_, skin) => kitFor(team, side, skin))),
);

/** Every drawing: state, frame, facing, build, hand. */
const everyKey = function* () {
  for (const state of STATE_NAMES)
    for (const build of BUILD_NAMES)
      for (let frame = 0; frame < frameCount(state, build); frame++)
        for (const facing of FACINGS)
          for (const hand of HANDS) yield { state, frame, facing, build, hand };
};
const ALL = [...everyKey()].map((key) => ({ key, toned: playerTones(key) }));

const toneId = (t: Tone): string => (typeof t === 'string' ? t : `${t.m}${t.d}`);

describe('masks', () => {
  const { shapes } = figure(BUILDS.normal, STATES.throw.frames(BUILDS.normal)[1]!.figure);
  const ids = (m: ReturnType<typeof rasterise>): string =>
    m.cells.map((c) => (c ? c.m[0] : '.')).join('');

  it('turn exactly: four left turns are the identity, and E turned twice is W', () => {
    for (const diagonal of [false, true]) {
      const m = rasterise(shapes, diagonal);
      expect(ids(turnLeft(turnLeft(turnLeft(turnLeft(m)))))).toBe(ids(m));
      expect(ids(flipSides(flipSides(m, diagonal), diagonal))).toBe(ids(m));
    }
    const [e, ne] = [rasterise(shapes, false), rasterise(shapes, true)];
    expect(ids(orient(e, ne, 'W'))).toBe(ids(turnLeft(turnLeft(e))));
  });

  it('keep the anchor in the middle pixel', () => {
    expect([MASK % 2, ANCHOR]).toEqual([1, 15]);
  });
});

describe('drawings', () => {
  it('leave room for the outline inside the 32x32 cell', () => {
    const bad = ALL.filter(({ toned }) =>
      toned.tones.some((t, i) => {
        const [x, y] = [i % CELL, Math.floor(i / CELL)];
        return t !== null && (x === 0 || y === 0 || x >= MASK || y >= MASK);
      }),
    ).map(({ key }) => `${key.state} ${key.frame} ${key.facing} ${key.build}`);
    expect(bad).toEqual([]);
  });

  it(`stay within ${PLAYER_BUDGET} palette colours, outline included, in every kit`, () => {
    const sets = new Map<string, Tone[]>();
    for (const { toned } of ALL) {
      const uniq = new Map<string, Tone>();
      for (const t of toned.tones) if (t !== null) uniq.set(toneId(t), t);
      const tones = [...uniq.values()];
      sets.set(tones.map(toneId).sort().join(','), tones);
    }
    let worst = 0;
    for (const tones of sets.values())
      for (const kit of KITS) {
        const colours = new Set(tones.map((t) => toneColour(t, kit)));
        for (const c of colours) expect(inPalette(c)).toBe(true);
        worst = Math.max(worst, colours.size);
      }
    expect(worst).toBeLessThanOrEqual(PLAYER_BUDGET);
  });

  it('are lit from the top left in every facing: the glint sits up-left of the helmet', () => {
    const bad: string[] = [];
    for (const { key, toned } of ALL) {
      let [sx, sy, n, gx, gy] = [0, 0, 0, -1, -1];
      toned.tones.forEach((t, i) => {
        const [x, y] = [i % CELL, Math.floor(i / CELL)];
        if (t === 'glint') [gx, gy] = [x, y];
        if (
          t === 'glint' ||
          (typeof t === 'object' && t !== null && (t.m === 'helmet' || t.m === 'stripe'))
        ) {
          sx += x;
          sy += y;
          n++;
        }
      });
      if (gx < 0 || gx > sx / n || gy > sy / n)
        bad.push(`${key.state} ${key.frame} ${key.facing} ${key.build}`);
    }
    expect(bad).toEqual([]);
  });

  it('are wider across the shoulders, build by build', () => {
    const across = (build: BuildName): number => {
      const { shapes } = figure(BUILDS[build], STATES.idle.frames(BUILDS[build])[0]!.figure);
      const m = rasterise(shapes, false);
      const rows = new Set<number>();
      for (let y = 0; y < MASK; y++)
        for (let x = 0; x < MASK; x++) if (cellAt(m, x, y)) rows.add(y);
      return rows.size;
    };
    expect(across('light')).toBeLessThan(across('normal'));
    expect(across('normal')).toBeLessThan(across('heavy'));
  });
});

describe('kits', () => {
  it('set home and away apart in value, not just hue, for every team', () => {
    const L = (c: number): number => toOklab(c)[0];
    const close = Object.entries(TEAM_COLOURS).filter(([, team]) => {
      const [home, away] = [kitFor(team, 'home', 0), kitFor(team, 'away', 0)];
      return (
        Math.abs(
          L(toneColour({ m: 'jersey', d: 0 }, home)) - L(toneColour({ m: 'jersey', d: 0 }, away)),
        ) < 0.15
      );
    });
    expect(close.map(([abbr]) => abbr)).toEqual([]);
  });
});

describe('motion', () => {
  it('faces the nearest of eight directions (screen y down)', () => {
    expect([
      facingOf(1, 0),
      facingOf(1, -1),
      facingOf(0, -1),
      facingOf(-1, 0.2),
      facingOf(0, 1),
      facingOf(1, 1),
    ]).toEqual(['E', 'NE', 'N', 'W', 'S', 'SE']);
  });

  it('turns one facing at a time, the short way round', () => {
    expect(turnToward('E', 'N')).toBe('NE');
    expect(turnToward('E', 'S')).toBe('SE');
    expect(turnToward('N', 'N')).toBe('N');
    let h = { facing: 'E' as const as (typeof FACINGS)[number], hold: 0 };
    const seen: string[] = [h.facing];
    for (let t = 0; t < 40 && h.facing !== 'W'; t++) {
      h = stepHeading(h, 'W');
      if (h.facing !== seen.at(-1)) seen.push(h.facing);
    }
    expect(seen).toEqual(['E', 'NE', 'N', 'NW', 'W']);
  });

  it('times frames: loops wrap, one-shots hold the last', () => {
    expect([0, 9, 10, 29, 30].map((t) => frameAt([10, 20], t, true))).toEqual([0, 0, 1, 1, 0]);
    expect(frameAt([10, 20], 99, false)).toBe(1);
    expect([0, 5, 6, 35, 36].map((px) => strideFrame(px, 6, 6))).toEqual([0, 0, 1, 5, 0]);
  });

  it('cuts on turns of 135 degrees or more, to the side of the turn', () => {
    expect([
      sharpTurn('E', 'NE'),
      sharpTurn('E', 'N'),
      sharpTurn('E', 'NW'),
      sharpTurn('E', 'W'),
      sharpTurn('E', 'SW'),
    ]).toEqual([null, null, 'left', 'right', 'right']);
    expect([turnBy('E', 2), turnBy('E', -2), turnBy('N', 7)]).toEqual(['N', 'S', 'NE']);
  });

  it('runs, backpedals or shuffles by the angle between facing and travel', () => {
    // Facing E (upfield); screen y runs down, so +y is the player's right.
    expect(gaitFor('E', 1, 0.3)).toEqual({ state: 'run', hand: 'right' });
    expect(gaitFor('E', -1, 0.3)).toEqual({ state: 'backpedal', hand: 'right' });
    expect(gaitFor('E', 0.1, 1)).toEqual({ state: 'shuffle', hand: 'right' });
    expect(gaitFor('E', 0.1, -1)).toEqual({ state: 'shuffle', hand: 'left' });
    // Facing N, the right is east.
    expect(gaitFor('N', 1, 0)).toEqual({ state: 'shuffle', hand: 'right' });
  });
});
