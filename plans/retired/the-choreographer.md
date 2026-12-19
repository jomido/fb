# Plan: the choreographer (a `Down` to an action strip)

Retired 2026-12-19 (build VERSION 78; it was `plans/current.md`). Every
milestone's code landed: every down of the 2023 season is drawn, and
45,701 of 45,841 meet every fact. Jon's looks did not happen under it (the
boxes still open below): he will not look until live games draw for real,
so they are carried into the plan that follows, the rules (now
`plans/current.md`), whose first milestone is his watching. Names below
are as they were: `second.md` is that plan, `third.md` the lab's Downs
page after it.

Written 2026-12-18, at build VERSION 77. It follows
`plans/retired/server-sends-the-record.md`. Two plans wait behind it, in
Jon's order: `plans/second.md` (the rules) and `plans/third.md` (the lab's
Downs page). When this one retires, `second.md` becomes `current.md`.
Decisions here are Jon's; change them only with him.

## Goal

Live games draw every down again. The client turns each `Down` the server
sends (`web/src/plays/down.ts`: the record and its true fills, nothing
more) into an action strip (`web/src/plays/strip.ts`), and the field plays
it back through `plays/view.ts`. Everything about how a down looks is
decided here: where men line up, their jobs, their paths, who meets whom
and when, feats and failures. `docs/choreographer.md` says what it is at a
high level; this plan builds it and turns that page into its real
description.

Done means: every kind of down the record can tell draws, every fact of
its `Down` is met (a test over real downs, below), and Jon has looked at
each kind on the live field.

## What we learned last time

The old choreographer (deleted 2026-12-18, last at commit 186780c, for
reading only) stalled for reasons this plan is shaped against:

- **Two models of one motion.** The server timed contact and arrivals,
  the client simulated them, and every gap between the two was a broken
  rule. Now the server sends only the record: the client alone decides
  everything that moves.
- **The same behaviour written four times** (scrimmage, kicks, loose
  balls, chains, each with its own movement). Here there is **one
  simulation** for all 22 from the first milestone, and every kind of play
  is a set of jobs and appointments given to it.
- **Forward, then repaired.** Lining up, running, then seeing who was
  near broke something new with each fix. Here the outcome is cast first
  (plan backward), then simulated forward once.
- **Everyone's pace hung on the carrier's**, and spare time was spent by
  slowing him. Here every man moves at his own natural pace, and spare
  time is contact, held up and driven, then the pile.
- **Per-call rule caps** made a change that was better overall land only
  once every down was patched. This plan has one hard test, the facts;
  how a strip looks is judged by Jon's eye now and by `second.md`'s rules
  later, never by caps here.
- **Sessions got long.** Each milestone below is small enough for one
  session and ends with something Jon can see on the field.

## Decisions (Jon's, carried over)

From earlier plans and still his (memory: story fits facts):

- **The best story that fits the facts**, not a reconstruction. Outcome
  first, plan backward, deterministic code only (no model reads anything
  at run time).
- **How strict.** Hard: the outcome (the end spot, possession, score, a
  touchdown, a turnover), how (run or pass, complete, sack, scramble,
  kick, out of bounds), what happened to the ball (fumbles, laterals,
  recoveries, picks), who had it (passer, carrier, target, picker,
  recoverer, kicker), and what the `Down` charts (the look, the concept,
  the route, pressure, a drop...). Looser: who on defense (the record's
  tackler takes part, not necessarily first or alone; sacker and picker
  stay hard) and time (below).
- **Spare time is contact, held up and driven, then the pile**; a run's
  before the hole is patience behind the line. Never a slow or weaving
  carrier.
- **Failures are the opposite of feats**: no star. Only the one that
  decided the down is called out, with a cold blue down arrow dropping
  into place; the rest happen unlabelled. A feat gets its star and name
  (`plays/feats.ts` draws both).
- **Seeded and deterministic**: the same `Down` and seed make the same
  strip for every watcher.
- **The server owns the clock.** The strip never changes a score, a spot
  or the game clock.
- **New poses are drawn as they are needed**, under `docs/art/pixel-art.md`,
  and Jon looks at each in the lab's players page.

## Open questions (answered: Jon took all five as recommended, 2026-12-18)

- **Q1. Time.** The server sends the down's `live` seconds (the record's
  length, or the median for its kind and yards when the record did not
  time it: `filled` names `length`) and lands the play's text and score at
  that whistle. Recommended: the strip takes its natural length; a timed
  down is bent to within 1 s of the record's, an untimed one is not bent;
  and the live state holds the text and score until the strip's own
  whistle when the strip runs past the server's (as it did before
  2026-12-18, without the server's help).
- **Q2. Seed.** Recommended: the game's ref and the down's `id` (its seq),
  so two games' identical downs still differ.
- **Q3. Where Jon looks before the lab returns** (`third.md`).
  Recommended: the live field on a game he picks, plus a contact sheet
  the session renders (milestone 0) so it can check its own work before
  asking him. The alternative is to move a bare Downs page ahead into
  this plan.
- **Q4. Cost.** Strips are made at the snap, on the main thread, from a
  message that arrives 45 ticks early. Recommended budget, as before: the
  median under 30 ms and the worst under 100 ms in Node; past that, a Web
  Worker, never cut behaviour.
