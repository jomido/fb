# Pixel art: the rules

How every pixel in fb is made. These are rules, not taste: each one is a number or a yes/no that can be checked. An exception is allowed only by name, written here, with its reason. Taste (composition, subject, charm) comes after the rules, never instead of them.

Baseline reference: Mopan, _How to Make Real Pixel Art Games with AI_ (Dec 2026). Its eight principles are adapted below for this game: a top-down tactical region inside a 3/4 world, pastoral and cozy, with painted light.

## The brief

|          |                                                                                                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Canvas   | 640×360 art pixels. Scaled only by whole numbers, nearest-neighbour; letterbox bars fill the rest (`core/frame.ts`, `core/stage.ts`).                                                            |
| View     | Two projections on one screen: the **tactical region** is pure overhead; the **world** around it is classic 3/4. Units cross between them. See Projections.                                      |
| Tiles    | 16×16. 40×22.5 tiles on screen.                                                                                                                                                                  |
| Actors   | Fit a 32×32 cell. 3/4: about 16 px wide, 24–32 px tall. Overhead: bodies 16–20 px across. Tools and limbs may reach the cell edge.                                                               |
| Palette  | Resurrect 64, strict (`gfx/palette.ts`). No other colour on screen, ever.                                                                                                                        |
| Light    | Painted, from the top left, in both projections. Flat clusters, no gradients. Cast shadows fall down-right.                                                                                      |
| Outlines | 1 px, selective, on actors only (characters, creatures, pickups). None on terrain or props.                                                                                                      |
| Motion   | Sprites on whole art pixels; the camera pans at screen-pixel precision. Fixed 60 Hz step.                                                                                                        |
| Text     | m5x7 or m6x11, rasterised exactly into glyph tables, drawn at whole-number scales (`gfx/label.ts`).                                                                                              |
| Alpha    | 0 or 1. Nothing is ever partly transparent.                                                                                                                                                      |
| Mood     | Pastoral, cozy: daylight, nature, settlements; warm and high-key.                                                                                                                                |
| Avoid    | Bloom and glow, gradients, vignettes, CRT and scanlines, neon, pure black, black outlines on everything, pillow shading, fades through transparency, rotated or stretched sprites, system fonts. |

**Exceptions, by name** (each with its reason):

- **The ball carrier's glow** (Jon, 2026-12-13): whoever has the ball is enshrined in a 1 px gold halo (art, palette, alpha 0 or 1) under a soft glow at device resolution that breathes once a second. The glow breaks Alpha and Avoid on purpose: who has the ball must never be missed. Nothing else glows. `players/possession.ts` (halo), `gfx/glow.ts` (glow, worked out per halo drawing; the lab lays it on a canvas, the game's `ecs/systems/field.ts` on a sprite at the stage's scale).
- **The zoom cut's dither is screen-anchored** (2026-12-13): it belongs to the cut between two drawings of the world, not to anything in it, so it does not crawl with anything. `gfx/dither.ts`.

## Projections

fb draws two projections, side by side on one screen, sharing everything except how upright things are drawn.

|                 | Tactical region                                                                | World                                                                           |
| --------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Projection      | Pure overhead: straight down, no front faces                                   | Classic 3/4: ground straight down, upright things show their front (south) face |
| Why             | Positions, ranges and adjacency are unambiguous; nothing hides behind anything | Character: faces, doors, buildings, people                                      |
| Depth           | Height layers (section 5)                                                      | Upright things y-sorted by their anchor (section 5)                             |
| Height shown by | Cast-shadow offset and top-face value                                          | Drawn front faces, plus cast shadows                                            |

