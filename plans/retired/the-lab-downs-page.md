# Plan: the lab's Downs page

Retired 2026-12-19: every milestone done; the rules' plan
(`plans/current.md`) follows it. Q1 and Q2 below were never answered in
words: Jon used the page with these keys and asked for nothing from the
old page, so take both as settled unless he says otherwise.

Written 2026-12-18 as `third.md`; made current 2026-12-19, ahead of the
rules' plan (then `plans/second.md`), when Jon decided he judges downs in
the lab, not on live games: a live game has no pause, replay or scrubber.
The rules come out of looking here. Decisions here are Jon's; change them
only with him.

## Goal

A dev-only lab page (`?page=downs`, `web/src/lab/downs.ts`) to find any
down and look at it closely: search a season's downs by what they are
(formation, outcome and every other feature the record has), pick one,
play it with a scrubber, pause, replay, step back and forth through the
game's downs, with the game situation that shapes the call on screen and
the `Down` it came from beside it. It draws through the same choreographer
and `plays/view.ts` as the live field, so what it shows is what a game
shows.

The old Downs page (deleted 2026-12-18; last at commit 186780c) had some
of this, drawn from completions a dev server endpoint made. This one draws
`Down`s, which the client can make strips from by itself.

## Decided (Jon, 2026-12-19)

- **Where downs come from: a library, apart from the game.** An `fb`
  command builds chosen seasons into a library database of its own (not
  `server/fb.db`, so the live game picker is unchanged) and writes each
  game's downs, with their situations, as files outside the repo. The lab
  reads them through the Vite dev server only: the API serves nothing new
  and the production build has none of it.
- **First season: the whole of 2023** (284 games, about 46,000 downs: the
  richest record, the one the choreographer was tuned on). Other eras can
  be added later.
- **This plan comes first**; the rules' plan follows, and Jon's watching
  (its milestone 1) is done here.

## What it shows

- **Search:** filters over every down in the library, and the downs that
  match, listed with their game, quarter, clock and play text.
  - The look (`Down.look`): formation (under center, shotgun, pistol),
    offense and defense personnel, backfield, linemen, box, rushers,
    blitzers, coverage and man or zone, motion, no huddle.
  - The play: run or pass, dropback, gap, concept, route, play action
    where charted, pressure, hits on the passer, out of pocket,
    contested, drop, throwaway, two-point.
  - The outcome, from the beats: gain or loss, first down, sack,
    interception, fumble, touchdown, safety, out of bounds, penalty,
    kicks and their results.
  - The situation: down, distance, quarter, clock, score margin, where
    on the field.
- **The situation on screen:** score, quarter and clock, timeouts left
  each side, down and distance, the spot, who has the ball, the play's
  text (after the whistle, as in a game).
- **Play it:** play, pause, replay, step a tick, scrub, slow motion;
  previous and next down (through the search's results or through the
  game, in order). `tick=N` and `seed=N` and the down in the URL, so a
  link shows exactly one frame.
- **Levels:** 5, 8 and 16 px per yard, and the down turned to go left.
- **The `Down`:** its facts beside the field, each true fill marked as
  filled (`filled`); its beats on a timeline under the scrubber.
- **Rules,** once the rules' plan has them: each broken rule listed with
  a link to its tick, its men marked on the field (`view.ts` marks).
- **Seeds:** the same down at two seeds side by side.

## Open questions (for Jon)

- **Q1. Anything the old page had that should not come back**, or
  anything new (a frame=960 trial, the glow on the carrier's halo:
  `lab/compose.ts` still holds `createCamera`, `createScreen`,
  `createGlow`).
- **Q2. Keys.** Recommended: space play and pause, left and right a
  tick, up and down the previous and next down, R replay; listed on the
  page.

## Start here

1. Read this file, `web/CLAUDE.md`'s lab section, `lab/main.ts`,
   `lab/compose.ts`, `docs/choreographer.md` and `server/src/fb/nfl/CLAUDE.md`.
2. The library (milestone 1): `fb library 2023` built it in
   `~/.local/share/fb/library` (`FB_LIBRARY`): `library.db`,
   `index.json` (wire `LibraryIndex`: the games, and every down the
   record tells as a `DownEntry`, its men left out; 45 MB) and
   `games/REF.json` (wire `GameRecord`: game, roster, plays, downs, as
   `fb downs` writes too; about 0.5 MB each). `vp dev` serves both at
   `/library/` (`web/scripts/library.ts`). Their TS types are in
   `net/schema.ts`. Run `fb library` again after a VERSION bump.
3. For the situation at a snap, feed the game's plays before the down's
   seq to `live/state.ts` (a play's score and timeouts are as they stand
   after it; its clock, down and distance as at its snap), so the lab
   shows what a game shows. `DownEntry.margin` is the offense's lead at
   the snap, for search.
4. `season.ts` reads the library's records as they are (`fb downs` and
   the library write the same shape).
5. The page (milestone 2): `lab/downs.ts` (the shell), `lab/playback.ts`
   (playback and the URL, pure) and `lab/situation.ts` (the library's
   types, the situation at a snap, labels, pure). Keys as Q2 recommends,
   listed on the page. Jon has not yet looked at it.