- **Q5. The calls the record lacks.** Before 2022 the `Down` has no
  concept (a plain play) and only the target's route ever. Recommended:
  the choreographer picks the rest of the play (the run scheme, the other
  routes, the coverage's details) from the facts and the outcome, seeded,
  never contradicting a charted call.

## Start here (next session)

1. Read this file, then `docs/choreographer.md`, `web/src/plays/down.ts`
   (and `server/src/fb/nfl/down.py`'s docstring: the frame, the lanes,
   what `filled` means) and `web/src/plays/strip.ts`.
2. Q1-Q5 are decided as recommended.
3. Every milestone's code has landed (2026-12-19): the only open boxes
   are Jon's looks (lineups in milestone 1, runs in milestone 2, and each
   kind on the live field). The open code boxes of milestones 2 to 4
   landed last: run schemes, what the record charts of a dropback (fakes,
   rolls, drops, contested balls, hits on the passer, screens, route
   combinations), safeties and the officials' signals (see each
   milestone's As landed). Contact sheets:
   `node web/scripts/sheet.ts --fixture NAME [--lineup]`; live games need
   `fb build --all` for VERSION 78. Milestone 8
   landed (2026-12-19): `web/scripts/season.ts`, eleven rounds of fixes,
   and a triage of the 138 downs still breaking a fact (see its As
   landed and the round notes; 140 now, with the drop fact added and the
   new looks in). Next: Jon's look on the live field; then After this
   plan (Jon may carry the looks into `second.md`, whose first milestone
   is his watching). To go back to
   the season's breaks: sweep a sample of 57 games
   (every fifth dump, about 100 s) while fixing, the whole season to report
   (about 4 min); time it only on a quiet machine (a busy one doubled the
   median once). The season's dumps were last at
   `/private/tmp/claude-501/s/801356928358/scratchpad/season/dumps/` (the
   later scripts, `looks.ts` and `find.ts`, which count and find the downs
   showing each charted look, are in
   `/private/tmp/claude-501/s/075758274956/scratchpad/tools/`); if
   they are gone, make them again: copy `server/fb.db` to the scratchpad,
   point `FB_DATABASE_URL` at the copy, `fb select` every 2023 game id in
   its `cataloggame` table (about a minute), then `fb downs` each built
   ref (284 games).
4. What worked in the sixth round: a scratch script (outside the repo)
   that runs every dump's downs through `choreograph` and `factsBroken`
   and writes one JSON line per broken down (game ref, seq, shape, facts),
   so the breaks can be grouped by fact and shape; a second one that
   traces one down's ball (and any men named) every N ticks. Fix the
   largest group of one shape and one fact, check the sample against the
   last full list for downs newly broken, then sweep the season. `season.ts`
   itself lists only the first 40 broken downs. To see why a man moves as
   he does, log his mind's intent for a few ticks behind an env check, and
   restore the file from a copy taken that moment (the seventh round once
   restored an older copy and briefly lost several fixes). The seventh
   round's scripts were `breaks.ts`, `trace.ts` and `cmp.sh` (the sample
   against a baseline) beside the dumps, in `scratchpad/tools/`; the
   eighth added `only.ts`, which reruns just the downs of a broken list
   (the whole season's in 2 s): the quickest check of a fix.
5. The fixture facts test has a 15 s timeout (Jon's call, 2026-12-19):
   2.4 s alone, about 5.8 s in the gate.

## The shape

- `web/src/plays/choreograph.ts`: `choreograph(down, seed) -> ActionStrip
  | null`, pure. Null for a kind it does not draw yet: the field then
  draws nothing for that down, as today. The null list shrinks milestone
  by milestone and is empty at the end.
- Inside, in this order, each its own module with pure helpers tested on
  their own:
  1. **Read** the `Down`: who has the ball at each beat, where (`lane` to
     a `y` across the field, from the hash), and when; the outcome.
  2. **Call**: the offense's play and the defense's scheme, the charted
     ones as they are, the rest chosen to suit the outcome (Q5). Each man
     gets a job from them.
  3. **Line up**: personnel, positions, the look (formation, box,
     backfield, men deep for the coverage, motion), on the hash.
  4. **Cast backward**: each beat that needs a cause gets a man before
     anyone moves (who forces him out, who makes the tackle, who blocks
     whom), with appointments (be here by then).
  5. **Simulate** all 22 forward tick by tick, one model: each man keeps
     his appointment, else plays his part in an event, else does his job,
     else goes to the ball, else keeps his space. Human acceleration,
     turning and top speed by build and position; the ball's man meets
     every beat.
  6. **Officials** (seven) in their spots, following the play and
     signalling.
  7. **Bake** into the strip: poses on every tick, the ball, flags, feats,
     failures, events.
- `ecs/systems/field.ts` already takes `drawingOf`; the scene gives one
  that calls the choreographer for the live state's down (from milestone
  1).

## The facts test

The one hard test, from milestone 0: `choreograph` over every real down in
the fixture, and for each one drawn, every hard fact met, with a short
tolerance where the record is soft (a spot to the yard, a lane as a third
of the field, a beat's time to a few ticks). It lists what it does not
draw yet without failing. Its list of facts grows with each kind of play
and is written in its own docstring.

## Milestones

Each lands green (`vp run verify`), with the facts test passing for every
kind drawn so far, its docs brought up to date (`docs/choreographer.md`,
the CLAUDE.md files, README), and Jon's look on the live field. Scrimmage
plays first, kicks next, rare plays last.

### 0. Fixtures and tools (no choreography) (done, 2026-12-18)

- [x] A fixture of real `Down`s on the web: `contract.json`'s 228
      partials filled by `fill.py` with refs `p1..`, written to
      `web/src/plays/downs.json` by a gen task (`vp run gen:downs`); a
      server test fails when it is stale, as for `openapi.json`.
- [x] `choreograph` returning null for everything, the facts test over the
      fixture (all unhandled), and the field's `drawingOf` wired to it.
- [x] `fb downs <ref>`: a built game's `Down`s as JSON (refs only, as the
      wire sends them), to a file outside the repo. For breadth and for
      finding a down Jon saw.
- [x] A contact sheet: a script that draws one down's strip through
      `view.ts` to a PNG (every N ticks, side by side), so the session can
      look at its own work.

As landed:

- `contract.py` writes the fixture (`python -m fb.nfl.contract`), a down
  per line (577 KB): each `{name, down}`, filled as season of its name
  (else 2023 with 22 men, else 2010), league builds by group, refs kept
  as `p1..`. `test_contract.py` checks it is current. The web reads it
  through `plays/fixture.ts`.
- `plays/facts.ts` checks so far: every named man has a track in his
  unit, each unit's count, seven officials, the snap at `SET` (none after
  a dead-ball foul), a timed down's length within `BEND` (1 s). It grows
  with each kind.