- **Shared across both:** the 640×360 grid and scale, 16 px tiles, the palette, the light direction, outline rules, and **ground tiles**. Classic 3/4 already draws ground straight down, so terrain is identical on both sides of the boundary; only upright things change.
- **The region sits on the world's tile grid.** Its edges fall on 16 px tile lines. A tactical cell is a whole number of tiles (16 or 32 px; to decide with the tactical design).
- **The boundary is visible.** The region is framed by a border at least 1 tile wide drawn as ground (path, kerb, low hedge seen from above, worn earth), so the change of projection has a place to happen and reads as deliberate.
- **The south edge is a hazard.** A 3/4 object rises from its feet, so anything tall standing south of the region draws up over its cells. No upright object stands within `ceil((spriteHeight - 16) / 16)` tiles south of the region; if one must, the part over region cells cuts away with the world-anchored checker dither. Objects to the north rise away from the region and are fine. **Tactical cells are never hidden.**
- **Units have two drawing sets,** `world` (3/4) and `tactical` (overhead). They are one character: the same ramps, and the same signature colours placed so they read from both angles (a hat, cloak or banner seen from above is still that unit). Judge the two sets side by side.
- **One anchor per unit:** its ground-contact point, in world pixels. The 3/4 drawing stands its feet on the anchor; the overhead drawing is centred on it. When the anchor crosses the region's edge, the unit swaps sets in place on that step, with no jump and no blend. A drawn transition frame (a hop, a turn) is allowed; a cross-fade or a scale is not.
- **Inside the region, everything upright is overhead:** trees are canopies from above, rocks are tops with down-right shadows, units are overhead. Outside, everything upright is 3/4. Nothing straddles the edge: an object belongs to whichever side its anchor is on.
- **In code (when built):** a unit carries both sprite sets; a system picks one each step by whether its anchor is in the region. The region is data (a tile-aligned rect, or a set of tiles), never inferred from art.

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

  | Material                 | Ramp                              | Notes                                  |
  | ------------------------ | --------------------------------- | -------------------------------------- |
  | Grass                    | `leaf`                            | Base at steps 1–3; 4 for sunlit tips   |
  | Dry grass, wheat, straw  | `olive`                           |                                        |
  | Foliage, canopies        | `leaf` + `sage`                   | `sage` for the shaded side             |
  | Earth, paths, wood       | `clay`                            |                                        |
  | Stone, walls             | `ash`, `sage`                     |                                        |
  | Water                    | `sea`, `sky`                      | `sky` for depth                        |
  | Roof tile, brick         | `brick`                           |                                        |
  | Skin                     | `clay` 2–4, `blush` 3–5           | A range across characters              |
  | Cloth                    | `rose`, `sky`, `plum`, `olive`    |                                        |
  | Flowers                  | `flame`, `plum`, `blush`, `ash` 4 | Accents, sparingly                     |
  | Outlines, deepest shadow | `ink` 0–1                         | Never pure black; the palette has none |

- **Colour budgets:** a tile uses 8 colours or fewer; an actor 12 or fewer, outline included; a whole screen draws on the 64 and no more.
- **Value first.** Players read a scene by light and dark before hue. Actors and anything interactive must stand apart from the ground in **grayscale**. Grass sits mid-value, so actors get their contrast from outlines and from value steps away from it.
- **Dithering:** sparingly, only as 2-colour patterns between adjacent ramp steps, and always **world-anchored** (the pattern is a function of world coordinates, e.g. `(x + y) & 1`), so it never crawls as the camera moves. No screen-space dithering.

## 4. One light

- One light for the whole game: **top left**, high, warm. Every asset agrees.
- **Form:** shade with flat clusters, 2–4 values per surface, lit on the top-left edges and dark on the bottom-right. Lone pixels are noise; remove them unless they are a deliberate highlight. Avoid pillow shading (darkening every edge toward the outline), banding (parallel stair-steps of colour) and uneven jaggies.
- **Height in the tactical region (overhead, no front faces):**
  - _cast shadows:_ down-right, offset by `ceil(height / 8)` px, capped at 4 px; shadow length grows with height;
  - _top-face value:_ a raised surface is one ramp step lighter than the surface under it, per storey.
