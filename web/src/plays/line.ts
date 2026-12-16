/**
 * THE STRUGGLE ON THE LINE: how an engaged blocker and his man shove each
 * other about, as small offsets on top of the call's plan. Pure and seeded:
 * the same bouts always wrestle the same way.
 *
 * Each engaged pair is one body for this (sumo): a contact point between
 * them and an axis through them. Per 60 Hz tick:
 *   - both drive along the axis, each with its strength (by build: heavy
 *     beats light) times a surge (Ornstein-Uhlenbeck noise: pushes that
 *     build and fade, as measured scrums do after the hit; Preatoni et al.);
 *     the difference moves the contact point, against the friction of
 *     planted feet;
 *   - the hit on engagement is a jolt, toward the weaker man;
 *   - a shove off centre twists the axis, so the pair turns together; each
 *     faces the other, so the eight facings follow the twist;
 *   - on a pass a rusher sometimes makes a move (swim, rip): a sideways jolt
 *     and a twist; the move that wins him the bout is a swim, or (SPIN_SHARE
 *     of rushers, seeded apart from the struggle) a spin: he turns a full
 *     circle past his man, a facing every SPIN_STEP ticks;
 *   - neighbouring pairs push apart when they crowd (a social force,
 *     Helbing and Molnar 1995), so the line bends instead of standing as a
 *     wall;
 *   - a spring holds the pair near the plan, within REACH yards and MAX_TURN,
 *     and stiffens to nothing at the end, so the bout releases exactly where
 *     the call put it (sheds, tackles and sacks still land on their beats).
 * The pose follows the forces: whoever is gaining drives, whoever is losing
 * anchors, and one losing fast is off balance; level is the hand fight
 * (`block`).
 */

import type { Facing } from '../players/body';
import { facingOf, turnBy } from '../players/motion';
import type { BuildName } from '../players/poses';
import type { Point } from './call';

/** How far a pair may wander off the plan, yards. */
export const REACH = 0.5;
/** How far a pair may twist off square, radians. */
export const MAX_TURN = Math.PI / 4;

const DT = 1 / 60;
const STRENGTH: Readonly<Record<BuildName, number>> = { heavy: 1, normal: 0.75, light: 0.5 };
/** Below this along the axis (yd/s) a bout is level; above FAST the loser is off balance. */
const GAINING = 0.3;
const FAST = 0.9;
/** A pose is held at least this long, so it doesn't flicker. */
const HOLD = 12;
/** Ticks over which the offset fades to nothing before the release. */
const FADE = 12;
/** The share of winning rushers who spin past their man rather than swim. */
export const SPIN_SHARE = 0.4;
/** Ticks a spinning rusher holds each facing (choreo.ts spins a carrier as fast). */
const SPIN_STEP = 3;

export type Bout = {
  readonly blocker: string;
  readonly rusher: string;
  readonly builds: readonly [BuildName, BuildName];
  /** Engaged from `from` to `to` (ticks). */
  readonly from: number;
  readonly to: number;
  /** The planned contact point at a tick (between the two). */
  readonly centre: (t: number) => Point;
  /** The gap between their centres, yards. */
  readonly gap: number;
  /** A pass rush (moves allowed). */
  readonly pass: boolean;
  /** A decided bout: from `decide` the winner takes over, the loser is unbalanced. */
  readonly winner?: 'blocker' | 'rusher';
  readonly decide?: number;
  /** The way the winner goes: + to the offense's right. */
  readonly side?: 1 | -1;
};

export type Nudge = {
  readonly offset: Point;
  readonly facing: Facing;
  readonly state: 'block' | 'drive' | 'anchor' | 'offBalance' | 'rushMove';
  /** The tick the state began (its animation clock). */
  readonly since: number;
};

/** A small, fast, seeded generator (mulberry32). */
export const rng = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** A seed from text (FNV-1a). */
export const seedOf = (text: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
};

