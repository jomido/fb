# Pixel art: the rules

How every pixel in fb is made. These are rules, not taste: each one is a number or a yes/no that can be checked. An exception is allowed only by name, written here, with its reason. Taste (composition, subject, charm) comes after the rules, never instead of them.

Baseline reference: Mopan, *How to Make Real Pixel Art Games with AI* (Dec 2026). Its eight principles are adapted below for this game: pure overhead, pastoral and cozy, with painted light.

## The brief

| | |
|---|---|
| Canvas | 640×360 art pixels. Scaled only by whole numbers, nearest-neighbour; letterbox bars fill the rest (`core/frame.ts`, `core/stage.ts`). |
| View | Pure overhead: straight down, no front faces. |
| Tiles | 16×16. 40×22.5 tiles on screen. |
| Actors | Fit a 32×32 cell. Bodies 16–20 px across; tools and limbs may reach the cell edge. |
| Palette | Resurrect 64, strict (`gfx/palette.ts`). No other colour on screen, ever. |
| Light | Painted, from the top left. Flat clusters, no gradients. Cast shadows fall down-right. |
| Outlines | 1 px, selective, on actors only (characters, creatures, pickups). None on terrain or props. |
| Motion | Sprites on whole art pixels; the camera pans at screen-pixel precision. Fixed 60 Hz step. |
| Text | m5x7 or m6x11, bitmap, at whole multiples of native size. |
| Alpha | 0 or 1. Nothing is ever partly transparent. |
| Mood | Pastoral, cozy: daylight, nature, settlements; warm and high-key. |
| Avoid | Bloom and glow, gradients, vignettes, CRT and scanlines, neon, pure black, black outlines on everything, pillow shading, fades through transparency, rotated or stretched sprites, system fonts. |

## 1. One grid

- Every asset is drawn for 640×360 at 1:1. Nothing is ever shown at a different scale from its neighbours. Mixing pixel sizes on one screen is the cardinal sin.
- Sprite sizes are multiples of 16 where they are tiles, and fit their cell where they are actors. Odd sizes are fine for props; their position is still whole pixels.
- Code-drawn art is drawn in whole-pixel rects, or written into a pixel buffer that becomes a texture. Never use `Graphics.circle`, `ellipse`, arbitrary-angle lines or strokes: they rasterise off-grid. Draw curves pixel by pixel (midpoint circle, Bresenham) or as authored pixel maps.
- Text is on the grid too: bitmap fonts only, never a system font or Pixi `Text` (see 8).
- High-resolution anything (a debug overlay, a future map view) never shares the screen with the pixel world. Quarantine it in its own view.

## 2. Crisp scaling, smooth camera

- The stage scales the 640×360 root by the largest whole number that fits, with nearest-neighbour sampling, and adds bars. No fractional scale, no smoothing, no sharp-bilinear filter. (Already built; keep it.)
- **Camera, when built:** the world layer sits under the root, and the camera offset is quantised to screen pixels, not art pixels: `world.x = -Math.round(cam.x * scale) / scale`. Sprites inside the world stay on whole art pixels; only the world layer slides by sub-art-pixel amounts. The UI layer is never under the camera, so it never pans or shakes.
- The sim steps at a fixed 60 Hz and renders interpolated, snapped to whole pixels (`core/clock.ts`, `ecs/systems/render.ts`). Speed never depends on display rate.

## 3. One palette