- **Height in the world (3/4):** upright things show their faces, lit from the top left: **top faces lightest, west faces next, south (front) faces one step darker than the top, east faces darkest.** Each upright thing gets a 1–2 px contact shadow at its base (a ramp step down on the ground, not alpha), plus a down-right cast shadow if it is tall.
- **Shadows are ramp steps, not black alpha.** Ground under a shadow takes its own ramp's next-darker colour. Until a palette-remap pass exists (a shadow mask that steps the pixels beneath it down their ramp, still pixel-exact), shadows are baked: tiles get shadowed variants.
- **Lamps and glows:** 2–3 flat rings, each one ramp step darker going outward. Never a translucent circle.
- **Computed light** (torches lighting walls, day and night): not now. If it comes later it must step its falloff and snap the final frame to the palette.

## 5. Depth from layers

Neither projection has much parallax. Layers, bottom to top:

1. Ground: terrain tiles (shared by both projections).
2. Ground detail: paths, flowers, puddles, decals, the region's border.
3. Shadows.
4. **Tactical region contents:** everything upright inside the region, drawn overhead, ordered by height, then spawn order. The region behaves as part of the ground plane.
5. **World uprights:** everything upright outside the region, drawn 3/4 and **y-sorted by anchor** (lower on screen draws in front; ties by x). Above layer 4, because a 3/4 object south of the region stands nearer the viewer than the region.
6. High objects: tree canopies and roofs over walkable ground.
7. Weather and air: cloud shadows, falling leaves, birds.
8. UI: never under the camera.

- **High objects over walkable ground** (canopies, roofs): when an actor is under one, its pixels within a radius switch to a world-anchored 50% checker dither (pixels on or off, never alpha), or the roof lifts entirely. Nothing ever hides an actor, a pickup or a hazard.
- Optional far parallax: cloud shadows drifting slower than the ground, drawn as ramp steps of what they cross.
- The play surface carries the most contrast and detail. Ground detail stays quieter than actors.

## 6. Motion in whole pixels

- Sprites move in whole art pixels (the render snaps them). Animation is frame by frame, each frame with its own duration. Hold key poses; wind up before actions.
- Walk cycles: 4–6 frames in either projection. Idle: actors breathe, blink or sway, even standing still.
- **Facings:** world (3/4) units draw down, up, left and right (front, back, two sides). Tactical (overhead) units draw 4 facings, or 8 where diagonals matter to play.
- **No engine transforms on art:** no scale other than 1, no tweened scale for "juice", no rotation except by multiples of 90°, **no mirroring**. A 90° turn rotates the painted light with it, and a horizontal flip moves it to the top right, so both are allowed **only** for flat or light-symmetric art (pebbles, coins, plain tiles). Lit actors and props get a drawing per facing; a left facing is drawn, not flipped from the right. Squash and stretch are drawn.
- **Named exception: unlit masks** (players, section 12). A drawing made of materials and heights, with no colour or light yet, may be turned by 90° or flipped exactly, pixel for pixel; the light is painted after, per facing, so it still comes from the top left. Never a turn of less than 90°, and never a transform of lit pixels.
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
  5. **Fit** the result to its target size _at its own density_. Match the grid to the art: never crush a detailed picture into a tiny sprite. If it doesn't fit 32×32 at its density, regenerate smaller, don't downsample.
  6. **Check** the colour budget, then hand-fix stray pixels and outlines.
- Reference tools for the pipeline: Pixel Snapper, unfake.js, proper-pixel-art (MIT). Ours is still to be built (`tools/art/snap`).
- **Consistency:** one style sentence, reused word for word, plus the first approved asset as the reference image for every later request. Judge assets side by side at 1:1 and at game scale.
- **Style sentences (drafts; fix them once the first asset of each kind is approved).** One per projection, identical except for the view clause, so the two sets stay one world:
  > World: _Classic three-quarter top-down view, pixel art, cozy pastoral countryside in warm afternoon light from the top left, flat clusters of colour with hue-shifted shading, 1-pixel selective outlines on characters only, no gradients, no anti-aliasing, no text, Resurrect 64 palette._
  >
  > Tactical: _Pure top-down overhead view, seen straight down, pixel art, cozy pastoral countryside in warm afternoon light from the top left, flat clusters of colour with hue-shifted shading, 1-pixel selective outlines on characters only, no gradients, no anti-aliasing, no text, Resurrect 64 palette._
