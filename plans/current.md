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
2. The working tree has uncommitted work from the old plan (`open.ts`,
   `choreo.ts`, `contract.test.ts`, `completed.json`, `complete.py`): all
   of it is deleted by this plan. Jon decides whether to discard it first
   (a git change: his passphrase).
3. Next: milestone 1.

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

### 2. Delete the choreographer and the rules (web)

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

### 3. `Down` and `PartialDown` (server, then the wire)

- Rename `PartialCall` to `PartialDown` (and its parts) in `call.py`.
- Define `Down`: the record's shape filled to the newest data's, people as
  refs. The true fills from milestone 1 make it; nothing else.
- Delete the false fills: most of `complete.py`, the coverage shapes and
  patterns of `calls.py`, `formations.py`, and whatever of `tendencies.py`
  and `era.json` only they used.
- The snap moment sends a `Down` (`wire.py`, `timeline.py`, `build.py`);
  the clock takes the record's length or its true fill. Bump
  `build.VERSION`; `vp run gen:api`; the TS mirror replaces `call.ts`.
- The dev-only lab endpoints (`lab_api.py`, `/api/lab/*`) go, or serve
  `Down`s if Jon wants them kept for the new lab.
- Tests: every `contract.json` partial makes a valid `Down`; no `Down` holds
  a field the best source lacks; `test_live.py`'s leak checks still pass.
- Tell Jon live games need `fb build --all`.

## After this plan

In plans of their own, in an order Jon sets: the new choreographer (a
`Down` to an action strip), the rules we find we need, and the lab's Downs
page rewired to it.

## Progress log

- 2026-12-18: plan written; the old one retired. No code changed.
