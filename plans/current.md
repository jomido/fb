# Plan: the server sends the record, nothing invented

Written 2026-12-18, at build VERSION 76. It follows
`plans/retired/strips-that-make-sense.md`, retired the same day: it was not
getting through its rules, and its sessions were taking longer and longer.
Decisions here are Jon's; change them only with him.

## Goal

The server sends each down as the record has it, and nothing more. Where an
older source is missing something the newest one has, the server fills it to
look like the newest data (a true fill). Everything else about how a down
looks (where men line up, their jobs, their paths, who meets whom and when,
feats and failures) is the choreographer's, on the client. The old
choreographer and its rules go: they were built on a server that invented
too much, and they are stale.

At the end of this plan nothing draws a down. That is expected: the new
choreographer, its rules and the lab's Downs page come after, in plans of
their own.

## Decisions (Jon, 2026-12-18)

- **Only facts from the raw data, plus true fills.** A fact is a value a
  source row holds. A **true fill** shapes bad or missing data from an older
  source so that the down looks like one from the best source (for
  instance, the 22 men on the field where participation is missing, or the
  hash where FTN is missing). A **false fill** is anything the best source
  does not have: alignments, jobs, routes beyond the target's, paths, beat
  times beyond those the record has, contact, yards after contact, the
  pile, feats, failures, likely events. No false fills on the server, ever.
- **Names: `Down` and `PartialDown`.** `PartialDown` is a down as one
  source row has it (today's `PartialCall`: gsis ids, never sent).
  `Down` is the same shape filled to the newest data's shape, with people
  as the game's refs (`p1..`): what the server sends and the client draws
  from. `PlayCall` goes, and so does `PartialCall`. Same name on both
  sides (`call.py` and its TS mirror). The live client's own `Down`
  (`live/state.ts`) is renamed to make room.
- **The choreographer is deleted**, not rewritten in place. A prose stub
  (`docs/choreographer.md`) says what it will be, at a high level only:
  it turns a `Down` into an action strip, on the client, deterministic and
  seeded, every man playing his part as a player would, and every fact of
  the `Down` met.
- **The rules are deleted** (`rules.ts`, the contract test, the sweep). A
  prose stub (`docs/rules.md`) says we will likely need rules to judge what
  the choreographer draws, but we don't know them yet.
- **The lab's Downs page breaks, and that is fine**: it is removed now and
  rewired later. The other lab pages (logos, field, players) stay.
- **Live games draw no downs meanwhile.** The clock, the score, the text
  and the HUD go on; the field shows nothing for the down. (Check with Jon
  at milestone 2 if he wants a stand-in, such as the ball on its spot.)
- **The action strip stays** (`strip.ts`): it is the choreographer's
  output and the field's input, and playing one back (`view.ts`,
  `flag.ts`) is drawing, not choreography.

## What the record has (the `Down`)

From `PartialCall` as `evidence.py` builds it today, the newest sources
(play by play, participation, FTN) give:

- **The situation:** down, distance, yardline, hash, a two-point try.
- **The look at the snap:** where the QB takes the snap, the offensive set,
  both personnel groups, offensive linemen, men in the box, rushers,
  blitzers, men in the backfield, coverage, man or zone, no huddle, motion.
- **Who:** the 22 on the field, each with unit, position, height and weight.
- **The play:** the concept (play action, RPO, screen, sneak, kneel...), a
  dropback, a run's gap, the target's route, pressure, who hit the passer,
  out of the pocket, a throwaway, a drop, a contested ball, a created
  reception, a direct snap and to whom.
- **Beats:** each kind with who (passer, target, carrier, tacklers, sackers,
  interceptor, recoverer, kicker, the foul's man and name); spots as yards
  downfield and a lane (left, middle, right); a kick's result, how a kick or
  a fumble died; after the end, the fumbles and laterals in order.
- **Times:** time to throw, and the down's live length.
- **A live-ball foul that wiped the play.**

Milestone 1 checks this list against the sources and settles each line.

## Start here (next session)

1. Read this file. The old plan is in `plans/retired/` for reference only:
   don't carry its rules or milestones over.
2. Milestones 1 and 2 are done and committed; Jon approved milestone 1's
   table and all of Q1-Q7 as recommended. Milestone 3 landed green and
   awaits Jon's look and commit; live games need `fb build --all`.
3. Next: this plan is done once Jon commits milestone 3; retire it, and
   Jon picks the next plan (see After this plan).

## Milestones

Each lands green (`vp run verify`), with its docs (the CLAUDE.md files,
README, docstrings) brought up to date in the same change, and Jon's look.

### 1. Inventory the record (no code)

For each field of the `Down`: the sources and seasons that have it, the
seasons that don't, and how each gap is filled today. Sort every piece of
filling now in `complete.py`, `calls.py`, `formations.py`, `tendencies.py`,
`plan.py` and `evidence.py` into true fills (kept, moved beside the record)
and false fills (deleted). Known true fills to confirm: the hash chained
before FTN (`plan.py`), the down's length where it is not timed (the clock
needs one), the 22 men where participation is missing, coverage and
personnel where uncharted. Write the result into this plan as a table; Jon
reviews it before milestone 3.

