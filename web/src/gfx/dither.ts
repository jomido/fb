/**
 * DITHER: the change between two zoom levels (pixel-art.md: a cut or a
 * dither, never a tween). Each pixel switches from the old frame to the new
 * one at its own moment, by an 8x8 ordered (Bayer) threshold, so halfway
 * through, every other pixel is the new level's: never a blend, never alpha.
 * The pattern is the screen's, not the world's, because it belongs to the
 * cut, not to anything drawn.
 *
 * Pure: frames are whatever per-pixel values the caller keeps (RGBA words).
 */

/** The 8x8 Bayer matrix, 0..63: each value's turn to switch. */
export const BAYER8: readonly number[] = (() => {
  const out: number[] = [];
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      // Interleave the bits of x ^ y and y, reversed: the classic recursive order.
      const [a, b] = [x ^ y, y];
      let v = 0;
      for (let bit = 0; bit < 3; bit++)
        v |= (((a >> bit) & 1) << (5 - 2 * bit)) | (((b >> bit) & 1) << (4 - 2 * bit));
      out.push(v);
    }
  return out;
})();

/** `out` (width `w`) shows `to` where the dissolve has reached, `from` elsewhere; `p` 0..1. */
export const dissolve = (
  from: Uint32Array,
  to: Uint32Array,
  out: Uint32Array,
  w: number,
  p: number,
): void => {
  const reached = Math.round(Math.max(0, Math.min(1, p)) * 64);
  for (let i = 0; i < out.length; i++) {
    const [x, y] = [i % w, Math.floor(i / w)];
    out[i] = BAYER8[(y & 7) * 8 + (x & 7)]! < reached ? to[i]! : from[i]!;
  }
};
