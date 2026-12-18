import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vite-plus/test';
import type { Burst, PlayCall } from './call';
import { problems } from './call';
import { BURST_GAIN, BURST_MAX, SET, choreograph, paced, profiled, spotAt } from './choreo';
import { FACINGS } from '../players/body';
import { facingOf } from '../players/motion';
import { EXAMPLES } from './examples';
import {
  ARROW,
  DROP,
  DROP_FROM,
  FAILURE_INK,
  FEAT_SHOW,
  POP,
  STARS,
  arrowAt,
  labelPixmap,
  starAt,
  WIND,
  windPixmap,
  windTicks,
} from './feats';
import { ramp } from '../gfx/palette';

const PATH = [
  [10, 0],
  [30, 4],
] as const;
const speeds = (legs: ReturnType<typeof paced>): number[] => {
  let [at, t] = [[0, 0] as readonly [number, number], 0];
  return legs.map((l) => {
    const v = (Math.hypot(l.to![0] - at[0], l.to![1] - at[1]) / (l.end - t)) * 60;
    [at, t] = [l.to!, l.end];
    return v;
  });
};

describe('time to spare on a run', () => {
  it('waits at the hole and drags a man, as complete.py run_clock times it', () => {
    // As the server's test: 20 yd from t 60 to 300 (4 s), a second's wait at 4 yd and a
    // second dragging a man 1.5 yd from 12 yd, the rest at an even pace.
    const path = [
      [10, 0],
      [20, 0],
    ] as const;
    const pace = 18.5 / 120; // yards a tick
    const legs = profiled(
      [0, 0],
      path,
      60,
      300,
      [{ at: 4, ticks: 60 }],
      [{ tick: Math.round(120 + 12 / pace), ticks: 60, yards: 1.5 }],
    );
    const at = (t: number) => spotAt([0, 0], legs, 60, t)![0];
    const reach = 60 + 4 / pace;
    expect(at(Math.round(reach))).toBeCloseTo(4, 0);
    expect(at(Math.round(reach) + 50)).toBeCloseTo(4, 1); // waiting
    expect(at(Math.round(120 + 12 / pace))).toBeCloseTo(12, 0);
    expect(at(Math.round(150 + 12 / pace))).toBeCloseTo(12.75, 0); // dragging him
    expect(legs.at(-1)).toMatchObject({ end: 300, to: [20, 0] });
  });
});

