import { BufferImageSource, Sprite, Texture, type Container } from 'pixi.js';
import { type Keys, justPressed } from '../../core/keys';
import { dissolve } from '../../gfx/dither';
import { type LiveState, type Team, downTick, goesLeft } from '../../live/state';
import { type Kit, kitFor } from '../../players/kit';
import { celebration } from '../../plays/celebrate';
import { choreograph } from '../../plays/choreo';
import type { ActionStrip } from '../../plays/strip';
import { type DownView, ZOOMS, type Zoom, createDownView } from '../../plays/view';
import { TEAM_COLOURS, type TeamColours } from '../../teams/colours';
import type { System } from '../system';

/** How long the dither between two pictures lasts (a zoom, or the next down), seconds. */
export const CUT_SECONDS = 0.4;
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
 * never a blend. A down it cannot draw yet (no call: a kick, a fumble) is marked by the
 * last drawn down's players back where they were set, celebrating while the ball is live
 * (plays/celebrate.ts). Nothing shows before the first down drawn.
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
  layer.addChild(view);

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
        strip: d.out.call ? strip : celebration(strip, d.out.live),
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
      if (key === drawn && cut === null) return;
      drawn = key;
      const { pixels } = v.frameAt(zoom, t);
      if (cut !== null && cut < CUT_SECONDS)
        dissolve(from, pixels, screen, width, cut / CUT_SECONDS);
      else {
        cut = null;
        screen.set(pixels);
      }
      source.update();
      view.visible = true;
    },
  };
};
