import { describe, expect, it } from 'vite-plus/test';
import { OFFICIAL_BUILD, OFFICIAL_STATES, type OfficialStateName } from '../players/officials';
import { BUILDS, STATES, type StateName } from '../players/poses';
import { beatOf, problems, provenance } from './call';
import { SET, choreograph } from './choreo';
import { EXAMPLES } from './examples';
import { KICK_SPOT, PUNT_SPOT } from './formations';
import type { ActionStrip, Track } from './strip';
import { crowding, idleStretches, sample } from './strip';

const strips = new Map<string, ActionStrip>(EXAMPLES.map((c) => [c.id, choreograph(c)]));
const stripOf = (id: string): ActionStrip => strips.get(id)!;
const trackOf = (strip: ActionStrip, id: string): Track =>
  strip.tracks.find((t) => t.actor.id === id)!;
const tickOf = (seconds: number): number => SET + Math.round(seconds * 60);

describe('the hand-written calls', () => {
  it.each(EXAMPLES.map((c) => [c.id, c] as const))('%s is a call that can be drawn', (_, c) => {
    expect(problems(c)).toEqual([]);
  });

  it('may not line anyone up past an end line or a sideline', () => {
    const c = EXAMPLES.find((e) => e.id === 'run-dive')!;
    const fs = c.defense.players.find((p) => p.slot === 'FS')!;
    for (const at of [
      [110 - c.situation.yardline, 0],
      [fs.at[0], 30],
    ] as const) {
      const players = c.defense.players.map((p) => (p === fs ? { ...p, at } : p));
      expect(problems({ ...c, defense: { ...c.defense, players } })).toContain(
        'FS lines up out of bounds',
      );
    }
  });

  it('cover every outcome of a snap', () => {
    const kinds = new Set(EXAMPLES.flatMap((c) => c.beats.map((b) => b.kind)));
    for (const k of [
      'handoff',
      'catch',
      'incomplete',
      'interception',
      'sack',
      'scramble',
      'kneel',
      'spike',
      'foul',
      'tackle',
      'outOfBounds',
    ])
      expect(kinds, k).toContain(k);
  });
});

describe('strips', () => {
  it('are the same every time', () => {
    for (const c of EXAMPLES)
      expect(JSON.stringify(choreograph(c))).toBe(JSON.stringify(stripOf(c.id)));
  });

  it('hold every actor on every tick: 22 players and 7 officials', () => {
    for (const s of strips.values()) {
      expect(s.tracks).toHaveLength(29);
      for (const t of s.tracks) expect(t.poses).toHaveLength(s.ticks);
      expect(s.ball).toHaveLength(s.ticks);
    }
  });

  it('only use states and frames that are drawn', () => {
    // Counted once per state and build, checked per pose, reported together (an expect
    // per pose is most of the time this takes).
    const counts = new Map<string, number>();
    const bad = new Set<string>();
    for (const [id, s] of strips)
      for (const t of s.tracks) {
        const build = t.actor.kind === 'official' ? 'official' : t.actor.build;
        for (const p of t.poses) {
          const key = `${build} ${p.state}`;
          let n = counts.get(key);
          if (n === undefined) {
            const frames =
              t.actor.kind === 'official'
                ? OFFICIAL_STATES[p.state as OfficialStateName]?.frames(OFFICIAL_BUILD)
                : STATES[p.state as StateName]?.frames(BUILDS[t.actor.build]);
            n = frames?.length ?? 0;
            counts.set(key, n);
          }
          if (p.frame >= n) bad.add(`${id} ${t.actor.id} ${p.state} ${p.frame}/${n}`);
        }
      }
    expect([...bad]).toEqual([]);
  });

  it('never move anyone faster than a person runs', () => {
    for (const [id, s] of strips)
      for (const t of s.tracks)
        for (let i = 1; i < t.poses.length; i++) {
          const [a, b] = [t.poses[i - 1]!, t.poses[i]!];
          const speed = Math.hypot(b.x - a.x, b.y - a.y) * 60;
          expect(speed, `${id}: ${t.actor.id} at tick ${i}`).toBeLessThan(10.5);
        }
  });

  it('give everyone something to do until the whistle', () => {
    for (const c of EXAMPLES)
      for (const [id, ticks] of idleStretches(stripOf(c.id)))
        if (c.assignments[id]?.kind !== 'stay')
          expect(ticks, `${c.id}: ${id} stands idle`).toBeLessThanOrEqual(120);
  });

  it('keep teammates apart, but for a brush', () => {
    for (const c of EXAMPLES)
      for (const [pair, ticks] of crowding(stripOf(c.id), 0.7))
        expect(ticks, `${c.id}: ${pair} share a space`).toBeLessThanOrEqual(15);
  });

  it('draw the ball in the hands of whoever holds it while the ball is live', () => {
    // On the ground (diving on a loose ball too) the ball is under him.
    const exempt = new Set([
      'tackled',
      'down',
      'diveTackle',
      'getUp',
      'cut',
      'idle',
      'snap',
      'kneel',
    ]);
    for (const [id, s] of strips) {
      const until = s.whistle - 12;
      for (let tick = s.snap ?? s.ticks; tick < until; tick++) {
        const holder = s.ball[tick]!.holder;
        if (!holder) continue;
        const t = trackOf(s, holder);
        if (t.actor.kind !== 'player') continue;
        const p = t.poses[tick]!;
        if (exempt.has(p.state)) continue;
        const figure = STATES[p.state as StateName].frames(BUILDS[t.actor.build])[p.frame]!.figure;
        expect(figure.ball, `${id}: ${holder} ${p.state} ${p.frame} at ${tick}`).toBeDefined();
      }
    }
  });
});