- `live/drawing.ts` choreographs a down once (keyed by game and seq);
  `LiveState.game` holds the game's ref for the seed.
- `fb downs REF -o FILE` writes `{game, downs}`, each down a `DownOut`
  with `lead` 0 (`sessions.downs_out`), and refuses a path in the repo.
- `node scripts/sheet.ts` (`--fixture NAME` or `--file F --seq N`) writes
  a PNG through `view.ts` (`plays/sheet.ts` lays it out, `scripts/png.ts`
  encodes, `scripts/resolve.ts` lets Node run the client's modules).
  Checked by hand on a stand-in strip; it says so when a down is not
  drawn yet.

### 1. The set, the snap, and the downs that end there (landed 2026-12-18, awaiting Jon's look)

- [x] Line up all 22 and the officials from the look and the personnel,
      on the hash; the set (`SET` ticks), the snap.
- [x] The simulation's first form: men move, turn and stride (with
      `players/motion.ts`), start and stop like people.
- [x] Draw: kneels, spikes, and fouls before the snap (the flag, the
      officials, the walk-off is the server's).
- [ ] Jon looks at lineups across eras and personnel (including a jumbo
      set and a dime defense) on the live field.

As landed:

- `men.ts` (group, build by weight, skin by ref), `lineup.ts`, `sim.ts`
  (accel and top speed per man, a facing at a time, strides by distance),
  `crew.ts` (seven officials, flags, the referee's signal), `anim.ts`,
  `geometry.ts`; `choreograph.ts` draws kneels, spikes, dead-ball fouls
  (not on kicks), and fouls after the whistle on those: 10 of the 228
  fixture downs. The ball's track is worked out from the lineup, not the
  simulation; that changes once a carrier moves (milestone 2).
- Facts added: the center has the ball till the snap; a kneel ends down
  on a knee with it; a spike's ball is on the ground at the whistle; a
  flag for each foul, at its time, at the man the record names.
- Q1's hold is in: `DownNow.whistle` is the strip's whistle
  (`live/drawing.ts` `createDrawings`, one cache for the field and the
  state); a play that comes before it is held (`LiveState.held`) till it.
- Lineups of every down can be seen with `sheet.ts --lineup`
  (`choreograph.setOnly`), drawn or not. `lineup.test.ts` checks every
  fixture down: each side of the ball, in bounds, no two men within
  0.9 yd (the QB under center aside), seven on the line, the QB by the
  formation, men deep by the coverage.
- Found by those tests: participation can list a man twice;
  `evidence.players` keeps him once (`contract.json`'s one such down
  fixed by hand). `build.VERSION` 78.
- Cost: median 1.5 ms a down, worst 6 ms.
- Not yet: pre-snap motion, a huddle, the U's modern spot in the
  offensive backfield, kick formations (milestone 5).

### 2. Runs

- [x] The run game: a scheme from the gap and the lane (zone, power,
      draw, sneak), blocks that hold with a man each, the back's patience,
      the carrier at his natural pace to the record's spot. (Schemes
      landed 2026-12-19: `run.schemeOf`.)
- [x] Defenders to the ball, by the angle that meets him; the record's
      tackler in the tackle; contact, held up and driven, the pile.
- [x] Draw: runs that end in a tackle in the field of play.

As landed:

- `script.ts` (a kind's plan: minds, ball, dead point; timed legs),
  `snapped.ts` (kneels, spikes, dead-ball fouls moved out of
  `choreograph.ts`), `run.ts` (`castRun`, `planRun`); `sim.ts` intents
  gained an arrive-by tick, a through point and the carry gait;
  `lineup.nearer`. 17 of 228 fixture downs drawn (the six handoff tackles,
  with and without a foul after the whistle).
- Schemes (2026-12-19): a sneak where the record charts one; else seeded
  among those the down allows: zone (the line steps to the play's side on
  a plain handoff; on a keeper or a jet the step put the line in the
  runner's way, so none there), power (the far guard pulls to the
  linebacker nearest the hole), a draw (inside only, its late handoff out
  of time the record has to spare). Over the fixture's handoffs at 40
  seeds each, 1 of 760 breaks a fact (a draw a hair over a yard short).
- One scheme only at first: the hole from the lane and gap (guard, tackle,
  end outside the last man on the line), the back's mesh by the formation,
  his patience and the drive from the time the record leaves. Zone, power,
  draw and sneak as distinct schemes are not drawn yet; nor is a QB run.
- Defenders: the named tacklers (recast nearer the spot when far) meet the
  carrier short of it and drive him to it; the rest keep off the ball then
  close in to make a pile. Angles are straight to the contact point.
- Timing that ignored acceleration left the back late and the tackler
  waiting behind him; legs are now timed with `run.runTicks`.
- Facts added: the named carrier holds the ball from the handoff to the
  whistle; the ball dies within a yard of the record's spot, on the
  lane's side; each named tackler is within 2 yd of it at the whistle.
- Cost: median 2.3 ms a down, worst 9 ms.
- [ ] Jon looks at runs on the live field (and the fixture sheets:
      `--fixture '2019 handoff tackle' --from 45 --to 400`).

### 3. Passes

- [x] The coverage from the look (man or zone, men deep, blitzers,
      rushers), routes that work together (the target's from the record),
      the pocket and the rush, pressure where charted.
- [x] The throw at its time to its spot; a catch, an incompletion (a drop,
      a throwaway, a contested ball as charted), an interception; the run
      after the catch on the same simulation.
- [x] Sacks and scrambles.
- [x] Draw: every pass down that ends in a tackle or an incompletion.

As landed:

- `pass.ts` (`castDropback`, `planDropback`), `tackle.ts` (the end of a
  carry after the ball: `finish`, the carrier's, tacklers' and pursuers'
  minds); `script.sharp` (a turn past 60 degrees slows a man).
  54 of 228 fixture downs drawn: catches, picks and incompletions, sacks and
  scrambles, with and without a foul after the whistle, a throwaway.
- Coverage: man when the look says so (the named tackler on the target),
  else zones with men deep by the coverage's name (a named tackler's zone
  just past the catch). Rushers: `look.rushers`, the named sackers and
  hitters first. A throw may fly 0.6 to 1.4 times its kind's speed to meet
  the target or fit the record (`players/ball.ts` speeds are slow for deep
  balls).
- Landed 2026-12-19 (the first two boxes): what the record charts of a
  dropback. A play fake to the nearest back who is not the target, the
  linebackers stepping up (none when the throw comes inside 0.9 s from
  the shotgun, 1.2 s from under center); out of the pocket, a roll toward
  the throw's side; a drop in the hands of its man, who goes straight to
  it (off a break he was a step or two from it) and is set, the ball at
  his feet; a contested ball with the nearest man in coverage who can be
  there going up for it, a catch then a leaping one with its star; a hit
  on the passer just after the ball leaves, the passer put down (QB HIT,
  its star); a screen's two nearest linemen out in front of it; the other
  routes a combination a side. A throwaway never names a target in the
  record, so it already went to the sideline: the roll is what it lacked.
- Still not: a deep pick with no return slow-walks to the record's
  whistle; `created` receptions are drawn as any catch; pressure with no
  hit is only the free rushers hurrying.
- Facts added: the throw leaves at the record's time (0.5 s, when not
  filled) and comes down at its spot and side; the man named in a catch or
  a pick keeps the ball to the whistle; an incomplete ball is nobody's and on
  the ground at the whistle; a sack dies at its spot, the offense's, the
  sackers at it.
- To look at: the scramble's carrier is held up a long while (up to
  `DRIVE`, as runs); the protectors stand where they were after the throw.
