import { describe, expect, it } from 'vite-plus/test';
import { choreograph } from './choreo';
import { EXAMPLES } from './examples';
import type { PlayCall } from './call';
import COMPLETED from './completed.json';

describe('the end of a down', () => {
  it('has a back with time to spare fake going out, come back for it, then wait for his hole', () => {
    const call = (COMPLETED as unknown as { call: PlayCall }[]).find(
      (c) => c.call.id === '2023 handoff touchdown',
    )!.call;
    const h = call.beats.find((b) => b.kind === 'handoff');
    if (h?.kind !== 'handoff' || !h.out || !h.wait) throw new Error('no fake out and wait');
    const s = choreograph(call);
    const back = s.tracks.find((t) => t.actor.id === h.to)!.poses;
    const took = 45 + Math.round(h.t * 60);
    const nearest = Math.min(
      ...back.slice(45, took).map((p) => Math.hypot(p.x - h.out![0], p.y - h.out![1])),
    );
    expect(nearest).toBeLessThan(0.6); // out there before he takes it
    expect(Math.hypot(back[took]!.x - h.at[0], back[took]!.y - h.at[1])).toBeLessThan(0.6);
    // Then, ball in hand, a stretch standing behind the line.
    const still = back.slice(took, took + 200).filter((p, i, a) => {
      const q = a[i + 1];
      return q && Math.hypot(q.x - p.x, q.y - p.y) * 60 < 0.5;
    });
    expect(still.length).toBeGreaterThan(Math.round(h.wait * 60) - 12);
  });

  it('draws the rest to a carrier held up: some wrap him up and go down, the rest come round', () => {
    const call = (COMPLETED as unknown as { call: PlayCall }[]).find(
      (c) => c.call.id === '2023 handoff tackle',
    )!.call;
    const tackle = call.beats.find((b) => b.kind === 'tackle');
    if (tackle?.kind !== 'tackle' || tackle.contact == null) throw new Error('not held up');
    const s = choreograph(call);
    const down = 45 + Math.round(tackle.t * 60);
    const near = (t: number, d: number) =>
      s.tracks.filter((x) => {
        const p = x.poses[t]!;
        return Math.hypot(p.x - tackle.at[0], p.y - tackle.at[1]) < d;
      });
    // As he goes down, more than the record's tacklers are on him, and more round him by the
    // whistle; someone not named goes down in the pile.
    expect(near(down, 1.6).length).toBeGreaterThan(1 + tackle.by.length);
    expect(near(s.whistle - 1, 3.6).length).toBeGreaterThan(5);
    const piled = s.tracks.filter(
      (x) =>
        !tackle.by.includes(x.actor.id) &&
        ['tackled', 'down'].includes(x.poses[s.whistle - 1]!.state),
    );
    expect(piled.length).toBeGreaterThan(0);
    // Held, the carrier covers the ball till he goes down.
    const carrier = s.tracks.find((x) => x.poses[down - 1]!.state === 'heldUp');
    const contact = 45 + Math.round(tackle.contact * 60);
    expect(carrier?.poses.slice(contact + 1, down).every((p) => p.state === 'heldUp')).toBe(true);
  });

  it('takes the tackler down with the man he tackles, and gets him up first', () => {
    let seen = 0;
    for (const call of EXAMPLES) {
      const end = call.beats.find((b) => b.kind === 'tackle' || b.kind === 'sack');
      const by = end?.kind === 'tackle' ? end.by[0] : end?.kind === 'sack' ? end.by : undefined;
      if (!by || call.chain?.length || call.beats.some((b) => b.kind === 'fumble')) continue;
      const s = choreograph(call);
      const carrier = s.ball.findLast((b) => b.holder)?.holder;
      const mine = s.tracks.find((t) => t.actor.id === by)!.poses;
      const his = s.tracks.find((t) => t.actor.id === carrier)!.poses;
      const down = mine.findIndex((p) => p.state === 'down');
      expect(down, call.id).toBeGreaterThan(0);
      const up = (ps: typeof mine) => ps.findIndex((p, i) => i > down && p.state === 'getUp');
      expect(up(mine), call.id).toBeLessThan(up(his));
      seen++;
    }
    expect(seen).toBeGreaterThan(5);
  });

  it('breaks the nearest few on a thrown ball; the rest drift toward it', () => {
    const call = EXAMPLES.find((c) => c.beats.some((b) => b.kind === 'incomplete'))!;
    const s = choreograph(call);
    const pass = call.beats.find((b) => b.kind === 'throw')!;
    const t = Math.round(45 + (pass.t + 0.6) * 60);
    const speeds = s.tracks
      .filter((tr) => call.defense.players.some((p) => p.slot === tr.actor.id))
      .map((tr) => {
        const [a, b] = [tr.poses[t]!, tr.poses[t + 6]!];
        return Math.hypot(b.x - a.x, b.y - a.y) * 10;
      })
      .sort((x, y) => y - x);
    // A few flat out; most no faster than a jog.
    expect(speeds.filter((v) => v > 5).length).toBeLessThanOrEqual(5);
    expect(speeds.filter((v) => v <= 5).length).toBeGreaterThanOrEqual(5);
  });
});