describe('the beats are where and when the record says', () => {
  it('the carrier is at the tackle spot on the tackle tick', () => {
    for (const c of EXAMPLES) {
      const tackle = beatOf(c, 'tackle');
      if (!tackle) continue;
      const s = stripOf(c.id);
      const at = sample(s, tickOf(tackle.t)).ball;
      expect(at.holder).not.toBeNull();
      expect(at.x, c.id).toBeCloseTo(tackle.at[0], 1);
      expect(at.y, c.id).toBeCloseTo(tackle.at[1], 1);
    }
  });

  it('a bobbled snap is off his hands, on the ground, and his again by the time he gathers it', () => {
    const bobbled = EXAMPLES.filter((c) => beatOf(c, 'bobble'));
    expect(bobbled.length).toBeGreaterThanOrEqual(1);
    for (const c of bobbled) {
      const b = beatOf(c, 'bobble')!;
      const s = stripOf(c.id);
      const throw_ = beatOf(c, 'throw')!;
      expect(sample(s, tickOf(b.t) + 3).ball.holder, c.id).toBeNull();
      const down = sample(s, tickOf(b.gathered) - 1).ball;
      expect(down.holder, c.id).toBeNull();
      expect(Math.hypot(down.x - b.at[0], down.y - b.at[1]), c.id).toBeLessThan(0.1);
      expect(sample(s, tickOf(b.gathered) + 1).ball.holder, c.id).toBe(b.by);
      expect(sample(s, tickOf(throw_.t) - 2).ball.holder, c.id).toBe(b.by);
    }
  });

  it('a fumble comes out on the hit (a muff, a block, an onside kick), and is fallen on, or out, by the whistle', () => {
    const fumbles = EXAMPLES.filter((c) => beatOf(c, 'fumble'));
    expect(fumbles.length).toBeGreaterThanOrEqual(4);
    for (const c of fumbles) {
      const f = beatOf(c, 'fumble')!;
      const s = stripOf(c.id);
      // An onside kick is loose off the tee.
      const hit = (c.beats.find(
        (b) =>
          b.kind === 'tackle' ||
          b.kind === 'sack' ||
          b.kind === 'outOfBounds' ||
          b.kind === 'muff' ||
          b.kind === 'blocked',
      ) ?? beatOf(c, 'kickoff'))!;
      expect(sample(s, tickOf(hit.t) + 2).ball.holder, c.id).toBeNull();
      const back = c.beats
        .slice(c.beats.indexOf(f))
        .find((b) => b.kind === 'tackle' || b.kind === 'outOfBounds' || b.kind === 'touchdown');
      if (back && 'at' in back) {
        // Run back: scooped up, and his to where the record ends it.
        expect(s.whistle, c.id).toBe(tickOf(back.t) + (back.kind === 'tackle' ? 12 : 6));
        const at = sample(s, tickOf(back.t)).ball;
        expect(at.holder, c.id).toBe(f.by);
        expect(Math.hypot(at.x - back.at[0], at.y - back.at[1]), c.id).toBeLessThan(0.5);
        if (back.kind === 'tackle') {
          const p = trackOf(s, back.by[0]!).poses[tickOf(back.t)]!;
          expect(Math.hypot(p.x - at.x, p.y - at.y), c.id).toBeLessThan(1.2);
          expect(p.state, c.id).toBe('tackle');
        }
        continue;
      }
      expect(s.whistle, c.id).toBe(tickOf(f.t) + 12);
      const at = sample(s, s.whistle).ball;
      expect(at.holder, c.id).toBe(f.by ?? null);
      expect(at.x, c.id).toBeCloseTo(f.lands[0], 0);
      expect(at.y, c.id).toBeCloseTo(f.lands[1], 0);
      if (f.by) expect(['diveTackle', 'down']).toContain(trackOf(s, f.by).poses[s.whistle]!.state);
    }
  });

  it('a tackler is beside the carrier when he hits', () => {
    for (const c of EXAMPLES) {
      const tackle = beatOf(c, 'tackle');
      if (!tackle) continue;
      const s = stripOf(c.id);
      const tick = tickOf(tackle.t);
      const p = trackOf(s, tackle.by[0]!).poses[tick]!;
      expect(Math.hypot(p.x - tackle.at[0], p.y - tackle.at[1]), c.id).toBeLessThan(1.2);
      expect(['tackle', 'diveTackle']).toContain(p.state); // or at his ankles
    }
  });

  it('the ball changes hands at the handoff and the catch', () => {
    for (const c of EXAMPLES) {
      const s = stripOf(c.id);
      const handoff = beatOf(c, 'handoff');
      if (handoff) {
        expect(s.ball[tickOf(handoff.t) - 1]!.holder).toBe('QB');
        expect(s.ball[tickOf(handoff.t)]!.holder).toBe(handoff.to);
      }
      const pass = beatOf(c, 'throw');
      const caught = beatOf(c, 'catch') ?? beatOf(c, 'interception');
      if (pass) {
        expect(s.ball[tickOf(pass.t)]!.flight?.kind).toBe(pass.flight);
        const arrive = s.events.find((e) => e.kind === 'catch' || e.kind === 'interception');
        if (caught) {
          const who = caught.kind === 'catch' ? caught.by : caught.by;
          expect(s.ball[arrive!.tick]!.holder).toBe(who);
          const p = trackOf(s, who).poses[arrive!.tick]!;
          expect(Math.hypot(p.x - pass.at[0], p.y - pass.at[1]), c.id).toBeLessThan(0.05);
        }
      }
    }
  });

  it('a juggled catch is drawn as he catches it, slowed, and called out', () => {
    const c = EXAMPLES.find((x) => x.id === 'pass-short')!;
    const plain = stripOf(c.id);
    const arrive = plain.events.find((e) => e.kind === 'catch')!.tick;
    const t = (arrive - SET) / 60;
    const s = choreograph({ ...c, failures: [{ kind: 'juggle', by: 'SL', t, end: t + 0.5 }] });
    const [from, to] = [tickOf(t), tickOf(t + 0.5)];
    const me = trackOf(s, 'SL').poses;
    expect(me.slice(from, to).every((p) => p.state === 'juggle')).toBe(true);
    expect(s.ball[from]!.holder).toBe('SL');
    expect(s.failures).toContainEqual(
      expect.objectContaining({ kind: 'juggle', label: 'JUGGLE', by: 'SL', called: true }),
    );
    // Slowed while he has it off his hands: about 3 yards a second, under his pace without it.
    const gone = (poses: typeof me) =>
      Math.hypot(poses[to]!.x - poses[from]!.x, poses[to]!.y - poses[from]!.y);
    expect(gone(me)).toBeCloseTo(1.5, 0);
    expect(gone(me)).toBeLessThan(gone(trackOf(plain, 'SL').poses));
  });

  it('a sack puts the QB down where it happened', () => {
    const c = EXAMPLES.find((x) => x.id === 'sack')!;
    const sack = beatOf(c, 'sack')!;
    const p = trackOf(stripOf(c.id), 'QB').poses[tickOf(sack.t)]!;
    expect([p.x, p.y]).toEqual([sack.at[0], sack.at[1]]);
    expect(p.state).toBe('tackled');
  });

  it('a hit reaches the passer once the ball has gone, and puts him down', () => {
    const s = stripOf('pass-hit');
    const press = beatOf(
      EXAMPLES.find((x) => x.id === 'pass-hit')!,
      'pressure',
    )!;
    const k = s.events.find((e) => e.kind === 'pressure')!.tick;
    expect(k).toBeGreaterThanOrEqual(tickOf(press.t));
    const qb = trackOf(s, 'QB').poses[k]!;
    const by = trackOf(s, press.by).poses[k]!;
    expect(qb.state).toBe('tackled');
    expect(s.ball[k]!.holder).not.toBe('QB');
    expect(Math.hypot(qb.x - by.x, qb.y - by.y)).toBeLessThan(1.5);
  });

  it('pressure: the rusher is at the passer as the ball goes, and leaves him standing', () => {
    const s = stripOf('pass-pressure');
    const press = beatOf(
      EXAMPLES.find((x) => x.id === 'pass-pressure')!,
      'pressure',
    )!;
    const k = tickOf(press.t);
    const qb = trackOf(s, 'QB').poses[k]!;
    const by = trackOf(s, press.by).poses[k]!;
    expect(Math.hypot(qb.x - by.x, qb.y - by.y)).toBeLessThan(2.5);
    expect(trackOf(s, 'QB').poses.some((p) => p.state === 'tackled')).toBe(false);
  });

  it('holding: beaten, the blocker grabs his man at the foul and keeps him to the whistle', () => {
    const s = stripOf('holding');
    const foul = beatOf(
      EXAMPLES.find((x) => x.id === 'holding')!,
      'foul',
    )!;
    const [rt, de] = [trackOf(s, 'RT'), trackOf(s, 'DE2')];
    for (let t = tickOf(foul.t); t < s.whistle; t++) {
      const [o, d] = [rt.poses[t]!, de.poses[t]!];
      expect(o.state, `tick ${t}`).toBe('grab');
      expect(Math.hypot(o.x - d.x, o.y - d.y), `tick ${t}`).toBeLessThan(1.8);
    }
    expect(s.flags).toHaveLength(1);
  });

  it('a quicker man covers more ground chasing', () => {
    const c = EXAMPLES.find((x) => x.id === 'pass-deep')!;
    const ground = (speed: number) => {
      const players = c.defense.players.map((p) => (p.slot === 'SS' ? { ...p, speed } : p));
      const s = choreograph({ ...c, defense: { ...c.defense, players } });
      const ss = trackOf(s, 'SS').poses;
      let sum = 0;
      for (let t = SET + 1; t < s.whistle; t++)
        sum += Math.hypot(ss[t]!.x - ss[t - 1]!.x, ss[t]!.y - ss[t - 1]!.y);
      return sum;
    };
    expect(ground(9)).toBeGreaterThan(ground(7) + 5);
  });

  it('a false start stops play before the snap, with a flag', () => {
    const s = stripOf('false-start');
    expect(s.snap).toBeNull();
    expect(s.flags).toHaveLength(1);
    expect(s.events.map((e) => e.kind)).toContain('foul');
    expect(s.ball.every((b) => b.holder === 'C')).toBe(true);
  });

  it('players stay in bounds unless the play goes out', () => {
    for (const c of EXAMPLES) {
      if (beatOf(c, 'outOfBounds')) continue;
      const s = stripOf(c.id);
      for (const t of s.tracks)
        if (t.actor.kind === 'player')
          for (const p of t.poses)
            expect(Math.abs(p.y + c.situation.hash), `${c.id} ${t.actor.id}`).toBeLessThan(26.7);
    }
  });
});

