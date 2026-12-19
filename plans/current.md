# Plan: the rules (judging what the choreographer draws)

Written 2026-12-18, at build VERSION 77, to follow the choreographer's plan
(`plans/retired/the-choreographer.md`, retired 2026-12-19). It was
`current.md` briefly on 2026-12-19, then went behind the lab's Downs page
when Jon decided he judges downs in the lab, not on live games; it became
`current.md` again when that plan retired the same day
(`plans/retired/the-lab-downs-page.md`). It was written before the
choreographer existed: read it against what that turned out to be
(`docs/choreographer.md`).
Decisions here are Jon's; change them only with him.

## Goal

A short list of rules that catch a strip that does not look like
football, found by watching what the choreographer draws, so that a
change to the choreographer cannot quietly make downs worse. Each rule
says what is wrong in plain words, has a down that breaks it, and is
measured over a season. `docs/rules.md` becomes the list.

The facts are not rules: whether a strip meets its `Down` is the
choreographer's own hard test. These rules are about how it looks.

## What we learned last time

The old rules (R1 to R17, deleted 2026-12-18; last at commit 186780c in
`web/src/plays/rules.ts`, and listed in
`plans/retired/strips-that-make-sense.md`) were written ahead of the
faults, as thresholds guessed first and tuned later, then enforced as caps
per down that no change could rise past. A change that was better on the
whole could not land until every down was patched, and work slowed to a
crawl. So:

- **A rule comes from a fault Jon saw**, not from a list made ahead. The
  old rules are a source of ideas, not a starting set.
- **Rules report; they do not gate by count.** The sweep's totals by rule
  are the measure, before and after each change, in the log. A rule
  becomes a hard test only when it is at zero over the sweep and Jon says
  so; from then on it stays at zero.
- **Few, and in plain words.** Each rule is one fault anyone watching
  would name. A threshold is tuned on the down that showed it.

## Decisions to confirm (for Jon, before milestone 1)

- **Q1. Gating.** Decided 2026-12-19: as above: rules report, and only
  one Jon promotes (at zero) fails a test.
- **Q2. How faults are found.** Decided 2026-12-19: Jon looks at downs in
  the lab (search, scrub, replay) and names what looks wrong; the session
  writes it up, with the down's link, as a candidate rule for his yes or
  no.
- **Q3. The sweep's sample.** Decided 2026-12-19: the 2023 library, all
  284 games.

## Start here

1. Read this file, `docs/rules.md` (rule 1 and how rules work),
   `docs/choreographer.md` (what draws a down), `web/src/plays/rules.ts`
   and `web/CLAUDE.md`.
2. **The lab is where Jon looks.** `vp dev` in `web/`, then
   `/lab.html?page=downs` (on a spare port for your own checks, e.g.
   `--port 5180 --strictPort`). It searches every down of the library
   by situation, look, play and outcome; plays, scrubs and steps them;
   shows the record and its beats; lists the rules a down breaks, links
   to their ticks and outlines the men; and draws a second seed beside
   the first. The URL holds the frame: Jon sends links, the session
   opens the same down. The page is `web/src/lab/downs.ts` (its
   docstring lists the parts).
3. **The library** is 2023 built apart from the game: `fb library 2023`
   (`server/src/fb/nfl/library.py`) in `~/.local/share/fb/library`
   (`FB_LIBRARY`): `index.json` and `games/REF.json`. Run `fb library`
   again after a build VERSION bump.
4. **The sweep:** `node web/scripts/season.ts ~/.local/share/fb/library/games/*.json`
   (from `web/`, about 3 min for all 284 games; `--show N`), or every
   fifth game for a quicker look. It prints each rule's downs and men by
   kind of play and its worst downs as lab links. The baseline is in the
   log below.
5. **One rule so far:** rule 1, linemen stand around after a pass, Jon's
   from his first look (2026-12-19), at 11,112 downs over 2023. Jon has
   not yet said which to fix first; it is the only one, so milestone 3
   starts with it when he says go. To see why a man moves as he does,
   trace his poses tick by tick from a scratch script outside the repo
   (choreograph a library down, print his pose, state and distance to
   the ball between two events).
6. Q1 to Q3 are decided. Rule 1 is fixed (2026-12-19): 5 downs left
   over 2023, waiting for Jon's look at the downs it moved.
7. Next: Jon looks at downs rule 1 moved (any catch and run, any long
   incompletion) and says whether the linemen look right; then back to
   milestone 1, looking for the next fault.

## The shape

- `web/src/plays/rules.ts`: each rule a pure function over the `Down` and
  its strip, returning who broke it and from which tick to which; each
  with a test on a small strip that breaks it and one that keeps it.