describe('a burst', () => {
  it('keeps the run to its end, quicker in the burst than out of it', () => {
    const legs = paced([0, 0], PATH, 0, 300, [120, 180]);
    expect(legs.at(-1)).toMatchObject({ end: 300, to: [30, 4] });
    const v = speeds(legs);
    const inBurst = v[legs.findIndex((l) => l.end > 120)]!;
    expect(Math.max(...v)).toBeCloseTo(inBurst, 0);
    expect(inBurst / Math.min(...v)).toBeGreaterThan(BURST_GAIN - 0.05);
  });

  it('never runs past its top, and leaves a run it cannot quicken even', () => {
    expect(Math.max(...speeds(paced([0, 0], PATH, 0, 220, [60, 120])))).toBeLessThanOrEqual(
      BURST_MAX + 0.2,
    );
    const outside = paced([0, 0], PATH, 0, 300, [400, 500]);
    const v = speeds(outside);
    expect(Math.max(...v) - Math.min(...v)).toBeLessThan(0.1);
  });

  it('names a man in the call', () => {
    const c = EXAMPLES[0]!;
    expect(
      problems({ ...c, feats: [{ kind: 'burst', by: 'NOBODY', start: 1, end: 2 }] }),
    ).toContain('burst by unknown NOBODY');
  });

  it('trails wind: two lines either side of him close in, one far off', () => {
    const track: [number, number][] = Array.from({ length: 10 }, (_, i) => [i * 3, 20]);
    const two = windPixmap(track, 4)!;
    const rows = new Set<number>();
    two.pixmap.pixels.forEach((c, i) => c !== null && rows.add(Math.floor(i / two.pixmap.width)));
    expect([...rows].sort((a, b) => a - b)).toEqual([0, 8]);
    for (const c of two.pixmap.pixels) if (c !== null) expect(WIND).toContain(c);
    expect(windPixmap(track, 0)!.pixmap.height).toBe(1);
    expect(
      windPixmap(
        [
          [0, 0],
          [1, 0],
        ],
        4,
      ),
    ).toBeNull(); // standing: no wind
    expect(windTicks(5)[1]).toBeGreaterThan(windTicks(16)[1]);
  });

  it('a chase-down: the tackler comes from behind the carrier, then makes his tackle', () => {
    const all = JSON.parse(readFileSync(new URL('./completed.json', import.meta.url), 'utf8')) as {
      call: PlayCall;
    }[];
    const chase = (c: PlayCall) =>
      (c.feats ?? []).find(
        (f): f is Burst =>
          f.kind === 'burst' && c.beats.some((b) => b.kind === 'tackle' && b.by[0] === f.by),
      );
    const { call } = all.find(({ call: c }) => chase(c))!;
    const burst = chase(call)!;
    const s = choreograph(call);
    const pose = (id: string, t: number) => s.tracks.find((x) => x.actor.id === id)!.poses[t]!;
    const carrier = s.ball[SET + Math.round(burst.start * 60)]!.holder!;
    const t0 = SET + Math.round(burst.start * 60);
    const [c0, c1, me] = [pose(carrier, t0 - 6), pose(carrier, t0), pose(burst.by, t0)];
    const ahead = (me.x - c1.x) * (c1.x - c0.x) + (me.y - c1.y) * (c1.y - c0.y);
    expect(ahead, 'behind him as the burst starts').toBeLessThan(0);
    expect(s.feats).toContainEqual(expect.objectContaining({ by: burst.by, kind: 'burst' }));
  });
});

describe('the star', () => {
  it('pops up when the feat ends, pulses, and goes', () => {
    expect(starAt(100, 99)).toBeNull();
    expect(starAt(100, 100)).toEqual({ frame: 0, rise: 0 });
    expect(starAt(100, 100 + POP / 2)!.rise).toBeGreaterThan(0.5); // quick out, eased in
    const frames = new Set(
      Array.from({ length: FEAT_SHOW - POP }, (_, i) => starAt(100, 100 + POP + i)!.frame),
    );
    expect(frames).toEqual(new Set([0, 1]));
    expect(starAt(100, 100 + FEAT_SHOW)).toBeNull();
    expect(STARS[0].width).toBe(STARS[1].width);
  });

  it('names the feat: gold capitals on a shadow, trimmed to the ink', () => {
    const p = labelPixmap('CHASE-DOWN');
    expect(p.height).toBe(8); // capitals 7, shadow 1
    expect(p.pixels.slice(0, p.width).some((c) => c !== null)).toBe(true);
    expect(new Set(p.pixels.filter((c) => c !== null)).size).toBe(2);
  });

  it('is the opposite of a down arrow: cold blue, falling into its place and settling', () => {
    expect(arrowAt(100, 99)).toBeNull();
    expect(arrowAt(100, 100)).toEqual({ above: DROP_FROM });
    const falls = Array.from({ length: DROP }, (_, i) => arrowAt(100, 100 + i)!.above);
    expect(falls).toEqual([...falls].sort((a, b) => b - a)); // only ever down...
    expect(falls[1]! - falls[2]!).toBeLessThan(falls.at(-2)! - falls.at(-1)!); // ...faster
    expect(arrowAt(100, 100 + DROP)).toEqual({ above: 1 }); // a pixel's bounce
    expect(arrowAt(100, 100 + FEAT_SHOW - 1)).toEqual({ above: 0 });
    expect(arrowAt(100, 100 + FEAT_SHOW)).toBeNull();
    expect(ARROW.width).toBe(STARS[0].width);
    const blue = new Set([ramp('sky', 2), ramp('sky', 3), ramp('sky', 4)]);
    expect(ARROW.pixels.some((c) => c !== null && blue.has(c))).toBe(true);
    // The tip is at the bottom: its last row is narrower than any above it but the shaft.
    const row = (y: number) =>
      ARROW.pixels.slice(y * ARROW.width, (y + 1) * ARROW.width).filter((c) => c !== null).length;
    expect(row(ARROW.height - 1)).toBe(1);
    const name = labelPixmap('STUMBLE', FAILURE_INK);
    expect(name.pixels).toContain(FAILURE_INK);
    expect(name.pixels).not.toContain(ramp('flame', 4));
  });

  it('a chase-down is named so, a breakaway so', () => {
    const run = choreograph(EXAMPLES.find((e) => e.id === 'run-down')!);
    // (The server's: the open field may add a move of the carrier's own.)
    const called = run.feats.filter((f) => f.kind !== 'spin' && f.kind !== 'juke');
    expect(called.map((f) => f.label)).toEqual(['PANCAKE', 'STIFF ARM', 'CHASE-DOWN']);
    const breakaway = choreograph({
      ...EXAMPLES.find((e) => e.id === 'run-down')!,
      feats: [{ kind: 'burst', by: 'RB', start: 2, end: 3 }],
    });
    const burst = breakaway.feats.filter((f) => f.kind === 'burst');
    expect(burst.map((f) => f.label)).toEqual(['BREAKAWAY']);
  });
});