describe('play action', () => {
  const call = EXAMPLES.find((c) => c.id === 'pass-play-action')!;
  const s = choreograph(call);
  const poses = (id: string) => s.tracks.find((t) => t.actor.id === id)!.poses;
  const fake = call.qb!.fake!;
  const at = Math.round(45 + fake.t * 60);

  it('holds the ball out to the back, who takes the fake, before the passer sets', () => {
    expect(poses('QB')[at]!.state).toBe('handoff');
    expect(poses('RB')[at]!.state).toBe('takeHandoff');
    const set = Math.round(45 + call.qb!.t * 60);
    expect(poses('QB')[set]!.x).toBeLessThan(poses('QB')[at]!.x - 1);
  });

  it('draws the linebackers a step downhill at the fake, then they drop to their zones', () => {
    for (const lb of ['WLB', 'MLB']) {
      const ps = poses(lb);
      expect(ps[at]!.x, lb).toBeLessThan(ps[45]!.x);
      const deepest = Math.max(...ps.slice(at, at + 60).map((p) => p.x));
      expect(deepest, lb).toBeGreaterThan(ps[at]!.x + 0.5);
    }
  });
});

describe('a screen', () => {
  const short = EXAMPLES.find((c) => c.id === 'pass-short')!;
  const lead: [number, number] = [3, -7];
  const call = {
    ...short,
    concept: 'screen',
    assignments: {
      ...short.assignments,
      LT: { kind: 'protect' as const, on: 'DE1', release: 0.7, lead },
    },
  };
  const s = choreograph(call);
  const poses = (id: string) => s.tracks.find((t) => t.actor.id === id)!.poses;
  const throwTick = Math.round(45 + 1.2 * 60);

  it('lets the rusher by, who is on the passer as the ball goes', () => {
    const [qb, de] = [poses('QB')[throwTick]!, poses('DE1')[throwTick]!];
    const before = choreograph(short).tracks.find((t) => t.actor.id === 'DE1')!.poses[throwTick]!;
    const near = (p: { x: number; y: number }) => Math.hypot(p.x - qb.x, p.y - qb.y);
    expect(near(de)).toBeLessThan(near(before));
  });

  it('gets the lineman out in front of the catch', () => {
    const lt = poses('LT')[throwTick + 40]!;
    expect(Math.hypot(lt.x - lead[0], lt.y - lead[1])).toBeLessThan(2.5);
  });
});

describe('power and counter', () => {
  const inside = EXAMPLES.find((c) => c.id === 'run-inside')!;
  const pull: [number, number] = [-1.4, 1.2];
  const jab: [number, number] = [-6.5, -1];
  const call = {
    ...inside,
    concept: 'counter',
    assignments: {
      ...inside.assignments,
      LG: { kind: 'block' as const, on: 'MLB', drive: [1, 0.3] as [number, number], pull },
      RB: { kind: 'mesh' as const, jab },
    },
  };
  const s = choreograph(call);
  const poses = (id: string) => s.tracks.find((t) => t.actor.id === id)!.poses;

  it('pulls the backside guard round behind the line before he climbs to his man', () => {
    const lg = poses('LG');
    const behind = lg.slice(45, 45 + 40).some((p) => p.x < -1.2 && p.y > 0);
    expect(behind).toBe(true);
  });

  it('steps the back away from the hole first', () => {
    const rb = poses('RB');
    expect(rb[45 + 15]!.y).toBeLessThan(rb[45]!.y - 0.5);
  });
});
