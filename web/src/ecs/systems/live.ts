import { Graphics, type Container } from 'pixi.js';
import { m5x7, m6x11 } from '../../gfx/fonts';
import { createLabel } from '../../gfx/label';
import { ramp } from '../../gfx/palette';
import {
  EMPTY,
  type LiveState,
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

/** Folds a step's server messages into live state, then runs the clock. Pure. */
export const reduceEvents = (
  state: LiveState,
  events: ReturnType<GameWorld['events']>,
  dt = 0,
): LiveState => {
  let next = state;
  for (const ev of events) if (ev.type === 'net') next = applyMessage(next, ev.message);
  return tick(next, dt);
};

/** The HUD over the field: top left, the score with timeout dots (m6x11),
 * the situation with its ticking clock, and any break; bottom left, the last
 * lines of the play-by-play feed (m5x7). Each sits on ink. Repaints a label
 * only when its text changes. `state` is the live state as of this step, for
 * the field. */
export const liveSystem = (
  world: GameWorld,
  layer: Container,
  width: number,
  height: number,
): System & { state: () => LiveState } => {
  const feedWidth = Math.floor(width / 2) - MARGIN * 2;
  const feedRows = FEED_ROWS;
  const feedTop = height - MARGIN - feedRows * m5x7.lineHeight;
  const score = createLabel(m6x11, '', { color: ramp('ash', 4) });
  const dots = new Graphics();
  const situation = createLabel(m5x7, '', { color: ramp('olive', 4) });
  const pause = createLabel(m5x7, '', { color: ramp('flame', 4) });
  const feed = createLabel(m5x7, '', { color: ramp('ash', 3) });
  const situationY = 4 + m6x11.lineHeight + 3;
  score.view.position.set(MARGIN, 4);
  dots.position.set(MARGIN, 4 + m6x11.lineHeight);
  situation.view.position.set(MARGIN, situationY);
  pause.view.position.set(MARGIN, situationY + m5x7.lineHeight);
  feed.view.position.set(MARGIN, feedTop);
  const backing = new Graphics();
  layer.addChild(backing, score.view, dots, situation.view, pause.view, feed.view);
  /** Ink under every label with something to say. */
  const back = (): void => {
    backing.clear();
    for (const l of [score, situation, pause, feed]) {
      const { x, y, width: w, height: h } = l.view;
      if (l.text && w > 0) backing.rect(x - PAD, y - PAD, w + PAD * 2, h + PAD * 2).fill(BACKING);
    }
  };

  const shown = { score: '', dots: '', situation: '', pause: '', feed: '' };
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
      const next = reduceEvents(state, world.events(), dt);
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
      paint('pause', downtimeLine(state), pause.set);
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
