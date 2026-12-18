# Plan: the rules (judging what the choreographer draws)

Written 2026-12-18, at build VERSION 77, to follow `plans/current.md` (the
choreographer); `plans/third.md` (the lab's Downs page) follows it. It
becomes `current.md` when the choreographer's plan retires. Read it again
then: what the choreographer turned out to be may change it. Decisions
here are Jon's; change them only with him.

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

- **Q1. Gating.** As above: rules report, and only one Jon promotes (at
  zero) fails a test. Or: some other line he wants.
- **Q2. How faults are found.** Recommended: Jon watches games on the live
  field (or, once `third.md` lands, in the lab) and names what looks
  wrong; the session finds the down (`fb downs`, the contact sheet) and
  writes it up as a candidate rule for his yes or no.
- **Q3. The sweep's sample.** Recommended: a seeded set of games across
  eras (one before 2006, one 2006-15, one 2016-21, one 2022+), every down,
  dumped with `fb downs` outside the repo.

## Start here (when this becomes current)

1. Read this file, `docs/choreographer.md` and `docs/rules.md`.
2. Check what the choreographer's plan left: its breadth script, the
   contact sheet, `fb downs`.
3. Next: milestone 1.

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

- [ ] Jon watches; each fault he names is written down with its down, as
      a candidate rule in plain words. Nothing is coded yet.
- [ ] Jon picks which candidates become rules, and their order.

### 2. Measure

- [ ] `rules.ts` with the chosen rules, each tested both ways; the sweep
      prints their counts; the baseline in the log.

### 3. Fix, worst first

- [ ] In Jon's order, one rule at a time: change the choreographer, run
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