**Result (2026-12-18); the table approved by Jon the same day.** Measured by running
`evidence.partial` over every down of 2005, 2008, 2012, 2016 and 2018-2025
(a scratch script, not kept). Which source holds what:

- **Play by play, every season:** the situation, the QB under center or in
  shotgun, no huddle, the beats and who is in them, spots as yards, lanes
  (about 90% of ends: none on sacks or scrambles), a run's gap (about 72%
  of runs: none up the middle), kick results. `air_yards` (a throw's depth)
  starts in 2006.
- **Participation, 2016 on:** the 22 men (85% of downs in 2016, 93-95% in
  2018-19, 99.6% from 2020), personnel, box, rushers (dropbacks only), time
  to throw (99.5% of throws), pressure (89% of dropbacks, 100% from 2023),
  the target's route (86% of dropbacks). The set is 2016-22 only. Coverage
  and man or zone start in 2018, on 89% of dropbacks and never on runs.
- **FTN, 2022 on:** the hash (98% of scrimmage downs, never on kicks), the
  concept, motion, blitzers, backfield, out of pocket, throwaway, drop,
  contested, created.
- **A timed length** (`end_clock_time`): 2022 on, 80-90% of downs (71% of
  kicks); 0% before 2022 (2019 has 0.4%). Wiped plays never have one.
- **The roster:** position, height and weight for every man named; before
  2016 a down names only 1 to 6 men.

| Field | Missing where | Filled today by | Verdict |
| --- | --- | --- | --- |
| down, distance | a try, in every source | `complete`: `or 1`, `or 10` | false: empty on a try |
| yardline | never (100%) | `or 25`, kicks `or 85` / `or 35` | drop the defaults |
| hash, scrimmage | before 2022 | `plan.py` chain; after a break, a random hash; a try 0 | **true** |
| hash, kicks | every source | as above | ask Jon (Q1) |
| look.formation (QB) | almost never | team's habit (`o_pick`) | **true** |
| look.set | 2023 on (newest lacks it) | team's habit (`o_pick("set")`) | false; the fact itself, ask (Q2) |
| look.offense_personnel, linemen | before 2016 | team, league, `era.json` | **true**, made to add up to 11 |
| look.defense_personnel | before 2016 | as above, else 4-2-5 | **true** |
| look.rushers | before 2016 (dropbacks) | team's habit, clamped to the shell | **true** (the count; who rushes is false) |
| look.coverage, man | before 2018; runs and 11% of dropbacks in every source | habit weighted by outcome (`calls.choose`), else cover 3 | **true** on dropbacks before 2018; false on runs and uncharted dropbacks |
| look.box | before 2016 | not filled | missing true fill (Q3) |
| look.blitzers, backfield, motion | before 2022 | not filled | missing true fill (Q3) |
| look.no_huddle | never | | fact |
| the 22 men | before 2016 (most of 2016-19 too) | anonymous slots from personnel, inside `align` | **true** in purpose; must be written anew (Q5) |
| player pos, height, weight | men not named | `skin_of`, `build_of` by slot | with the 22 (Q5) |
| concept (play action, RPO...) | before 2022 | not filled (stays a dropback) | missing true fill (Q3) |
| dropback | wiped and pre-snap downs | `pass_rate` | false |
| gap | up the middle (no gap there) | a constant | false: nothing is missing |
| route (target's) | before 2016; sacks, scrambles | the target's path, invented | missing true fill (Q3); the path is false |
| pressure | before 2016 | an invented `Pressure` beat | missing true fill (Q3) |
| out of pocket, throwaway, drop, contested, created | before 2022 | not filled | ask (Q3) |
| qb_hit, beats' kinds and who | never | | fact |
| a throw's depth and lane | before 2006 | team's `off.pass` habit, a depth range | **true** |
| lanes on other beats | sacks, scrambles, every source | `lane_side` | false |
| throw time | before 2016; non-throws | windows by depth; under 0.5 s thrown out | **true** before 2016 and for bad data; false elsewhere |
| punt distance | when missing | `PUNT_DISTANCE` | **true** |
| kickoff landing | when missing | `to_goal - U(0, 5)` | **true** (out of bounds: the record keeps the 40, not where; false) |
| a wiped kick's result | every source | `_flagged_kick`: good unless wide is named | false (in `evidence.py`) |
| length | before 2022; 10-20% after; wiped plays | `complete.length` over the drawn down, else `DEFAULT_PLAY` | **true**, but needs its own model (Q6) |
| chain: the last spot | | the next down's spot (`_next_x`) | **true** (a fact from another row) |
| chain: middle spots | every source | `_chain`: kick 40, pick 10, sack at most -6, return lead 4+ | false, but a missing kick distance is true (like the punt's) |
| wiped, snapped, two_point, fouls | never | | fact |

What tendencies feed: the true fills read `off.personnel`, `off.linemen`,
`off.formation`, `off.pass`, `def.personnel`, `def.coverage` and
`def.rushers`. Only false fills read `off.set` and `pass_rate`. Nothing
reads `off.concept`, `off.motion`, `off.tempo`, `off.run`, `def.box`,
`def.blitz`, `def.dbs` or `def.man`; some of these could feed Q3's fills.

Everything else is false and goes in milestone 3: all of `formations.py`.
From `calls.py`: shells, patterns, `route_of`, `shape`, `target_path`, runs,
choosing rushers, `likely`. From `complete.py`: alignment, jobs, paths,
timing, contact, the pile, feats, failures, special teams choreography,
`title`.

Found on the way (not this plan's, for Jon): `evidence._chain` raises
`IndexError` at `seq[0]` on one down each in 2012, 2020 and 2021. Pre-2016
roster files use codes `franchise_of` does not know (CLV, BLT): the audit's
`unsaved_roster` raises on them, and old games may lose those teams' roster
facts.

Questions for Jon (recommendations first; Jon approved all seven as written, 2026-12-18):

- **Q1, a kick's hash.** No source charts one. Recommend: the middle, except
  a punt or field goal snapped after a chained hash, which keeps the chain's.
- **Q2, the set (2016-22).** The newest source has none. Recommend: drop it
  (it only fed alignment).
- **Q3, fields the newest source has and older ones lack** (the box,
  blitzers, backfield, motion, concept, route, pressure, the FTN flags).
  Recommend: fill the look at the snap from tendencies (box, blitzers,
  motion, concept, pressure; route is not measured, so leave it empty), but
  never what happened after it (out of pocket, throwaway, drop, contested,
  created): filling those invents events. The `Down` then says which fields
  are filled.
- **Q4, coverage.** Today's fill picks the coverage that best explains the
  outcome (`calls.outcome`). Recommend: the team's plain habit, because
  explaining the outcome is the choreographer's job.
- **Q5, the 22 before 2016.** Recommend: the named men, plus anonymous men
  making up each side's personnel, each with a unit, a position and that
  position's median height and weight, and no person.
- **Q6, the length.** Recommend: the median timed length (2022 on) by the
  down's kind and its yards, as a table beside `era.json`, replacing
  `complete.length` and `DEFAULT_PLAY`.
- **Q7, randomness.** Recommend: every fill seeded by game and play, as now
  (the random hash after a break becomes seeded, or the middle).

### 2. Delete the choreographer and the rules (web) (done, 2026-12-18)

- Delete `choreo.ts`, `open.ts`, `chain.ts`, `crowd.ts`, `feats.ts`,
  `line.ts`, `formations.ts`, `examples.ts`, `aftermath.ts`,
  `celebrate.ts`, `rules.ts`, `contract.test.ts`, `completed.json`,
  `scripts/sweep.ts`, and their tests. Keep `strip.ts`, `view.ts`,
  `flag.ts` (and whatever they need of `call.ts` until milestone 3).
- The field (`ecs/systems/field.ts`) stops drawing downs; the lab's Downs
  page (`lab/downs.ts`) goes; poses (`players/poses.ts`) stay.
- Server: `contract.py` and the `gen:plays` tasks go. `contract.json` (real
  partials, one of each shape) stays as a test fixture for milestone 3.
- Write `docs/choreographer.md` and `docs/rules.md` (the stubs above), each
  with a one-line pointer in `web/CLAUDE.md`.

As landed, where it differs from the above:

- `feats.ts` stays: it is drawing (the star, wind lines, the down arrow),
  which `view.ts` places, like `flag.ts`. Its tests keep only the drawing.
- `view.ts` takes a strip and a `Spot` (yardline, hash), not a call.
  `view.test.ts` draws a small hand-made strip; the camera tests over the
  examples (no swing on every one, a kick's camera) went with them.
- `SET` moved from `choreo.ts` to `strip.ts`.
- The field system takes `drawingOf` (the live state to a strip, or none);
  the scene passes one that gives none (Jon: show nothing meanwhile).
- `contract.py` is cut to `partials()`, the fixture's loader (`lab_api.py`
  and its test use it); its rendering and `test_contract.py` are gone.
- Left for milestone 3, with `lab_api.py`: `sample.py`, `fb sample` and
  `test_sample.py` (the sweep's server half), and the lab's unused
  compositing helpers (`createCamera`, `createScreen`, `createGlow` in
  `lab/compose.ts`: keep them if the Downs page comes back).
- Seen on the way: a down turned to go left sits 6 px off its mirror at 8
  px per yard when the camera is clamped near a sideline (the field's top
  and bottom margins differ). Not fixed; the old examples never went there.

### 3. `Down` and `PartialDown` (server, then the wire) (done, 2026-12-18)

Landed differently from the list below:

- `call.py` became `down.py` and `call.ts` became `plays/down.ts`, named
  for what they hold. `Down` subclasses `PartialDown` and adds `filled`
  (each true fill by name); `test_architecture.py` now counts a subclass of
  a data shape as data.
- The fills are `fill.py` (one down) and `downs.py` (a game in order, the
  hash chained); `plan.py`, `complete.py`, `calls.py`, `formations.py`,
  `sample.py`, `lab_api.py`, `fb sample`, the lab routes and `FB_DEV` are
  gone. The set left `Look`, `tendencies.py` and `era.json`; `def.blitzers`
  and `def.pressure` joined them.
- Lengths are `lengths.py` and `lengths.json` (`fb lengths`, 2022-2025,
  35 kind-and-yards cells of 20 downs or more), replacing `DEFAULT_PLAY`.
- The hash chain was measured against FTN 2023 before it was kept: a
  lane left or right goes to that hash, anything else stays (83.5% right;
  a middle tackle stays 55% of the time, moves to the middle 24%).
- Personnel is shaped only past 11 men (ends, then backs, then linemen
  shed; an unreadable defense is 4-2-5), so a real 3-2-5 or four-linemen
  look stays as the record has it.
- A kick's result the record cannot tell is None, not good.
- Left as they are, false fills still: `evidence._chain`'s soft middle
  spots (a kick at 40, a pick at 10, a sack at -6 or less, a return lead
  of 4); an interception's end x before 2006 stays None.
- Found, not this plan's: `evidence._chain` raises IndexError on one down
  each in 2012, 2020 and 2021; pre-2016 roster codes (CLV, BLT) are
  unknown to `franchise_of`.


- Rename `PartialCall` to `PartialDown` (and its parts) in `call.py`.
- Define `Down`: the record's shape filled to the newest data's, people as
  refs. The true fills from milestone 1 make it; nothing else.
- Delete the false fills: most of `complete.py` (its stale `choreo.ts`
  comments with it), the coverage shapes and
  patterns of `calls.py`, `formations.py`, and whatever of `tendencies.py`
  and `era.json` only they used.
- The snap moment sends a `Down` (`wire.py`, `timeline.py`, `build.py`);
  the clock takes the record's length or its true fill. Bump
  `build.VERSION`; `vp run gen:api`; the TS mirror replaces `call.ts`.
- The dev-only lab endpoints (`lab_api.py`, `/api/lab/*`) go, or serve
  `Down`s if Jon wants them kept for the new lab; `sample.py`, `fb sample`
  and `test_sample.py` go with them unless kept the same way.
- Tests: every `contract.json` partial makes a valid `Down`; no `Down` holds
  a field the best source lacks; `test_live.py`'s leak checks still pass.
- Tell Jon live games need `fb build --all`.

## After this plan

In plans of their own, in an order Jon sets: the new choreographer (a
`Down` to an action strip), the rules we find we need, and the lab's Downs
page rewired to it.

## Progress log

- 2026-12-18: plan written; the old one retired. No code changed.
- 2026-12-18: milestone 1 inventory measured (2005-2025, ten seasons) and
  written, with Q1-Q7 for Jon. The old plan's work was already committed
  (186780c). No code changed.
- 2026-12-18: milestone 2 landed (green: web 430 tests, server 414). The
  choreographer, rules, contract test, sweep and Downs page are deleted;
  `docs/choreographer.md` and `docs/rules.md` written; the live field draws
  no downs. Differences from the plan listed under milestone 2.
- 2026-12-18: milestone 2 committed; Jon approved milestone 1's table.
- 2026-12-18: milestone 3 landed (green: web 428 tests, server 232). The
  snap sends a `Down`: the record and its true fills, people as refs.
  `build.VERSION` 77. Differences from the plan listed under milestone 3.