describe('a knockdown', () => {
  // One test a call, each drawn once: a held-up down is drawn twice, and all of them in one
  // test would run long.
  const all = JSON.parse(readFileSync(new URL('./completed.json', import.meta.url), 'utf8')) as {
    call: PlayCall;
  }[];
  const knocked = all.flatMap(({ call }) => {
    const feats = (call.feats ?? []).filter((f) => f.kind !== 'burst');
    return feats.length ? [[call.id, call, feats] as const] : [];
  });
  it('is in enough real calls to count', () => {
    expect(knocked.flatMap(([, , f]) => f).length).toBeGreaterThan(5);
  });
  it.each(knocked)('lands in %s: his man goes down', (_, call, feats) => {
    const drawn = choreograph(call).feats;
    for (const f of feats)
      expect(
        drawn.some((x) => x.kind === f.kind && x.by === f.by),
        `${f.kind} by ${f.by}`,
      ).toBe(true);
  });

  const at = (id: string) => {
    const s = choreograph(EXAMPLES.find((e) => e.id === id)!);
    return {
      s,
      pose: (who: string, t: number) => s.tracks.find((x) => x.actor.id === who)!.poses[t]!,
    };
  };

  it('pops when his man is down: the pancaked lineman, the sacked or hit passer', () => {
    for (const [id, kind, label, man] of [
      ['run-down', 'pancake', 'PANCAKE', 'DT2'],
      ['sack', 'sack', 'SACK', 'QB'],
      ['pass-spoiled', 'hit', 'QB HIT', 'QB'],
    ] as const) {
      const { s, pose } = at(id);
      const f = s.feats.find((x) => x.kind === kind)!;
      expect(f.label, id).toBe(label);
      expect(f.from, id).toBe(f.to);
      expect(pose(man, f.to).state, id).toBe('down');
      expect(pose(man, f.to - 1).state, id).not.toBe('down');
    }
  });
});

describe('a stiff arm', () => {
  it('meets the man on the way of the carrier: his arm out, the man down, then up and chasing', () => {
    const s = choreograph(EXAMPLES.find((e) => e.id === 'run-down')!);
    const pose = (who: string, t: number) => s.tracks.find((x) => x.actor.id === who)!.poses[t]!;
    const k = SET + Math.round(2.9 * 60);
    expect(pose('RB', k - 4).state).toBe('stiffArm');
    const [rb, ss] = [pose('RB', k), pose('SS', k)];
    expect(Math.hypot(rb.x - ss.x, rb.y - ss.y)).toBeLessThan(1.5);
    expect(pose('SS', k + 1).state).toBe('tackled');
    expect(Array.from({ length: 90 }, (_, i) => pose('SS', k + i).state)).toContain('down');
    expect(pose('SS', s.whistle - 1).state).not.toBe('down');
  });
});