- Cost: median 3.7 ms a down, worst 11 ms.

### 4. The ends of downs

- [x] Out of bounds (someone forces him there), touchdowns, safeties, the
      celebration, the officials' signals.
- [x] Draw: runs, passes and scrambles that end this way; picks and their
      returns.

As landed:

- `tackle.ts` ends every carry, runs' too now: a tackle, out of bounds
  (the nearest foe forcing him, the record's spot where he crosses the
  sideline) or a touchdown (through the goal line, his side celebrating, the
  referee's signal). `endingOf`, `endAt`, `ended`.
- Runs: the quarterback's own when there is no handoff (or the man a direct
  snap goes to); a receiver or an end handed it runs a jet sweep from a few
  yards off the line on the far side (`castRun`: there is no pre-snap
  motion). A carry nobody stops goes at `BREAKAWAY` pace, and slows to fit
  only a length the record timed (Q1).
- Catches that go out place the catch nearer that sideline; a pick's spot is
  near the man who picks it, who may break on the ball as it is thrown.
- `Intent.accel`: a hit stops a held-up carrier harder than his legs could.
- 119 of 228 fixture downs drawn.
- Facts added: out of bounds, the ball crosses the sideline on its side at
  the record's spot and is out at the whistle; a touchdown, the side that
  scores carries it over the goal line by the whistle.
- Landed 2026-12-19 (the first box): a safety is a carry of the offense's
  that dies in its own end zone (`tackle.safetySignal`; the season has
  11, the fixture none), the referee's new signal for it (palms together
  overhead: `officials.ts`, in the lab's players page for Jon's look); out
  of bounds, the judge on that sideline stops the clock (the time out
  signal there already was).
- Still: the forcer is often a step behind rather than on him.
- Cost: median 3.8 ms a down, worst 13 ms.

### 5. Kicks

- [x] Field goals and tries (blocked kicks moved to milestone 6: a
      blocked kick is a loose ball).
- [x] Punts and kickoffs: coverage lanes, the return, fair catches,
      touchbacks, downed and out-of-bounds kicks (muffs and onside kicks
      moved to milestone 6, with the loose balls they are).

As landed:

- `kicks.ts`: `kickOf` takes a field goal or a try, and a punt or a kickoff
  that ends dead, in a fair catch, or fielded and carried to a tackle, out
  of bounds or a touchdown; `castKick` lines up each kick's units;
  `planKick` plays it. Returns end through `tackle.ts` like every carry.
- Field goals: the posts on the end line, a good kick between the uprights
  over the bar, a miss wide on the record's side, off an upright, the
  crossbar, or short. The clock stops as it passes the posts, so a timed
  one's whistle is there (or as late as the record), and the kick's speed
  is fitted to make it.
- Punts and kickoffs: the hang fitted (within 0.75 to 1.3 of the flight's
  speed) so what follows ends with the record; a returner under it, a fair
  catch signalled, a kickoff touchback kneeled; a downed punt downed by a
  gunner; a dead kick left to lie waits for the record's whistle. The
  kicker plays safety, and makes the tackle when the record names him.
