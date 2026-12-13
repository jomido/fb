import type { Container } from 'pixi.js';
import { m5x7, m6x11 } from '../../gfx/fonts';
import { createLabel } from '../../gfx/label';
import { ramp } from '../../gfx/palette';
import {
  EMPTY,
  type LiveState,
  applyMessage,
  feedLines,
  scoreLine,
  situationLine,
} from '../../live/state';
import type { GameWorld } from '../events';
import type { System } from '../system';

const MARGIN = 8;
const FEED_TOP = 40;

/** Folds a step's server messages into live state. Pure. */
export const reduceEvents = (
  state: LiveState,
  events: ReturnType<GameWorld['events']>,
): LiveState => {
  let next = state;
  for (const ev of events) if (ev.type === 'net') next = applyMessage(next, ev.message);
  return next;
};

/** Top-left: the score (m6x11), the situation and the play-by-play feed (m5x7).
 * Repaints only when the state changes. */
export const liveSystem = (
  world: GameWorld,
  layer: Container,
  width: number,
  height: number,
): System => {
  const feedWidth = Math.floor(width / 2) - MARGIN * 2;
  const feedRows = Math.floor((height - FEED_TOP - MARGIN) / m5x7.lineHeight);
  const score = createLabel(m6x11, '', { color: ramp('ash', 4) });
  const situation = createLabel(m5x7, '', { color: ramp('olive', 4) });
  const feed = createLabel(m5x7, '', { color: ramp('ash', 3) });
  score.view.position.set(MARGIN, 4);
  situation.view.position.set(MARGIN, 4 + m6x11.lineHeight + 2);
  feed.view.position.set(MARGIN, FEED_TOP);
  layer.addChild(score.view, situation.view, feed.view);

  let state = EMPTY;
  return {
    name: 'live',
    update: () => {
      const next = reduceEvents(state, world.events());
      if (next === state) return;
      state = next;
      score.set(scoreLine(state));
      situation.set(situationLine(state));
      feed.set(feedLines(m5x7, state.feed, feedWidth, feedRows).join('\n'));
    },
  };
};
