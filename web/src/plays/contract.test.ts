import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vite-plus/test';
import { BUILDS, STATES, type StateName } from '../players/poses';
import { type Beat, type PlayCall, beatOf, problems } from './call';
import { SET, choreograph } from './choreo';
import { RULES, RULE_IDS, type RuleId, broken } from './rules';
import { crowding, idleStretches, sample } from './strip';

// Calls the server completed from real plays (server/src/fb/nfl/contract.py), one of each
// shape it has met. Generated: `vp run gen:plays` from the root; the server's test fails
// when this copy is stale. Here each must draw within the choreographer's rules.
type Completed = {
  readonly call: PlayCall;
  /** Seconds from the snap to the whistle, as the server works it out for the clock. */
  readonly length: number;
  readonly notes: readonly string[];
};
const COMPLETED = JSON.parse(
  readFileSync(new URL('./completed.json', import.meta.url), 'utf8'),
) as Completed[];

const tickOf = (seconds: number): number => SET + Math.round(seconds * 60);
/** The longest anyone may stand idle while the ball is live, ticks. */
const IDLE_MAX = 120;
/** The longest a chaser not in the record's tackle may stay within 2.5 yd of a running carrier, ticks. */
const GLUED_MAX = 120;
/** The longest two teammates may brush within 0.7 yd while the ball is live, ticks. */
const CROWD_MAX = 15;
const cases = COMPLETED.map((c) => [c.call.id, c] as const);

/**
 * The rules (rules.ts) every call must keep. The rest are counted and printed, not failed on
 * (`vp test run src/plays/contract.test.ts --reporter=verbose` shows the counts).
 */
const ENFORCED: readonly RuleId[] = ['R16'];
/** Rules kept on some calls only: R7 on every call with no chain (a chain's legs keep the record's times, not a runner's). */
const ENFORCED_ON: Partial<Record<RuleId, (call: PlayCall) => boolean>> = {
  R7: (call) => !call.chain?.length,
};
const enforced = (r: RuleId, call: PlayCall): boolean =>
  ENFORCED.includes(r) || (ENFORCED_ON[r]?.(call) ?? false);
/** Calls breaking each rule not yet enforced. */
const counted = new Map<RuleId, number>();
/**
 * Rules not yet kept everywhere, each on no more calls than this: lower one as it falls,
 * never raise it (a rule at 0 here may move to ENFORCED). All but R9, which breaks on every
 * call (its corners: not yet a measure of anything).
 */
const CEILING: Partial<Record<RuleId, number>> = {
  R1: 27,
  R2: 8,
  R3: 58,
  R4: 47,
  R5: 152,
  R6: 8,
  R7: 4,
  R8: 6,
  R10: 21,
  R11: 42,
  R12: 2,
  R13: 37,
  R14: 1,
  R15: 0,
  R17: 7,
};

afterAll(() => {
  const lines = RULE_IDS.filter((r) => counted.has(r)).map(
    (r) => `  ${r.padEnd(3)} ${String(counted.get(r)).padStart(3)}  ${RULES[r]}`,
  );
  if (lines.length > 0)
    console.log(
      `rules not yet enforced, calls breaking each of ${COMPLETED.length}:\n${lines.join('\n')}`,
    );
});