- **Resurrect 64** by Kerrie Lake, verbatim. In code: `gfx/palette.ts` (`RAMPS`, `ramp()`, `darker()`, `lighter()`, `nearest()`). For tools: `art/palette/resurrect-64.gpl` (Aseprite, GIMP) and `.hex`.
- **No colour literals outside `gfx/palette.ts`.** `gfx/palette-guard.test.ts` enforces this. Draw with `ramp('leaf', 2)`. A colour that is never drawn (a mask fill) carries `palette-exempt` and a reason on its line.
- **Ramps are the unit.** The 64 form 13 ramps, dark to light, each rising in value (tested). Shading, shadow, highlight, hit flash and particle decay all walk a ramp (`darker`/`lighter`). Never darken, lighten, tint or blend in RGB. Pixi `tint`, alpha and blend modes are banned on art because each one invents colours.
- **Material ramps, starting assignments** (they may change; record changes here):

  | Material | Ramp | Notes |
  |---|---|---|
  | Grass | `leaf` | Base at steps 1–3; 4 for sunlit tips |
  | Dry grass, wheat, straw | `olive` | |
  | Foliage, canopies | `leaf` + `sage` | `sage` for the shaded side |
  | Earth, paths, wood | `clay` | |
  | Stone, walls | `ash`, `sage` | |
  | Water | `sea`, `sky` | `sky` for depth |
  | Roof tile, brick | `brick` | |
  | Skin | `clay` 2–4, `blush` 3–5 | A range across characters |
  | Cloth | `rose`, `sky`, `plum`, `olive` | |
  | Flowers | `flame`, `plum`, `blush`, `ash` 4 | Accents, sparingly |
  | Outlines, deepest shadow | `ink` 0–1 | Never pure black; the palette has none |

- **Colour budgets:** a tile uses 8 colours or fewer; an actor 12 or fewer, outline included; a whole screen draws on the 64 and no more.
- **Value first.** Players read a scene by light and dark before hue. Actors and anything interactive must stand apart from the ground in **grayscale**. Grass sits mid-value, so actors get their contrast from outlines and from value steps away from it.
- **Dithering:** sparingly, only as 2-colour patterns between adjacent ramp steps, and always **world-anchored** (the pattern is a function of world coordinates, e.g. `(x + y) & 1`), so it never crawls as the camera moves. No screen-space dithering.

## 4. One light

- One light for the whole game: **top left**, high, warm. Every asset agrees.
- **Form:** shade with flat clusters, 2–4 values per surface, lit on the top-left edges and dark on the bottom-right. Lone pixels are noise; remove them unless they are a deliberate highlight. Avoid pillow shading (darkening every edge toward the outline), banding (parallel stair-steps of colour) and uneven jaggies.
- **Height without front faces:** in pure overhead, height is shown by
  - *cast shadows:* down-right, offset by `ceil(height / 8)` px, capped at 4 px; shadow length grows with height;
  - *top-face value:* a raised surface is one ramp step lighter than the surface under it, per storey.
- **Shadows are ramp steps, not black alpha.** Ground under a shadow takes its own ramp's next-darker colour. Until a palette-remap pass exists (a shadow mask that steps the pixels beneath it down their ramp, still pixel-exact), shadows are baked: tiles get shadowed variants.
- **Lamps and glows:** 2–3 flat rings, each one ramp step darker going outward. Never a translucent circle.
- **Computed light** (torches lighting walls, day and night): not now. If it comes later it must step its falloff and snap the final frame to the palette.

## 5. Depth from layers

Pure overhead has almost no parallax. Layers order by **height**, bottom to top:

1. Ground: terrain tiles.
2. Ground detail: paths, flowers, puddles, decals.
3. Shadows.
4. Low objects and actors: fences, crops, characters, creatures.
5. High objects: tree canopies, roofs.
6. Weather and air: cloud shadows, falling leaves, birds.
7. UI: never under the camera.

- Within a layer, draw order is by height, then by spawn order; no y-sort is needed, since nothing has a front face.
- **High objects over walkable ground** (canopies, roofs): when an actor is under one, its pixels within a radius switch to a world-anchored 50% checker dither (pixels on or off, never alpha), or the roof lifts entirely. Nothing ever hides an actor, a pickup or a hazard.
- Optional far parallax: cloud shadows drifting slower than the ground, drawn as ramp steps of what they cross.
- The play surface carries the most contrast and detail. Ground detail stays quieter than actors.

## 6. Motion in whole pixels