describe('a moment the record names', () => {
  it('catches up high or laid out, breaks it up, picks it off: the star at the ball', () => {
    for (const [id, kind, state, label] of [
      ['pass-deep', 'leapingCatch', 'jumpCatch', 'LEAPING CATCH'],
      ['pass-dive', 'divingCatch', 'diveCatch', 'DIVING CATCH'],
      ['pass-incomplete', 'breakup', 'batDown', 'BROKEN UP'],
      ['pass-interception', 'pick', 'catch', 'PICKED OFF'],
    ] as const) {
      const s = choreograph(EXAMPLES.find((e) => e.id === id)!);
      const f = s.feats.find((x) => x.kind === kind)!;
      expect(f.label, id).toBe(label);
      const poses = s.tracks.find((x) => x.actor.id === f.by)!.poses;
      expect(
        poses.slice(f.from - 20, f.to).map((p) => p.state),
        id,
      ).toContain(state);
    }
  });

  it('a diving catch stays down where he caught it', () => {
    const s = choreograph(EXAMPLES.find((e) => e.id === 'pass-dive')!);
    const poses = s.tracks.find((x) => x.actor.id === 'SL')!.poses;
    const from = poses.findIndex((p) => p.state === 'diveCatch');
    const after = poses.slice(from, s.whistle).map((p) => p.state);
    expect(new Set(after)).toEqual(new Set(['diveCatch', 'down']));
  });
});