- The breadth script from the choreographer's plan prints each rule's
  count by kind of play, and the worst few downs (by seq, with a command
  to draw each one's contact sheet).
- `docs/rules.md`: the rules in plain words, each with the fault Jon saw.

## Milestones

Each lands green (`vp run verify`), with `docs/rules.md` up to date and
the sweep's counts in the log.

### 1. Watch

- [x] A live game draws every down for real.
- [ ] Jon watches in the lab (under way: rule 1 from his first look); each fault he names is written down with its down, as
      a candidate rule in plain words. Nothing is coded yet. Carried over
      from the choreographer's plan, his first looks at: lineups across
      eras and personnel (a jumbo set, a dime defense); runs and their
      schemes (zone, power, draw, sneak); dropbacks (play fakes, rolls,
      drops, contested balls, hits on the passer, screens; short throws
      that float up to 1.2 s); the ends of downs (out of bounds,
      touchdowns, the safety signal, also in the lab's players page);
      kicks; loose balls; feats and failures. The lab's search finds
      each of these.
- [ ] Jon picks which candidates become rules, and their order.

### 2. Measure

- [ ] `rules.ts` with the chosen rules (rule 1 in, 2026-12-19), each tested both ways; the sweep
      prints their counts; the baseline in the log.

### 3. Fix, worst first

- [ ] In Jon's order, one rule at a time (rule 1 done 2026-12-19, for his look): change the choreographer, run
      the sweep before and after, Jon looks at the downs it moved. A
      change better on the whole lands even if some count rises; that
      rise is named in the log with why.
- [ ] A rule Jon promotes at zero becomes a hard test.

### 4. Again

- [ ] Watch again after the fixes; new faults go round from milestone 1.
      The plan ends when Jon says the strips look like football.

## Working notes

- Git needs the passphrase in Jon's global CLAUDE.md. Suggest commit
  messages as one lead line and short bullets.
- Never use ports 8000 or 5173; a second stack goes on others with
  `FB_API_PORT` and a scratch database.
- No real names; sweep samples never go into the repo.
- Code, comments and tests never mention this plan or its milestones.

## Progress log

- 2026-12-18: plan written, behind `current.md` (the choreographer). No
  code changed.
- 2026-12-19: became `current.md` as the choreographer's plan retired.
  Jon's looks carried into milestone 1; he will not look until live games
  draw for real. No code changed.
- 2026-12-19: the one selected game (2019_18_MIN_NO, ref 9926a5cfeddc)
  is up to date at v78 (`fb build --all`: nothing to do). Its 166 downs
  all draw (`season.ts`); 3 break a fact, the tackler not at the ball
  (#26, #81, #113). Run live on a second stack (8100/5180, a scratch copy
  of the database) in headless Chrome, at 1x and then x16 to late in the
  second quarter: the field draws each down, with no console errors. Note
  that `fb downs` takes the short ref from the game's link, not the game
  id. No code changed.
- 2026-12-19: Jon decided he judges downs in the lab, not on live games
  (no pause, replay or scrubber there): the lab's Downs page became
  `current.md` and this plan `second.md`, its watching done in the lab.
- 2026-12-19: Jon's first look in the lab named a fault and made it rule
  1 at once: linemen stand around after a pass while everyone else goes
  after the ball. `web/src/plays/rules.ts` (rules report; each a check
  over a strip naming who and which ticks, tested both ways),
  `docs/rules.md` written, and `scripts/season.ts` prints each rule's
  downs and men by kind of play and its worst downs with lab links.
  Baseline, 2023 (284 games, 3 min 13 s): rule 1 in 11,112 downs (24.2%
  of drawn), 49,277 men; 11,105 passes, 7 loose balls. Fixing waits for
  Jon's order (milestone 3); the lab's Downs page goes on first.
- 2026-12-19: the lab's plan retired (`plans/retired/the-lab-downs-page.md`)
  with the page done; this plan became `current.md` again, its Start
  here rewritten for a new session. No code changed.
- 2026-12-19: Jon confirmed Q1 (rules report; promoted at zero to a
  test) and Q3 (the 2023 library), and said fix rule 1 now.
- 2026-12-19: rule 1 fixed. The protectors (`pass.ts`) go after the ball
  once it is thrown, at a jog (5 yd/s, turning 4 to 12 ticks after the
  throw, from an existing draw so the down's other choices stay put), to
  4 yards of it (`tackle.trail`); they pull up when it falls incomplete,
  and after the catch trail it to the whistle (`teammateMind` with a
  trailing pace, so no other kind of down changes). The rule also now
  ends at an incompletion, as its words say (it counted linemen who had
  stopped with the ball dead). Sweep, 2023 (284 games): rule 1 from
  9,056 downs (the rule's fix alone, from 11,112) to 5, 7 men; facts met
  in 45,681 (from 45,680: a goal-line carry now meets them; none newly
  broken); draw times as before (the worst downs, timed again alone,
  are where they were). The 5 left: a pick returned 34 yards the other
  way that outruns the linemen, and deep incompletions where a lineman
  still in his set needs most of the flight to turn. Not at zero, so not
  for promotion yet.
