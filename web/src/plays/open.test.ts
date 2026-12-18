import { describe, expect, it } from 'vite-plus/test';
import type { PlayCall } from './call';
import type { FailureSpan } from './strip';
import { SET, choreograph } from './choreo';
import COMPLETED from './completed.json';
import { EXAMPLES } from './examples';
import { opening } from './open';
import { r1, r4, r14, r15 } from './rules';

const real = (id: string): PlayCall =>
  (COMPLETED as unknown as { call: PlayCall }[]).find((c) => c.call.id === id)!.call;

const BOUT = new Set(['block', 'drive', 'anchor']);

describe('the open field', () => {
  // A screen caught behind the line and run out of bounds ten seconds later.
  const call = real('2023 throw catch outOfBounds foul');
  const s = choreograph(call);
  const open = opening(call, s, SET)!;
  const end = SET + Math.round(open.end.t * 60);
  const players = s.tracks.filter((t) => t.actor.kind === 'player');

  it('draws runs and catches, not loose balls, chains or picks', () => {
    expect(open.carrier).toBe('SL');
    expect(
      opening(real('2023 throw catch tackle'), choreograph(real('2023 throw catch tackle')), SET),
    ).not.toBeNull();
    for (const id of ['2023 fumble run lost', '2019 throw interception touchdown'])
      expect(opening(real(id), choreograph(real(id)), SET)).toBeNull();
  });

  it('never splits the field into two packs, one side ahead of the other', () => {
    // (Not at the very end: a carrier who has outrun them all has both sides strung out behind.)
    for (const t of [open.from + 120, Math.round((open.from + end) / 2)]) {
      const along = players
        .filter((p) => p.actor.id !== open.carrier && call.assignments[p.actor.id]?.kind !== 'qb')
        .map((p) => ({ x: p.poses[t]!.x, team: p.actor.kind === 'player' ? p.actor.team : '' }))
        .sort((a, b) => a.x - b.x);
      const switches = along.filter((p, i) => i > 0 && p.team !== along[i - 1]!.team).length;
      expect(switches).toBeGreaterThanOrEqual(4);
    }
  });

  it('has blockers take a man after the catch, facing him', () => {
    let pairs = 0;
    for (const b of players.filter((p) => p.actor.kind === 'player' && p.actor.team === 'offense'))
      for (const d of players.filter(
        (p) => p.actor.kind === 'player' && p.actor.team === 'defense',
      )) {
        const together = b.poses.slice(open.from + 30, end).filter((pb, i) => {
          const pd = d.poses[open.from + 30 + i]!;
          return (
            BOUT.has(pb.state) && BOUT.has(pd.state) && Math.hypot(pb.x - pd.x, pb.y - pd.y) < 1.6
          );
        }).length;
        if (together >= 30) pairs++;
      }
    expect(pairs).toBeGreaterThanOrEqual(3);
  });

  it('is the same drawing every time', () => {
    expect(choreograph(call)).toEqual(s);
  });
});

describe('the open field on a run', () => {
  // A handoff held up and tackled: the line lets its men go 50 ticks after the handoff, as
  // first drawn.
  const call = real('2023 handoff tackle');
  const s = choreograph(call);
  const open = opening(call, s, SET)!;
  const end = SET + Math.round(open.end.t * 60);
  const team = (id: string) =>
    s.tracks.find((t) => t.actor.id === id)!.actor.kind === 'player'
      ? (s.tracks.find((t) => t.actor.id === id)!.actor as { team: string }).team
      : '';
  const players = s.tracks.filter((t) => t.actor.kind === 'player');
  const mine = players.filter((p) => team(p.actor.id) === team(open.carrier));
  const theirs = players.filter((p) => team(p.actor.id) !== team(open.carrier));

  it('keeps the line on its men past their drawn release, while the play is there', () => {
    const from = open.from + 55;
    let held = 0;
    for (const b of mine)
      for (const d of theirs) {
        const together = b.poses.slice(from, end).filter((pb, i) => {
          const pd = d.poses[from + i]!;
          return (
            BOUT.has(pb.state) && BOUT.has(pd.state) && Math.hypot(pb.x - pd.x, pb.y - pd.y) < 1.6
          );
        }).length;
        if (together >= 20) held++;
      }
    expect(held).toBeGreaterThanOrEqual(2);
  });

  it('leaves nobody in a blocking pose with nobody to block', () => {
    for (const b of mine) {
      let alone = 0;
      for (let t = open.from + 30; t < end; t++) {
        const p = b.poses[t]!;
        const near = theirs.some((d) => Math.hypot(d.poses[t]!.x - p.x, d.poses[t]!.y - p.y) < 2.6);
        alone = BOUT.has(p.state) && !near ? alone + 1 : 0;
        expect(alone, `${b.actor.id} at ${t}`).toBeLessThan(30);
      }
    }
  });
});