describe('a spin and a juke', () => {
  const at = (id: string) => {
    const s = choreograph(EXAMPLES.find((e) => e.id === id)!);
    const pose = (who: string, t: number) => s.tracks.find((x) => x.actor.id === who)!.poses[t]!;
    return { s, pose, k: SET + Math.round(2.9 * 60) };
  };

  it('spins him through every facing while the man grabs air and stumbles', () => {
    const { s, pose, k } = at('run-spin');
    const facings = new Set(Array.from({ length: 24 }, (_, i) => pose('RB', k - 12 + i).facing));
    expect(facings.size).toBe(8);
    expect(pose('SS', k - 4).state).toBe('tackle');
    expect(pose('SS', k + 10).state).toBe('offBalance');
    expect(s.feats.find((f) => f.kind === 'spin')!.label).toBe('SPIN MOVE');
  });

  it('cuts him away as the man dives for where he was going, lands and gets up', () => {
    const { s, pose, k } = at('run-juke');
    expect(pose('RB', k - 2).state).toBe('cut');
    expect(pose('SS', k).state).toBe('diveTackle');
    const after = Array.from({ length: 90 }, (_, i) => pose('SS', k + i).state);
    expect(after).toContain('down');
    expect(after).toContain('getUp');
    expect(s.feats.find((f) => f.kind === 'juke')!.label).toBe('JUKE');
  });

  it('takes him over the man, who is flat across his way as he gets there', () => {
    const { s, pose, k } = at('run-hurdle');
    const [rb, ss] = [pose('RB', k), pose('SS', k)];
    expect(rb.state).toBe('hurdle');
    expect(['diveTackle', 'down']).toContain(ss.state);
    expect(Math.hypot(rb.x - ss.x, rb.y - ss.y)).toBeLessThan(1);
    expect(pose('RB', k + 14).state).not.toBe('hurdle'); // down again and running
    const [lay, later] = [pose('SS', k - 6), pose('SS', k + 10)];
    expect(Math.hypot(later.x - lay.x, later.y - lay.y)).toBeLessThan(0.1); // not shoved along
    expect(s.feats.find((f) => f.kind === 'hurdle')!.label).toBe('HURDLE');
  });

  it('drags the man who wraps him up a step or two, till he slides off and goes down', () => {
    const { s, pose, k } = at('run-broken');
    expect(pose('RB', k).state).toBe('shed');
    expect(pose('SS', k).state).toBe('tackle');
    const [rb, ss] = [pose('RB', k + 10), pose('SS', k + 10)];
    expect(Math.hypot(rb.x - ss.x, rb.y - ss.y)).toBeLessThan(1.3); // still on him
    const after = Array.from({ length: 90 }, (_, i) => pose('SS', k + i).state);
    expect(after).toContain('down');
    expect(s.feats.find((f) => f.kind === 'brokenTackle')!.label).toBe('BROKEN TACKLE');
  });

  it('squares the man up to the carrier as he comes to meet him', () => {
    for (const id of ['run-down', 'run-spin', 'run-juke', 'run-hurdle', 'run-broken']) {
      const { pose, k } = at(id);
      for (const t of [k - 30, k - 12]) {
        const [me, rb] = [pose('SS', t), pose('RB', t)];
        const want = facingOf(rb.x - me.x, rb.y - me.y);
        const off = Math.abs(FACINGS.indexOf(me.facing) - FACINGS.indexOf(want)) % 8;
        expect(Math.min(off, 8 - off), `${id} at ${t}`).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('out of the pocket', () => {
  it('rolls out to his spot and throws from it: ESCAPE as the ball goes', () => {
    const call = EXAMPLES.find((e) => e.id === 'pass-rollout')!;
    const s = choreograph(call);
    const f = s.feats.find((x) => x.kind === 'escape')!;
    expect(f.label).toBe('ESCAPE');
    const qb = s.tracks.find((x) => x.actor.id === 'QB')!.poses[f.from]!;
    expect(Math.hypot(qb.x - call.qb!.out![0], qb.y - call.qb!.out![1])).toBeLessThan(0.6);
    expect(s.ball[f.from + 2]!.holder).toBeNull(); // the ball is away from there
  });
});

describe('a dive over the goal line', () => {
  it('leaves his feet before the line, lands in the end zone with the ball, then celebrates', () => {
    const call = EXAMPLES.find((e) => e.id === 'run-dive')!;
    const s = choreograph(call);
    const f = s.feats.find((x) => x.kind === 'dive')!;
    expect(f.label).toBe('PUNCHED IN');
    const rb = s.tracks.find((x) => x.actor.id === 'RB')!.poses;
    const td = SET + Math.round(2.2 * 60);
    expect(rb[td - 17]!.state).toBe('diveOver');
    expect(rb[td - 17]!.x).toBeLessThan(1); // off his feet short of the line, at x 1
    expect(rb[td + 10]!.state).toBe('diveOver');
    expect(rb[td + 10]!.x).toBeGreaterThan(1);
    expect(s.ball[td + 10]!.holder).toBe('RB');
    expect(rb.at(-1)!.state).toBe('celebrate');
    expect(f.to).toBe(td);
  });
});

describe('a reach over the goal line', () => {
  it('is hit at the line, lunges over with the ball, then celebrates', () => {
    const call = EXAMPLES.find((e) => e.id === 'run-reach')!;
    const s = choreograph(call);
    const f = s.feats.find((x) => x.kind === 'reach')!;
    expect(f.label).toBe('BROKE THE PLANE');
    const rb = s.tracks.find((x) => x.actor.id === 'RB')!.poses;
    const ss = s.tracks.find((x) => x.actor.id === 'SS')!.poses;
    const td = SET + Math.round(2.9 * 60);
    expect(rb[td - 8]!.state).toBe('diveOver');
    expect(rb[td - 8]!.x).toBeLessThan(6); // short of the goal line, at x 6
    expect(rb[td + 4]!.x).toBeGreaterThan(6);
    expect(s.ball[td + 4]!.holder).toBe('RB');
    expect(rb.at(-1)!.state).toBe('celebrate');
    const hit = ss.findIndex((p) => p.state === 'tackle');
    expect(hit).toBeGreaterThan(td - 30);
    expect(hit).toBeLessThan(td);
    const near = Math.hypot(ss[td - 8]!.x - rb[td - 8]!.x, ss[td - 8]!.y - rb[td - 8]!.y);
    expect(near).toBeLessThan(1.5);
  });
});

describe('the defender on the ball', () => {
  const run = (id: string, kind: string) => {
    const s = choreograph(EXAMPLES.find((e) => e.id === id)!);
    const f = s.feats.find((x) => x.kind === kind)!;
    return { s, f, poses: s.tracks.find((x) => x.actor.id === f.by)!.poses };
  };
  it('lays out to break it up: off his feet as it comes, down till the whistle, then up', () => {
    const { s, f, poses } = run('pass-dive-breakup', 'divingBreakup');
    expect(f.label).toBe('DIVING BREAKUP');
    expect(poses[f.from - 2]!.state).toBe('diveBat'); // f.from is the ball's arrival
    expect(poses[s.whistle]!.state).toBe('down');
    expect(poses.some((p) => p.state === 'getUp')).toBe(true);
  });
  it('goes up over the receiver for a leaping pick, then runs it back', () => {
    const { f, poses } = run('pass-leaping-pick', 'leapingPick');
    expect(f.label).toBe('LEAPING PICK');
    expect(poses[f.from]!.state).toBe('jumpCatch');
    expect(run('pass-interception', 'pick').poses[f.from]!.state).not.toBe('jumpCatch');
  });
});

describe('a toe tap', () => {
  it('catches it at the sideline, feet drawn in, then goes out', () => {
    const s = choreograph(EXAMPLES.find((e) => e.id === 'pass-toe-tap')!);
    const f = s.feats.find((x) => x.kind === 'toeTap')!;
    expect(f.label).toBe('TOE TAP');
    const z = s.tracks.find((x) => x.actor.id === 'Z')!.poses;
    expect(z[f.from]!.state).toBe('toeTap'); // f.from is the ball's arrival
    expect(s.ball[f.from]!.holder).toBe('Z');
    expect(26.7 - z[f.from]!.y).toBeLessThan(1.5);
    expect(z.at(-1)!.y).toBeGreaterThan(26.7); // over the line
  });
});

describe('a one-handed catch', () => {
  it('takes it in one hand out to the side, then runs on with it', () => {
    const s = choreograph(EXAMPLES.find((e) => e.id === 'pass-one-hand')!);
    const f = s.feats.find((x) => x.kind === 'oneHandedCatch')!;
    expect(f.label).toBe('ONE-HANDED');
    const sl = s.tracks.find((x) => x.actor.id === 'SL')!.poses;
    expect(sl[f.from]!.state).toBe('oneHandCatch'); // f.from is the ball's arrival
    expect(s.ball[f.from]!.holder).toBe('SL');
  });
});

describe('a lead block in space', () => {
  it('meets the man at the spot, drives him off the way and down', () => {
    const call = EXAMPLES.find((e) => e.id === 'run-lead')!;
    const s = choreograph(call);
    const f = s.feats.find((x) => x.kind === 'leadBlock')!;
    expect(f.label).toBe('LEAD BLOCK');
    const pose = (who: string, t: number) => s.tracks.find((x) => x.actor.id === who)!.poses[t]!;
    const k = SET + Math.round(3.25 * 60);
    const [z, cb] = [pose('Z', k), pose('CB2', k)];
    expect(Math.hypot(z.x - 12.9, z.y - 6.7)).toBeLessThan(0.3);
    expect(Math.hypot(cb.x - z.x, cb.y - z.y)).toBeLessThan(1.8);
    expect(pose('Z', k + 6).state).toBe('drive');
    expect(pose('CB2', f.from).state).toBe('down');
    expect(f.from).toBeGreaterThan(k);
  });
});

describe('a shoestring tackle', () => {
  it('ends the chase-down with him laid out at the ankles, under one star', () => {
    const s = choreograph(EXAMPLES.find((e) => e.id === 'run-shoestring')!);
    const fs = s.tracks.find((x) => x.actor.id === 'FS')!.poses;
    const k = SET + Math.round(5.6 * 60);
    expect(fs[k - 4]!.state).toBe('diveTackle');
    expect(fs[k + 30]!.state).toBe('down'); // laid out where he caught him
    expect(s.tracks.find((x) => x.actor.id === 'RB')!.poses[k + 2]!.state).toBe('tackled');
    const mine = s.feats.filter((f) => f.by === 'FS');
    expect(mine.map((f) => f.label)).toEqual(['SHOESTRING TACKLE']);
  });
});
