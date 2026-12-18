import { Graphics, type Container } from 'pixi.js';
import { m5x7, m6x11 } from '../../gfx/fonts';
import { createLabel } from '../../gfx/label';
import { ramp } from '../../gfx/palette';
import {
  EMPTY,
  type LiveState,
  type WhistleOf,
  applyMessage,
  downtimeLine,
  feedLines,
  scoreLine,
  situationLine,
  tick,
  timeoutDots,
} from '../../live/state';
import type { GameWorld } from '../events';
import type { System } from '../system';

const MARGIN = 8;
/** Lines of the feed kept on screen, bottom left, over the field. */
export const FEED_ROWS = 4;
/** Ink around each line of the HUD, so it reads over the field, px. */
const PAD = 2;
const DOT_COLORS = { left: ramp('olive', 4), used: ramp('ash', 1) };
const BACKING = ramp('ink', 0);
/** The down-time banner: m6x11 at this whole-number scale, its top this far down. */
const BANNER_SCALE = 2;
const BANNER_Y = 56;
/** Ink around the banner, px, and its rule (a 1 px line in its colour, inside the ink). */
const BANNER_PAD = 6;
const BANNER_COLOR = ramp('flame', 4);

/** Where a banner `w` px wide sits on a frame `width` px wide: centred, on a whole px. Pure. */
export const centred = (width: number, w: number): number => Math.floor((width - w) / 2);

/** Folds a step's server messages into live state, then runs the clock. Pure. */
export const reduceEvents = (
  state: LiveState,
  events: ReturnType<GameWorld['events']>,
  dt = 0,
  whistleOf?: WhistleOf,
): LiveState => {
  let next = state;
  for (const ev of events) if (ev.type === 'net') next = applyMessage(next, ev.message, whistleOf);
  return tick(next, dt);
};

/** The HUD over the field: top left, the score with timeout dots (m6x11),
 * the situation with its ticking clock; bottom left, the last lines of the
 * play-by-play feed (m5x7); and while the clock is stopped, a banner over the
 * field naming the down time (m6x11 at 2x, ruled in flame). Each sits on ink.
 * Repaints a label only when its text changes. `state` is the live state as of this step, for
 * the field; `whistleOf` is each down's drawn whistle, which a play's text waits for. */
export const liveSystem = (
  world: GameWorld,
  layer: Container,
  width: number,
  height: number,
  whistleOf?: WhistleOf,
): System & { state: () => LiveState } => {
  const feedWidth = Math.floor(width / 2) - MARGIN * 2;
  const feedRows = FEED_ROWS;
  const feedTop = height - MARGIN - feedRows * m5x7.lineHeight;
  const score = createLabel(m6x11, '', { color: ramp('ash', 4) });
  const dots = new Graphics();
  const situation = createLabel(m5x7, '', { color: ramp('olive', 4) });
  const banner = createLabel(m6x11, '', { color: BANNER_COLOR, scale: BANNER_SCALE });
  const feed = createLabel(m5x7, '', { color: ramp('ash', 3) });
  const situationY = 4 + m6x11.lineHeight + 3;
  score.view.position.set(MARGIN, 4);
  dots.position.set(MARGIN, 4 + m6x11.lineHeight);
  situation.view.position.set(MARGIN, situationY);
  banner.view.y = BANNER_Y;
  feed.view.position.set(MARGIN, feedTop);
  const backing = new Graphics();
  layer.addChild(backing, score.view, dots, situation.view, banner.view, feed.view);
  /** Ink under every label with something to say. */
  const back = (): void => {
    backing.clear();
    for (const l of [score, situation, feed]) {
      const { x, y, width: w, height: h } = l.view;
      if (l.text && w > 0) backing.rect(x - PAD, y - PAD, w + PAD * 2, h + PAD * 2).fill(BACKING);
    }
    const { x, y, width: w, height: h } = banner.view;
    if (banner.text && w > 0) {
      const [bx, by, bw, bh] = [
        x - BANNER_PAD,
        y - BANNER_PAD,
        w + BANNER_PAD * 2,
        h + BANNER_PAD * 2,
      ];
      backing.rect(bx, by, bw, bh).fill(BACKING);
      // The rule: a 1 px line two in from the ink's edge, all round.
      backing.rect(bx + 2, by + 2, bw - 4, 1).fill(BANNER_COLOR);
      backing.rect(bx + 2, by + bh - 3, bw - 4, 1).fill(BANNER_COLOR);
      backing.rect(bx + 2, by + 2, 1, bh - 4).fill(BANNER_COLOR);
      backing.rect(bx + bw - 3, by + 2, 1, bh - 4).fill(BANNER_COLOR);
    }
  };

  const shown = { score: '', dots: '', situation: '', banner: '', feed: '' };
  let moved = false;
  const paint = (key: keyof typeof shown, text: string, set: (t: string) => void): void => {
    if (shown[key] === text) return;
    shown[key] = text;
    set(text);
    moved = true;
  };

  let state = EMPTY;
  return {
    name: 'live',
    state: () => state,
    update: (dt) => {
      const next = reduceEvents(state, world.events(), dt, whistleOf);
      if (next === state) return;
      state = next;
      paint('score', scoreLine(state), score.set);
      const marks = timeoutDots(m6x11, state);
      paint('dots', JSON.stringify(marks), () => {
        dots.clear();
        for (const d of marks)
          dots.rect(d.x, 0, 3, 2).fill(d.used ? DOT_COLORS.used : DOT_COLORS.left);
      });
      paint('situation', situationLine(state), situation.set);
      paint('banner', downtimeLine(state), (t) => {
        banner.set(t);
        banner.view.x = centred(width, banner.view.width);
      });
      paint('feed', `${state.session}:${state.lastSeq}:${state.feed.length}`, () =>
        feed.set(feedLines(m5x7, state.feed, feedWidth, feedRows).join('\n')),
      );
      // The feed grows upward from the bottom: its top follows its height.
      feed.view.y = height - MARGIN - feed.view.height;
      if (moved) back();
      moved = false;
    },
  };
};
