import { BufferImageSource, Sprite, Texture, type Container } from 'pixi.js';
import { type Keys, justPressed } from '../../core/keys';
import { dissolve } from '../../gfx/dither';
import { GLOW_REACH, breathAt, glowAlpha, glowOf } from '../../gfx/glow';
import type { Pixmap } from '../../gfx/pixmap';
import { type LiveState, type Team, downTick, goesLeft } from '../../live/state';
import { type Kit, kitFor } from '../../players/kit';
import { HALO } from '../../players/possession';
import { aftermath } from '../../plays/aftermath';
import { celebration } from '../../plays/celebrate';
import { choreograph } from '../../plays/choreo';
import type { ActionStrip } from '../../plays/strip';
import { type DownView, type Halo, ZOOMS, type Zoom, createDownView } from '../../plays/view';
import { TEAM_COLOURS, type TeamColours } from '../../teams/colours';
import type { System } from '../system';

/** How long the dither between two pictures lasts (a zoom, or the next down), seconds. */
export const CUT_SECONDS = 0.4;
/** Glow textures kept (one per halo drawing at a scale); the oldest goes past this. */
const GLOWS_KEPT = 48;

/** The level the field opens at: players drawn whole. */
export const OPEN_ZOOM: Zoom = 16;

/** One level further in (`step` 1) or out (-1), stopping at the ends. Pure. */
export const nextZoom = (zoom: Zoom, step: 1 | -1): Zoom =>
  ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + step))]!;

/** A team's colours by its abbreviation; one the table lacks gets a fixed stand-in. Pure. */
export const coloursOf = (team: Team | null, stand: string): TeamColours =>
  (team && TEAM_COLOURS[team.abbr]) ?? TEAM_COLOURS[stand]!;

/**
 * Each unit's kit for a down: the home team in its home kit, the visitors in their away
 * kit, whichever has the ball. Pure.
 */
export const unitKits = (
  home: TeamColours,
  away: TeamColours,
  offense: 'home' | 'away' | null,
): ((unit: 'offense' | 'defense', skin: number) => Kit) => {
  const homeHasIt = offense !== 'away';
  return (unit, skin) =>
    (unit === 'offense') === homeHasIt ? kitFor(home, 'home', skin) : kitFor(away, 'away', skin);
};

/**
 * The field, under the HUD: the down in progress drawn from its strip (plays/view.ts) on
 * the session's time, into one frame-sized texture. Minus and plus zoom between the
 * levels; a zoom, or the next down, comes in with the ordered dither (gfx/dither.ts),
 * never a blend. After a down plays out, its players walk off to the new spot and mill
 * there until the next snap (plays/aftermath.ts). A down it cannot draw yet (no call: a fumble returned, a lateral) is marked by the
 * last drawn down's players back where they were set, celebrating while the ball is live
 * (plays/celebrate.ts). Nothing shows before the first down drawn. The carrier's halo
 * glows (gfx/glow.ts): a texture at the stage's whole-number scale, shown at 1/scale, so on device pixels,
 * added over the field and breathing once a second.
 */
