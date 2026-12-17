import { describe, expect, it } from 'vite-plus/test';
import type { Facing } from '../players/body';
import type { BuildName } from '../players/poses';
import type { Assignment, Beat, Feat, PlayCall, Point } from './call';
import { SET } from './choreo';
import { CHECKS, type RuleId, broken, playKind } from './rules';
import type {
  ActionStrip,
  BallPose,
  FailureSpan,
  FeatSpan,
  PlayerActor,
  Pose,
  Track,
} from './strip';

// A down made by hand: a few men, each a path and a pose by tick. The rules never ask for 22.
type Man = {
  readonly id: string;
  readonly team: 'offense' | 'defense';
  readonly pos: string;
  readonly path: (t: number) => Point;
  readonly state?: (t: number) => string;
  readonly facing?: (t: number) => Facing;
  readonly job?: Assignment;
};

type Down = {
  readonly men: readonly Man[];
  readonly beats: readonly Beat[];
  /** Who has it on a tick: a slot, or null (loose, at `ball`). */
  readonly holder: (t: number) => string | null;
  readonly ball?: (t: number) => Point;
  readonly ticks?: number;
  readonly whistle?: number;
  readonly feats?: readonly FeatSpan[];
  readonly failures?: readonly FailureSpan[];
  readonly callFeats?: readonly Feat[];
  readonly concept?: string;
  readonly coverage?: string;
  /** Yards from the offense's own goal line to the ball (30 if not given). */
  readonly yardline?: number;
};

/** Seconds after the snap to a tick. */
const at = (s: number): number => SET + Math.round(s * 60);
/** Seconds after the snap on a tick. */
const sec = (t: number): number => Math.max(0, (t - SET) / 60);

const facingFrom = (a: Point, b: Point): Facing => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  if (Math.hypot(dx, dy) < 1e-9) return 'E';
  const names: Facing[] = ['E', 'NE', 'N', 'NW', 'W', 'SW', 'S', 'SE'];
  return names[((Math.round(Math.atan2(-dy, dx) / (Math.PI / 4)) % 8) + 8) % 8]!;
};

const make = (d: Down): { strip: ActionStrip; call: PlayCall } => {
  const ticks = d.ticks ?? at(6);
  const whistle = d.whistle ?? ticks - 30;
  const tracks: Track[] = d.men.map((m) => {
    const actor: PlayerActor = {
      kind: 'player',
      id: m.id,
      team: m.team,
      pos: m.pos,
      build: 'normal' as BuildName,
      skin: 0,
    };
    const poses: Pose[] = [];
    for (let t = 0; t < ticks; t++) {
      const [x, y] = m.path(t);
      const prev = m.path(Math.max(0, t - 1));
      const moving = Math.hypot(x - prev[0], y - prev[1]) > 1e-6;
      poses.push({
        x,
        y,
        facing: m.facing?.(t) ?? (moving ? facingFrom(prev, [x, y]) : 'E'),
        state: (m.state?.(t) ?? (moving ? 'run' : 'idle')) as Pose['state'],
        frame: 0,
        hand: 'right',
      });
    }
    return { actor, poses };
  });
  const pathOf = (id: string) => d.men.find((m) => m.id === id)!.path;
  const ball: BallPose[] = [];
  for (let t = 0; t < ticks; t++) {
    const h = d.holder(t);
    const [x, y] = h ? pathOf(h)(t) : (d.ball?.(t) ?? [0, 0]);
    ball.push({ x, y, height: 1, holder: h, flight: null });
  }
  const strip: ActionStrip = {
    ticks,
    snap: SET,
    whistle,
    tracks,
    ball,
    flags: [],
    feats: d.feats ?? [],
    failures: d.failures ?? [],
    events: [],
  };
  const align = (m: Man) => ({
    slot: m.id,
    pos: m.pos,
    build: 'normal' as BuildName,
    skin: 0,
    at: m.path(0),
    stance: 'stance2' as const,
  });
  const call: PlayCall = {
    id: 'hand-made',
    title: 'hand-made',
    situation: { down: 1, distance: 10, yardline: d.yardline ?? 30, hash: 0 },
    offense: {
      personnel: '11',
      formation: 'shotgun',
      players: d.men.filter((m) => m.team === 'offense').map(align),
    },
    defense: {
      personnel: 'base',
      front: '4-3',
      coverage: d.coverage ?? 'none',
      players: d.men.filter((m) => m.team === 'defense').map(align),
    },
    concept: d.concept ?? 'inside zone',
    assignments: Object.fromEntries(d.men.map((m) => [m.id, m.job ?? { kind: 'read' }])),
    beats: d.beats,
    facts: [],
    feats: d.callFeats ?? null,
  };
  return { strip, call };
};