describe('out of bounds', () => {
  // A catch run out at the sideline: the nickel back takes him there and shoves him out.
  const call = real('2012 throw catch outOfBounds');
  const s = choreograph(call);
  const out = SET + Math.round(call.beats.find((b) => b.kind === 'outOfBounds')!.t * 60);
  const carrier = s.ball[out - 1]!.holder!;
  const him = s.tracks.find((t) => t.actor.id === carrier)!;
  const nb = s.tracks.find((t) => t.actor.id === 'NB')!;

  it('has a man on him as he goes out, shoving him, and breaks no rule for it', () => {
    expect(r1(s, call)).toEqual([]);
    expect(nb.poses[out - 2]!.state).toBe('tackle');
    const [p, c] = [nb.poses[out - 2]!, him.poses[out - 2]!];
    expect(Math.hypot(p.x - c.x, p.y - c.y)).toBeLessThan(1.8);
    const his = (b: { who: string }) => b.who === 'NB';
    expect([...r4(s, call), ...r14(s, call)].filter(his)).toEqual([]);
  });

  it('keeps him inside, between him and the field', () => {
    const side = Math.sign(him.poses[out]!.y);
    expect(Math.sign(him.poses[out - 2]!.y - nb.poses[out - 2]!.y)).toBe(side);
  });
});