describe('provenance', () => {
  const facts = ['situation.down', 'beats.tackle.at.0', 'offense'];
  it('a fact covers its path and everything under it; one beneath covers part', () => {
    expect(provenance(facts, 'situation.down')).toBe('fact');
    expect(provenance(facts, 'offense.personnel')).toBe('fact');
    expect(provenance(facts, 'beats.tackle.at')).toBe('part');
    expect(provenance(facts, 'situation')).toBe('part');
    expect(provenance(facts, 'situation.hash')).toBe('fill');
    expect(provenance(facts, 'situation.down2')).toBe('fill');
  });
});

describe('an interception', () => {
  it('leaves every blocker on his man until the ball is picked', () => {
    for (const id of ['pass-interception', 'pass-leaping-pick']) {
      const call = EXAMPLES.find((e) => e.id === id)!;
      const s = choreograph(call);
      const picked = s.feats.find((f) => f.kind === 'pick' || f.kind === 'leapingPick')!.from;
      for (const [slot, job] of Object.entries(call.assignments)) {
        if (job.kind !== 'protect' || !job.on) continue;
        const o = s.tracks.find((t) => t.actor.id === slot)!.poses;
        const d = s.tracks.find((t) => t.actor.id === job.on)!.poses;
        for (let t = SET + 40; t < picked; t += 10)
          expect(
            Math.hypot(o[t]!.x - d[t]!.x, o[t]!.y - d[t]!.y),
            `${id} ${slot} at ${t}`,
          ).toBeLessThan(2.5);
      }
    }
  });
});