export const fieldSystem = (
  live: () => LiveState,
  layer: Container,
  keys: Keys,
  width: number,
  height: number,
): System => {
  const screen = new Uint32Array(width * height);
  const from = new Uint32Array(width * height);
  const source = new BufferImageSource({
    resource: new Uint8Array(screen.buffer),
    width,
    height,
    format: 'rgba8unorm',
    scaleMode: 'nearest',
  });
  const view = new Sprite(new Texture({ source }));
  view.roundPixels = true;
  view.visible = false;
  const glow = new Sprite();
  glow.blendMode = 'add';
  glow.visible = false;
  layer.addChild(view, glow);
  /** Each halo drawing's glow at a scale, premultiplied for Pixi; the oldest dropped first. */
  const glows = new Map<Pixmap, { scale: number; texture: Texture }>();
  const glowTexture = (p: Pixmap, scale: number): Texture => {
    const kept = glows.get(p);
    if (kept?.scale === scale) return kept.texture;
    kept?.texture.destroy(true);
    glows.delete(p);
    const g = glowOf(p, scale, HALO);
    const bytes = new Uint8Array(g.rgba.length);
    for (let i = 0; i < bytes.length; i += 4) {
      const a = g.rgba[i + 3]!;
      bytes[i] = (g.rgba[i]! * a) / 255;
      bytes[i + 1] = (g.rgba[i + 1]! * a) / 255;
      bytes[i + 2] = (g.rgba[i + 2]! * a) / 255;
      bytes[i + 3] = a;
    }
    const texture = new Texture({
      source: new BufferImageSource({
        resource: bytes,
        width: g.width,
        height: g.height,
        format: 'rgba8unorm',
        alphaMode: 'premultiplied-alpha',
        scaleMode: 'nearest',
      }),
    });
    glows.set(p, { scale, texture });
    if (glows.size > GLOWS_KEPT) {
      const [oldest, { texture: gone }] = glows.entries().next().value!;
      gone.destroy(true);
      glows.delete(oldest);
    }
    return texture;
  };
  let halo: Halo | null = null;

  let shown: { seq: number; view: DownView } | null = null;
  /** The strip of the latest down drawn (`LiveState.drawn`), kept for one not drawn. */
  let drawnStrip: { seq: number; strip: ActionStrip } | null = null;
  const stripOf = (seq: number, make: () => ActionStrip): ActionStrip => {
    if (drawnStrip?.seq !== seq) drawnStrip = { seq, strip: make() };
    return drawnStrip.strip;
  };
  let zoom: Zoom = OPEN_ZOOM;
  /** Seconds into a cut, from the picture in `from`; null when none. */
  let cut: number | null = null;
  let drawn = '';

  const viewOf = (s: LiveState): DownView | null => {
    const d = s.down;
    if (!d) return null;
    if (shown?.seq !== d.out.seq) {
      const home = coloursOf(s.home, 'MON');
      const away = coloursOf(s.away, home === TEAM_COLOURS.CAP ? 'MON' : 'CAP');
      const out = s.drawn;
      if (!out) return null;
      const strip = stripOf(out.seq, () => choreograph(out.call));
      const next = createDownView({
        call: out.call,
        strip: d.out.call
          ? aftermath(strip, out.call.situation.hash)
          : celebration(strip, d.out.live),
        size: [width, height],
        kitOf: unitKits(home, away, out.offense),
        kits: `live/${s.home?.abbr}/${s.away?.abbr}/${out.offense}`,
        left: goesLeft(out),
      });
      if (shown) startCut();
      shown = { seq: d.out.seq, view: next };
    }
    return shown.view;
  };
  const startCut = (): void => {
    from.set(screen);
    cut = 0;
  };

  /** The frame at a tick into the field's texture, through any cut; its halo kept. */
  const paint = (v: DownView, t: number): void => {
    const frame = v.frameAt(zoom, t);
    halo = frame.halo;
    const { pixels } = frame;
    if (cut !== null && cut < CUT_SECONDS) dissolve(from, pixels, screen, width, cut / CUT_SECONDS);
    else {
      cut = null;
      screen.set(pixels);
    }
    source.update();
    view.visible = true;
  };

  return {
    name: 'field',
    update: (dt) => {
      const s = live();
      const step = justPressed(keys, 'Equal', 'NumpadAdd')
        ? 1
        : justPressed(keys, 'Minus', 'NumpadSubtract')
          ? -1
          : 0;
      const v = viewOf(s);
      if (!v || !s.down) return;
      if (step !== 0 && nextZoom(zoom, step) !== zoom) {
        startCut();
        zoom = nextZoom(zoom, step);
      }
      const t = downTick(s.down);
      const key = `${shown?.seq}/${zoom}/${Math.max(0, Math.min(v.strip.ticks - 1, t))}`;
      if (cut !== null) cut += dt;
      if (key !== drawn || cut !== null) {
        drawn = key;
        paint(v, t);
      }
      // The glow breathes on even while the picture holds.
      glow.visible = halo !== null;
      if (halo) {
        const scale = Math.max(1, Math.round(layer.worldTransform.a));
        glow.texture = glowTexture(halo.pixmap, scale);
        // The texture is in device px; the layer is scaled to art px, so undo that here.
        glow.scale.set(1 / scale);
        glow.position.set(halo.x - GLOW_REACH, halo.y - GLOW_REACH);
        glow.alpha = glowAlpha(breathAt(t));
      }
    },
  };
};
