/**
 * WHAT EACH PAGE ANSWERS TO, as data: the help overlay draws it, and tests
 * keep it in step with the keys the scenes read. Pure.
 */

export type HelpLine = { readonly keys: string; readonly does: string };
export type HelpSection = { readonly title: string; readonly lines: readonly HelpLine[] };

const TOGGLE: HelpLine = { keys: '?  or  esc', does: 'show or hide this help' };

/**
 * Where the games come from. FTN's charting and participation, and Next Gen Stats'
 * participation, are CC-BY-SA 4.0 and must be credited as nflverse asks (plans/current.md).
 */
export const DATA: HelpSection = {
  title: 'Data',
  lines: [
    { keys: 'nflverse', does: 'play-by-play, rosters and schedules' },
    { keys: 'FTN Data via nflverse', does: 'charting 2022 on, who was on the field 2023 on' },
    { keys: 'NFL NextGenStats via nflverse', does: 'who was on the field 2016 to 2022' },
    { keys: 'CC-BY-SA 4.0', does: 'the licence of both; names, teams and players fictional' },
  ],
};

export const PICKER_HELP: readonly HelpSection[] = [
  {
    title: 'Keys',
    lines: [
      { keys: 'up / down   W / S', does: 'choose a game' },
      { keys: 'left / right   A / D', does: 'pace: x1 to x64' },
      { keys: 'T', does: 'play down time in full (else each stop is cut to 10s)' },
      { keys: 'enter / space / click', does: 'watch it' },
      TOGGLE,
    ],
  },
  {
    title: 'In a terminal',
    lines: [
      { keys: 'fb candidates -s 2025', does: 'games worth replaying' },
      { keys: 'fb select <game id>', does: 'add one to this list' },
      { keys: 'fb selected', does: 'your games and their links' },
      { keys: 'fb help', does: 'every command' },
    ],
  },
  DATA,
];

export const LIVE_HELP: readonly HelpSection[] = [
  {
    title: 'Watching',
    lines: [
      { keys: "this page's link", does: 'anyone who opens it sees the same game' },
      { keys: 'pace', does: 'set when a game starts, on the picker (the bare URL)' },
      { keys: 'minus / plus', does: 'zoom the field out and in' },
      TOGGLE,
    ],
  },
  DATA,
];

export const DEMO_HELP: readonly HelpSection[] = [
  {
    title: 'Keys',
    lines: [{ keys: 'arrows / WASD', does: 'move the block' }, TOGGLE],
  },
  {
    title: 'Watch a game',
    lines: [{ keys: 'the bare URL', does: 'pick one of your selected games' }],
  },
];

/** Two columns of text, one line each: titles in the keys column, a blank line between sections. */
export const helpColumns = (sections: readonly HelpSection[]): { keys: string; does: string } => {
  const keys: string[] = [];
  const does: string[] = [];
  sections.forEach((s, i) => {
    if (i > 0) {
      keys.push('');
      does.push('');
    }
    keys.push(s.title);
    does.push('');
    for (const line of s.lines) {
      keys.push(`  ${line.keys}`);
      does.push(line.does);
    }
  });
  return { keys: keys.join('\n'), does: does.join('\n') };
};