const check = (rule: RuleId, d: Down) => {
  const { strip, call } = make(d);
  return CHECKS[rule](strip, call);
};

// ---- the pieces most downs share --------------------------------------------------------

/** A back who has it from the snap and runs straight downfield at `pace`. */
const back = (pace = 7, from: Point = [-3, 0]): Man => ({
  id: 'RB',
  team: 'offense',
  pos: 'RB',
  job: { kind: 'mesh' },
  path: (t) => [from[0] + pace * sec(t), from[1]],
});
const handoff: Beat = { kind: 'handoff', t: 0, to: 'RB', at: [-3, 0] };
const tackled = (s: number, by: string[] = ['LB'], spot: Point = [0, 0]): Beat => ({
  kind: 'tackle',
  t: s,
  by,
  at: spot,
});
const still = (id: string, team: 'offense' | 'defense', p: Point, pos = 'LB'): Man => ({
  id,
  team,
  pos,
  path: () => p,
});
/** A man `off` from the back at every tick. */
const onBack = (id: string, team: 'offense' | 'defense', off: Point, rb: Man, pos = 'LB'): Man => ({
  id,
  team,
  pos,
  path: (t) => {
    const [x, y] = rb.path(t);
    return [x + off[0], y + off[1]];
  },
});
const run = (men: Man[], extra: Partial<Down> = {}): Down => ({
  men,
  beats: [handoff, tackled(4)],
  holder: (t) => (t >= SET ? 'RB' : null),
  ...extra,
});