- Facts: a kickoff's ball lies on its tee till the kick; a return's
  touchdown is the receiving side's.
- 149 of 228 fixture downs drawn. Cost: median 3.8 ms a down, worst 12 ms.
- Not yet: the officials' kick signals (touchback, fair catch); a held kick
  is not blocked by anyone in particular; the sheet script lets cells
  overlap at zoom 8 on deep kicks.

### 6. Loose balls, laterals and chains, and wiped plays

- [x] Fumbles and recoveries, laterals, a chain of them (the `chain`
      beats), muffs, blocked kicks, onside kicks; a play wiped by a
      live-ball foul (a plain play with the flag at the foul).

As landed:

- `loose.ts`: `looseOf` splits a down at its first break (a hit that
  knocks it loose, a muffed catch or snap, a blocked or onside kick, a
  pitch) into a base its own kind draws, untimed, and the rest (the chain
  included). `planLoose` plays the rest a stretch at a time (loose, held,
  pitch), each planned from where everyone is at its break: the plan so
  far is simulated to it. Whoever was in on a hit goes on with it.
- Plans now report their last carry (`Plan.carry`). `castLoose` recasts a
  named blocker onto the front and the named recoverer and hitters nearer
  (lineup `nearer`); the recoverer is brought in on the hit; the ball
  squirts his way; a hit lands when a named man is really on the carrier;
  a pitch waits (to just before the hit) for its man, who trails him; a
  blocker rushes the foot. A ball that ends the down rolls at a pace
  fitted to the record.
- Fitting: where the whole runs past a timed record, the base is planned
  again shorter (aimed at its hit for a hit or a pitch, at its length for
  a kick), up to three times. Not drawn: a loose down still more than a
  second off, a hit no named man makes, a pass whose named rusher-tackler
  cannot get there from the throw.
- Wiped plays: a plain handoff to a short gain, seeded, the flag at the
  man. A bobbled snap kept is no break (no juggle drawn yet).
- Also: a kickoff's clock starts with the kick (the run-up is in the set);
  a late tackler runs on to the ball instead of tackling the air, and a
  far one looks where he runs; a rusher the record has tackle goes for the
  catch at the throw; kick tacklers are timed from their lanes.
- Facts added or changed: the beats and the chain read in order; a man
  who gets the ball keeps it to the whistle only when nothing breaks after
  (else has it at some time); a fumble's and a lateral's man has it; a
  hit's men get to the ball or the man who had it; a fumble, muff or
  block leaves the ball loose; a down ended by a recovery dies at the
  record's last spot; out of bounds may be over the end line; a touchdown
  over either goal by the side whose goal it is.
- 213 of 228 fixture downs drawn. Not drawn: eight 2019 chains whose men
  have no positions (no quarterback found; plain such downs too: milestone
  8), a bad snap to a punter (its base run draws nothing: not looked
  into), the
  stripped punt return, the fumbled pick return and two chains (by the
  rules above), the bobble down, and a second-quarterback target (as
  before). Cost: median 4.4 ms, worst 59 ms (a chain simulates once per
  break).

### 7. Feats and failures

- [x] Where the simulation brings a man to the carrier before the cast
      allows, an event stops him (a block first; then a feat or failure),
      chosen as it is about to happen. The old plan's catalogue is a
      source of ideas (`plans/retired/strips-that-make-sense.md`), not a
      list to build.
- [x] Feats the record names (a sack, a pick, a breakup) get their star.

As landed:

- Measured first: in 82 of 213 drawn downs a man of the other side ran
  through the carrier before he was met (the simulation has no bodies
  colliding). `encounter.ts` wraps the plan's minds for each simulation
  (`loose.ts` plans its stretches through it too, so they agree): a foe
  the carry's `tacklers` do not name, about to be on the carrier (within
  2.2 yd, or 0.4 s at the rate they close, from 6 yd) before he is met,
  gets an encounter: a block by a mate within 2.5 yd; else, weighted,
  a missed dive, a bad angle (across behind him), a slip, or the
  carrier's juke, stiff arm, broken tackle or hurdle (where the carry
  goes on: 5 yd or 1 s more, or it scores or goes out; at most two a
  carry). What happens at him waits till the foe is within 1.4 yd. Men
  the record names, men stopped once and men busy at an act keep 2 yd
  off; the carrier bends round any unsent foe on his line, keeping his
  pace along it. A failure on a carry that scores is called out.