describe('a kick at the posts', () => {
  const kicks = EXAMPLES.filter((c) => beatOf(c, 'attempt'));

  it('goes from the snap to the holder, off the hold at the kick, and reaches the posts', () => {
    expect(kicks.length).toBeGreaterThan(0);
    for (const c of kicks) {
      const s = stripOf(c.id);
      const attempt = beatOf(c, 'attempt')!;
      const kick = tickOf(attempt.t);
      expect(s.ball[kick - 1]!.holder, c.id).toBe('H');
      expect(trackOf(s, 'K').poses[kick]!.state, c.id).toBe('kick');
      const off = s.ball[kick]!;
      expect([off.holder, off.x, off.y], c.id).toEqual([null, KICK_SPOT[0], KICK_SPOT[1]]);
      const there = s.ball.findIndex(
        (b, t) => t > kick && Math.hypot(b.x - attempt.at[0], b.y - attempt.at[1]) < 0.05,
      );
      expect(there, c.id).toBeGreaterThan(kick);
      // Over the bar, or down short of the end line.
      if (attempt.result === 'short') expect(s.ball[there]!.height, c.id).toBeLessThanOrEqual(0.5);
      else expect(s.ball[there]!.height, c.id).toBeGreaterThan(3.3);
      expect(s.whistle, c.id).toBeGreaterThan(there);
    }
  });

  it('is signalled good or no good by the officials under the posts', () => {
    for (const c of kicks) {
      const s = stripOf(c.id);
      const good = beatOf(c, 'attempt')!.result === 'good';
      for (const id of ['BJ', 'FJ']) {
        const poses = trackOf(s, id).poses;
        expect(poses[0]!.x, `${c.id}: ${id}`).toBeGreaterThan(100 - c.situation.yardline + 10);
        expect(
          poses.some((p) => p.state === (good ? 'touchdown' : 'incomplete')),
          `${c.id}: ${id}`,
        ).toBe(true);
      }
    }
  });
});