6. Search (milestone 3): `lab/search.ts` (facets, the search, counts,
   stepping through finds, pure) and `lab/finder.ts` (the panel). A
   facet is a function of a `DownEntry`; add one there.
7. The record (milestone 4): `lab/record.ts` (fact and beat rows, the
   timeline's marks and their rows, pure); the page lays them out.
8. Rules on the page (milestone 5): `breakRows` and `marksAt` in
   `lab/record.ts`; the page draws in panes (one a seed; `seed2` adds
   one beside, at half the scale, under it when that cannot halve).
9. Every milestone is done. Next: Jon's call on Q1 and Q2, and on
   retiring this plan, so `second.md` (the rules) becomes current.

## Milestones

Each lands green (`vp run verify`), with `web/CLAUDE.md` and the README
up to date, and Jon's look at the page itself (`docs/art/pixel-art.md`
applies to it: palette colours, `createLabel` text).

### 1. The library

- [x] An `fb` command builds a season into the library database and
      writes each game's downs with their situations, and an index of
      every down's searchable features, outside the repo; the Vite dev
      server serves them to the lab (dev only). 2023 built.

### 2. Play a down

- [x] The page and its nav entry; a game's downs in order with the
      situation on screen; play, pause, replay, step, scrub, slow
      motion; previous and next down; levels and direction; `tick`,
      `seed` and the down in the URL.

### 3. Search

- [x] Filters over the library's index (look, play, outcome,
      situation), the matching downs listed; previous and next walk the
      results.

### 4. The record beside it

- [x] The `Down`'s facts, fills marked; the beats on the timeline.

### 5. Rules on the page

- [x] Broken rules listed with links to their ticks, their men marked
      (when `second.md` has rules); two seeds side by side.

## Working notes

- Git needs the passphrase in Jon's global CLAUDE.md. Suggest commit
  messages as one lead line and short bullets.
- Never use ports 8000 or 5173; `vp dev` for the lab goes on another port
  (`FB_API_PORT` for a second API).
- No real names; the library and its files never go into the repo.
- Code, comments and tests never mention this plan or its milestones.

## Progress log

- 2026-12-18: plan written as `third.md`, behind the rules' plan. No code
  changed.
- 2026-12-19: a live game checked to draw every down (see `second.md`'s
  log); Jon then decided he judges downs in the lab, with search, a
  scrubber and the game situation, not on live games. This plan became
  `current.md`, the rules' plan `second.md`. No code changed.
- 2026-12-19: milestone 1. `fb library SEASON...` (cli.py, pure part in
  `nfl/library.py`) builds seasons into a database of its own in
  `FB_LIBRARY` and writes `index.json` and `games/REF.json`; the shapes
  (`GameRecord`, `LibraryIndex`, `DownEntry`) are in OpenAPI;
  `fb downs` now writes a `GameRecord` (plays and roster as well);
  `web/scripts/library.ts` serves the files from `vp dev` only. 2023
  built: 284 of 285 games (2023_13_ARI_PIT refused: quarter 2 does not
  end at 0:00, as before), 45,841 downs. A sweep of every fifth game
  from the library: all 9,083 downs drawn, 33 break a fact (the known
  floor).
- 2026-12-19: milestone 2. `?page=downs`: a game and a down picked from
  the library, drawn through `createDownView` and the halo's glow as on
  the live field; the score and timeouts at the snap (after it from the
  whistle) with the quarter, clock, down and distance, the spot and who
  has the ball; play, pause, replay, a tick each way, a scrubber, 0.1 to
  1x; previous and next down; 5, 8 and 16 px a yard; as in the game or
  turned either way; a seed. The URL holds game, seq, a paused tick,
  seed, level, direction and speed. Checked in headless Chrome: a
  kickoff and a pass played, paused, stepped, zoomed, and a frame link
  opened. Keys are the recommended ones (Q2), not yet confirmed.
- 2026-12-19: milestone 3. A search panel on the Downs page: 34 facets
  in four groups (situation, look, play, outcome), each value with its
  count under the other picks, and words in the play's text; the finds
  listed (the first 400), a click shows one, previous and next walk
  them across games. The search is in the URL (`f.KEY=value`, `q=`). A
  pick reruns the search over the season's 45,841 downs in about 10 ms.
  Checked in headless Chrome: third-down sacks (601), pistol play-action
  touchdowns (5), stepped into from another game.
- 2026-12-19: Jon looked at the page and named a fault, now rule 1
  (`second.md`). Milestone 4: under the field, the scrubber as wide as
  the field and a timeline under it, the record's timed beats (at the
  snap plus their seconds) above the strip's drawn events, each a link
  to its tick, with a playhead; under the play's text, the `Down`'s
  facts and its beats with the men named from the roster, each true
  fill marked. Checked in headless Chrome on Jon's down.
- 2026-12-19: milestone 5. The rules the down breaks listed under its
  text, each with its men named and its ticks, a link to where it starts;
  the men outlined in brick while they break it (a box turns that off).
  A second seed (`seed2`, "compare with seed") draws the same down
  beside the first, in step, with its own breakers outlined and counted.
  Checked in headless Chrome on Jon's down: rule 1, five linemen, ticks
  159 to 373; seed 5 beside it breaks it with five too.
- 2026-12-19: retired; the rules' plan became `current.md`.
