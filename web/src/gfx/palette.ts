/**
 * THE PALETTE: Resurrect 64 by Kerrie Lake (lospec.com/palette-list/resurrect-64).
 * Every colour drawn anywhere in the game, UI and effects included, is one of
 * these 64. No tints, no alpha blends, no computed in-betweens: see
 * docs/art/pixel-art.md. The guard test (palette-guard.test.ts) fails on any
 * colour literal outside this file.
 *
 * The 64 are grouped into 13 RAMPS, dark to light (checked: value rises along
 * every ramp). The groups follow the palette's own order; the names are ours.
 * Shading, shadows, particle decay and highlights walk a ramp: they never
 * darken or lighten in RGB.
 */

export const RAMPS = {
  /** Purple-black to warm grey-brown: outlines, deepest shadow, dusk stone. */
  ink: [0x2e222f, 0x3e3546, 0x625565, 0x966c6c, 0xab947a],
  /** Cool mauve-grey to white: stone, cloud, highlights. */
  ash: [0x694f62, 0x7f708a, 0x9babb2, 0xc7dcd0, 0xffffff],
  /** Deep red to orange-red: brick, roof tile, berries. */
  brick: [0x6e2727, 0xb33831, 0xea4f36, 0xf57d4a],
  /** Crimson to gold: fire, flowers, signal. */
  flame: [0xae2334, 0xe83b3b, 0xfb6b1d, 0xf79617, 0xf9c22b],
  /** Plum-brown to sand: wood, earth, paths, skin (darker). */
  clay: [0x7a3045, 0x9e4539, 0xcd683d, 0xe6904e, 0xfbb954],
  /** Dark olive to pale lemon: dry grass, wheat, straw. */
  olive: [0x4c3e24, 0x676633, 0xa2a947, 0xd5e04b, 0xfbff86],
  /** Deep green to lime: grass, foliage. */
  leaf: [0x165a4c, 0x239063, 0x1ebc73, 0x91db69, 0xcddf6c],
  /** Charcoal to sage: moss, mossy stone, shade under trees. */
  sage: [0x313638, 0x374e4a, 0x547e64, 0x92a984, 0xb2ba90],
  /** Deep teal to aqua: water, glass. */
  sea: [0x0b5e65, 0x0b8a8f, 0x0eaf9b, 0x30e1b9, 0x8ff8e2],
  /** Navy to pale blue: deep water, cloth, sky reflections. */
  sky: [0x323353, 0x484a77, 0x4d65b4, 0x4d9be6, 0x8fd3ff],
  /** Aubergine to lilac: night shadow, flowers, magic. */
  plum: [0x45293f, 0x6b3e75, 0x905ea9, 0xa884f3, 0xeaaded],
  /** Wine to pink: cloth, blossom. */
  rose: [0x753c54, 0xa24b6f, 0xcf657f, 0xed8099],
  /** Magenta to peach: skin (lighter), blossom, sunset. */
  blush: [0x831c5d, 0xc32454, 0xf04f78, 0xf68181, 0xfca790, 0xfdcbb0],
} as const satisfies Record<string, readonly number[]>;

export type RampName = keyof typeof RAMPS;

/** All 64, in Lospec's order. */
export const PALETTE: readonly number[] = Object.values(RAMPS).flat();

const HOME = new Map<number, { ramp: RampName; step: number }>();
for (const [name, colors] of Object.entries(RAMPS) as [RampName, readonly number[]][]) {
  colors.forEach((c, step) => HOME.set(c, { ramp: name, step }));
}

export const inPalette = (color: number): boolean => HOME.has(color);

/** A ramp's colour at `step`, clamped to the ramp's ends. Negative steps count from the light end. */
export const ramp = (name: RampName, step: number): number => {
  const colors = RAMPS[name];
  const i = step < 0 ? colors.length + step : step;
  return colors[Math.min(colors.length - 1, Math.max(0, i))]!;
};

/** The colour `n` steps along its own ramp (negative is darker), clamped. Throws off-palette. */
export const stepAlong = (color: number, n: number): number => {
  const home = HOME.get(color);
  if (!home) throw new Error(`0x${color.toString(16).padStart(6, '0')} is not a palette colour`);
  const colors = RAMPS[home.ramp];
  return colors[Math.min(colors.length - 1, Math.max(0, home.step + n))]!;
};

export const darker = (color: number, n = 1): number => stepAlong(color, -n);
export const lighter = (color: number, n = 1): number => stepAlong(color, n);

/** sRGB 0xRRGGBB to OKLab, the space colour distance is measured in. */
export const toOklab = (rgb: number): [number, number, number] => {
  const lin = (v: number): number => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const r = lin((rgb >> 16) & 0xff);
  const g = lin((rgb >> 8) & 0xff);
  const b = lin(rgb & 0xff);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};

const LAB = PALETTE.map(toOklab);

/** The palette colour perceptually nearest to any sRGB colour (the snap step). */
export const nearest = (rgb: number): number => {
  if (HOME.has(rgb)) return rgb;
  const [L, A, B] = toOklab(rgb);
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < LAB.length; i++) {
    const [l, a, b] = LAB[i]!;
    const d = (L - l) ** 2 + (A - a) ** 2 + (B - b) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return PALETTE[best]!;
};