const normal = (r: () => number): number =>
  Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

type Body = {
  c: [number, number];
  v: [number, number];
  angle: number;
  spin: number;
  surge: [number, number, number];
  move: number;
  /** The way he spins round when he wins the bout (1 or -1; 0: he swims). */
  win: number;
  r: () => number;
};

/** Every bout's struggle: for each player in one, a nudge per tick while engaged. */
export const wrestle = (bouts: readonly Bout[], seed: string): Map<string, Map<number, Nudge>> => {
  const out = new Map<string, Map<number, Nudge>>();
  if (bouts.length === 0) return out;
  const bodies: Body[] = bouts.map((b) => ({
    c: [0, 0],
    v: [0, 0],
    angle: 0,
    spin: 0,
    surge: [0, 0, 0],
    move: -1,
    win:
      b.winner === 'rusher' && b.pass && rng(seedOf(`${seed}|${b.rusher}|win`))() < SPIN_SHARE
        ? (b.side ?? 1)
        : 0,
    r: rng(seedOf(`${seed}|${b.blocker}|${b.rusher}`)),
  }));
  const shown = bouts.map(() => ({
    o: 'block' as Nudge['state'],
    d: 'block' as Nudge['state'],
    since: 0,
  }));
  for (const b of bouts) {
    out.set(b.blocker, new Map());
    out.set(b.rusher, new Map());
  }
  const start = Math.min(...bouts.map((b) => b.from));
  const end = Math.max(...bouts.map((b) => b.to));
  for (let t = start; t < end; t++) {
    const live = bouts.map((b) => t >= b.from && t < b.to);
    // Forces on each pair.
    bouts.forEach((b, i) => {
      if (!live[i]) return;
      const body = bodies[i]!;
      const r = body.r;
      if (t === b.from) {
        // The hit: a jolt toward the weaker man (even pairs: either way).
        const [so, sd] = [STRENGTH[b.builds[0]], STRENGTH[b.builds[1]]];
        const toward = so - sd + (r() - 0.5) * 0.8;
        body.v = [Math.sign(toward) * (0.8 + r() * 0.8), (r() - 0.5) * 0.6];
      }
      // Surges: pushes that build and fade (OU, unit variance).
      for (let k = 0; k < 3; k++)
        body.surge[k] = body.surge[k]! * (1 - 1.5 * DT) + Math.sqrt(3 * DT) * normal(r);
      const [so, sd] = [STRENGTH[b.builds[0]], STRENGTH[b.builds[1]]];
      const along = 4 * (so * (1 + 0.6 * body.surge[0]!) - sd * (1 + 0.6 * body.surge[1]!));
      const across = 2.5 * body.surge[2]!;
      const u: Point = [Math.cos(body.angle), Math.sin(body.angle)];
      let fx = along * u[0] - across * u[1];
      let fy = along * u[1] + across * u[0];
      // A decided bout tips: the winner's push takes over, and the pair swings his way.
      if (b.winner && b.decide !== undefined && t >= b.decide) {
        fx += (b.winner === 'blocker' ? 7 : -7) * u[0];
        fy += (b.winner === 'blocker' ? 7 : -7) * u[1];
        if (t === b.decide) {
          body.spin += (b.winner === 'rusher' ? 3 : 1) * (b.side ?? 1);
          body.move = b.winner === 'rusher' && b.pass ? t : body.move;
        }
      }
      // A rush move: a sideways jolt and a twist, now and then.
      if (b.pass && body.move < t - 40 && t > b.from + 24 && r() < 0.5 * DT) {
        body.move = t;
        const side = r() < 0.5 ? -1 : 1;
        body.v[1] += side * 1.6;
        body.spin += side * 2;
      }
      // Crowding: pairs push apart (mostly across the line).
      const here = b.centre(t);
      bouts.forEach((o, j) => {
        if (j === i || !live[j]) return;
        const there = o.centre(t);
        const dx = here[0] + body.c[0] - there[0] - bodies[j]!.c[0];
        const dy = here[1] + body.c[1] - there[1] - bodies[j]!.c[1];
        const d = Math.hypot(dx, dy);
        if (d < 1.5 && d > 0) {
          fx += (12 * (1.5 - d) * dx) / d;
          fy += (12 * (1.5 - d) * dy) / d;
        }
      });
      // The plan's pull, stiffening toward the release.
      const left = b.to - t;
      const k = 6 * (1 + 30 * Math.max(0, 1 - left / 30) ** 2);
      fx += -k * body.c[0] - 4 * body.v[0];
      fy += -k * body.c[1] - 4 * body.v[1];
      body.v = [body.v[0] + fx * DT, body.v[1] + fy * DT];
      body.c = [body.c[0] + body.v[0] * DT, body.c[1] + body.v[1] * DT];
      const n = Math.hypot(body.c[0], body.c[1]);
      if (n > REACH) body.c = [(body.c[0] * REACH) / n, (body.c[1] * REACH) / n];
      // Twist: an off-centre shove turns the pair; it settles square.
      const torque = 1.2 * across - 9 * body.angle - 3 * body.spin;
      body.spin += torque * DT;
      body.angle = Math.max(-MAX_TURN, Math.min(MAX_TURN, body.angle + body.spin * DT));
    });
    // Poses and offsets.
    bouts.forEach((b, i) => {
      if (!live[i]) return;
      const body = bodies[i]!;
      const fade = Math.min(1, (b.to - t) / FADE);
      const angle = body.angle * fade;
      const u: Point = [Math.cos(angle), Math.sin(angle)];
      const c: Point = [body.c[0] * fade, body.c[1] * fade];
      const g = b.gap / 2;
      const swing: Point = [g * (u[0] - 1), g * u[1]];
      const gain = body.v[0] * u[0] + body.v[1] * u[1];
      const s = shown[i]!;
      const want: [Nudge['state'], Nudge['state']] =
        gain > GAINING
          ? ['drive', gain > FAST ? 'offBalance' : 'anchor']
          : gain < -GAINING
            ? [gain < -FAST ? 'offBalance' : 'anchor', 'drive']
            : ['block', 'block'];
      const decided = b.winner && b.decide !== undefined && t >= b.decide;
      const spinning =
        decided && body.win !== 0 && t - b.decide! < 8 * SPIN_STEP ? t - b.decide! : -1;
      if (body.move >= 0 && t - body.move < 22 && spinning < 0) want[1] = 'rushMove';
      if (decided && b.winner === 'rusher') {
        want[0] = t >= b.decide! + 6 ? 'offBalance' : want[0];
        if (want[1] !== 'rushMove') want[1] = 'drive';
        if (spinning >= 0) want[0] = 'offBalance';
      } else if (decided)
        [want[0], want[1]] = ['drive', t >= b.decide! + 6 ? 'offBalance' : 'anchor'];
      if (
        (want[0] !== s.o || want[1] !== s.d) &&
        (t - s.since >= HOLD || want[1] === 'rushMove' || decided)
      ) {
        if (want[1] !== s.d || want[0] !== s.o) s.since = want[1] === 'rushMove' ? body.move : t;
        [s.o, s.d] = want;
      }
      out.get(b.blocker)!.set(t, {
        offset: [c[0] - swing[0], c[1] - swing[1]],
        facing: facingOf(u[0], u[1]),
        state: s.o,
        since: s.since,
      });
      const facing = facingOf(-u[0], -u[1]);
      out.get(b.rusher)!.set(t, {
        offset: [c[0] + swing[0], c[1] + swing[1]],
        facing: spinning >= 0 ? turnBy(facing, body.win * Math.ceil(spinning / SPIN_STEP)) : facing,
        state: s.d,
        since: s.since,
      });
    });
  }
  return out;
};
