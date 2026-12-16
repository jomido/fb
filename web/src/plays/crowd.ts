/**
 * ROOM: players keep their own space. The choreographer plans each player
 * alone, toward his own target, so pursuers converge on one spot and a
 * cover man can close on his receiver until they share it. `separate` runs
 * after every path is simulated: tick by tick, two bodies closer than
 * `ROOM` are pushed apart, each by a small offset from his path that eases
 * back to it when the crowd clears.
 *
 * Some bodies are never moved, because the play is pinned to them:
 * whoever holds the ball, until he last lets it go (the carrier, the
 * catcher, the QB who is sacked), whoever makes the tackle (the first named) or the sack,
 * and anyone in a pose that touches the ball or the ground
 * (`FIXED`), unless by someone pinned. Opponents locked together
 * (`CONTACT`: blocks, tackles) may touch; teammates never do, unless both
 * are pinned or both fixed (the exchange of a handoff, the snap). A body
 * going over another (`OVER`: a hurdle) shares no space with anyone.
 *
 * The push is limited to `GIVE` a tick, so a body is shouldered aside,
 * never jumped, and never makes anyone faster than `TOP` (a body already
 * faster on his path keeps his own speed). Positions only: poses keep their
 * states and facings.
 */

import type { Pose } from './strip';

/** Centre to centre, yards: overhead bodies are about a yard across. */
export const ROOM = 0.9;
/** The most a body is moved off his path in one tick, yards (7.2 yd/s). */
const GIVE = 0.12;
/** The fastest a push may make anyone go, yards a tick (9.5 yd/s). */
const TOP = 9.5 / 60;
/** How far a body drifts back toward his path each tick, yards (0.9 yd/s): slower than a push. */
const DRIFT = 0.015;
/** A body pinned from a tick is back on his own path this many ticks after it. */
const SETTLE = 30;
/** The furthest a body is held off his path, yards. */
const REACH = 4;

/** Poses in which a body is not moved: the ball, the ground, a fixed stance. */
const FIXED: ReadonlySet<string> = new Set([
  'underCenter',
  'shotgun',
  'snap',
  'takeSnap',
  'handoff',
  'takeHandoff',
  'throw',
  'catch',
  'jumpCatch',
  'diveCatch',
  'tackle',
  'heldUp',
  'diveTackle',
  'tackled',
  'down',
  'getUp',
  'kneel',
  'spike',
]);

/** Poses of two opponents locked together. */
const CONTACT: ReadonlySet<string> = new Set([
  'block',
  'passSet',
  'drive',
  'anchor',
  'rushMove',
  'offBalance',
  'stiffArm',
  'shed',
  'heldUp',
  'tackle',
  'diveTackle',
  'tackled',
  'down',
]);

export type Body = {
  readonly team: string;
  readonly poses: readonly Pose<string>[];
  /** Never moved before this tick: the play is pinned to him (he holds the ball, or makes the tackle). */
  readonly pinned: number;
  /**
   * ...and from this tick on (a man going for a loose ball), easing back onto his own path
   * by SETTLE ticks later, where the play puts the ball.
   */
  readonly pinnedFrom?: number;
};

/** Each body's poses, moved apart where two would share a space. */
/** Poses in the air over the others: a body in one is never pushed, nor pushes. */
const OVER: ReadonlySet<string> = new Set(['hurdle']);

export const separate = (bodies: readonly Body[], ticks: number): Pose<string>[][] => {
  const n = bodies.length;
  const out = bodies.map((b) => b.poses.slice());
  const off: [number, number][] = bodies.map(() => [0, 0]);
  for (let t = 0; t < ticks; t++) {
    const base = bodies.map((b) => b.poses[t]!);
    // Who gives way: pinned (2) over a fixed pose (1) over anyone else (0); equals above 0 never.
    const rank = bodies.map((b, i) =>
      t < b.pinned || t >= (b.pinnedFrom ?? Infinity) ? 2 : FIXED.has(base[i]!.state) ? 1 : 0,
    );
    const start = off.map(([x, y]) => {
      const r = Math.hypot(x, y);
      const k = r > DRIFT ? (r - DRIFT) / r : 0;
      return [x * k, y * k] as [number, number];
    });
    for (let i = 0; i < n; i++) off[i] = [start[i]![0], start[i]![1]];
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) {
          const [ri, rj] = [rank[i]!, rank[j]!];
          if (ri === rj && ri > 0) continue;
          const [a, b] = [base[i]!, base[j]!];
          if (OVER.has(a.state) || OVER.has(b.state)) continue;
          if (bodies[i]!.team !== bodies[j]!.team && CONTACT.has(a.state) && CONTACT.has(b.state))
            continue;
          const dx = b.x + off[j]![0] - (a.x + off[i]![0]);
          const dy = b.y + off[j]![1] - (a.y + off[i]![1]);
          const d = Math.hypot(dx, dy);
          if (d >= ROOM) continue;
          // On the same spot: part them across the field.
          const [ux, uy] = d < 1e-6 ? [0, 1] : [dx / d, dy / d];
          const gap = ROOM - d;
          const [wi, wj] = ri > rj ? [0, 1] : rj > ri ? [1, 0] : [0.5, 0.5];
          off[i] = [off[i]![0] - ux * gap * wi, off[i]![1] - uy * gap * wi];
          off[j] = [off[j]![0] + ux * gap * wj, off[j]![1] + uy * gap * wj];
        }
      // No body moves more than GIVE from where his last offset left him, nor beyond REACH.
      for (let i = 0; i < n; i++) {
        const [sx, sy] = start[i]!;
        let [mx, my] = [off[i]![0] - sx, off[i]![1] - sy];
        const m = Math.hypot(mx, my);
        if (m > GIVE) [mx, my] = [(mx * GIVE) / m, (my * GIVE) / m];
        let [ox, oy] = [sx + mx, sy + my];
        const r = Math.hypot(ox, oy);
        if (r > REACH) [ox, oy] = [(ox * REACH) / r, (oy * REACH) / r];
        off[i] = [ox, oy];
      }
    }
    // One pinned from now eases back onto his own path.
    for (let i = 0; i < n; i++) {
      const from = bodies[i]!.pinnedFrom;
      if (from === undefined || t < from) continue;
      const k = 1 / Math.max(1, from + SETTLE - t);
      off[i] = [off[i]![0] * (1 - k), off[i]![1] * (1 - k)];
    }
    // A push may lengthen a body's step by GIVE, but not past TOP; one already faster keeps his.
    if (t > 0)
      for (let i = 0; i < n; i++) {
        const [b, was, last] = [base[i]!, bodies[i]!.poses[t - 1]!, out[i]![t - 1]!];
        const own = Math.hypot(b.x - was.x, b.y - was.y);
        const limit = Math.max(own, Math.min(own + GIVE, TOP));
        const [sx, sy] = [b.x + off[i]![0] - last.x, b.y + off[i]![1] - last.y];
        const step = Math.hypot(sx, sy);
        if (step > limit)
          off[i] = [last.x + (sx * limit) / step - b.x, last.y + (sy * limit) / step - b.y];
      }
    for (let i = 0; i < n; i++) {
      const [ox, oy] = off[i]!;
      if (ox !== 0 || oy !== 0)
        out[i]![t] = { ...base[i]!, x: base[i]!.x + ox, y: base[i]!.y + oy };
    }
  }
  return out;
};