describe('failures in the open field', () => {
  /** A down, the failure of `kind` on it, and its man's track. */
  const failing = (id: string, kind: FailureSpan['kind']) => {
    const call = EXAMPLES.find((c) => c.id === id) ?? real(id);
    const s = choreograph(call);
    const f = s.failures.find((x) => x.kind === kind)!;
    const track = s.tracks.find((t) => t.actor.id === f?.by)!;
    const states = (from: number, to: number): string[] =>
      track.poses.slice(from, to).map((p) => p.state);
    return { call, s, f, track, states };
  };
  // A run tackled 8 yd on: the nose tackle, through early, dives at him in the backfield.
  const miss = failing('2019 handoff tackle', 'missedTackle');
  // Goal to go from the 6: a tackle gets a hand on the back as he comes through, and slides off.
  const arm = failing('run-reach', 'armTackle');
  // A catch run in: the free safety goes for where he is and gets there behind him.
  const angle = failing('2012 throw catch touchdown foul', 'badAngle');
  // The last resort: a lineman through the line, on the back with nothing to stop him, slips.
  const slipped = failing('2019 foul', 'slip');
  const all = [miss, arm, angle, slipped];

  it('are three a down at most, by different men, with no label, and break no rule', () => {
    for (const { call, s, f } of all) {
      expect(f, call.id).toBeDefined();
      expect(s.failures.length).toBeLessThanOrEqual(3);
      expect(new Set(s.failures.map((x) => x.by)).size).toBe(s.failures.length);
      for (const x of s.failures) expect(x.called).toBe(false);
      const his = (b: { who: string }) => b.who === f.by;
      expect([...r4(s, call), ...r14(s, call), ...r15(s, call)].filter(his), call.id).toEqual([]);
    }
  });

  it('a missed tackle dives, lies there and is up again', () => {
    const { f, track, states } = miss;
    const st = states(f.from, f.to);
    expect(st[0]).toBe('diveTackle');
    expect(st.indexOf('diveTackle')).toBeLessThan(st.indexOf('down'));
    expect(st.indexOf('down')).toBeLessThan(st.indexOf('getUp'));
    expect(track.poses[f.to]!.state).not.toMatch(/^(down|getUp|tackled)$/);
  });

  it('a slip goes down where he was going, lies there and is up again', () => {
    const { f, track, states } = slipped;
    const st = states(f.from, f.to);
    expect(st[0]).toBe('slip');
    expect(st.indexOf('slip')).toBeLessThan(st.indexOf('down'));
    expect(st.indexOf('down')).toBeLessThan(st.indexOf('getUp'));
    const [was, at, after] = [f.from - 3, f.from, f.from + 20].map((t) => track.poses[t]!);
    // He skids on the way he was going, a yard or two at most.
    const going = [at!.x - was!.x, at!.y - was!.y];
    const skid = [after!.x - at!.x, after!.y - at!.y];
    expect(going[0]! * skid[0]! + going[1]! * skid[1]!).toBeGreaterThanOrEqual(0);
    expect(Math.hypot(skid[0]!, skid[1]!)).toBeLessThan(2.5);
  });

  it('a juke: the carrier cuts away, and the man he meets dives past him (a feat, JUKE)', () => {
    const call = real('2023 handoff touchdown foul');
    const s = choreograph(call);
    const f = s.feats.find((x) => x.kind === 'juke')!;
    expect(f.label).toBe('JUKE');
    const carrier = s.tracks.find((t) => t.actor.id === f.by)!;
    expect(carrier.poses.slice(f.from, f.to).every((p) => p.state === 'cut')).toBe(true);
    const diver = s.tracks.find((t) => t.poses[f.from]!.state === 'diveTackle');
    expect(diver).toBeDefined();
    const his = (b: { who: string }) => b.who === diver!.actor.id;
    expect([...r4(s, call), ...r14(s, call)].filter(his)).toEqual([]);
  });

  it('a spin: the carrier turns a full circle, and the man grabs at air and stumbles past', () => {
    const call = real('2023 throw catch outOfBounds foul');
    const s = choreograph(call);
    const f = s.feats.find((x) => x.kind === 'spin')!;
    expect(f.label).toBe('SPIN MOVE');
    const carrier = s.tracks.find((t) => t.actor.id === f.by)!;
    const facings = new Set(carrier.poses.slice(f.from, f.to).map((p) => p.facing));
    expect(facings.size).toBe(8);
    const reached = s.tracks.find((t) => t.poses[f.from]!.state === 'tackle')!;
    const st = reached.poses.slice(f.from, f.to).map((p) => p.state);
    expect(st[0]).toBe('tackle');
    expect(st.at(-1)).toBe('offBalance');
    const his = (b: { who: string }) => b.who === reached.actor.id;
    expect([...r4(s, call), ...r14(s, call)].filter(his)).toEqual([]);
  });

  it('last of all, a man near him with nothing else to do stumbles on, and keeps his feet', () => {
    const call = real('2023 screen to the back, across behind the passer');
    const s = choreograph(call);
    const cb = s.tracks.find((t) => t.actor.id === 'CB1')!;
    const from = cb.poses.findIndex((p, t) => t > SET && p.state === 'offBalance');
    const st = cb.poses.slice(from, from + 24).map((p) => p.state);
    expect(st.every((x) => x === 'offBalance')).toBe(true);
    expect(cb.poses.slice(from, from + 40).some((p) => p.state === 'down')).toBe(false);
    // On the way he was going, slowing.
    const [was, at, later] = [from - 3, from, from + 20].map((t) => cb.poses[t]!);
    const going = [at!.x - was!.x, at!.y - was!.y];
    const on = [later!.x - at!.x, later!.y - at!.y];
    expect(going[0]! * on[0]! + going[1]! * on[1]!).toBeGreaterThan(0);
    expect(Math.hypot(on[0]!, on[1]!)).toBeLessThan((Math.hypot(going[0]!, going[1]!) * 20) / 3);
    expect([...r4(s, call), ...r14(s, call)].filter((b) => b.who === 'CB1')).toEqual([]);
  });

  it('a missed tackle and an arm tackle fall where nobody else is', () => {
    for (const { s, f, track } of [miss, arm]) {
      const down = track.poses.findIndex((p, t) => t > f.from && p.state === 'down');
      const p = track.poses[down]!;
      for (const o of s.tracks)
        if (o !== track && o.actor.kind === 'player')
          expect(
            Math.hypot(o.poses[down]!.x - p.x, o.poses[down]!.y - p.y),
            o.actor.id,
          ).toBeGreaterThan(0.9);
    }
  });

  it('an arm tackle holds on as the carrier twists out of it, then goes down', () => {
    const { s, f, track, states } = arm;
    const carrier = s.ball[f.from]!.holder!;
    const him = s.tracks.find((t) => t.actor.id === carrier)!;
    expect(states(f.from, f.from + 10).every((x) => x === 'tackle')).toBe(true);
    for (let t = f.from; t < f.from + 10; t++) {
      const [p, c] = [track.poses[t]!, him.poses[t]!];
      expect(Math.hypot(p.x - c.x, p.y - c.y)).toBeLessThan(1.2);
    }
    expect(him.poses.slice(f.from, f.from + 20).some((p) => p.state === 'shed')).toBe(true);
    const st = states(f.from, f.to);
    expect(st.indexOf('tackle')).toBeLessThan(st.indexOf('down'));
    expect(st.at(-1)).toBe('getUp');
  });

  it('a bad angle passes behind him, plants and turns, and stays on his feet', () => {
    const { s, f, states } = angle;
    const st = states(f.from, f.to);
    expect(st).toContain('cut');
    expect(st.some((x) => x === 'down' || x === 'tackled' || x === 'diveTackle')).toBe(false);
    const carrier = s.ball[f.from]!.holder!;
    const him = s.tracks.find((t) => t.actor.id === carrier)!;
    for (let t = f.from - 20; t < f.to; t++) {
      const [p, c] = [angle.track.poses[t]!, him.poses[t]!];
      expect(Math.hypot(p.x - c.x, p.y - c.y), `${t}`).toBeGreaterThan(1);
    }
  });
});
