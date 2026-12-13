/**
 * THE FRAME: the game's internal resolution, integer-scaled to the window
 * in PHYSICAL pixels and letterboxed. 640x360 scales whole to 720p, 1080p
 * and 1440p. Pure: the stage (core/stage.ts) applies what this computes.
 */

export const GAME_WIDTH = 640;
export const GAME_HEIGHT = 360;

export type Fit = { scale: number; x: number; y: number };

/** The largest whole scale at which the frame fits the screen (never below
 * 1), and the offset that centres it. All values in physical pixels. */
export const fitFrame = (
  screenW: number,
  screenH: number,
  w = GAME_WIDTH,
  h = GAME_HEIGHT,
): Fit => {
  const scale = Math.max(1, Math.floor(Math.min(screenW / w, screenH / h)));
  return {
    scale,
    x: Math.floor((screenW - w * scale) / 2),
    y: Math.floor((screenH - h * scale) / 2),
  };
};