describe('the rules', () => {
  it('R1: a man run out of bounds was pressed there', () => {
    const rb: Man = { ...back(), path: (t) => [2, Math.min(27, 7 * sec(t))] };
    const out = { kind: 'outOfBounds', t: 3.9, at: [2, 27] } as const;
    const down = (lb: Man) => ({ ...run([rb, lb]), beats: [handoff, out] });
    expect(check('R1', down(still('LB', 'defense', [20, 0])))).toHaveLength(1);
    expect(check('R1', down(onBack('LB', 'defense', [1.5, -1], rb)))).toEqual([]);
  });

  it('R2: a pitch goes with danger on him', () => {
    const wr: Man = { id: 'WR', team: 'offense', pos: 'WR', path: (t) => [5 * sec(t), 3] };
    const rb = back(5, [-3, 0]);
    const pitch: Beat = { kind: 'lateral', t: 2, by: 'WR', to: 'RB', at: [10, 3], lands: [7, 0] };
    const down = (lb: Man): Down => ({
      men: [wr, rb, lb],
      beats: [pitch, tackled(4)],
      holder: (t) => (t < SET ? null : t < at(2) ? 'WR' : 'RB'),
    });
    expect(check('R2', down(still('LB', 'defense', [30, -10])))).toHaveLength(1);
    expect(check('R2', down(still('LB', 'defense', [11.5, 3.5])))).toEqual([]);
  });

  it('R3: defenders go to the ball', () => {
    const rb = back();
    const away: Man = { id: 'LB', team: 'defense', pos: 'LB', path: (t) => [-5 - 3 * sec(t), 4] };
    expect(check('R3', run([rb, away]))).not.toEqual([]);
    // He comes up to meet him (tackled 1 yd short of him at 3 s).
    const meets: Man = { id: 'LB', team: 'defense', pos: 'LB', path: (t) => [25 - 2 * sec(t), 1] };
    expect(check('R3', run([rb, meets], { beats: [handoff, tackled(3)] }))).toEqual([]);
    // Running off ahead of him gives ground: only at first.
    expect(check('R3', run([rb, onBack('LB', 'defense', [6, 4], rb)]))).toEqual([
      expect.objectContaining({ from: SET + 60 }),
    ]);
  });

  it('R4: a man on the carrier tries to bring him down', () => {
    const rb = back();
    const lb = onBack('LB', 'defense', [1, 0], rb);
    expect(check('R4', run([rb, lb]))).not.toEqual([]);
    expect(check('R4', run([rb, { ...lb, state: () => 'tackle' }]))).toEqual([]);
  });

  it('R5: a blocker has a man', () => {
    const rb = back();
    const g: Man = { ...still('LG', 'offense', [-1, -1.5], 'G'), state: () => 'block' };
    expect(check('R5', run([rb, g]))).not.toEqual([]);
    expect(check('R5', run([rb, g, still('DT', 'defense', [0.4, -1.5], 'DT')]))).toEqual([]);
  });

  it('R6: a blocker whose man leaves finds work', () => {
    const rb = back(4);
    const free = at(1);
    const dt: Man = {
      id: 'DT',
      team: 'defense',
      pos: 'DT',
      path: (t) =>
        t < free ? [0.4, -1.5] : [0.4 + 6 * sec(t - free + SET), -1.5 - 4 * sec(t - free + SET)],
    };
    const block = (t: number) => (t < free ? 'block' : 'idle');
    const g: Man = { ...still('LG', 'offense', [-1, -1.5], 'G'), state: block };
    expect(check('R6', run([rb, g, dt]))).not.toEqual([]);
    const goes: Man = {
      id: 'LG',
      team: 'offense',
      pos: 'G',
      state: (t) => (t < free ? 'block' : 'run'),
      path: (t) => (t < free ? [-1, -1.5] : [-1 + 4 * sec(t - free + SET), -1.5]),
    };
    expect(check('R6', run([rb, goes, dt]))).toEqual([]);
  });

  it('R7: a carrier in the open runs', () => {
    const slows: Man = {
      ...back(),
      path: (t) => {
        const s = sec(t);
        return [-3 + (s < 1 ? 7 * s : 7 + 2 * (s - 1)), 0];
      },
    };
    expect(check('R7', run([slows]))).not.toEqual([]);
    expect(check('R7', run([back()]))).toEqual([]);
    // Waiting at the hole as long as the handoff says is patience; standing longer is not.
    const waits = (stand: number): Man => ({
      ...back(),
      state: (t) => (sec(t) >= 0.5 && sec(t) < 0.5 + stand ? 'idle' : 'carry'),
      path: (t) => {
        const s = sec(t);
        return [-3 + 7 * Math.min(s, 0.5) + 7 * Math.max(0, s - 0.5 - stand), 0];
      },
    });
    const patient: Beat = { ...handoff, wait: 0.9 };
    expect(check('R7', run([waits(0.9)], { beats: [patient, tackled(4)] }))).toEqual([]);
    expect(check('R7', run([waits(1.8)], { beats: [patient, tackled(4)] }))).not.toEqual([]);
  });

  it("R8: nobody's pace hangs on another's", () => {
    const rb = back();
    const walkers = ['LB', 'CB', 'S'].map((id, i) => ({
      id,
      team: 'defense' as const,
      pos: 'CB',
      path: (t: number): Point => [-10 + 1.5 * sec(t), 10 + 3 * i],
    }));
    expect(check('R8', run([rb, ...walkers]))).not.toEqual([]);
    const runners = walkers.map((w, i) => ({
      ...w,
      path: (t: number): Point => [-10 + 6 * sec(t), 10 + 3 * i],
    }));
    expect(check('R8', run([rb, ...runners]))).toEqual([]);
  });

  it('R9: speed changes are human', () => {
    const jump = back(8);
    expect(check('R9', run([jump])).length).toBeGreaterThan(0);
    // From a stand to 8 yd/s at 6 yd/s².
    const ramp: Man = {
      ...jump,
      path: (t) => {
        const s = sec(t);
        const up = 8 / 6;
        return [-3 + (s < up ? 3 * s * s : 3 * up * up + 8 * (s - up)), 0];
      },
    };
    expect(check('R9', run([ramp]))).toEqual([]);
  });

  it('R10: the tackler goes for the man', () => {
    const rb = back(6);
    const flees: Man = {
      id: 'LB',
      team: 'defense',
      pos: 'LB',
      path: (t) => {
        const [x] = rb.path(t);
        const s = sec(t);
        return [x + 3 + (s < 2 ? 3 * s : 6 - 3 * (s - 2)), 1];
      },
    };
    expect(check('R10', run([rb, flees]))).not.toEqual([]);
    const comes: Man = { ...flees, path: (t) => [21 - 2 * sec(t), 1] };
    expect(check('R10', run([rb, comes]))).toEqual([]);
  });

  it('R11: everyone knows where the ball is', () => {
    const rb = back();
    const lost: Man = { id: 'S', team: 'defense', pos: 'S', path: (t) => [-8 - 3 * sec(t), 10] };
    expect(check('R11', run([rb, lost]))).not.toEqual([]);
    expect(
      check('R11', run([rb, { ...lost, facing: () => 'E', state: () => 'backpedal' }])),
    ).toEqual([]);
  });

  it('R12: teammates help on a long run', () => {
    const rb = back(8);
    const alone = onBack('WR', 'offense', [4, 4], rb, 'WR');
    const lb = still('LB', 'defense', [40, -20]);
    const down = (wr: Man): Down => ({ ...run([rb, wr, lb]), beats: [handoff, tackled(4.5)] });
    expect(check('R12', down(alone))).toHaveLength(1);
    const blocks: Man = { ...alone, state: (t) => (t > at(1) && t < at(2) ? 'block' : 'run') };
    expect(check('R12', down(blocks))).toEqual([]);
  });

  it('R13: a loose ball draws a crowd', () => {
    const rb = back(5);
    const out = at(2);
    const had = at(3);
    const spot: Point = [7, 0];
    const fumble: Beat = { kind: 'fumble', t: 3, lands: spot, by: 'LB' };
    const near = (id: string, team: 'offense' | 'defense', p: Point, goes: boolean): Man => ({
      id,
      team,
      pos: 'LB',
      path: (t) =>
        goes && t > out
          ? [
              p[0] + (spot[0] - p[0]) * Math.min(1, (t - out) / 50),
              p[1] + (spot[1] - p[1]) * Math.min(1, (t - out) / 50),
            ]
          : p,
    });
    const down = (goes: boolean): Down => ({
      men: [
        rb,
        near('WR', 'offense', [3, 5], goes),
        near('TE', 'offense', [3, -5], goes),
        near('LB', 'defense', [12, 3], true),
        near('CB', 'defense', [12, -3], true),
      ],
      beats: [handoff, tackled(2), fumble],
      holder: (t) => (t < SET ? null : t < out ? 'RB' : t < had ? null : 'LB'),
      ball: () => spot,
    });
    expect(check('R13', down(false))).toEqual([expect.objectContaining({ who: 'offense' })]);
    expect(check('R13', down(true))).toEqual([]);
  });

  it('R14: every fall has a cause', () => {
    const rb = back();
    const falls: Man = {
      id: 'CB',
      team: 'defense',
      pos: 'CB',
      path: () => [15, 15],
      state: (t) => (t > at(1) ? 'tackled' : 'idle'),
    };
    expect(check('R14', run([rb, falls]))).toHaveLength(1);
    const hit = still('WR', 'offense', [15.5, 15], 'WR');
    expect(check('R14', run([rb, falls, hit]))).toEqual([]);
  });

  it('R15: not too much', () => {
    const rb = back();
    const stumble = (by: string, from: number): FailureSpan => ({
      kind: 'stumble',
      label: 'STUMBLE',
      by,
      from,
      to: from + 10,
      called: true,
    });
    const many = [
      stumble('RB', at(1)),
      stumble('LB', at(2)),
      stumble('S', at(3)),
      stumble('CB', at(4)),
    ];
    expect(check('R15', run([rb], { failures: many })).length).toBeGreaterThan(0);
    expect(check('R15', run([rb], { failures: many.slice(0, 1) }))).toEqual([]);
    // Two missed tackles by two men is football; a third, or one man twice, is too much.
    const miss = (by: string, from: number): FailureSpan => ({
      kind: 'missedTackle',
      label: 'MISSED TACKLE',
      by,
      from,
      to: from + 60,
      called: false,
    });
    const two = [miss('LB', at(1)), miss('S', at(2))];
    expect(check('R15', run([rb], { failures: two }))).toEqual([]);
    expect(check('R15', run([rb], { failures: [...two, miss('CB', at(3))] })).length).toBe(1);
    expect(
      check('R15', run([rb], { failures: [miss('LB', at(1)), miss('LB', at(3))] })).length,
    ).toBe(1);
  });

  it('R16: play action fakes the handoff', () => {
    const qb: Man = { ...still('QB', 'offense', [-5, 0], 'QB'), job: { kind: 'qb' } };
    const wr: Man = { id: 'WR', team: 'offense', pos: 'WR', path: (t) => [6 * sec(t), 10] };
    const pass: Beat = { kind: 'throw', t: 2.5, to: 'WR', flight: 'bullet', at: [15, 10] };
    const down = (q: Man): Down => ({
      men: [q, wr],
      beats: [pass, { kind: 'catch', by: 'WR' }, tackled(4, ['CB'], [20, 10])],
      holder: (t) => (t < at(2.5) ? 'QB' : 'WR'),
      concept: 'play action',
    });
    expect(check('R16', down(qb))).toHaveLength(1);
    const fakes = {
      ...qb,
      state: (t: number) => (t > at(0.3) && t < at(0.8) ? 'handoff' : 'idle'),
    };
    expect(check('R16', down(fakes))).toEqual([]);
  });

  it('R16: a coverage shows its deep men, and a man defender stays on his man', () => {
    const rb = back();
    const deep = (n: number) =>
      Array.from({ length: 3 }, (_, i) =>
        still(`S${i}`, 'defense', [i < n ? 14 : 6, 8 * i - 8], 'S'),
      );
    expect(check('R16', run([rb, ...deep(2)], { coverage: 'cover 3' }))).toHaveLength(1);
    expect(check('R16', run([rb, ...deep(1)], { coverage: 'cover 3' }))).toEqual([]);
    // The record's tackler plays the ball, not the shell: deep or not, he is not counted.
    const byS0 = { coverage: 'cover 3', beats: [handoff, tackled(4, ['S0'])] };
    expect(check('R16', run([rb, ...deep(2)], byS0))).toEqual([]);
    expect(check('R16', run([rb, ...deep(0)], byS0))).toEqual([]);
    expect(check('R16', run([rb, ...deep(3)], byS0))).toHaveLength(1);
    // At the goal line there is no room behind for the shell: it is not counted.
    const goal = { coverage: 'cover 3', yardline: 99 };
    expect(check('R16', run([rb, ...deep(3)], goal))).toEqual([]);

    const qb: Man = { ...still('QB', 'offense', [-5, 0], 'QB'), job: { kind: 'qb' } };
    const wr: Man = {
      id: 'WR',
      team: 'offense',
      pos: 'WR',
      job: { kind: 'route', path: [[15, 0]] },
      path: (t) => [-1 + 6 * sec(t), 15],
    };
    const cb = (follows: boolean): Man => ({
      id: 'CB',
      team: 'defense',
      pos: 'CB',
      job: { kind: 'man', on: 'WR' },
      path: (t) => (follows ? [1 + 6 * sec(t), 15] : [1, 15 - 4 * sec(t)]),
    });
    const pass: Beat = { kind: 'throw', t: 2.5, to: 'WR', flight: 'bullet', at: [15, 15] };
    const down = (c: Man): Down => ({
      men: [qb, wr, c],
      beats: [pass, { kind: 'catch', by: 'WR' }, tackled(4, ['CB'], [20, 15])],
      holder: (t) => (t < at(2.5) ? 'QB' : 'WR'),
    });
    expect(check('R16', down(cb(false)))).toHaveLength(1);
    expect(check('R16', down(cb(true)))).toEqual([]);
    // His man stays in to block: he is free to drop off him.
    const blocks: Man = { ...wr, job: { kind: 'protect' } };
    expect(check('R16', { ...down(cb(false)), men: [qb, blocks, cb(false)] })).toEqual([]);
  });

  it('R17: a carrier with a clear way to the goal heads for it', () => {
    const across: Man = { ...back(), path: (t) => [2, 5 * sec(t)] };
    const behind = still('LB', 'defense', [-20, 0]);
    expect(check('R17', run([across, behind]))).not.toEqual([]);
    // A man ahead who would cut him off: going across is no fault.
    expect(check('R17', run([across, still('LB', 'defense', [15, 0])]))).toEqual([]);
    expect(check('R17', run([back(), behind]))).toEqual([]);
    // Over the goal line there is nothing left to head for.
    expect(check('R17', run([across, behind], { yardline: 99 }))).toEqual([]);
  });

  it('judges nothing on a down stopped before the snap', () => {
    const { strip, call } = make(run([back()]));
    expect(broken({ ...strip, snap: null }, call)).toEqual([]);
  });

  it('names the kind of play', () => {
    expect(playKind(make(run([back()])).call)).toBe('run');
  });
});