- `Carry` names its `tacklers`; `Plan.carries` lists a loose down's;
  `Plan.feats` carries the record's: the sack (its man, at the hit), the
  pick, the breakup (an incompletion's named defender). A base's feat is
  cut at its break.
- Facts added: a sack's and a pick's named man has his star; at most one
  failure called out, and only on a down that scores.
- Left: 28 of 213 downs still have an unsent foe within 0.6 yd of a
  moving carrier somewhere, mostly at the end of runs out of bounds,
  goal-line piles, and loose chains. The QB hit (the record's `qb_hit`)
  gets no star yet: nobody is drawn hitting him. Spin, pancake and lead
  block are not chosen. 213 of 228 drawn; cost median 4.8 ms, worst
  70 ms.

### 8. Breadth and cost

- [x] A script draws a whole season of downs from `fb downs` dumps: how
      many drawn, facts met, kinds still null, and the draw times against
      Q4's budget.
- [x] Nothing null; `docs/choreographer.md` describes the choreographer as
      it is. (Closed 2026-12-19: nothing null; 138 of the season's 45,841
      downs break a fact, triaged below as a floor.)

As landed so far:

- `web/scripts/season.ts` sweeps `fb downs` dumps (all 284 built games of
  2023, 45,841 downs, kept in the scratchpad, never the repo). First sweep:
  45,617 drawn, 43,253 meeting every fact. Now: 45,803 drawn (99.9%),
  45,019 meeting every fact (98.2%); draw time median 4.1 ms, 95th 7.7,
  worst 52.8 (budget 30 and 100).
- Fixes it found: no quarterback on the field (a fake from the kicking
  unit, a receiver as the only back): another man takes the snap, and a
  receiver handed it stands in the backfield, not as a jet sweep. A jet
  sweep's man goes in motion before the snap. A named tackler, breakup man
  or quick throw's target too far to get there in time trades spots with
  any back or receiver nearer, not only one at his position; a catch going
  out soon after is aimed near the sideline. A catch is no farther across
  than its target can run by the throw's time. A lineman who makes the
  tackle after a catch drops off the rush when the rush would leave him too
  far. Kick tacklers run to where they meet the return, not past it. A
  carrier running the wrong way when he gets it (a pitch) stops and turns
  before his carry is timed; an untimed run out of bounds gets room before
  its whistle. Sheds are timed from the blocker's real pace. The facts
  count a chain's touchdown. 223 of 228 fixture downs drawn.
- Second round: the season draws 45,839 of 45,841; 45,081 meet every
  fact; median 4.1 ms, worst 45 ms alone (a sweep beside `vp run verify`
  showed 136 ms: contention). A quarterback the record throws or hands it
  to lines up as a receiver and another takes the snap. A loose down that
  cannot be fitted runs long: Jon's rule for chaos plays, the story over
  the clock; the facts let a loose down run past its length, never short
  of it. A hit no named man quite gets on lands when one is nearest (within
  2.5 yd). A catch going straight out of bounds (within 6 yd downfield) is
  made on the way there, and `finish` counts the head start. A tackler on
  a catch sits 1.5 yd past it, not 3. Tried and dropped: timing tacklers'
  reach with acceleration (7 fewer tackler breaks, 27 more length ones).
  Still null: a scramble whose named hitter (a corner) is 13 yd off, and a
  kickoff return whose hitter is 22 yd off. The out of bounds spot fact
  rose from 27 to 39 between sweeps, unexplained yet.
- Third round: all 45,841 drawn; 45,097 meet every fact; median 4.0 ms,
  worst 71 ms. A kick's named tackler is timed from where he can really be
  when it is caught (7.5 yd/s from when he sets off: a kickoff's run-up, a
  gunner's snap, the rest at the kick); a punt's named tacklers are its
  gunners; a scramble's named tackler is always the nearest back of the
  defense.
- Fourth round: 45,218 meet every fact; median 4.4 ms, worst 78 ms. An
  incomplete throw may land up to 40 ticks before its man gets there; a
  catch on or over the goal line scores where it is made; a receiver
  handed it from the backfield runs as a back (only one on the line is a
  jet, meshing in front of a shotgun quarterback, with no patience); the
  cast aims a catch going out within the throw's lane.
- Fifth round: 45,231 meet every fact; median 3.9 ms, worst 66 ms.
  Receivers run at 9.5 yd/s (8.5 before), in the simulation and in the
  pass plan, which times its target and the men at the ball by their own
  top speed; the same for the defense's backs made no difference to the
  season and was left out. After a pick, the passing side's named tacklers
  are cast around where it was thrown, trading with any nearer receiver.
  Tackler breaks rose (150 to 160) and spot breaks (65 to 75) while length
  and throw time fell: not yet traced.
- Sixth round: 45,501 meet every fact (340 break one); median 4.2 ms,
  worst 72 ms. A run's time counts a stand at each sharp turn
  (`tackle.pathTicks`); a run out of bounds short of 8 yd bounces outside
  the edge on its side, and never waits when waiting makes it late. A carry
  over 15 yd runs at breakaway pace. A catch (or pick) going out is made
  near enough the sideline to get out in the time the record leaves
  (`pass.outCatchIn`), and a charted route is dropped when it leaves too
  little time for the carry after. Recasts for quick throws go by how far a
  man really runs from a stand by then (not a flat 7 yd/s); a breakup's man
  is recast toward where the ball comes down by its target; a lineman who
  knocks it down has it thrown near him when he cannot reach the target,
  and goes straight at it (no sitting deeper). A sacked quarterback drops no
  deeper than a step behind the spot. A pick's return is timed from the way
  its man came to the ball. Tried and dropped: holding a pick's return 24
  ticks for the gather (worse). Left: length 156 (very short downs, deep
  quick sacks, long catches), tackler 120 (catches, runs, picks, scrambles),
  spot 41, throw time 22 (throws under a second), out of bounds 30.
- Seventh round: 45,597 meet every fact (244 break one); median 4.0 ms,
  worst 68 ms. A tackler judges whether he is late at his own top speed (a
  lineman's is 6.5, not 8.5), and the hit stops him as hard as the carrier
  (he ran on through and ended 2 yd behind). A rusher the record has make
  the tackle after a catch is timed from where the rush takes him, his
  shed move standing, at his own pace and acceleration: shedding, dropping
  off the rush, and the not-drawn check all use it (`fromRush`). On a
  scramble a named tackler in coverage sits 4 yd past where it ends, not
  with his man deep. After a pick, a receiver who makes the tackle runs 4
  yd short of the throw, drifting toward it. A run's named tackler too far
  to get there by the record's time trades with any back or backer (a
  safety deep and wide on a short run made the down 1.5 s long). A catch
  going out of bounds counts the throw's real flight (it was 0.5 s for
  any), and far upfield is made on the run when his route already heads
  there; not for a throw charted to the middle. A man falling on a loose
  ball lands on it; a carrier's sidestep never takes him onto the sideline
  unless he is going out there; an unnamed man to force a catch out is the
  nearest not rushing. Tried and dropped: aiming a carrier going out 2 yd
  inside the line till near it (14 downs newly broken). Left open:
  `d959e05a6337 #59`, a deep in route caught 4 yd from the sideline that
  goes out 30 yd early (the across limit pulls the catch back out, he
  arrives moving outward and runs the line).
- Eighth round: 45,635 meet every fact (206 break one); median 4.0 ms,
  worst 73 ms. A catch with a run after it the way his route goes (within
  about 37 degrees) is made in stride when he is not there early; the run
  after a catch drifts across only as the time after it allows (a quick
  hitch wandered 3 yd sideways). A catcher runs a long carry or a score at
  his own top speed (9.5 for a receiver), not 8.3; not one going out, whose
  timetable then left him late. A throw away lands short of the sideline
  when the record's whistle leaves too little time for the flight. A kick's
  hang counts the return after it from a stand; a returner going out or
  scoring runs at his own top speed; a kick returned out of bounds is
  caught nearer that sideline when the time after its fastest hang is too
  short (most of these have the hash filled, so the record does not say
  where across). Tried and dropped: a carrier going out going flat out once
  late (it crossed short of the spot). Left: long punts whose gunner, at a
  corner's 8.5 yd/s, cannot be there when it is caught (they would need
  about 10); a catch made 2 yd past a tackle spot with no time to come
  back (`689ca3b3f8c5 #149`).
- Ninth round: 45,650 meet every fact (191 break one); median 4.0 ms,
  worst 65 ms. A named tackler in coverage after a catch sits just past
  where he meets the carrier, not just past the catch: on a screen tackled
  downfield he came in from deep to a spot short of the meeting, still
  running toward the line when the carry started, and overshot it by 4 yd.
  A passer whose throw is picked goes after the man with it (he stood in
  the pocket, so a passer named as the tackler was never there). Tried and
  dropped: a carrier going out allowing for his speed across (fixed 9,
  broke more than a dozen: where he crosses is a yard either way); the
  tackled carrier stopped hard (many runs rely on the slide to reach their
  spot).
- Tenth round: 45,670 meet every fact (171 break one); median 4.3 ms,
  worst 70 ms. A short throw may hang up to a second (`SOFTEST`) to wait
  for its man, so a quick throw leaves at the record's time: 1.2 s fixed
  17 of 21 throw-time breaks but floats a 10-yard pass, so 1 s (11 of 21);
  Jon may want to judge the look. A hitch's target is at his break in time
  to come back to the ball from a stand (his share of the time by distance
  left him too late to come back, so the ball came down where he was not);
  a catch made coming back is a carry that starts going the wrong way
  (`COMEBACK`), for carries that end in a tackle only (a catch that scores
  where it is made has no time to turn). That fixed 40 old breaks and made
  about 20 new ones, mostly catches now a second long; not traced yet.
- Eleventh round: 45,700 meet every fact (141 break one); median 4.2 ms,
  worst 49 ms. Short throws float up to 1.2 s (Jon: maybe those are
  lobs). A hitch's target does not come back (nor time his break for it)
  when the record has him gain ground within a second of the catch: he
  could not stop and turn in time (the round-ten regressions). Where a
  catch, scramble or return ends is timed by the tacklers' own top speed
  (`finish`'s `paces`), not 6 yd/s: fixed 30 long ones. Tried and dropped:
  the same for runs (broke 5 more than it fixed), tacklers timed from a
  stand (worse at any pickup; men in coverage are already moving), a
  tackled long carry no faster than its tacklers (no change). Loose balls:
  a man of the carrier's side named in the hit is not kept on it but goes
  for the ball, and named men ring it within 1.5 yd (a fixture fumble
  broke without it). About 9 new near misses (spot 1.2 to 1.4 yd short,
  tacklers chasing from behind on long gains), not traced.
- Triage at close (138; a scratch `triage.ts` beside the others sorts each
  broken down, then traces by hand):
  - Near misses, 78: every fact within half a tolerance again (length
    within 1.5 s, spot within 1.5 yd, tackler within 3 yd): length 39,
    spot 23, tackler 18. Fixing one tips a neighbour over; the floor.
  - The record cannot be met, 7 by a conservative check (its throw time,
    the fastest flight and the carry after already longer than its
    length), and more by hand: throws the record has leave 0.8 to 1 s
    after a shotgun snap (4), named men 30 to 40 yd off in a short down
    (a DE on a long screen, a corner across the field), fake punts the
    record calls a handoff to the punter (2), a 2.7 s end-around for 2 yd.
  - Steering, about 15: catches and returns going out run along the
    sideline at a shallow angle and touch it yards early (the three
    largest misses in the season, 25 to 60 yd, are this); aiming inside
    was tried in round seven and broke more.
  - Left, about 30, one or two of a shape: runs dying 2 to 3 yd short,
    pick tacklers of the passing side (a TE or WR) 5 to 9 yd off, kicks
    returned out of bounds, a few long incompletions and sacks.
  None of these blocks drawing: every down is drawn, and the facts test
  over the fixture passes. Worth a look if Jon sees one on the live field.
- Left, by the first round's sweep: 38 null (most of them chains with a fumble: a
  sack, a catch or a return fumbled; 7 catches whose named rusher cannot
  reach the tackle). Facts broken: length 309 (catches going out, long
  catches), a named tackler not at the ball 208 (runs, picks, catches),
  throw time 114 (a target or defender too far for a quick throw), the
  spot 103 (short runs), out of bounds side or spot 147, a sacker not at
  the ball 17, a score not reached 9.

## After this plan

`plans/second.md` (the rules), then `plans/third.md` (the lab's Downs
page).

## Working notes

- Git needs the passphrase in Jon's global CLAUDE.md. Suggest commit
  messages as one lead line and short bullets.
- Never use ports 8000 or 5173; a second stack goes on others with
  `FB_API_PORT` and a scratch database.
- No real names; `fb downs` dumps never go into the repo.
- Code, comments and tests never mention this plan or its milestones.
- After a compaction or two, bring Start here up to date and suggest a new
  session.

## Progress log

- 2026-12-18: plan written, with `second.md` and `third.md` behind it. No
  code changed.
- 2026-12-18: Jon took Q1-Q5 as recommended. Milestone 0 landed: the
  fixture, the facts test (0 of 228 drawn), the field wired, `fb downs`,
  the contact sheet.
- 2026-12-18: milestone 1 landed: lineups, the simulation, the officials;
  kneels, spikes and dead-ball fouls drawn (10 of 228); plays held till
  the drawn whistle; a repeated participation id dropped (VERSION 78).
- 2026-12-18: milestone 2 landed: runs that end in a tackle (17 of 228
  drawn); the kinds' plans split out of `choreograph.ts`. One run scheme
  so far.
- 2026-12-18: milestone 3 landed: dropbacks to a tackle or an incompletion,
  sacks, scrambles to a tackle (54 of 228 drawn); `tackle.ts` ends the
  carries after the ball.
- 2026-12-18: milestone 4 landed: out of bounds and touchdowns for runs,
  catches, picks and scrambles; quarterback runs and jet sweeps (119 of 228
  drawn). Safeties not drawn.
- 2026-12-18: milestone 5 landed: field goals, tries, punts and kickoffs
  that end clean (149 of 228 drawn). Muffs, blocks and onside kicks moved
  to milestone 6.
- 2026-12-18: milestone 6 landed: loose balls, laterals, chains and wiped
  plays (213 of 228 drawn); a loose down planned a stretch at a time from
  where everyone is; kickoffs timed from the kick.
- 2026-12-18: milestone 7 landed: encounters stop foes who reach a
  carrier too soon (a block, a failure, or his feat with its star; a
  scoring carry's failure called out); the record's sacks, picks and
  breakups starred. 213 of 228 drawn.
- 2026-12-18: milestone 8 under way: `scripts/season.ts` sweeps the 2023
  season (45,841 downs): 45,803 drawn, 45,019 meet every fact, median
  4.1 ms, worst 52.8 ms. Fixes to quarterback-less lineups, recasts, quick
  throws, kick tacklers, pitches and out of bounds timing; 223 of 228
  fixture downs drawn.
- 2026-12-18: milestone 8, second round: 45,839 of 45,841 drawn, 45,081
  meet every fact. Loose downs that cannot be fitted run long (story over
  clock); a quarterback thrown to lines up as a receiver; catches going
  out made on the way.
- 2026-12-18: milestone 8, third round: every down of the 2023 season
  drawn (45,841); 45,097 meet every fact; worst 71 ms.
- 2026-12-18: milestone 8, fourth round: 45,218 of 45,841 meet every fact
  (jets, goal-line catches, incompletions, sideline casts).
- 2026-12-18: milestone 8, fifth round: 45,231 of 45,841 meet every fact
  (faster receivers, pick tacklers cast near the throw).
- 2026-12-19: milestone 8, sixth round: 45,501 of 45,841 meet every fact
  (sharp turns timed, outs near the sideline, breakaways, recasts by reach,
  shallow sacks).
- 2026-12-19: milestone 8, seventh round: the season's dumps made again;
  45,597 of 45,841 meet every fact (244 break one, from 340); all drawn;
  median 4.0 ms, worst 68 ms. Tacklers at their own pace and stopping on
  the hit, rushers timed from the rush, scramble and pick tacklers placed
  near the ball, run tacklers recast from any back, outs timed by the
  flight, sidesteps kept off the sideline.
- 2026-12-19: milestone 8, eighth round: 45,635 of 45,841 meet every fact
  (206 break one); median 4.0 ms, worst 73 ms. Catches in stride, carriers
  and returners at their own top speed, throwaways and out-of-bounds
  returns placed to fit the record's time.
- 2026-12-19: milestone 8, ninth round: 45,650 of 45,841 meet every fact
  (191 break one); the fixture test's timeout raised to 15 s. Catch
  tacklers sit where they meet him; a picked passer chases.
- 2026-12-19: milestone 8, tenth round: 45,670 of 45,841 meet every fact
  (171 break one). Soft short throws; hitches timed to come back.
- 2026-12-19: milestone 8, eleventh round: 45,700 of 45,841 meet every
  fact (141 break one). Tacklers timed at their own speed; no come-back
  when the record leaves no time to turn; throws float up to 1.2 s.
- 2026-12-19: milestone 8 closed: 45,703 of 45,841 meet every fact (138
  break one); median 4.0 ms, worst 48 ms. Untimed free carries planned
  under top speed (pick-sixes that fell short of the line). The rest
  triaged (see the round notes).
- 2026-12-19: the open code boxes of milestones 2 to 4 landed. Runs:
  `schemeOf` (zone, power, draw, sneak). Dropbacks: play fakes, rolls out
  of the pocket, drops (a new fact: a drop comes down at its target),
  contested balls and leaping catches, hits on the passer, screens with
  linemen out front, route combinations. Ends: the safety signal (new
  official art) and the sideline judge stopping the clock out of bounds.
  Season: all 45,841 drawn, 45,701 meet every fact (140 break one; 138
  before, with one fact fewer); median 4.4 ms, worst 60.5 ms. Over the
  every-fifth-game sample: 650 of 719 charted fakes drawn, 351 of 359
  hits on a thrown ball starred (308 land within reach), 255 of 260
  contested catches leaping. Left open: Jon's looks.
