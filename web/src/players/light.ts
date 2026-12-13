/**
 * THE LIGHT PASS, in two steps, both pure:
 *
 * 1. `toneMask`: an oriented mask (body.ts) to TONES, each pixel a material
 *    and a step along its ramp, or outline or glint. It runs after the mask
 *    is turned, so every facing is lit from the top left (pixel-art.md 4).
 *    Per pixel, by height, first rule that holds:
 *      - beside something higher (any side), or with something higher
 *        up-left of it: one step darker (its shadow, and the seam that sets
 *        a helmet or a raised arm on top of the pads);
 *      - an edge facing the light (lower or clear to the left or above): one step lighter;
 *      - an edge facing away (lower or clear to the right or below): one step darker;
 *      - otherwise its base.
 *    Each material keeps to its STEPS. The helmet gets one glint, up-left of
 *    its middle. Clear pixels touching the body become outline.
 * 2. `paintTones`: tones plus a kit (kit.ts) to palette colours. Tones don't
 *    depend on the team, so recolouring a player is a lookup, and the colour
 *    budget can be checked per drawing for every kit.
 */

import { ramp } from '../gfx/palette';
import type { Pixmap } from '../gfx/pixmap';
import { type Cell, type Mask, type Material, cellAt } from './body';
import { GLINT, type Kit, OUTLINE } from './kit';

/** Sprite cell: the 31-pixel mask plus one clear column and row, so it fills 32x32. */
export const CELL = 32;

export type Tone = { readonly m: Material; readonly d: -1 | 0 | 1 } | 'outline' | 'glint';

export type Toned = {
  /** CELL x CELL; the anchor is pixel (ANCHOR, ANCHOR). */
  readonly tones: readonly (Tone | null)[];
  /** Cell pixels where the cast shadow falls on the ground (offset down-right, so some lie past the cell); the ground there steps one darker. */
  readonly shadow: readonly (readonly [x: number, y: number])[];
};

export type Lit = { readonly pixmap: Pixmap; readonly shadow: Toned['shadow'] };

const lower = (me: Cell, n: Cell | null): boolean => n === null || n.z < me.z;
const higher = (me: Cell, n: Cell | null): boolean => n !== null && n.z > me.z;

/** The dome (shell and stripe) pixel for the glint: interior, nearest a point up-left of the dome's middle. */
const dome = (c: Cell | null): boolean => c?.m === 'helmet' || c?.m === 'stripe';

const glintAt = (mask: Mask): number | null => {
  let [sx, sy, n] = [0, 0, 0];
  mask.cells.forEach((c, i) => {
    if (!dome(c)) return;
    sx += i % mask.size;
    sy += Math.floor(i / mask.size);
    n++;
  });
  if (n === 0) return null;
  const [tx, ty] = [sx / n - 1.5, sy / n - 1.5];
  let best: number | null = null;
  let bestD = Infinity;
  mask.cells.forEach((c, i) => {
    const [x, y] = [i % mask.size, Math.floor(i / mask.size)];
    const interior = [
      cellAt(mask, x - 1, y),
      cellAt(mask, x, y - 1),
      cellAt(mask, x + 1, y),
      cellAt(mask, x, y + 1),
    ];
    if (!dome(c) || !interior.every(dome)) return;
    const d = (x - tx) ** 2 + (y - ty) ** 2;
    if (d < bestD) [best, bestD] = [i, d];
  });
  return best;
};

/**
 * The steps each material may take, darkest to lightest. Small hard bits stay
 * flat; most surfaces drop a step so the whole drawing fits the 12-colour
 * budget in every kit (the helmet's glint stands in for its lit edge).
 */
export const STEPS: Readonly<Record<Material, readonly [min: -1 | 0, max: 0 | 1]>> = {
  helmet: [-1, 0],
  stripe: [0, 0],
  facemask: [0, 0],
  jersey: [-1, 1],
  trim: [0, 0],
  pants: [-1, 0],
  skin: [-1, 0],
  cleat: [0, 0],
  ball: [0, 1],
  cap: [-1, 0],
  shirt: [-1, 0],
  band: [0, 0],
  flag: [0, 0],
  lace: [0, 0],
};

export const toneMask = (mask: Mask, shadowOffset: number): Toned => {
  const tones: (Tone | null)[] = Array.from({ length: CELL * CELL }, () => null);
  const glint = glintAt(mask);
  for (let y = 0; y < mask.size; y++)
    for (let x = 0; x < mask.size; x++) {
      const me = cellAt(mask, x, y);
      const at = y * CELL + x;
      const [l, u, r, d] = [
        cellAt(mask, x - 1, y),
        cellAt(mask, x, y - 1),
        cellAt(mask, x + 1, y),
        cellAt(mask, x, y + 1),
      ];
      if (me === null) {
        if (l !== null || u !== null || r !== null || d !== null) tones[at] = 'outline';
        continue;
      }
      if (glint === y * mask.size + x) {
        tones[at] = 'glint';
        continue;
      }
      const ul = cellAt(mask, x - 1, y - 1);
      let step: -1 | 0 | 1 = 0;
      if ([l, u, r, d, ul].some((n) => higher(me, n))) step = -1;
      else if (lower(me, l) || lower(me, u)) step = 1;
      else if (lower(me, r) || lower(me, d)) step = -1;
      const [min, max] = STEPS[me.m];
      tones[at] = { m: me.m, d: Math.max(min, Math.min(max, step)) as -1 | 0 | 1 };
    }
  const shadow: [number, number][] = [];
  for (let y = 0; y < mask.size; y++)
    for (let x = 0; x < mask.size; x++) {
      if (cellAt(mask, x, y) === null) continue;
      const [sx, sy] = [x + shadowOffset, y + shadowOffset];
      const onSprite = sx < CELL && sy < CELL && tones[sy * CELL + sx] !== null;
      if (!onSprite) shadow.push([sx, sy]);
    }
  return { tones, shadow };
};

export const toneColour = (t: Tone, kit: Kit): number => {
  if (t === 'outline') return OUTLINE;
  if (t === 'glint') return GLINT;
  const p = kit[t.m];
  return ramp(p.ramp, Math.max(0, p.step + t.d));
};

export const paintTones = (toned: Toned, kit: Kit): Lit => ({
  pixmap: {
    width: CELL,
    height: CELL,
    pixels: toned.tones.map((t) => (t === null ? null : toneColour(t, kit))),
  },
  shadow: toned.shadow,
});
