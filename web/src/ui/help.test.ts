import { describe, expect, it } from 'vite-plus/test';
import { createKeys, endKeyStep, pressKey } from '../core/keys';
import { m5x7, m6x11 } from '../gfx/fonts';
import { lineWidth } from '../gfx/text';
import { DATA, DEMO_HELP, LIVE_HELP, PICKER_HELP, helpColumns } from './help';
import { createHelpOverlay } from './overlay';

describe('help content', () => {
  it('lays out two columns line for line', () => {
    for (const sections of [PICKER_HELP, LIVE_HELP, DEMO_HELP]) {
      const { keys, does } = helpColumns(sections);
      expect(keys.split('\n')).toHaveLength(does.split('\n').length);
      expect(keys).toContain('?  or  esc');
    }
  });

  it('uses only characters the font can draw', () => {
    for (const sections of [PICKER_HELP, LIVE_HELP, DEMO_HELP]) {
      const { keys, does } = helpColumns(sections);
      const missing = [...new Set(keys + does)].filter((c) => c !== '\n' && !m5x7.glyphs[c]);
      expect(missing).toEqual([]);
    }
  });

  it('fits the 640x360 frame', () => {
    for (const sections of [PICKER_HELP, LIVE_HELP, DEMO_HELP]) {
      const { keys, does } = helpColumns(sections);
      const widest = (text: string) => Math.max(...text.split('\n').map((l) => lineWidth(m5x7, l)));
      expect(16 + widest(keys) + 16 + widest(does) + 16).toBeLessThanOrEqual(640);
      const lines = keys.split('\n').length;
      expect(16 + m6x11.lineHeight + 8 + lines * m5x7.lineHeight + 8).toBeLessThanOrEqual(
        360 - 16 - m5x7.lineHeight,
      );
    }
  });

  it('credits the data where games are picked and watched', () => {
    expect(PICKER_HELP).toContain(DATA);
    expect(LIVE_HELP).toContain(DATA);
    const { keys } = helpColumns([DATA]);
    for (const credit of ['FTN Data via nflverse', 'NFL NextGenStats via nflverse', 'CC-BY-SA 4.0'])
      expect(keys).toContain(credit);
  });

  it('names every key the picker reads', () => {
    const { keys } = helpColumns(PICKER_HELP);
    for (const k of ['up / down', 'W / S', 'left / right', 'A / D', 'T', 'enter', 'space'])
      expect(keys).toContain(k);
  });
});

describe('help overlay', () => {
  const press = (keys: ReturnType<typeof createKeys>, code: string) => {
    pressKey(keys, code);
  };

  it('opens on ?, closes on ? or esc, and says when it is open', () => {
    const keys = createKeys();
    const help = createHelpOverlay(keys, 640, 360, PICKER_HELP);
    const [button, panel] = help.view.children;
    expect(help.step()).toBe(false);
    expect([button!.visible, panel!.visible]).toEqual([true, false]);

    press(keys, 'Slash');
    expect(help.step()).toBe(true);
    expect([button!.visible, panel!.visible]).toEqual([false, true]);
    endKeyStep(keys);
    expect(help.step()).toBe(true); // stays open

    press(keys, 'Escape');
    expect(help.step()).toBe(false);
    endKeyStep(keys);
    keys.down.clear();
    press(keys, 'Slash');
    expect(help.step()).toBe(true);
    endKeyStep(keys);
    keys.down.clear();
    press(keys, 'Slash');
    expect(help.step()).toBe(false);
  });

  it('ignores esc while closed', () => {
    const keys = createKeys();
    const help = createHelpOverlay(keys, 640, 360, LIVE_HELP);
    press(keys, 'Escape');
    expect(help.step()).toBe(false);
  });
});
