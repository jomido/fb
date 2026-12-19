# Plan: the lab's Downs page

Written 2026-12-18, at build VERSION 77, to follow the rules' plan (now
`plans/current.md`), which follows the choreographer's (retired). It becomes
`current.md` when the rules' plan retires. Read it again then. Decisions
here are Jon's; change them only with him.

## Goal

A dev-only lab page (`?page=downs`, `web/src/lab/downs.ts`) to look at any
down closely: pick it, play it, scrub it, see the `Down` it came from
beside it, and see where it breaks a rule. It draws through the same
choreographer and `plays/view.ts` as the live field, so what it shows is
what a game shows.

The old Downs page (deleted 2026-12-18; last at commit 186780c) had most of
this, drawn from completions a dev server endpoint made. This one draws
`Down`s, which the client can make strips from by itself.

## What it shows

- **Pick a down:** the fixture's real downs (`plays/downs.json`, one of
  each shape), grouped by kind; or a game's downs (Q1), by quarter and
  clock.
- **Play it:** play, pause, step a tick, scrub, slow motion; `tick=N` and
  `seed=N` in the URL, so a link shows exactly one frame.
- **Levels:** 5, 8 and 16 px per yard, and the down turned to go left.
- **The `Down`:** its facts beside the field, each true fill marked as
  filled (`filled`); its beats on a timeline under the scrubber.
- **Rules:** each broken rule listed with a link to its tick, its men
  marked on the field (`view.ts` marks: outlines and dots).
- **Seeds:** the same down at two seeds side by side.

## Open questions (for Jon, before milestone 1)

- **Q1. Where a game's downs come from.** Recommended: `fb downs <ref>`
  writes a JSON file into a gitignored folder the lab reads in dev; no
  server endpoint, so nothing new is served. The alternative is a dev-only
  endpoint reading the build.
- **Q2. Anything the old page had that should not come back**, or
  anything new (a frame=960 trial, the glow on the carrier's halo:
  `lab/compose.ts` still holds `createCamera`, `createScreen`,
  `createGlow`).

## Start here (when this becomes current)

1. Read this file, `web/CLAUDE.md`'s lab section, `lab/main.ts` and
   `lab/compose.ts`.
2. Next: milestone 1.

## Milestones

Each lands green (`vp run verify`), with `web/CLAUDE.md` and the README
up to date, and Jon's look at the page itself (`docs/art/pixel-art.md`
applies to it: palette colours, `createLabel` text).

### 1. Play a down

- [ ] The page, its nav entry, the fixture's downs by kind; play, pause,
      step, scrub, slow motion; levels and direction; `tick`, `seed` and
      the down in the URL.

### 2. The record beside it

- [ ] The `Down`'s facts, fills marked; the beats on the timeline.

### 3. A game's downs

- [ ] Downs from a game (Q1), picked by quarter and clock.

### 4. Rules on the page

- [ ] Broken rules listed with links to their ticks, their men marked;
      two seeds side by side.

## Working notes

- Git needs the passphrase in Jon's global CLAUDE.md. Suggest commit
  messages as one lead line and short bullets.
- Never use ports 8000 or 5173; `vp dev` for the lab goes on another port.
- No real names; game dumps never go into the repo.
- Code, comments and tests never mention this plan or its milestones.

## Progress log

- 2026-12-18: plan written, behind `current.md` and `second.md`. No code
  changed.