- Sprites move in whole art pixels (the render snaps them). Animation is frame by frame, each frame with its own duration. Hold key poses; wind up before actions.
- Overhead walk cycles: 4–6 frames. Idle: actors breathe, blink or sway, even standing still.
- **No engine transforms on art:** no scale other than 1, no tweened scale for "juice", no rotation except by multiples of 90°. Even a 90° turn rotates the painted light with it, so it is allowed **only** for flat or light-symmetric art (pebbles, coins, plain tiles). Lit actors and props get a drawing per facing: 4 directions, 8 where diagonals matter. Squash and stretch are drawn.
- **Hit flash:** a palette swap to one light ramp colour (`ash` 4) for 2–3 frames. Never a white tint.
- **Particles:** 1×1 or 2×2 squares, whole-pixel steps, decaying by `darker()` along their ramp, then vanishing. Never fading through alpha.
- **Fades and transitions:** world-anchored dither steps or palette-ramp steps, never alpha.

## 7. Assets: three sources, one standard

Every source must end in the same thing: pixels on the 640×360 grid, palette colours only, alpha 0 or 1, within budget.

### Drawn in code (the default)

- A drawing is a function from data to pixels: rects or a pixel buffer, colours from `ramp()`.
- Draw to a texture once and reuse it (bake), rather than redrawing Graphics every frame.
- Name every rect and offset as a constant; magic numbers drift.

### AI-generated, then snapped

- Image models paint the look of pixels without a grid. Generated output is **raw material**, never an asset, until it has passed the snap pipeline:
  1. **Detect** the real pixel pitch and grid offset from edge spacing.
  2. **Sample** each cell's most common colour (the mode, never the average, because averaging invents colours).
  3. **Snap** each colour to the palette with `nearest()` (OKLab distance).
  4. **Harden alpha** at 50%: each pixel is fully opaque or fully clear.
  5. **Fit** the result to its target size *at its own density*. Match the grid to the art: never crush a detailed picture into a tiny sprite. If it doesn't fit 32×32 at its density, regenerate smaller, don't downsample.
  6. **Check** the colour budget, then hand-fix stray pixels and outlines.
- Reference tools for the pipeline: Pixel Snapper, unfake.js, proper-pixel-art (MIT). Ours is still to be built (`tools/art/snap`).
- **Consistency:** one style sentence, reused word for word, plus the first approved asset as the reference image for every later request. Judge assets side by side at 1:1 and at game scale.
- **Style sentence (draft; fix it once the first asset is approved):**
  > Pure top-down overhead view, pixel art, cozy pastoral countryside in warm afternoon light from the top left, flat clusters of colour with hue-shifted shading, 1-pixel selective outlines on characters only, no gradients, no anti-aliasing, no text, Resurrect 64 palette.
- Image models default to a 3/4 view. Pure overhead must be asked for explicitly and checked on every output. Terrain tiles are usually better drawn in code.
- Raw generations and prompts live in `art/src/` (outside the bundle). Only snapped results go into the game.

### Aseprite (to evaluate)

- Not installed yet; worth a trial. The import format is a PNG sheet plus Aseprite JSON (array form, per-frame `duration`, `frameTags`), so artist timing survives.
- Sprites use `art/palette/resurrect-64.gpl` as an indexed palette, so colour drift is impossible at the source.
- The same final checks apply: palette-only, alpha 0 or 1, within budget.

## 8. Text

- **m5x7** (Daniel Linssen, CC0): dense UI, labels, numbers.
- **m6x11** (Daniel Linssen): headings and dialogue. Licence still to be confirmed on its itch page before shipping.
- Both are pre-rasterised to bitmap fonts at native size (one font pixel = one art pixel; confirm each font's native em when vendoring) and drawn only at whole multiples of that size. Text colour comes from the palette; no anti-aliasing, no outline filters.
- No text inside generated pictures.

## 9. Checks: measure, then look

Agents are good at checking numbers and bad at noticing what looks off, so the rules are checked as numbers first.

- **Now, in tests:** palette verbatim and ramps monotonic (`palette.test.ts`); no colour literals outside the palette (`palette-guard.test.ts`); tool palettes in sync.
- **To build:** a dev screenshot audit that checks
  - every on-screen colour is one of the 64,
  - every art pixel is an N×N block at the current scale,
  - a grayscale toggle shows actors and hazards apart.
- **Review:** crop the busiest area at 1× and zoomed, and have someone (or an agent) who hasn't seen the game list problems against these rules.
- The first working version is a blockout, not the deliverable. Polish comes in rounds over something that already works.