- Image models default to a 3/4 view, which suits the world. Pure overhead must be asked for explicitly and checked on every output. A unit's tactical drawing uses its approved world drawing as the reference image, so the two read as one character. Terrain tiles are usually better drawn in code.
- Raw generations and prompts live in `art/src/` (outside the bundle). Only snapped results go into the game.

### Aseprite (to evaluate)

- Not installed yet; worth a trial. The import format is a PNG sheet plus Aseprite JSON (array form, per-frame `duration`, `frameTags`), so artist timing survives.
- Sprites use `art/palette/resurrect-64.gpl` as an indexed palette, so colour drift is impossible at the source.
- The same final checks apply: palette-only, alpha 0 or 1, within budget.

## 8. Text

- **m5x7** (Daniel Linssen, CC0): dense UI, labels, numbers. Capitals 5×7, proportional (`i` is 3 px wide), 2 px descenders, line height 10. Covers ASCII, Latin-1 and Latin Extended-A.
- **m6x11** (Daniel Linssen): headings and dialogue. Bold, capitals 6×11, 3 px descenders, line height 15. ASCII and part of Latin-1, with **no accented capitals** (they fall back to `?`). Licence still to be confirmed on its itch page before shipping.
- **How it works:** both TTFs are outlines on a 64-unit grid (1024 units/em, so native size 16 = one font pixel per art pixel). `scripts/gen-fonts.ts` rasterises them exactly into glyph tables (`gfx/fonts/*.ts`, generated and committed, staleness tested); `gfx/text.ts` lays text out into a 1-bit mask; `gfx/label.ts` colours it from the palette (alpha 0 or 1) as a texture. The TTFs themselves never ship.
- **Never** Pixi `Text`, `BitmapFont.install` or a webfont: they rasterise through canvas `fillText`, which anti-aliases into partial alpha and off-palette greys.
- `createLabel(font, text, { color, scale, align, maxWidth, letterSpacing, lineHeight })`. `color` must be a palette colour, `scale` a whole number (both throw otherwise).
- **A label's box starts at the font's accent line**, not at the capitals: m5x7 has 3 empty rows above its capitals (ascent 10, capitals 7), m6x11 none. Position by `font.ascent` when aligning to capitals.
- Text colour comes from the palette; no outline or shadow filters (draw a second label one pixel down-right in a darker ramp step for a shadow).
- No text inside generated pictures. A new font goes in `src/assets/fonts/`, then `vp run gen:fonts`; it must be a pixel font on a 64-unit grid at 1024 units/em, or the generator refuses it.

## 9. Checks: measure, then look

Agents are good at checking numbers and bad at noticing what looks off, so the rules are checked as numbers first.

- **Now, in tests:** palette verbatim and ramps monotonic (`palette.test.ts`); no colour literals outside the palette (`palette-guard.test.ts`); tool palettes in sync.
- **To build:** a dev screenshot audit that checks
  - every on-screen colour is one of the 64,
  - every art pixel is an N×N block at the current scale,
  - a grayscale toggle shows actors and hazards apart.
- **Review:** crop the busiest area at 1× and zoomed, and have someone (or an agent) who hasn't seen the game list problems against these rules.
- The first working version is a blockout, not the deliverable. Polish comes in rounds over something that already works.

## 10. Team logos

One per team, judged in the lab (`/lab.html` under `vp dev`; dev only, never built). Decided with Jon, 2026-12-13.

