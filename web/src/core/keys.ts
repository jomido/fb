/**
 * KEYBOARD STATE as plain data, polled by systems. Codes are
 * KeyboardEvent.code values. `pressed` holds keys that went down since the
 * last sim step, so a press is seen by exactly one step even when a frame
 * runs zero or several. The listeners are the shell (attachKeys).
 */

export type Keys = { readonly down: Set<string>; readonly pressed: Set<string> };

export const createKeys = (): Keys => ({ down: new Set(), pressed: new Set() });

export const pressKey = (keys: Keys, code: string): void => {
  if (!keys.down.has(code)) keys.pressed.add(code);
  keys.down.add(code);
};

export const releaseKey = (keys: Keys, code: string): void => {
  keys.down.delete(code);
};

export const clearKeys = (keys: Keys): void => {
  keys.down.clear();
  keys.pressed.clear();
};

/** Call after each sim step. */
export const endKeyStep = (keys: Keys): void => keys.pressed.clear();

export const isDown = (keys: Keys, ...codes: string[]): boolean =>
  codes.some((c) => keys.down.has(c));

export const justPressed = (keys: Keys, ...codes: string[]): boolean =>
  codes.some((c) => keys.pressed.has(c));

/** -1, 0 or 1 from a pair of key sets. */
export const axis = (keys: Keys, negative: string[], positive: string[]): number =>
  (isDown(keys, ...positive) ? 1 : 0) - (isDown(keys, ...negative) ? 1 : 0);

const CLAIMED = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab']);

/** Wire a window's key events into `keys`. Returns the detach. */
export const attachKeys = (target: Window, keys: Keys): (() => void) => {
  const down = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey) return; // browser chords are not game keys
    if (CLAIMED.has(e.code)) e.preventDefault();
    if (!e.repeat) pressKey(keys, e.code);
  };
  const up = (e: KeyboardEvent): void => releaseKey(keys, e.code);
  const blur = (): void => clearKeys(keys);
  target.addEventListener('keydown', down);
  target.addEventListener('keyup', up);
  target.addEventListener('blur', blur);
  return () => {
    target.removeEventListener('keydown', down);
    target.removeEventListener('keyup', up);
    target.removeEventListener('blur', blur);
  };
};