describe('a punt nobody returns', () => {
  const punts = EXAMPLES.filter((c) => beatOf(c, 'punt'));

  it('goes from the long snap to the punter, off his foot, and down where the call says', () => {
    expect(punts.length).toBeGreaterThan(0);
    for (const c of punts) {
      const s = stripOf(c.id);
      const punt = beatOf(c, 'punt')!;
      const kick = tickOf(punt.t);
      expect(s.ball[kick - 1]!.holder, c.id).toBe('P');
      expect(trackOf(s, 'P').poses[kick]!.state, c.id).toBe('punt');
      expect([s.ball[kick]!.x, s.ball[kick]!.y], c.id).toEqual([PUNT_SPOT[0], PUNT_SPOT[1]]);
      const down = s.ball.findIndex(
        (b, t) => t > kick && Math.hypot(b.x - punt.at[0], b.y - punt.at[1]) < 0.05,
      );
      expect(down, c.id).toBeGreaterThan(kick);
      const fair = beatOf(c, 'fairCatch');
      const dead = beatOf(c, 'dead');
      if (fair) {
        expect(s.ball[down]!.holder, c.id).toBe(fair.by);
        const wave = trackOf(s, fair.by).poses.findIndex((p) => p.state === 'fairCatch');
        expect(wave, c.id).toBeGreaterThan(kick);
        expect(wave, c.id).toBeLessThan(down);
      }
      if (dead) {
        const at = s.ball[tickOf(dead.t)]!;
        expect([at.holder, at.x, at.y], c.id).toEqual([null, dead.at[0], dead.at[1]]);
        if (dead.by) {
          const p = trackOf(s, dead.by).poses[tickOf(dead.t)]!;
          expect(p.state, c.id).toBe('downBall');
          expect(Math.hypot(p.x - dead.at[0], p.y - dead.at[1]), c.id).toBeLessThan(1.2);
        }
      }
    }
  });

  it('has a fielded punt or kickoff caught, run back and ended where the call says', () => {
    const returns = EXAMPLES.filter((c) => beatOf(c, 'fielded'));
    expect(returns.length).toBeGreaterThan(3);
    for (const c of returns) {
      const s = stripOf(c.id);
      const punt = (beatOf(c, 'punt') ?? beatOf(c, 'kickoff'))!;
      const returner = c.defense.players.find((p) => c.assignments[p.slot]?.kind === 'return');
      // The return's end: a fumble may follow it.
      const end = c.beats.find(
        (b) => b.kind === 'tackle' || b.kind === 'outOfBounds' || b.kind === 'touchdown',
      );
      if (!returner || !end) throw new Error(c.id);
      const t = tickOf(end.t);
      const down = s.ball.findIndex((b) => b.holder === returner.slot);
      expect([s.ball[down]!.x, s.ball[down]!.y], c.id).toEqual([punt.at[0], punt.at[1]]);
      const pr = trackOf(s, returner.slot).poses;
      expect(
        pr.slice(down - 20, down + 1).some((p) => p.state === 'catch'),
        c.id,
      ).toBe(true);
      expect(Math.hypot(pr[t]!.x - end.at[0], pr[t]!.y - end.at[1]), c.id).toBeLessThan(0.5);
      expect(s.ball[t]!.holder, c.id).toBe(returner.slot);
      if (end.kind === 'tackle')
        for (const by of end.by) {
          const p = trackOf(s, by).poses[t]!;
          expect(Math.hypot(p.x - end.at[0], p.y - end.at[1]), `${c.id}: ${by}`).toBeLessThan(2);
        }
      if (end.kind === 'touchdown') expect(pr.at(-1)!.x, c.id).toBeLessThan(end.at[0]);
      expect(
        s.events.map((e) => e.kind),
        c.id,
      ).toEqual(expect.arrayContaining(['fielded', end.kind]));
    }
  });

  it('never has the returner touch a ball he lets go', () => {
    for (const c of punts.filter((c) => beatOf(c, 'dead'))) {
      const s = stripOf(c.id);
      expect(
        s.ball.some((b) => b.holder === 'PR'),
        c.id,
      ).toBe(false);
    }
  });
});