- **64×64**, imagery only, never text. The picture is the team's nickname (Bluebirds: a bluebird). A free silhouette on clear, not a badge.
- **Team colours are data** (`teams/colours.ts`): a primary and a secondary ramp per team, no two teams sharing a pair. A logo draws only from its two ramps plus `ink` and `ash`; jerseys and UI will reuse them.
- **Outline: named exception.** Logos are emblems, not actors, but carry a full 1 px `ink` 0 outline so they read on grass, light UI and dark UI. Inside, seams and shadow lines are ramp steps, as on actors.
- **Halo, for dark subjects.** A logo whose subject is mostly dark (Crows, Spots, Pirates, Stalkers) adds a 1 px `ash` 3 ring outside the ink outline, sticker-style: the ink line reads on light backgrounds, the halo on dark ones. The halo colour appears nowhere inside the ink line (`halo` on the logo; tested).
- **Budget: 12 colours**, outline included, as for actors. Light, shading and lone-pixel rules as in 4.
- **Authored as pixel maps** (`gfx/pixmap.ts`): one string per row, a legend of `ramp()` colours, `.` clear. `teams/logos.test.ts` checks size, budget, ramps, outline, and that each logo's key and nickname match `server/curated/teams.json`.
- Keyed by the fictional abbreviation, which is what the wire sends; real team codes never appear in client code.
- Logos are drawn for 64 px and never scaled down. A scoreboard-sized mark would be its own drawing.

## 11. The field

The football field, overhead, as the tactical region (`web/src/field/`, judged in the lab at `/lab.html?page=field`). Decided with Jon, 2026-12-13.

- **Zoom is a redraw, never a scale.** Each zoom level is the field drawn again at its own px per yard and shown at x1, so a screen never mixes pixel sizes. Levels on trial: 5 (whole field across the screen), 8, and 16 (a yard is a tile, so overhead players stand about a yard wide). Switching levels is a cut or a dither, never a tween. The camera pans within a level at screen-pixel precision (2).
- **Measurements follow the NFL's,** rounded to whole pixels and derived from the scale (`fieldGeometry`). The paint mirrors about the 50 and the middle row, pixel for pixel (tested).
- **Yard numbers** come from a digit set drawn for each level's size (`field/digits.ts`; m6x11 at 5), never a scaled font.
- **Grass, from a seed** (`field/grass.ts`): a texture of blade marks under the paint, then features (tufts, clover, dandelions, leaves, pebbles, divots) around it. Features are placed in yards, so each stands in the same place at every level, drawn with a sprite for that size. Grass never covers paint.
- **Budgets:** the 8-colour tile budget applies to the ground (turf, texture, paint, grass features). Goalposts and pylons are props with their own budget, so tiles holding them may exceed 8 (confirmed by Jon, 2026-12-13).

## 12. Players

Overhead players for the 16 px per yard field (`web/src/players/`, judged at `/lab.html?page=players`). Decided with Jon, 2026-12-13.