describe('calls the server completed', () => {
  it('cover every kind of beat', () => {
    const kinds = new Set(COMPLETED.flatMap((c) => c.call.beats.map((b) => b.kind)));
    for (const k of [
      'handoff',
      'throw',
      'catch',
      'incomplete',
      'interception',
      'sack',
      'pressure',
      'scramble',
      'kneel',
      'spike',
      'foul',
      'tackle',
      'outOfBounds',
      'touchdown',
      'fumble',
      'bobble',
    ])
      expect(kinds, k).toContain(k);
  });

  it.each(cases)('%s draws within the rules', (_, { call, length }) => {
    expect(problems(call)).toEqual([]);
    expect(call.facts.length).toBeGreaterThan(0);
    const s = choreograph(call);
    const track = (id: string) => s.tracks.find((t) => t.actor.id === id)!;

    expect(s.tracks).toHaveLength(29);
    // The server's clock runs for as long as the play is drawn.
    if (s.snap !== null) expect((s.whistle - s.snap) / 60).toBeCloseTo(length, 5);
    // Gathered, then asserted once: an expect per pose is most of the run time.
    const wrong: string[] = [];
    for (const t of s.tracks) {
      if (t.poses.length !== s.ticks) wrong.push(`${t.actor.id} has ${t.poses.length} poses`);
      for (let i = 1; i < t.poses.length; i++) {
        const [a, b] = [t.poses[i - 1]!, t.poses[i]!];
        const speed = Math.hypot(b.x - a.x, b.y - a.y) * 60;
        if (speed >= 10.5) wrong.push(`${t.actor.id} at ${speed.toFixed(1)} yd/s on tick ${i}`);
      }
      if (t.actor.kind === 'player')
        for (const p of t.poses) {
          const frames = STATES[p.state as StateName]?.frames(BUILDS[t.actor.build]);
          if (!frames || p.frame >= frames.length)
            wrong.push(`${t.actor.id} ${p.state} frame ${p.frame} is not drawn`);
        }
    }
    expect(wrong.slice(0, 5)).toEqual([]);

    // Everyone has something to do until the whistle (victory formation may stand), or until
    // he is down, when the pile lies till it.
    const tackle = beatOf(call, 'tackle');
    const piled = tackle?.whistle != null ? tickOf(tackle.t) : s.whistle;
    const idle = [...idleStretches(s, piled)].filter(
      ([id, ticks]) => ticks > IDLE_MAX && call.assignments[id]?.kind !== 'stay',
    );
    expect(idle.map(([id, ticks]) => `${id} idle ${(ticks / 60).toFixed(1)}s`)).toEqual([]);

    // Nobody stays on a running carrier and leaves him be: whoever catches him goes in (a miss,
    // or joining the tackle) or is a tackler (or the sacker).
    const holder = s.ball.map((b) => b.holder).findLast((h) => h !== null);
    // From when he last took it (a center may snap it, then fall on a fumble).
    const from = holder
      ? s.ball.findLastIndex((b, i) => b.holder === holder && s.ball[i - 1]?.holder !== holder)
      : -1;
    const run = s.tracks.find((t) => t.actor.id === holder);
    const all = [...call.beats, ...(call.chain ?? [])];
    const tacklers = all.flatMap((b) =>
      b.kind === 'tackle' ? b.by : b.kind === 'sack' ? [b.by] : [],
    );
    if (run && run.actor.kind === 'player' && from >= 0) {
      const team = run.actor.team;
      const ran = (i: number) => run.poses[i]!;
      const far = Math.hypot(ran(s.whistle).x - ran(from).x, ran(s.whistle).y - ran(from).y);
      const glued: string[] = [];
      for (const t of far >= 10 ? s.tracks : []) {
        if (t.actor.kind !== 'player' || t.actor.team === team) continue;
        if (tacklers.includes(t.actor.id)) continue;
        let near = 0;
        // Until he is met: then the rest join him.
        const met = tackle?.contact != null ? tickOf(tackle.contact) : s.whistle;
        for (let i = from + 30; i < Math.min(s.whistle, met); i++) {
          const [p, c] = [t.poses[i]!, ran(i)];
          // Only while he has it: a loose ball is chased together.
          const has = s.ball[i]!.holder === holder;
          near = has && Math.hypot(p.x - c.x, p.y - c.y) < 2.5 ? near + 1 : 0;
          if (near > GLUED_MAX) {
            glued.push(`${t.actor.id} on ${holder}`);
            break;
          }
        }
      }
      expect(glued).toEqual([]);
    }

    // A fumble fallen on is his by the whistle, where it came to rest; run back, where the
    // return ends (a step on, over a line). In a chain, the last, unless a pitch followed it.
    const fumble = all.findLast((b): b is Extract<Beat, { kind: 'fumble' }> => b.kind === 'fumble');
    const pitched = fumble && all.slice(all.indexOf(fumble)).some((b) => b.kind === 'lateral');
    if (fumble?.by && !pitched) {
      const back = all
        .slice(all.indexOf(fumble))
        .find((b) => b.kind === 'tackle' || b.kind === 'outOfBounds' || b.kind === 'touchdown');
      const at = s.ball[s.whistle - 1]!;
      const spot = back && 'at' in back ? back.at : fumble.lands;
      expect(at.holder).toBe(fumble.by);
      expect(Math.hypot(at.x - spot[0], at.y - spot[1])).toBeLessThan(back ? 1.2 : 0.5);
    }

    // Teammates keep their own space (crowd.ts); a brush in passing is all.
    const crowded = [...crowding(s, 0.7)].filter(([, ticks]) => ticks > CROWD_MAX);
    expect(crowded.map(([pair, ticks]) => `${pair} together ${ticks} ticks`)).toEqual([]);

    if (tackle) {
      const at = sample(s, tickOf(tackle.t)).ball;
      expect(at.holder, 'someone is tackled').not.toBeNull();
      // Where he goes down: driven back, there (the ball is spotted at `at`).
      const lies = tackle.down ?? tackle.at;
      expect(at.x).toBeCloseTo(lies[0], 1);
      expect(at.y).toBeCloseTo(lies[1], 1);
      // A chain may start from a hit by nobody: a stumble, or where a pitch went from.
      if (tackle.by[0]) {
        const p = track(tackle.by[0]).poses[tickOf(tackle.t)]!;
        expect(Math.hypot(p.x - lies[0], p.y - lies[1])).toBeLessThan(1.2);
      }
    }
    const handoff = beatOf(call, 'handoff');
    if (handoff) {
      expect(s.ball[tickOf(handoff.t) - 1]!.holder).toBe('QB');
      expect(s.ball[tickOf(handoff.t)]!.holder).toBe(handoff.to);
    }
    const pass = beatOf(call, 'throw');
    const caught = beatOf(call, 'catch') ?? beatOf(call, 'interception');
    if (pass && caught) {
      const arrive = s.events.find((e) => e.kind === 'catch' || e.kind === 'interception')!;
      expect(s.ball[arrive.tick]!.holder).toBe(caught.by);
      const p = track(caught.by).poses[arrive.tick]!;
      expect(Math.hypot(p.x - pass.at[0], p.y - pass.at[1])).toBeLessThan(0.05);
    }
    const sack = beatOf(call, 'sack');
    if (sack) {
      const p = track('QB').poses[tickOf(sack.t)]!;
      expect([p.x, p.y]).toEqual([sack.at[0], sack.at[1]]);
    }

    const rules = broken(s, call);
    expect(rules.filter((b) => enforced(b.rule, call))).toEqual([]);
    for (const r of new Set(rules.map((b) => b.rule)))
      if (!enforced(r, call)) counted.set(r, (counted.get(r) ?? 0) + 1);
  });
});

describe('rules on their way to being kept', () => {
  // After the calls above: their counts.
  it('break on no more calls than they did', () => {
    const over = Object.entries(CEILING).filter(
      ([r, most]) => (counted.get(r as RuleId) ?? 0) > most!,
    );
    expect(
      over.map(([r, most]) => `${r}: ${counted.get(r as RuleId)} calls, at most ${most}`),
    ).toEqual([]);
  });
});