describe('a kickoff', () => {
  const kicks = EXAMPLES.filter((c) => beatOf(c, 'kickoff'));

  it('sits on its tee till the kicker gets to it, then goes down the field where the call says', () => {
    expect(kicks.length).toBeGreaterThan(3);
    for (const c of kicks) {
      const s = stripOf(c.id);
      const kick = beatOf(c, 'kickoff')!;
      const k = tickOf(kick.t);
      expect(
        s.ball.slice(0, k).every((b) => b.holder === null && b.x === 0 && b.y === 0),
        c.id,
      ).toBe(true);
      const kicker = trackOf(s, 'K').poses;
      expect(kicker[k]!.state, c.id).toBe('kick');
      expect(Math.hypot(kicker[k]!.x, kicker[k]!.y), c.id).toBeLessThan(1.2);
      // The line is behind the ball as it goes.
      for (const a of c.offense.players)
        expect(trackOf(s, a.slot).poses[k]!.x, `${c.id}: ${a.slot}`).toBeLessThan(0);
      const down = s.ball.findIndex(
        (b, t) => t > k && Math.hypot(b.x - kick.at[0], b.y - kick.at[1]) < 0.05,
      );
      expect(down, c.id).toBeGreaterThan(k + 60);
    }
  });

  it('ends in a fair catch, a knee in the end zone or a ball let go, as the call says', () => {
    for (const c of kicks) {
      const s = stripOf(c.id);
      const dead = beatOf(c, 'dead');
      const kr = trackOf(s, 'KR').poses;
      if (beatOf(c, 'fairCatch')) {
        expect(
          kr.some((p) => p.state === 'fairCatch'),
          c.id,
        ).toBe(true);
        expect(s.ball.at(-1)!.holder, c.id).toBe('KR');
      }
      if (dead?.by) {
        const at = tickOf(dead.t);
        expect([s.ball[at]!.holder, kr[at]!.state], c.id).toEqual(['KR', 'kneel']);
        expect(kr[at]!.x, c.id).toBeGreaterThan(100 - c.situation.yardline);
      } else if (dead) {
        const at = s.ball[tickOf(dead.t)]!;
        expect([at.holder, at.x, at.y], c.id).toEqual([null, dead.at[0], dead.at[1]]);
        expect(
          s.ball.some((b) => b.holder === 'KR'),
          c.id,
        ).toBe(false);
      }
    }
  });
});