- **Only at 16 px per yard.** At the far levels (5, 8) players are markers, never shrunken sprites (below).
- **A pose is shapes, then a mask, then light.** Each frame is a figure (pads, helmet, arms, legs, ball at joint positions, `poses.ts`) rasterised into an unlit mask of materials and heights, facing E and NE (`body.ts`). The other six facings are exact 90° turns of those masks, and a left-hander is an exact flip (section 6's exception). The light pass runs after the turn (`light.ts`): edges facing the top left a step lighter, those facing away and anything beside something higher a step darker, one glint on the helmet, a 1 px `ink` 0 outline.
- **Eight facings.** A turn sweeps through every facing in between, holding each a few ticks; a runner's turn of 135° or more is a drawn cut instead, which lands two facings round. Facing and direction of travel are separate: a player holding a facing runs, backpedals or shuffles by the angle between them. Shuffles and cuts are drawn to the right; to the left is the exact flip. Stride cycles advance by distance travelled, not time (`motion.ts`).
- **States** (`poses.ts`): the first list (standing, walking, both stances, under centre, shotgun, running with and without the ball, throwing, handing off, taking a handoff, catching) and the second (snapping, taking the snap, backpedal, shuffle, pass set, blocking, wrap and diving tackles, tackled, a slip, down, getting up, jumping and diving catches, cut, stiff arm, held up and driven, huddle, kneel, spike, place kick, punt, holding, batting a pass, celebrating), and the QB with the ball at his chest, dropping back and set in the pocket (for drawing whole downs), and the struggle on the line: driving, anchoring, a pass-rush move (the swim) and off balance, picked per tick by who is winning (`plays/line.ts`), and a beaten blocker grabbing his man (holding). Pre-snap motion is a jog in any facing.
- **Builds:** heavy (OL, DL), normal (QB, TE, FB, LB), light (RB, WR, DB, K, P), by shoulder width and limb thickness.
- **Kits are data** (`kit.ts`): the home team wears its primary colour with white pants and a helmet one step lighter than the jersey; the away team wears white with primary pants; the helmet stripe and sleeve trim are the secondary colour. Skin tones vary per player (`clay` 1–3, `blush` 4). The light works in tones (material and step), so a kit is a lookup and the 12-colour budget is tested per drawing in every kit; to fit it, each material has fixed steps (`STEPS`).
- **Cast shadow:** the silhouette offset down-right by `ceil(height / 8)`, at most 4 (standing 4, three-point stance 2, lying down 1); the ground under it steps one darker on its ramp.
- **Named exception: airborne shadows.** A player off the ground (jumps, dives) adds `ceil(air / 8)`, at most 2, to that offset, so up to 6. Standing already reaches the cap of 4, and without the extra a leap would not read. Confirmed by Jon, 2026-12-13.
- **The ball** is `ink` 2–3, a neutral brown on no team's or skin tone's ramp, so it never vanishes into a hand or a jersey.
- **The ball in flight** (`ball.ts`), decided with Jon, 2026-12-13: its own object, a ground point and a height. The ground point moves straight at the kind's speed; the height runs from release to arrival height plus a parabola (bullet, touch and lob passes, the shotgun snap, pitch, punt, field goal, kickoff; a loose ball bounces; the penalty flag flies the same way). Pure overhead, so height never moves the ball on screen: it shows as the shadow, and the ball has a larger drawing (with laces) above 3 yd, a separate drawing, never a scale. Spirals lie along their path; kicks tumble end over end (long, shorter, end-on). At the far levels the ball is an outlined dash with the same shadow rule.
- **Named exception: the ball's shadow has no cap.** Its offset is `ceil(height / 8)` px, up to about 30 at the top of a deep pass: the cap is for things on the ground, and an arc needs the room. Confirmed by Jon, 2026-12-13.
- **Officials** (`officials.ts`): the player skeleton in their own outfit, a cap with a brim (white for the referee, black for the rest), a striped shirt with no pads, black pants; slimmer than a light player. Stripes are counted in the mask, rows facing E and anti-diagonals facing NE, so they stay exact through every turn: 1 px apart straight on, in pairs on the diagonal (1 px apart there would be a checkerboard). They stand, walk, run and backpedal as players do, and add the signals that read from above: touchdown, safety, first down, incomplete, time out, throwing the flag, spotting the ball. Their markers are striped discs, unlike any team's.
- **Markers** (`markers.ts`), decided with Jon, 2026-12-13: a disc in the kit, jersey colour with a trim dot (home: primary with a secondary dot; away: white with a primary dot), a 1 px `ink` 0 outline, a 1 px cast shadow; the carrier's dot is the ball's colour. At 5 px per yard every disc is 5 px, outline included, and flat. At 8 it is 7 px (9 for linemen), lit top left, with a nub on the rim toward the facing. A disc is light-symmetric, so the nub is placed per facing rather than drawn eight times.
