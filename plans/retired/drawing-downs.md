# Plan: drawing each down (PlayCall and ActionStrip)

Retired 2026-12-16 (build v57; it was `plans/current.md`). Every milestone
is done: 2023 draws 100% of its downs, 97.1% clean. Left open when retired:

- Jon's look at the chained downs in the lab, one at a time (search
  `chain`); what he finds goes in a new plan.
- A man an evasion feat gets by (a stiff arm) can arrive well before it and
  run beside the carrier till it.
- A free kick after a safety is still skipped (none in 2023).
- In a sample of 3,000 of 2023's downs, 20 break the drawing rules, all
  marginal (see the log's last entries).

Decisions here are Jon's (2026-12-13 on); change them only with him.

## Start here (next session)

Milestone 1 is done and committed (lab page Downs, `?page=downs`). Next is
milestone 2, the server side. Suggested order:

1. Read `server/src/fb/nfl/CLAUDE.md` (the no-real-names rules) and
   `capture.py`, `transform.py`, `build.py`.
2. ~~Capture participation and FTN~~ done: rows carry `part_*` and `ftn_*`
   (see `capture.py`'s docstring). Games captured before this need
   `fb select` again to gain them.
3. ~~Roster height and weight~~ done: `RosterEntry.height` (in) and
   `weight` (lb); a re-select fills them on old entries.
4. ~~Evidence~~ done (`server/src/fb/nfl/evidence.py`, shapes in `call.py`).
   ~~Team tendencies~~ done (`tendencies.py`). ~~Completion~~ done
   (`complete.py`). ~~Contract test~~ done (`contract.py`,
   `web/src/plays/contract.test.ts`). ~~Hash chaining and duration~~ done
   (`plan.py`, build v4). ~~The PlayCall in the timeline~~ done
   (`PlayOut.call`, `Alignment.player`). ~~Dev-only endpoint~~ done
   (`lab_api.py`; the lab's Downs page draws the contract's real plays).
   ~~FTN credit~~ done (help's Data section, README). ~~The audit
   measure~~ done (`fb audit --season N` counts downs; 2026-12-14).
   Milestone 2 is done but for the fill item under milestone 1. The 2023
   timing gap is mostly closed (94.6% clean; see the log). Now:
   milestone 3 and the milestone 2 fill are done. Milestone 4 (feats of
   heroism) is done (build v56). Milestone 5
   (kicks) is done but for onside kicks and squibs, now rare plays: 98.4%
   of 2023's downs are drawn. Fumbles fallen on, by either side, are done
   too (99.2% drawn). The Later list and the last skipped downs are done
   (build v54: 2023 draws 100%, nothing skipped). Next (Jon, 2026-12-16):
   Jon looks at the chains in the lab (search `chain`), one at a time; then
   the polish below.

Done since, in the lab and the choreographer (see the log, 2026-12-13):
players keep their own space (`plays/crowd.ts`); spare zone defenders
bracket; the Downs page camera centres on the ball and fits everyone when
it can; 640x360 stays (Jon), with off-screen pointers (`ui/offscreen.ts`);
zoom 5, 8, 16 px per yard with a dithered cut (`gfx/dither.ts`); the
ball carrier is circled by an orbiting arc and football and enshrined in
a gold halo with a breathing glow (`players/possession.ts`,
`lab/compose.ts` `createGlow`; a named exception in pixel-art.md). For
milestone 3 these move from the lab into the game's Pixi scene (the glow
becomes a Pixi filter). The Downs page keeps a `frame=960` choice for
comparison; Jon may want it removed.

Code map for the client side:
- `web/src/plays/`: `call.ts` (the PlayCall), `formations.ts`,
  `choreo.ts` (call to strip; `resultOf` decides line bouts),
  `line.ts` (the struggle), `strip.ts`, `examples.ts`, and tests.
- `web/src/lab/downs.ts`: the lab page.
- `web/src/players/`: poses, sprites, motion, ball, officials (art rules
  in `docs/art/pixel-art.md` section 12).

Polish noted, not done:
- ~~A designed QB run (sneak, keeper) has no carrier in the choreographer;
  completion draws it as a quick scramble.~~ (2026-12-16: still a quick
  scramble, but with no drop: he goes from where he took the snap; a
  sneak goes beside the center and never weaves. Build v57.)
- (2026-12-16, Jon: the story first. The 2.9% left (median +1 s, worst
  +12 s) have their text and score held by the client till the drawn
  whistle: `DownOut.whistle`, `live/state.ts` `held`; the clock still stops
  at the record's.) 2023 downs that still end later than the record (4.8% of drawn, by
  `fb audit`): scrambles (19% of them) and interceptions (25%) the most;
  a tackler too far to bend toward the spot; a carrier the record has
  faster than flat out (often bad `end_clock_time`); sacks (`bring`
  doesn't touch them yet).
- (2026-12-16: a fresh sample of 3,000 of 2023's downs broke the rules in
  30; now 19, all marginal: speeds 10.5 to 13.3, idles 2.0 to 2.9 s,
  linemen in bouts close for 16 to 26 ticks; see the log.) In 3,000 real
  plays, 3 have someone over 10.5 yd/s and 8 someone idle
  over 2 s (safeties and the QB pinned at a sideline, a rusher on a long
  sack); a record that names the intended receiver as the tackler after an
  interception still has him a long way off.
- ~~After a sack or tackle, the tackler stays on his feet; the QB is down
  only briefly before getting up.~~ (2026-12-16: the tackler or sacker
  goes down with him and is up first; both lie there longer.)
- ~~Defense in the incompletion: the pass defender runs straight to the
  ball.~~ (2026-12-16: the defender on a breakup already shadowed his man;
  now only the three meant to be nearest a throw break on it, the rest
  drift toward it.)
- Open: a man an evasion feat gets by (a stiff arm) can arrive well before
  it and run beside the carrier till it (one in the 3,000 sample, over the
  glued rule).

## Goal

Draw every down from snap to whistle with the overhead players
(`web/src/players/`, `docs/art/pixel-art.md` section 12): deep variation, each
team consistent with itself, never contradicting the historical record
(result, yards, spots, who did what, how long it took).

## Evidence

All of it is nflverse, matched by `game_id` and `play_id`. Store ids and codes
only: real names never reach the DB (`server/src/fb/nfl/CLAUDE.md`).

| Source | Seasons | What it gives a down |
|---|---|---|
| Play-by-play (stored now) | all | situation, `xpass`, `shotgun`, `no_huddle`, dropback, scramble, kneel, spike; `pass_length`, `pass_location`, `run_location`, `run_gap`, `air_yards`, `yards_after_catch`, `yards_gained`, `out_of_bounds`; every result flag; ids of passer, rusher, receiver, tacklers, sacker, QB hitters, pass defender, interceptor, forcer, recoverer, kicker, returner, fouler; `penalty_type`, team, yards, `no_play`; `end_clock_time` |
| Participation | 2016+ | the 22 player ids on the field, formation (shotgun, under centre, pistol), both personnel groups, defenders in the box, pass rushers; on dropbacks, time to throw, pressure, the target's route, man or zone and the coverage shell (about half) |
| FTN charting (CC-BY-SA, credit required) | 2022+ | play action, RPO, screen, motion, trick play, starting hash, QB location and out of pocket, backfield and box counts, blitzers, throwaway, drop, contested ball, catchable ball |
| Rosters | all | position, plus height and weight for the build (not kept yet) |

Fill rates were measured over every row, kicks and timeouts included; on
real snaps they are higher. Participation 2024+ is nearly complete.
Tracking data (Big Data Bowl) is left out, because its terms are unclear.

**What can be derived:**
- The catch spot is `air_yards` and the tackle spot is `yards_gained`. Left,
  middle or right comes from the location fields.
- The throw happens at the time to throw.
- The listed tackler has to reach the spot.
- Pre-2022, the hash comes from chaining plays: each play starts where the
  last one ended, and out of bounds puts the ball on that side's hash.
- When the clock stopped at the whistle, the clock runoff is the play's length.

**What is unknown:** where players lined up, and every route but the target's.
These are always filled.

**Accepted live-ball fouls** (holding, offensive pass interference) wipe out
the play: it becomes `no_play` with 0 yards, so what happened is unknown and
gets invented.

## How a snap is really decided

1. The situation.
2. The offense picks its personnel. If it substitutes, the officials hold the
   snap until the defense can match.
3. The defense picks its personnel to match.
4. Both call their plays, at the same time. The offense calls formation and
   play (run, pass, play action, RPO, screen); the defense calls front,
   coverage and pressure from the situation and personnel.
5. At the line: motion and shifts, the defense adjusting its strength and
   rotating its coverage, and the QB's audible against the box count.
6. The snap.

Completion makes its choices in this order. The outcome constrains each one
(a sack needs a dropback; victory formation only on a kneel; no jumbo package
for a deep bomb).

## Decisions

- **Capture both** participation and FTN. Credit FTN in `web/src/ui/help.ts`
  and the README.
- **Partial, then complete.** Every play starts as a partial PlayCall: facts
  where known, gaps elsewhere. One completion step fills the gaps so the play
  reaches the known outcome. This one path serves every era and the lab's
  hand-written plays.
  - Each field records its provenance (fact or fill). The lab shows it; games
    don't.
  - When labels conflict, the outcome wins.
- **The server plans, the client draws.** Completion is Python, run at build
  time, seeded by game and play so every viewer sees the same play. The
  complete PlayCall goes in the timeline. TypeScript expands it into the
  ActionStrip. The lab completes partial calls through a dev-only endpoint.
- **Team style** comes from the team's real measured tendencies for that
  season. Before 2016, it comes from play-by-play tendencies plus era
  defaults.
- **Fouls:**
  - A pre-snap foul cuts the strip at its moment.
  - A post-play or dead-ball foul adds a flag after the whistle.
  - An accepted live-ball foul gets a modest invented play, the flag at the
    foul, and the walk-off.
- **Duration.** A real live time is a fact the strip must fit. When the
  timeline has only its 4.7 s default, the plan's natural length wins and the
  timeline is rebuilt to match (bump `build.VERSION`).

## Shapes (draft; settle in milestone 1)

- **PlayCall**, in order:
  - situation;
  - offensive personnel and formation, the alignment (each player's spot) and
    motion;
  - concept (run, pass, play action, RPO, screen, kneel, spike, ...) and each
    player's assignment (route, block, carry, protect);
  - defensive personnel, front, coverage, rushers and assignments;
  - **beats**: snap, handoff or throw, catch, contact, tackle, whistle, flag.
    Each beat has a time and a spot.
  - Every field carries its provenance.
- **ActionStrip**:
  - one track per actor (22 players, 7 officials, the ball);
  - each track is keyframes of time, x, y, facing, state, hand and ball (held,
    or the flight kind);
  - plus events (flag, whistle, signal, cut-short).
  - The keyframes pass through the beats exactly; everything else is
    interpolated.
  - States are the `StateName`s and `OfficialStateName`s already drawn; ball
    flights are `FLIGHTS`.
- **As built (milestone 1):** the strip is baked per 60 Hz tick, not
  keyframed: the choreographer plans legs (arrive at a point on a tick, or
  follow a moving target) and acts (explicit states), then simulates each
  actor tick by tick with the playground's turning, cut and gait rules.
  This keeps scrubbing free and the drawing exact. A down is about 300
  to 500 ticks × 29 actors.
- **Sampler** (pure): `(strip, t)` gives every actor's pose and the ball.
  Rendering only draws what the sampler returns.
- **Coordinates**: yards on the field, x along it and y across. Pixels are the
  renderer's business.

## Milestones

### 1. Lab first (TypeScript only) — done and committed 2026-12-13

- [x] `PlayCall` and provenance (`facts` paths) in `web/src/plays/call.ts`;
      formations in `formations.ts`; `ActionStrip` in `strip.ts`
- [x] Choreographer `choreo.ts`: a complete PlayCall becomes an
      ActionStrip (pure)
- [x] Sampler: `sample(strip, tick)` (pure)
- [x] Hand-written complete calls (`examples.ts`):
  - [x] run inside for a gain, run outside, run for a loss
  - [x] completion short, completion deep, incompletion, interception
  - [x] sack, scramble
  - [x] kneel, spike
  - [x] a false start, cut short
- [x] Lab page Downs (`?page=downs`, `src/lab/downs.ts`): pick a play;
      play, pause, step, scrub, slow motion, `tick=N` links; the call
      shows each field as fact or fill
- [x] Tests (`plays.test.ts`): beats hit exactly (tackle spot and tick,
      handoff, catch, sack); nobody over 10.5 yd/s; only drawn states and
      frames; the holder's drawing shows the ball; same call, same strip;
      in bounds unless the play goes out
- [x] Jon's review: looks good, committed; the line was too static (2026-12-13)
- [x] The struggle on the line (`line.ts`): each engaged pair wrestles as
      one body (sumo), with surges, the hit, twists, rush moves, crowding
      between pairs, and a spring that releases on plan; four new poses
      (drive, anchor, rushMove, offBalance)
- [x] Jon's look at the line: good; but the sacker never engaged (2026-12-13)
- [x] Decided bouts: the result of a one-on-one follows from the beats.
      The sacker and any blocked tackler engage, tip the struggle,
      unbalance their man and break through toward their target; a block
      marked `finish: 'pancake'` drives its man back and puts him down
- [x] Jon's look at decided bouts: good, committed (2026-12-13)
- [x] Milestone 2 fill: infer more results from the record (a pancake on
      a long run; a rusher winning without a sack when `qb_hit` or
      `was_pressure` says so; a beaten blocker who grabs, for holding)
  - [x] F1 a run of 10 yd or more has the block on the lineman nearest
        the hole won outright, never against the tackler (2026-12-14:
        `complete.pancake`, build v12)
  - [x] F2 a rusher beats his man and reaches the passer as he throws
        (`qb_hit`), or closes on him (`was_pressure`), without a sack
        (2026-12-14: a `pressure` beat; lab pass-hit, pass-pressure)
  - [x] F3 a holding foul on a blocker: beaten, he grabs his man
        (2026-12-14: a `grab` pose; lab example holding; build v13)

### 2. Server: evidence and completion (Python)

- [x] Capture participation (2016+) and FTN (2022+) into the stored source,
      ids and codes only; the leak test still passes (2026-12-13)
- [x] Keep roster height and weight (for the build, and each lineman's strength in the line struggle) (2026-12-13)
- [x] Evidence: play rows become a partial PlayCall with facts marked
      (`call.py`, `evidence.py`, 2026-12-13; Jon to look at the shape)
- [x] Team tendencies per team and season (personnel, formation, shotgun,
      run gaps, pass depth and side, coverage mix, blitz rate); era defaults
      for pre-2016 (`tendencies.py`, `teamstyle`, `era.json`; 2026-12-13)
- [x] Completion: seeded, in the real decision order, constrained by the
      outcome (`complete.py`, `formations.py`; 2026-12-13, Jon to look)
- [x] Contract test: completed real calls drawn by the real choreographer;
      stale when completion changes (`contract.py`, `vp run gen:plays`; 2026-12-13)
- [x] Hash chaining pre-2022; duration rules; rebuild the timeline when the
      plan sets a play's length (`plan.py`, `build.plans`, v4; 2026-12-13)
- [x] PlayCall in the timeline (`wire.py`; `vp run gen:api`; 2026-12-13)
- [x] Dev-only endpoint: post a partial PlayCall, get it back completed (`lab_api.py`; 2026-12-13)
- [x] FTN credit in `ui/help.ts` and the README
- [x] `fb audit`-style measure: how many plays complete cleanly per season (2026-12-14)

### 3. Live games

Decided with Jon (2026-12-14): **the call goes out at the snap** (a
`snap` message; the client holds one down's outcome for its few seconds,
never a later play; the text still lands at the whistle). **The field
fills the 640x360 screen, the HUD over it** (score and situation top left
on an ink backing; the feed cut to its last few lines, bottom left).

Defaults chosen (change with Jon): the snap message leads the snap by the
strip's 45 pre-snap ticks, so players are seen set; after the whistle the
strip plays out its 150 ticks, then holds; the next down cuts in with the
zoom dither. Home attacks right in Q1 and Q3, left in Q2 and Q4 (OT
right): a down going left is turned half round (positions and facings,
never the art). Zoom opens at 16, minus and plus as in the lab. The glow
waits for a Pixi filter (its own slice).

- [x] S1 server: a `snap` moment and message (the call, its seq, the
      lead to the snap); a join carries the latest down (under way, or
      its end held);
      the call leaves `PlayOut` (smaller joins); leak test covers it
      (2026-12-14)
- [x] S2 web: the down drawing moves out of `lab/downs.ts` into shared
      pure code (frame compositing without DOM; camera path; sprites,
      markers, ring, halo and pointers for a tick at a zoom); the lab
      draws through it, unchanged (2026-12-14)
- [x] S3 web: live state keeps the down in progress; a field system
      draws it into a Pixi texture behind the HUD, on the session's
      speed; keys minus and plus zoom (help lists them); HUD reflowed
      (2026-12-14)
- [x] Jon's look at the live game (2026-12-14: snaps were dropped,
      fixed; downs the field cannot draw are marked by a celebration)
- [x] Draw each play from its strip at 16 px per yard, with the camera
      on the ball (fitting every player when it can) and pointers for
      players out of sight (the Downs page does both) (2026-12-14)
- [x] Markers at 5 and 8 px per yard follow the same strip (2026-12-14)
- [x] The strip runs on the timeline's live span, then the whistle
      (2026-12-14: measured on 2019_18_MIN_NO, every drawn down's whistle
      lands with its text; a no-play foul's text lands at its snap)
- [x] Between downs and in breaks (Jon, 2026-12-14): down time is shown
      for what it is, and shortened by kind in the session (not the
      build); the clock is stopped through every cut, so it stays true.
  - [x] D1 every stop is one period of down time with a kind (stated
        break, else the stop's reason; a guessed TV break names only an
        unknown stop), sent as `downtime` start and end; each session
        cuts each period to 10 s (`pacing.DOWNTIME_MAX`) out of its
        middle, keeping the second before the snap; short by default,
        T for full length; the HUD names it (2026-12-14)
  - [x] D2 a clear label over the field for the down time under way
        (2026-12-14: a banner, m6x11 at 2x in flame on ink with a rule,
        centred above the players; the HUD line it replaces is gone)
  - [x] D3 players walk off the pile and mill around the new spot
        (2026-12-14: plays/aftermath.ts; officials still stand)
  - [x] D4 the max holds in real seconds at x2, x4... (scaled by speed,
        remapped on a speed change)
- [x] The carrier's glow in the game (2026-12-14: a sprite, not a filter)

### 4. Feats of heroism

Story, not simulation (Jon, 2026-12-14): we take the known facts and
concoct a strip that fits them. Motion is authored to tell the story
(he falls away behind; he meets the carrier here, then), never left to
emerge from rules of pace or reaction, or the story stops fitting the facts.

Decided with Jon (2026-12-14; daydreams.md): a feat is one player's
effort that makes the play. It shapes motion between beats, never the
outcome: every beat still lands on its tick and spot. Feats come from the
record where it says so (long yards after the catch, a pass defended, a
tackle for loss, a hit on the passer), else sometimes as a fill, marked.
The pancake (F1) and the rusher's win (F2) are the first. Each feat shows
its effect, then a pulsing star pops out with a label naming it; only a
feat that made the play gets the star (a pancake on a 20 yd run, not on
every 10). Effects keep the art rules (palette, alpha 0 or 1).

- [x] Each player's own top speed, from build, weight and his ref (the
      same man is always the same speed), so chasers spread out
      (2026-12-14: `Alignment.speed`, `complete.top_speed`, build v14)
- [x] Bursts: to tackle (a chase-down from behind) and to evade; the
      PlayCall carries `feats` (kind, by, from, to), choreo.ts shapes
      motion by them; wind streaks
  - [x] B1 the carrier's burst on a gain of 20 yd or more, with wind lines
        (2026-12-14: `Burst` feat, `choreo.paced`, plays/feats.ts; v15)
  - [x] B2 the chase-down: a tackler from behind bursts to make the tackle
        (2026-12-14: build v16; hidden in a crowd until the chasers note)
- [x] The star and the label over the player when a feat ends
      (2026-12-14: plays/feats.ts; bursts only, the feats there are)
- [x] Pancakes and hits as feats, so they get the star when they make
      the play (a pancake on a run of 20 yd or more, a sack's hit)
      (2026-12-14: `Knockdown` feat; build v18)
- [x] A star the camera has left: a QB HIT lands as the camera follows
      the ball downfield, so it is off screen (Jon, 2026-12-16: pinned
      inside the frame's edge, clear of the pointers: `offscreen.pinned`)
- [x] More kinds: ~~spin~~, ~~stiff arm~~, ~~hurdle~~, ~~cut (juke)~~, ~~broken tackle~~, ~~diving~~
      and ~~one-handed~~ and ~~toe-tap~~ catches, ~~a leap over a defender~~ (the
      leaping catch, v20), a ~~diving breakup~~, ~~a leaping interception~~, ~~a
      shoestring tackle~~, a ~~swim~~ or ~~spin~~ past a blocker, ~~escaping the
      pocket~~, ~~a dive~~ or ~~reach~~ over the goal line, ~~a lead block in space~~
      (2026-12-16: the rusher's spin and the reach, build v56)
- [x] Evidence: which record fields name a feat (check what capture.py
      keeps); fills for the rest, rare (2026-12-14: `Moment`; build v20.
      Named by none: stiff arms, broken tackles, spins, hurdles; so fills)
- [x] A diving breakup pose (the breakup is starred, drawn with batDown)
      (2026-12-14: diveBat; build v24)
- [x] Chasers who catch a carrier they may not tackle (Jon, 2026-12-14).
      Lab: `real=2023 throw interception touchdown foul`: the interceptor
      runs 73 yd in about 10 s (~7 yd/s, the record's time), and the RB
      (8.97), QB and TE (7.3 to 7.5) catch him and run beside him, within
      2.5 yd, for 9 to 10 s each, one of them in front, to the touchdown.
      `pursue` / `convoy` run at top speed to a `near` radius and then
      hold, since only the record's tackler may bring him down. Jon's idea:
      a feat; the one who catches him is stiff-armed (the pose exists) and
      trips and falls. Also: a pursuer the carrier outruns on paper should
      lose ground, and one who can't tackle should take a losing angle
      rather than sit on him.
- [x] The stiff arm: a chaser who does catch the carrier is stiff-armed
      and trips and falls (Jon's idea in the chasers note); a feat.
      (2026-12-14: `StiffArm` feat, a fill; build v19)

### 5. Kicks

2023 has 9,672 of them (`source.season_rows`): kickoffs 2,838 (2,076
touchbacks, 607 returned, 94 fair caught, 2 onside), punts 2,352 (1,002
returned, 676 fair caught, 268 downed, 227 out of bounds, 173 touchbacks,
6 blocked), field goals 1,107 (950 made, 138 missed, 19 blocked), extra
points 1,243 (1,187 good), two-point tries 132. The record keeps their
numbers and ids (kick distance, return yards, kicker, punter, returner,
the flags); `evidence._skip` skips them all today. Smallest first, each
its own formation, beats and poses:

- [x] Two-point tries: a run or pass from the 2 (2026-12-14: build v31)
- [x] Field goals and extra points: the snap to the holder, the hold, the
      kick, the ball through the posts or not (2026-12-14: build v32);
      blocked kicks wait for rare plays
- [x] Punts nobody returns: the long snap, the punt, coverage; fair
      catch, downed, out of bounds, touchback (2026-12-14: build v33)
- [x] Punt returns (924 in 2023): the catch, the return, coverage
      tackling him; a returner's carry like an interception's
      (2026-12-14: build v34)
- [x] Kickoffs: the kicking line, the kick, coverage and return,
      touchback, fair catch (2026-12-15: build v35); onside kicks and
      squibs moved to rare plays

### Later

- [x] Rare plays: laterals, blocked kicks run back, scored or safeties,
      a deep kickoff the kicking team gets back (2026-12-15: builds v42 to
      v54). Fakes are drawn as the run or pass they became, not as fakes;
      a free kick after a safety is still skipped (none in 2023)
- [x] Blocked kicks fallen on (2026-12-15: build v43)
- [x] Onside kicks and squibs nobody runs back (2026-12-15: build v42)
- [x] Fumbles the offense keeps (recovered, or out of bounds)
      (2026-12-15: build v36)
- [x] Fumbles the defense falls on (2026-12-15: build v37)
- [x] Fumbles returned (2026-12-15: build v38)
- [x] Kick returners stripped on the return (2026-12-15: build v39)
- [x] Muffed punts (2026-12-15: build v40)
- [x] Fumbled snaps (2026-12-15: build v41)
- [x] Punt muffs picked up and run back (2026-12-15: build v44)
- [x] Snaps bobbled and gathered in before a throw (2026-12-15: build v45)
- [x] One lateral after a catch, a run or a scramble, and its man's fumble
      (2026-12-15: build v52); not more than one, nor after a pick
- [x] Handoffs and pitches fumbled at the exchange; punt-formation snaps;
      kick fumbles lost after a return (3); returners who drop it unforced
      on the run (4); kickoffs had no muffs in 2023 (2026-12-15: builds
      v50 to v54, the chain)

## The last skipped downs: best stories (decided with Jon, 2026-12-15)

The record is low fidelity, sometimes self-contradictory; we tell the best
story that fits it, never what really happened (unrecorded). Rules:

- Outcome first. Hard: who ends with the ball, where the next snap is,
  score, clock, each named man in his role. Soft: middle legs (one
  recovery's or one lateral's yards), bent to fit, with a note.
- Where the row cannot place the end (yards gained zeroed on a turnover),
  the next play's line of scrimmage does (plan.py has them in order). No
  description parser; no LLM anywhere: deterministic code over fields.
- Failures beside feats: a stumble, a slip, a man jammed or knocked off his
  feet, a ball off a teammate; a story may invent one to meet the record,
  and the viewer sees it called out as a feat is.
- Chaos plays: the story over the clock: believable speeds, a note when
  past the record's length.
- Men the record does not name (a second lateral's): whoever fits best.

The 45 left in 2023 (and 19 in 2019's proposed games), in order of work:

- [x] A. A try kicked, then wiped by a foul (no play): the kick drawn, the
      foul noted as on any kick (10) (build v53)
- [x] B. Blocked kicks run back, kept, scored, or out of the end zone for a
      safety (31) (build v53)
- [x] C. Snaps fumbled that the snap path did not take: a direct snap to
      another man (a wildcat), out over a sideline (12) (build v53)
- [x] D. Punt-formation snaps gone wrong: bobbled then punted, past the
      punter and fallen on, bobbled and run (4); a passer stripped who
      picks it up and throws, told as a bobble with his stripper on him (1)
      (build v54)
- [x] E. Failures: an unforced fumble is a stumble, called out over him
      (`Stumble`; the rest of the catalogue stays in daydreams) (build v54)
- [x] F. Two fumbles through different hands; a muff, a return, a fumble (8)
      (build v54: the chain)
- [x] G. Several laterals (told as the one the record names); a lateral
      after a pick; a fumble recovered and pitched or handed on (7) (build
      v54: the chain)

## Progress log

- 2026-12-13: assessed the evidence and the decision order; decisions taken
  with Jon; plan written.
- 2026-12-13: milestone 1 built.
  - **New poses:** `drop` and `pocket` (`poses.ts`), because no state had
    the QB moving or set with the ball at his chest.
  - **Exchange timing** comes from the frames (`ballMoment`: the tick the
    ball shows or leaves in a pose), so a handoff, throw or catch lands
    on its beat.
  - **Engaged players** stand 1.4 yd apart (centre to centre); closer and
    the sprites cover each other.
  - **Known simplifications:**
    - pursuit is a chase with lead, stopping short;
    - man coverage is a shrinking cushion;
    - a pass defender runs straight to the ball;
    - unpaired rushers hover 1.8 yd from the QB;
    - officials follow the ball (wings along their sideline, deep ones
      7 yd beyond it), then signal: touchdown, incomplete, first down or
      spot.
  - **Camera:** at 16 px per yard the 360 px camera shows 22.5 yd of
    width, so wide receivers start off screen; the game camera will need
    its own framing rules (milestone 3).
- 2026-12-13: the line struggles. Jon's choices: four new poses; visible
  movement within half a yard and 45 degrees; strength by build now, from
  real roster weight in milestone 2. Model notes in `line.ts`; the sources
  are the Bath scrum force studies (Preatoni et al.: the hit, then a
  sustained, wobbling push) and the social force model (Helbing and Molnar
  1995: crowding pairs push apart). Mix across the examples: the hand
  fight is the most common pose, then drive and anchor; off balance and
  rush moves now and then.
- 2026-12-13: decided bouts. `resultOf` in `choreo.ts` turns the beats
  into who wins each bout, when it tips (about 0.6 s before the parting)
  and which side the winner goes (toward his target). The plan moves
  both players apart, and the physics adds a push to the winner, a twist
  his way, and forced poses: the winner swims or drives, the loser is
  off balance. An unblocked sacker still runs round the edge.
- 2026-12-13: participation and FTN captured. `capture.join` puts them on
  their play as `part_*` and `ftn_*` (FTN's `is_` dropped); the whitelist
  then keeps codes, numbers and the two player lists, which must be pure
  gsis ids. Names and real jersey numbers drop. The player lists line up
  with `part_*_positions`, which are finer than the roster (T, G, C rather
  than OL). Everyone on the field gets a Person. Checked on
  2023_01_ARI_WAS in a scratch DB: participation on 163 of 175 rows, FTN
  on 170, and none of the game's 93 real names stored.
  - **Bug found and fixed on the way:** weekly rosters list cut, reserve
    and practice squad players, up to 114 a team-week since 2016, more
    than there are jersey numbers, so `fb select` crashed on modern games.
    Only `ACT` and `INA` (dressed) count now, plus anyone in the game's
    rows.
- 2026-12-13: roster height and weight kept on `RosterEntry` (inches,
  pounds; nullable, nflverse misses a few dozen a season since 2016). A
  re-select fills a missing value but never changes the number. Real game
  check: 109 of 109 measured; OL average 6'5", 312 lb.
- 2026-12-13: evidence. `call.py` mirrors `call.ts` (the complete
  PlayCall, which becomes the wire shape) and adds the **PartialCall**: the
  same vocabulary, every field optional, people as gsis ids (choosing
  slots is completion's job), spots known downfield (`x`) with a `lane`.
  Whatever a PartialCall holds is a fact, so it has no `facts` list;
  completion writes one. `evidence.partial(row, roster)` gives a
  PartialCall, a `Skip(reason)` (kick, try, fumble, lateral) or None (not a
  down).
  - **Measured on 2023:** 37,742 partial calls (37,682 with all 22 players,
    36,250 with a hash, 34,468 timed); skipped are 7,540 kicks, 575
    fumbles, 132 tries, 9 laterals. Gaps: 806 throws with no target
    (throwaways), 94 with no time to throw, 67 tackles with no tackler.
    2012: 36,072 partial calls, no time to throw at all (participation starts
    in 2016).
  - **FTN's hash is the offense's view:** after a play out of bounds on
    the left, the next snap starts on L, 1675 times to 37.
  - **No-play fouls:** every one is `PENALTY`, pre-snap or wiped; the
    foul's type decides (`evidence.PRE_SNAP`). 2023 has 1,421 wiped plays.
  - **Open for the wire step** (done: `Alignment.player`): `Alignment` has no person, so the client
    can't name who is in a slot. Add a per-game player ref (`p1`...) to
    `Alignment` in both `call.ts` and `call.py`.
- 2026-12-13: team tendencies. `tendencies.measure` counts each team's
  look by unit, feature, situation (short, long, early) and kind (pass or
  run), e.g. `off.personnel|long|pass`; `shares` blends a team with its
  league (30 plays' pull) and falls back to `era.json` (the league in
  2018, FTN features from 2022) when a season lacks a source. `fb select`
  measures each season it touches (about 6 s a season); `fb tendencies
  SEASON` remeasures; stored in `teamstyle`, codes and counts only.
  - **Participation has two eras.** 2016-22: player ids but no
    positions, personnel by group ('1 RB, 1 TE, 3 WR', '4 DL, 2 LB, 5
    DB'), and the formation is the set (singleback, i form, empty, jumbo,
    wildcat). 2023+: positions, personnel by position, formation is the
    QB's alignment only. Coverage starts 2018. Evidence now reads both:
    personnel codes '11' and '4-2-5', `formation` is always the QB's
    alignment (participation, FTN, else play-by-play's shotgun flag),
    `set` is kept where charted. 2019 now has 33,631 of 35,801 with all 22.
  - **Only 125 of 2019's downs are timed** (`end_clock_time` is rare
    before 2023), so completion will set most plays' length itself.
  - **League 2018 looks like football:** 11 personnel on 88% of long
    passes, cover 3 the most common coverage (37%), 7 in the box on early
    runs (42%), 4 rushers on long passes (58%).
- 2026-12-13: completion. `complete.complete(partial, styles, seed)` gives
  a PlayCall, the slot of each person the record names, and notes where a
  fact couldn't be met exactly. Order: situation; offensive personnel (all
  22's positions when charted, else the look, else the team's season);
  formation and set, mirrored when the target would line up on the wrong
  side; defensive personnel (OLBs counted as linemen up to three: 2023+
  lists 3-4 ends as OLB); people into places by group and position, nearest
  their beats, the QB slot only for a QB; then blocks (a non-crossing
  matching: crossed pairs made the choreographer teleport people),
  coverage, routes and the beats, timed so everyone can get there.
  `formations.py` builds any personnel and alignment; `call.problems`
  mirrors call.ts.
  - **Checked against the real choreographer:** 3,000 completed real plays
    (1,000 each from 2012, 2019, 2023) run through `problems`,
    `choreograph`, the speed limit and the tackle spot in a scratch vitest:
    2,994 pass. No season crashes (all 109,615 plays of the three).
  - **The data had surprises:** a second QB as the target (placed as a
    receiver now); 4 linemen listed (the formation always has 5); a 0.1 s
    time to throw (quicker than a snap: treated as bad data, filled, noted);
    traded players sided by the wrong roster before 2016 (the role decides
    the side now, in `evidence.players`).
  - **Timing is tied to the choreographer:** a blocked sacker is freed 45
    ticks before the sack, so a sack further than 5.5 yd from the
    engagement leaves him unblocked; pursuers chase from their job's spot
    once the ball changes hands; a blocked tackler needs 0.9 s to shed.
    Times use 80% of top speed planned, 90% carrying, 100% chasing.
  - **Facts paths** are finer than the lab reads (`situation.down`,
    `beats.tackle.at.0` for a spot known only downfield): the lab's marks
    need updating when it shows real plays (dev endpoint item).
- 2026-12-13: **Contract test.** `server/src/fb/nfl/contract.json` holds 119
  real partial calls, one of each beat sequence in each era (2012 pbp only,
  2019 personnel groups, 2023 positions) plus every shape that once broke
  the drawing (second QB as target, 4 linemen, 4 TEs, impossible throw
  time, deep sack, throwaway, pick six, thin front, sneak); people renamed
  `p1..`, play ids replaced by a description. `contract.py` completes them
  with fixed seeds into `web/src/plays/completed.json` (a call a line);
  `test_contract.py` fails when it is stale (`vp run gen:plays`), and
  `contract.test.ts` draws each through `choreograph`: problems, 29 tracks,
  speed under 10.5, drawn frames, tackle spot and tackler, handoff, catch,
  sack. It found one bug at once: an interception with no tackler on record
  had the intended receiver filled in, and the choreographer never sends
  him after the ball; fixed in `complete.py`.
- 2026-12-13: **Hash chaining and duration.** `plan.plan_game` completes a
  game's downs in the order of play (`build.in_order`'s, not play_id's) and
  carries the ball across the field: the next snap starts where the play
  ended, clamped to the hashes; out of bounds goes to that side's hash; an
  incompletion, spike, pre-snap or wiped foul stays; a touchdown, kick or
  fumble breaks the chain (completion picks); a change of possession
  mirrors it. FTN's hash always wins and is the only one marked a fact.
  `complete(..., spot=)` takes the chained hash.
  - **Length is the drawn whistle.** `complete.length(call)` is choreo.ts's
    `whistle` to the tick (12 ticks after a tackle or sack, 6 after a
    touchdown or out of bounds, 50 after a kneel, after the loose ball lands
    on an incompletion or spike); `contract.test.ts` checks the two agree
    on all 119. Completion now ends a timed play at its length minus that
    (it assumed 0.5 s).
  - **build v4** runs the plan between ordering and placing (`Built.plans`,
    by play id, for the wire step). A snap's live time is the record's,
    else the drawn length, else 4.7 s (kicks). Styles come from
    `teamstyle` (ingest); the audit uses the era fallback. A down that
    can't be drawn is a warning, never a failed build. `evidence` and
    `build` share `transform.live_time`. Built games are stale: `fb build
    --all`.
  - **Measured:** 2019 still 267/267 and 2023 284/285 (the failure, ARI at
    PIT's Q2 end, is the same with planning off); 2019's out-of-place real
    times fall from 232 to 226. Planning adds about 40 ms a game. Chaining
    with FTN hidden, 2023 (15,362 snaps of 120 games): 65% land on FTN's
    hash, against 46% for always L; misses are mostly invented end spots
    across the field.
- 2026-12-13: **PlayCall in the timeline.** `PlayOut.call` is each down as
  drawn (None for kicks and the rest). `build.on_the_wire` makes it safe to
  send: its id is the play's `seq` (never a play_id), and
  `Alignment.player` (new, both sides) is the per-game ref (`p1`...) of
  whoever the record names in that slot, so the client can name who is
  where. `test_live`'s leak test now covers the calls.
  - **One type, checked across the wire.** `web/src/plays/wire.test.ts`
    hands the generated `components['schemas']['PlayCall']` to `call.ts`'s
    `PlayCall`, so the lint's type check fails if the two drift. Pydantic
    sends None as null, so `call.ts`'s optional fields now allow null
    (`on`, `drive`, `finish`, `defended`, `via`, `qb`); the choreographer
    already read them null-safely.
  - build v5 (the calls are new output). **Size:** a 2023 game's timeline grows from 133 KB to 707 KB (gzip 15
    KB to 44 KB) for 140 calls. Sent whole on `join`: fine for now; trim
    (drop `facts` and `title` off the wire, or send calls with their play
    moment only) if joins feel slow.
- 2026-12-13: **Dev-only endpoint.** `lab_api.py`: `GET /api/lab/partials`
  (the contract's 119 real partial calls) and `POST /api/lab/complete`
  (`LabCompleteIn` to `LabCompleted`: the call, its length, notes, and slot
  to person). Off unless `Settings.dev` (FB_DEV=1, which the server's `vp
  run dev` now sets): a 404 otherwise. They stay in the OpenAPI document
  so the web has their types. The lab's Downs page has a real plays menu
  and a seed row; it completes the pick live, so a change to
  `complete.py` shows on reload, and lists completion's notes.
  - **Fact marks** follow completion's finer paths: `provenance` (in
    `call.ts`, tested) says fact, part (a fact beneath, such as
    `beats.tackle.at.0`, a spot known only downfield) or fill; the summary
    marks each field (`situation.down`, `offense.personnel`...) and part in
    red.
  - openapi-fetch's response types turn tuples into arrays, so a `Point`
    no longer fits `call.ts`; the lab fetches these two with plain `fetch`
    typed by the schema.
  - Checked in a second stack (ports 8123 and 5199, scratch DB) with
    headless Chrome: 119 plays listed, a 2019 jet sweep drawn with seed 2.
- 2026-12-13: **Every player's story runs to the whistle** (Jon, on the
  2023 sack: an open man the QB never threw to, two defenders standing
  near). Measured over the contract's 119 plays and the hand-written ones:
  zone defenders stood still a mean 2.8 s, 385 of 553 for a second or
  more; receivers stopped at the end of their routes (on a sack they even
  stalk-blocked, as on a run); the interceptor's teammates stood through
  12 s returns; the QB stood after every throw. 642 stretches over 1.5 s.
  Now, in `choreo.ts`:
  - receivers work open after the route (a step back, then across and
    back), then go with the carrier or toward the ball; the target works
    open too when the ball comes late;
  - zone defenders drop, then lean toward a receiver (every receiver gets
    the nearest free defender first, `zoneMarks`), within 5 yd of the spot
    (2 yd for the tackler, whose tackle completion timed from the spot);
  - everyone but the tackler and the man on the target breaks on the
    throw; the pass defender shadows the target, then breaks to the ball;
  - followers keep to a point that moves with the carrier (`convoy`:
    blockers ahead, the QB behind), pursuers jockey a few yards off him,
    tacklers chase then close; after an interception everyone chases or
    escorts, the target too; a man defender whose man stays in to block
    drops into a short zone; unblocked rushers arrive as the ball leaves;
    the QB climbs and slides in the pocket;
  - a designed QB run is played as a run; a decided bout takes at least 24
    ticks to part; `simulate` no longer double-steps into a follow leg.
  In completion: a carrier with time to spare weaves (`weave`, at 70% of
  his carrying pace) instead of crawling to the spot; spare run blockers
  take a free linebacker, else lead up the field. build v6.
  - **A rule now:** `strip.idleStretches`; no player but victory formation
    stands idle over 2 s while the ball is live, in the contract test and
    the hand-written plays. The 2023 sack: every receiver has a defender
    within 1.2 to 3.7 yd throughout, nobody idle over 0.6 s. Over 3,000
    fresh real plays: 8 idle over 2 s, 3 over 10.5 yd/s (was 6).
- 2026-12-13: **FTN credit.** `ui/help.ts` has a Data section, shown on the
  picker's and the live game's help: nflverse; FTN Data via nflverse
  (charting 2022 on, participation 2023 on); NFL NextGenStats via nflverse
  (participation 2016 to 2022); CC-BY-SA 4.0. The README has Data and
  credits with the licence link. A help test now checks every panel fits
  640x360.
- 2026-12-13: **Room** (Jon, on the 2023 sack, seed 2: two defenders on
  one receiver merging). Players were planned alone, so pursuers met on
  one spot and teammates passed through each other (hundreds of pairs
  within 0.7 yd for over 0.1 s in the contract). `plays/crowd.ts`
  `separate`, after every path and before the ball: bodies keep 0.9 yd
  apart by an offset from their path (pushed up to 0.12 yd a tick, never
  past 9.5 yd/s, drifting back at 0.9 yd/s). Never moved: whoever holds
  the ball until he last lets it go, the first tackler, the sacker; a
  fixed pose (catch, tackle, down, the snap, the handoff) gives way only
  to them. Opponents locked in a block or tackle may touch. Spare zone
  defenders bracket a marked receiver from 3 yd on their own side instead
  of closing on him. `strip.crowding`; the contract and hand-written plays
  allow a teammate brush of 15 ticks at most. Over 3,000 fresh real plays:
  7 with a longer one (all a back by the QB or C, or two pursuers).
  - **Camera, open:** Jon wants the camera to frame every player. At 16
    px per yard the screen shows 22.5 yd across the field of 53.3, and
    receivers line up 32 yd apart. Jon keeps the sprite set and the
    sideline view, and tries a bigger frame first in the lab.
- 2026-12-13: **960x540 on trial** (Downs page only, `frame=960`). The
  camera centres on the ball (the QB until he throws), moving off it only
  as far as takes every player in, and only when they all fit (Jon: the
  middle of all the players drifted 2.5 yd off the QB at 640x360). Over the contract's 118 snapped plays,
  all 22 are in frame at the snap: 640x360 2, 960x540 118; for the whole
  play: 2 and 62; of live time: 27% and 86%. The game's frame
  (`core/frame.ts`, docs/art/pixel-art.md) is unchanged until Jon judges
  it.
- 2026-12-13: **640x360 stays, with pointers** (Jon). A player out of
  sight (his middle 8 px past the edge) is a pointer on the frame's edge,
  level with him: a 7 px triangle in his jersey, outlined in ink, one
  drawing per direction (`ui/offscreen.ts`; the Downs page draws them).
  The `frame=960` choice stays on the Downs page for comparison.
- 2026-12-13: **Zoom in the lab** (Jon: a clean change between discs and
  players). The Downs page draws a down at 5, 8 and 16 px per yard
  (minus and plus, or the zoom links; `zoom=` in the URL), each level its
  own field and camera; discs at 5 and 8 (`players/markers.ts`), players
  at 16, pointers at every level, a field smaller than the frame in its
  middle. A change of level is a 400 ms ordered dither (`gfx/dither.ts`,
  8x8 Bayer, screen-anchored: it belongs to the cut), never a blend.
- 2026-12-13: **Who has the ball** (Jon). No change to the strip: it
  already names `ball.holder` every tick. Whoever holds it is circled
  by it (`players/possession.ts`; Jon: animated, not a static ring): a
  150 degree arc on the ground, gold at its head burning to orange at its
  tail, edged in ink, with a football riding its head, once round every
  0.8 s of strip ticks, 16 drawings per orbit; one size per level (radius
  11 at 16, 5 at 8, 3 at 5), under every player; nothing while the ball
  is in the air or loose. The Downs page draws it at every level.
- 2026-12-13: **The carrier glows** (Jon: past pixel art for this). A
  1 px gold halo (flame 4) out from his drawing, under it (`haloOf`), at
  every level; over the frame, a glow at device pixels from that halo,
  outward only, its brightness breathing once a second on strip ticks.
  The lab computes the glow per halo drawing (canvas shadow blur did not
  draw in headless Chrome); the game will use a Pixi filter. Written as
  a named exception in docs/art/pixel-art.md, with the zoom cut's
  screen-anchored dither.
- 2026-12-14: **The audit counts downs.** `fb audit --season N` now
  builds each game as `fb select` would (participation and FTN joined,
  the week's dressed roster, the season's measured tendencies), and
  `audit.Downs` sorts every real down: clean (completion met every fact),
  noted (drawn, a fact missed; by kind), failed (completion raised) or
  skipped (kick, fumble, try, lateral). A game that fails to build still
  has its downs counted, planned in source order.
  - **Measured (build v7):** 2012: 36,072 of 44,384 drawn, 100% clean.
    2019: 35,801 drawn, 99.6% clean (mostly a receiver who can't reach
    the catch by the record's time to throw). 2023: 37,742 drawn, 86.6%
    clean; the rest is timing: the play runs longer to the tackle (3,877),
    out of bounds (715), touchdown (151) or sack (134) than the record's
    live time, now that most 2023 plays are timed. This is the polish
    item on timing tacklers from the throw. None failed; about 18% of
    downs are skipped in every season (kicks are 17%).
  - **Bug found and fixed:** a defense of more than 6 linemen or 5
    linebackers (goal line 7-3-1, 4-6-1; 0-6-5 charted all LB) lost men,
    because `formations.defense` capped each group: 16 drawn downs had 10
    defenders. Any count is laid out now (`wide_front`, LBs spread across
    12 yd); two goal-line downs joined the contract (121). build v7.
- 2026-12-14: **The 2023 timing gap** (Jon). 12.9% of drawn 2023 downs ran
  longer than the record; now 4.8%. Measured first: on catches (27% long)
  the named tackler set the time 85% of the time, timed from a job that
  ignored him (zone 288, man 96, rush 76 of 460). Coverage is invented, so
  completion now bends it (`complete.bring`): a named tackler too far off
  for the record's time gets his zone slid toward the spot, his man's
  route ended nearer, or, as a rusher after a catch, a short zone (a zone
  blitz; when the record counts the rushers, a coverage player rushes
  for him); never further than it takes, nor than he can drop to by the
  catch. A carrier the record has quicker runs flat out. Within a tick
  counts as on time. And two places completion's model of the
  choreographer was wrong: a man defender on the carrier is at the catch
  (`posted` took the target's stem), and a rusher on a run steps 1.2 yd
  into his block (it took 3 yd upfield).
  - **choreo.ts:** a zone defender held at his leash, or with no receiver
    to lean toward, shuffles 0.35 yd side to side every 2 s (`SHUFFLE`):
    slid zones left tacklers standing at the leash. 0.6 crowded two plays.
  - **Checked** by drawing 2,000 timed 2023 downs and 2,000 untimed 2019
    downs through the contract's rules (a scratch copy of
    `contract.test.ts`): 2023 13 failures before, 5 after, none new;
    2019 8 and 8. Audit (build v8): 2023 94.6% clean (was 86.6%), 2019
    99.6%, 2012 100%.
- 2026-12-14: **Milestone 3, S1: the snap message.** `SnapMoment` (in the
  timeline: the call as sent, the play, the snap's time) goes out
  `SNAP_LEAD` (0.75 s, choreo.ts SET) before the snap, never before the
  play ahead of it lands; at one instant after plays land, before breaks
  start. `SnapEvent` carries a `DownOut`: seq, quarter, offense side, the
  call, and `lead`, the session seconds to the snap, worked out with the
  session's own trim (`sessions.snap_times`), since a trimmed stop can end
  right at the snap. A join mid-down gets the down in progress
  (`SessionJoined.down`, lead negative: since the snap). `PlayOut.call` is
  gone: joins carry no calls now, just the one down under way. build v9.
- 2026-12-14: **S1 amended:** a join carries the latest down sent, landed
  or not (a joiner between downs saw an empty field; the field holds the
  last down's end, whose outcome is out anyway).
- 2026-12-14: **S2: one drawing for the lab and the game.** `gfx/frame.ts`
  composites a frame as RGBA words with no DOM, each ground made RGBA once
  per pixmap (so a new down costs no field copy). `plays/view.ts`
  `createDownView`: a down's frame at any tick and level (camera path,
  sprites or markers, ring, halo, pointers), `screenAt` for a field point,
  and `left`, which turns the down half round: positions through the
  line of scrimmage at 100 - yardline, facings four of eight round, the
  art untouched. The lab draws through it; `dir=left` shows the turn.
  `view.test.ts`: a turned down is the same down through the frame's
  middle, within 2 px, at every level.
- 2026-12-14: **S3: the field in the game.** `live/state.ts` keeps the
  down (`Down`: as sent, and its age in session seconds, aging at the
  session's speed even with the clock stopped); `downTick` is SET plus
  (age - lead) at 60 Hz; `goesLeft` is the quarter rule.
  `ecs/systems/field.ts` draws the view into one 640x360
  `BufferImageSource` under everything; minus and plus zoom; a zoom or a
  new down comes in with the 400 ms dither. Kits: home team home, visitors
  away, by `TEAM_COLOURS[abbr]` (all 32 curated abbreviations are there).
  `liveSystem` shares its state (`state()`); the HUD sits on ink, the feed
  is its last 4 lines, bottom left. Seen in a second stack (scratch copy
  of the DB rebuilt at v9, ports 8123 and 5199): a 2019 game, the
  visitors running right to left in Q1, halo and pointers drawn.

- 2026-12-14: nflverse downloads no longer expire (nflreadpy's 24 h cache
  made `fb select` re-download ~2 min of data a day). `fb refresh [SEASONS]`
  downloads again; a ledger beside the cache dates each source, and
  commands that read one over 30 days old say so. Tried on a scratch cache:
  catalog reads the cache, a backdated source is noted, refresh re-dates it.
- 2026-12-14: a down the field cannot draw (kicks, a fumble: about 34 in
  2019_18_MIN_NO, against 133 drawn) held the last drawn down's end, which
  read as frozen.
  Jon: the players go back to their set spots and celebrate in place while
  the ball is live. Such downs now get a snap moment with no call and their
  `live` seconds; a join during one also carries the last down drawn.
  plays/celebrate.ts makes the strip. Build v10.
- 2026-12-14: live snaps were never drawn: net/messages.ts dropped the
  `snap` type as unknown, so only a join's down reached the field (held for
  good). Its known types are now a Record over the schema's, and a test
  checks every type in openapi.json parses. Watched live over CDP in a
  second stack: runs play, the fumble celebrates.
- 2026-12-14: the carrier's glow in the live game. gfx/glow.ts holds the
  glow the lab drew (pure: RGBA at a scale, the breath); field.ts lays it
  on an added sprite whose texture is at the stage's whole-number scale,
  so it lands on device pixels as the lab's does. Simpler than a filter,
  and the same look. Seen live in a second stack.
- 2026-12-14: D1, down time by kind. build v11: `downtime_of` names each
  stop; DowntimeMoment and the `downtime` message replace breaks on the
  wire (the timeline keeps `breaks`). pacing.shorten replaces trim_map's
  40 s cap. 2019_18_MIN_NO at 10 s a stop: 80 min, from 197.
  A build in an older shape no longer reads (its `break` moments): the
  server crashed at start resuming a session on one. reads.readable now
  skips it (the session is gone; the game needs `fb build --all`).
- 2026-12-14: the glow was scale times too big, and drifted down and right:
  Pixi did not honour the texture's resolution. The sprite is now scaled
  by 1/scale. Checked at device scale 2 (the stage at 3x), not only at 1x.
- 2026-12-14: D3, after the play. plays/aftermath.ts runs 60 s past a
  drawn down's strip: the offense strolls to a huddle 7 yd behind where the
  ball ended (between the hashes), the defense to lanes 2.4 yd apart past
  it, each milling round his place facing the ball; the ball lies spotted,
  so nothing glows. Jitter from each id, so a strip always walks off the
  same way. About 40 ms a down to build (once, as it arrives). choreo.ts
  exports simulate and its plan types for it. Seen live in a second stack.
- 2026-12-14: D4, the max in real seconds. sessions.\_periods scales each
  kind's max by the speed, so at x4 a period keeps 40 game seconds and still
  lasts 10 s. set_speed finds the game second now (pacing.lengthen, the
  inverse of shorten; game_clock), remaps ats and snaps at the new speed,
  and sets the origin to land there; rebase is gone. A period that changes
  speed part way can run past its max (4 s at x1, then 9 s at x4).
- 2026-12-14: milestone 3 done. F1, the first fill: a run of 10 yd or more
  (PANCAKE_RUN) marks one block `finish: pancake`, the one on the lineman
  nearest the hole who did not make the tackle; no new random draws, so
  every other fill is unchanged. 8 pancakes in completed.json. Build v12.
- 2026-12-14: F2, the passer under pressure. A new beat, `pressure` (t, by,
  hit), after the throw: the record's hitter (`qb_hit`, a linebacker or
  safety in zone becomes a blitzer), else with `was_pressure` the end away
  from the throw. Never on a throw under 2.0 s (no time to win), nor by a
  man the rest of the play needs (tackler, interceptor, defender). A hit
  lands 0.25 s after the throw, never before the throw's art is done; the
  passer goes down and is up again within 2 s. choreo.ts: the bout goes to
  the rusher 45 ticks before, as for a sacker; afterwards he pursues; a
  beaten blocker on a pass now follows the ball (the contract's idle check
  found him standing). 12 of 121 contract plays have one. Still build v12
  (F1 not yet committed).
- 2026-12-14: F3, holding. A hold by a blocker on a man the play doesn't
  otherwise need (not a tackler, sacker or presser) is placed while the
  ball is live: between 0.9 s and 0.3 s before the throw, scramble, sack
  or end (`complete.holding`), where the record put it after the play.
  choreo.ts: the bout ends at the foul; the rusher slips half past him
  (SLIP, 30 ticks) and strains after the ball, the blocker sits back on his
  jersey in a new `grab` pose, both to the whistle. A holder with no man
  keeps the flag after the play, as before. Found on the way: a named
  fouler was looked up on the defense only, so an offensive foul went to
  a random tackle or guard (intentional grounding on a defensive tackle);
  a foul's man is now found on either side. Build v13.
- 2026-12-14: the flag made obvious (Jon). plays/flag.ts: a streak behind
  a flag in flight at every zoom, about 64 px on screen, gold at the flag
  and darker behind (the ring's trail colours), 2 px thick at 16; at 5 and
  8 px per yard the flag is a gold square outlined in ink (it was not drawn
  there at all); its thrower wears a blinking halo in the flag's colour for
  2.5 s from the throw (blinking, so never taken for the carrier's). The
  flag now flies from where the official is at the throw to where the
  fouler is (it flew between where they had lined up).
- 2026-12-14: milestone 4, own speeds. `Alignment.speed` (yd/s) on both
  sides; `complete.top_speed`: the position's, up to 6% quicker or slower
  by weight against the position's usual (NORM_WEIGHT, 0.003 a pound), and
  up to 5% his own from a hash of who he is (his gsis id, else the seed and
  slot), so the same man is always the same speed. complete.py times from
  it and choreo.ts runs on it (`topOf`; a call without it falls back to the
  position's), so both agree. The lab's hand-written examples get a few
  percent by slot. In the contract, wide receivers run 7.6 to 9.4 yd/s and
  corners 7.6 to 9.0. `fb audit --season 2023` unchanged: 94.6% clean.
  Later, maybe: real 40-yard times (nflverse combine, by pfr id).
- 2026-12-14: B1, the carrier's burst. `PlayCall.feats` (both sides; one
  kind, `burst`: by, start, end in seconds). complete.finish: a carrier's
  run of 20 yd or more (BURST_RUN, measured before any weave) and at least
  2.5 s gets one, starting 30 to 55% of the way, 0.9 to 1.4 s long, ending
  0.6 s before the end at the latest. choreo.paced: the same path and the
  same end tick, 1.5 times as quick in the burst as out of it, never past
  10 yd/s; so chasers close in before it and fall away in it. Wind lines
  (plays/feats.ts): his own last positions, two lines 4 px either side at
  16 px per yard, one at the far levels, white then grey, under everyone,
  to 8 ticks after. 35 of the 121 contract calls have one (the contract is
  one of each shape, so long runs are over-represented). Build v15.
- 2026-12-14: B2, the chase-down. complete.finish: a tackle ending a run
  of 15 yd or more, by a tackler the carrier passed (he waited less than
  halfway along it and at least 3 yd short of the spot), quick enough to
  keep with the carrier's pace (woven), and the close (2 yd plus a second
  of the carrier) under 10 yd/s: a 1 s burst ending at the tackle. A
  run-down breakaway never bursts himself (no one could close on that).
  choreo.ts: he follows a point CHASE_TRAIL (2 yd) behind the carrier,
  then makes the tackle on its tick. Rare: one in the contract (2012
  scramble tackle); in a handoff fixture, safeties passed by a 22 or 25 yd
  run. In that scramble (19 yd in 5.5 s) all 22 end up round the QB, so the
  chase-down is lost in the crowd: the chasers note is what hides it.
- 2026-12-14: the chasers note. choreo.ts: a pursuer who may not tackle
  runs at a share of the carrier's average pace (0.8 to 0.95, his own by
  slot, never past his top), to a point behind or beside him (at most 70
  degrees off his line), so he falls away; the offense after an
  interception pursues the same way; a convoy is capped the same, and the
  escort runs 5 yd off. Pick-six: the returner alone, everyone strung out
  behind. contract.test.ts guards it: no opponent but a tackler within
  2.5 yd of a carrier on a 10 yd run for more than 120 ticks (worst now
  112). Lab example run-down: an inside zone the FS runs down from behind.
- 2026-12-14: chase-downs are common (Jon: they happen all the time).
  complete.finish: a tackle ending a run of 6 yd or more, by a tackler who
  waited 3 yd or more short of the spot, quick enough and able to close:
  the chase-down burst (no longer only past halfway on 15 yd runs).
  fb audit counts feats: 2023 has 4338 chase-downs and 1714 carrier
  bursts in 37742 drawn downs (94.6% clean, unchanged); 6 in the
  contract. Build v17.
- 2026-12-14: the star. When a feat ends, an 11x10 gold star (ink
  outline, lit top left) pops up over the man who made it in 8 ticks,
  eased, then pulses gold and pale every 12; once up, its name sits above
  it in m5x7 capitals, gold on an ink shadow (pixel-art.md 8). 2 s in all,
  riding with him, on top of everything, at every level (5, 7 and 15 px
  over his middle). FeatSpan.label: CHASE-DOWN for a burst that makes the
  tackle, else BREAKAWAY. Client only: no build change.
- 2026-12-14: knockdowns. A second feat shape, `Knockdown` (kind pancake,
  sack or hit; by): complete.py marks a pancake on a run of 20 yd or more,
  every sack (the sacker), and a hit on the passer when the pass is not
  caught (the hit spoiled it). No time: choreo.ts lands it on the first
  tick his man is down (the blocked man, or the passer), so the star pops
  as he hits the ground: PANCAKE, SACK, QB HIT. Fix: after an
  interception a hit passer pursued at once, cutting off his fall; he now
  gets up first. fb audit 2023: 1278 sacks, 824 hits, 302 pancakes as
  feats (and 4338 chase-downs, 1714 breakaways). Every knockdown in the
  contract lands (a test). Lab: run-down has a pancake, sack its sack,
  and pass-spoiled is new. Build v18.
- 2026-12-14: the stiff arm. `StiffArm` feat (by, on, t), a fill: no
  record names one. complete.finish, on a run of 10 yd or more: a man
  whose job leaves him within 3 yd of the run's path, 15 to 70% along it,
  free to meet it (not blocked, not a lineman or the passer, not a
  tackler) and able to get there, on 60% of the runs that have one; timed
  at the carrier's even pace. choreo.ts: he keeps to his job until 50
  ticks before, goes to where the carrier is then (`spotAt`, the carrier's
  legs), meets him; the carrier's arm is out 10 ticks before; he stumbles
  on past, falls, gets up and pursues. Star: STIFF ARM over the carrier.
  2023: 525 (about two a game). Lab: run-down, on the SS. Build v19.
  Pursuers: a chaser who may not tackle now follows a point behind the
  carrier that falls back 0.8 yd a second (FALL_AWAY), so he loses ground
  by the story's design; the changed fills had shown chasers held beside
  a slow carrier. (A per-window pace was tried and dropped: Jon, story not
  simulation.)
- 2026-12-14: feats the record names. `Moment` (kind leapingCatch,
  divingCatch, breakup or pick; by), at a beat the call already has, so
  nothing invented. FTN contested ball on a catch: leaping catch (the
  jumpCatch pose, unused till now); FTN created reception ending within
  1.5 yd of the catch: diving catch (diveCatch, then down where he caught
  it, no second fall); a breakup (pass_defense) on a contested ball: the
  star; every interception: PICKED OFF. Not starred: all breakups (about 8
  a game) and tackles for loss (10): too many to mean anything. Evidence
  reads ftn_created_reception (`PartialCall.created`). fb audit 2023 (feats
  now all listed): 995 breakups, 979 leaping, 435 picks, 404 diving. The
  contract (one per shape) has picks only: lab examples pass-deep (leap),
  pass-dive (new), pass-incomplete (breakup), pass-interception (pick).
  Build v20.
- 2026-12-14: spins and jukes. `StiffArm` became `Evasion` (kind stiffArm,
  spin or juke; by, on, t): the same placement, the kind drawn 40/25/35.
  Spin: the man reaches (tackle pose), the carrier turns through all eight
  facings in 24 ticks (`Act.spin`, the facings are turned masks, no new
  art), the man stumbles past off balance and pursues. Juke: the carrier
  cuts (cut pose) as the man dives (diveTackle) at the fake: down beside
  the carrier's way, never on it, then up and pursuing. Stars SPIN MOVE
  and JUKE. Lab: run-spin and run-juke (run-down with each). Build v21.
- 2026-12-14: defenders watch the ball (Jon: the juked man stood facing
  away from the runner). A defender standing still on a `travel` leg faces
  the ball (`Plan.watch`), read from its story, not from anyone's
  simulated poses (so no dependency, no cycle): the passer's set spot,
  where a pass is going, the carrier along his planned legs. Moving, he
  still faces his way: a tendency, not a rule. The man a carrier gets by
  faces the carrier as he comes to meet him, always. Client only.
- 2026-12-14: out of the pocket. FTN's qb_out_of_pocket was read but never
  drawn: every rollout was thrown from the pocket. `Drop.out`: after his
  set he rolls out toward the throw's side, as far as he can by his wind-up
  (2 to 5.5 yd, or he stays in), and throws from there; the pass's flight,
  the pressure spot and the play's length (complete.length) start from it
  on both sides. With pressure (the record's, or the pressure beat): the
  `Moment` escape, star ESCAPE at the release. 2023: clean 94.6 to 94.8%,
  1388 escapes. Lab: pass-rollout. Build v22.
- 2026-12-14: the escape, made to read (Jon: no escape without a change of
  direction at contact; the first cut looked like a throw before the
  tackle). Now: set in the pocket, the pressure rusher gets to him before
  the run out (choreo.ts escapeTick) and dives; he cuts away (cut pose) and
  runs it out to throw on the run; the rusher goes down where he stood and
  gets up. complete.py names an escape only when there is time for that
  story: the run out (ROLL_PACE 6 yd/s) starts at least 0.2 s after his
  set, and the rusher's run to the set spot plus 0.6 s for beating his man
  fits before it; a hit is not an escape. A rollout without it is drawn
  as before. 2023: 834 escapes (was 1388).
- 2026-12-14: the dive over the goal line. A touchdown run from 2 yd or
  less is a `Moment` dive (complete.py DIVE_IN), so nothing is invented.
  New pose diveOver (crouch, flight with the ball held out, laid out on
  it); choreo.ts starts it 18 ticks before the touchdown (DIVE_LEAD), so
  he leaves his feet short of the line and lands over it, lies there,
  gets up and celebrates in place. Star PUNCHED IN at the landing: the
  record says nothing of the defenders, so the label claims only the score
  (Jon: in run-dive the lane is clear, so no OVER THE TOP). Later: when a
  call has a dive, author the nearest defenders closing on the goal line
  at his crossing, so he dives into traffic (a fill, like the stiff arm).
  2023: 215 dives, clean 94.8% unchanged. Lab: run-dive. Build v23.
  Also removed a stale doc line left from the reverted pursue pacing.
- 2026-12-14: the defender on the ball. A pick on a contested ball (FTN) is
  a `Moment` leapingPick: the interceptor goes up for it (jumpCatch), star
  LEAPING PICK. A starred breakup is laid out for on 40% (DIVE_BREAKUP, a
  fill; the record names the breakup, not how): `Moment` divingBreakup, new
  pose diveBat (off his feet 14 ticks before the ball, the near hand flung
  at it), down beyond the spot till the whistle, then up; star DIVING
  BREAKUP. 2023: 65 leaping picks (of 435), 408 diving breakups (of 995);
  clean 94.8% unchanged. Lab: pass-dive-breakup, pass-leaping-pick. v24.
- 2026-12-14: the toe tap. A catch whose play ends out of bounds within a
  yard of it was made at the sideline (complete.py TOE_TAP): the catch is
  put 1 yd inside the line (TOE_IN), so the out-of-bounds spot is where he
  caught it, and `Moment` toeTap; new pose toeTap (up on his toes, feet
  drawn in, leaning back), star TOE TAP. 2023: 788 toe taps; clean 94.8 to
  95.0% (those catches were 2 to 6 yd in, and ran out). Lab: pass-toe-tap.
  Build v25.
- 2026-12-14: fix (Jon: in pass-leaping-pick the line blows past the
  rushers, who stand there). After a pick the offense chases from the
  pick, but the leg each man was on at that moment was dropped whole, so a
  pass blocker's chase began at his set (about tick 70) and he ran
  downfield past his man. Now the leg he is on stops where he is: part way
  along a leg to a spot (from the last spot before it, past any wait), a
  following leg just ends. Test: every protector stays on his man until
  the pick. No server change.
- 2026-12-14: the hurdle, a fourth evasion (8% of them; a fill). The man
  squares up on the carrier's way just ahead, dives at his legs 16 ticks
  before they meet, and is flat across it, facing him; the carrier takes
  off 10 ticks before (new pose hurdle: ball tucked, legs split, 14 px up)
  and goes over. crowd.ts: a body in the air (OVER) neither pushes nor is
  pushed, or the pinned carrier shoved the man along the ground. view.ts
  depthOf: the ground drawn first, the air last, else by row. Star HURDLE.
  2023: 43 hurdles (195 stiff arms, 171 jukes, 116 spins); clean 95.0%.
  Lab: run-hurdle. Build v26.
- 2026-12-14: the one-handed catch. A created reception (FTN) he runs on
  with is `Moment` oneHandedCatch (one he goes down with stays a diving
  catch): new pose oneHandCatch, the right hand out high to the side at a
  set spot (pad-relative reaches left the cell for heavy builds at the
  diagonals), then pulled in; star ONE-HANDED. 2023: 183 (311 diving, 854
  leaping; the toe tap, first, takes some of each). Lab: pass-one-hand
  (pass-short is now the slant helper). Build v27.
- 2026-12-14: the broken tackle, a fifth evasion (a fill; shares now
  broken tackle 25%, stiff arm 28, juke 22, spin 17, hurdle 8). The man
  wraps him (tackle) as they meet, is dragged 14 ticks (SHED_DRAG), slides
  off (tackled), goes down, gets up and chases; the carrier drives on
  through it (new pose shed: leaning, shoulders twisting, ball tucked).
  crowd.ts: shed is contact, so the pair may touch. Star BROKEN TACKLE.
  2023: 128 broken tackles, 149 stiff arms, 108 jukes, 97 spins, 43
  hurdles; clean 95.0%. Lab: run-broken. Build v28.
- 2026-12-14: the lead block in space (a fill): `LeadBlock` feat (by, on,
  t, at), a sixth shape on both sides. complete.py lead_block: on a run of
  20 yd or more (not a return), a man free to cut it off (as evade finds
  them, not the one it gets by) is met 1.5 yd short of its way, 0.5 s
  before the carrier gets there, by a receiver or back with no man to
  block who can get there first, both timed from where their jobs have
  them as the ball changes hands; on half the runs that have one.
  choreo.ts: each keeps his job until he must go (the latest he can at
  0.8 of top speed from where his legs have him; from a following leg,
  whose spot is unknown, 90 ticks before), then runs there by follow, so
  never faster than he can: if late they meet a step off the spot. The man
  comes at the carrier, meets the blocker, is driven 1.5 yd off the way
  and down, gets up and chases; the blocker follows the play. stopAt (the
  interception fix's cut) is shared. Star LEAD BLOCK when his man is down.
  2023: 863 lead blocks; clean 95.0%. Lab: run-lead. Build v29.
- 2026-12-14: the shoestring tackle, as how a chase-down ends, under its
  one star (no second star on a man already starred): `Burst.shoestring`
  on 35% of chase-downs (a fill); the tackler leaves his feet 16 ticks
  before the tackle (diveTackle) and stays down till the whistle; star
  SHOESTRING TACKLE in place of CHASE-DOWN. fb audit counts them apart.
  2023: 1506 shoestring, 2839 chase-downs; clean 95.0%. Lab:
  run-shoestring. Build v30. The swim past a blocker was already drawn:
  a rusher who wins does it (rushMove), under the sack's star; struck.
  Open: a chase-down's tackler meets him from his own side (his hit spot
  leans toward where he lined up), not squarely from behind.
- 2026-12-14: milestone 5 (kicks) planned; two-point tries drawn. The
  record flags no catch or touchdown on a try, so evidence.py reads
  `two_point_conv_result`: a good try is caught or run into the end zone,
  a failed pass incomplete (nothing says caught short), a failed run
  stopped at the record's yards. `PartialCall.two_point`; the text reads
  "two-point try: good" or "no good". 2023: 132 more downs drawn (37,874),
  clean 95.0%. Build v31.
- 2026-12-14: field goals and extra points drawn. The kick unit
  (formations `field_goal`: seven tight on the line, two wings, the holder
  kneeling beside the spot, the kicker back and to his left) against the
  block unit (eight down, two edges, a man back); the line holds up the
  rush (bouts), the man nobody blocks leaps at it (batDown), the long snap
  to the holder (holdReady, then hold: caught, put down at his left,
  gone), the kicker steps in and kicks (KICK_T 1.25 to 1.4 s, a fill);
  then everyone walks on up his lane watching. Beat `attempt` (result
  good, wide, upright, crossbar, short; `at` where it reaches the posts)
  and jobs `hold`, `kick`. How it missed is from the description's
  keywords, kept as capture flags (fb_wide_left and the rest; games
  captured before need `fb select` again, else a miss is drawn wide to a
  random side). Flights shortKick and carom. Two officials stand under
  the posts and signal good or no good; the camera goes with a kicked
  ball. A foul on a kick is noted, not drawn; blocked and aborted kicks
  are skipped. 2023: 40,192 downs drawn (87.4%), clean 95.2%. Lab:
  kick-good, kick-wide, kick-upright, kick-short. Build v32.
- 2026-12-14: punts nobody returns drawn (fair catch, downed, out of
  bounds, touchback; the record's kick_distance is where it ended, the
  goal line for a touchback). The spread punt (five on the line, two
  wings, the personal protector, two gunners, the punter 14.5 deep)
  against the return (six on the line, a vise of two on each gunner, the
  returner). Beats `punt` (where it comes down), `fairCatch`, `dead` (how:
  downed by the nearer gunner, out of bounds, touchback; where and when it
  stops, after bouncing on from where it landed); jobs `cover`, `return`
  (`kick` is the punter too). The line holds, then covers to places round
  where it dies; the return line shadows them back up the field; the
  returner waves and catches, or gets out of the way of a ball he lets go.
  Flights longSnap and bounce; poses fairCatch and downBall. Officials:
  the deep three back with the returner, no first-down signal. A foul on a
  punt is noted, not drawn (73); punt returns are skipped (924), muffs are
  fumbles. 2023: 41,535 downs drawn (90.3%), clean 95.2%. Lab: punt-fair,
  punt-downed, punt-out, punt-touchback. Build v33. Also: call.py's Lane
  comment, moved onto KickResult by the last slice, put back.
- 2026-12-14: punt returns drawn. Evidence: a punt neither blocked, fair
  caught, downed, out of bounds nor a touchback is fielded (every one in
  2023 names a returner) and run back `return_yards` from kick_distance to
  the record's tackle, out of bounds or touchdown; muffs stay fumbles.
  Beat `fielded`; `complete_return`: one cut on a return of 10 yd or more,
  caught toward the sideline it goes out at, the tacklers the record's or
  the one or two of the coverage there first (down to the catch flat out,
  or an angle straight there), and the record's length when they can make
  it. The punt unit is now what 2023 fields: four linebackers round the
  long snapper, tight ends on the wings, a safety as personal protector,
  corners as gunners (it had guards and tackles; none ever play there),
  which took late returns from 284 to 122. Client: the returner is the
  carrier; planPunt runs inside planSnap, so the coverage chases and
  tackles, the punter is the last man back, and the return team escorts.
  A touchdown run carries on the way it was going (a pick six had stepped
  back toward its own goal). A returned punt chains the next spot. 2023:
  42,459 downs drawn (92.3%), clean 94.8%; 64 returns late to the tackle.
  Lab: punt-return, punt-return-td. Build v34.
- 2026-12-15: kickoffs drawn, from the kicking team's side: the record's
  posteam receives, so evidence swaps the units and takes the kicking
  team's yardline (yardline_100 itself); the session sends the kicking
  side as the down's `offense` (`sessions.down_of`), and `plan.next_spot`
  mirrors a kickoff's spot for the receivers. Beat `kickoff` (where it
  comes down); fair catch, `dead` (a touchback, caught in the end zone and
  downed by the returner on KNEEL_SHARE 0.7 of them, a fill, else through
  it; out of bounds, where a fill: the record keeps the 40), or fielded
  and run back (`complete_return`, now shared with punts: each coverage
  man away at his own time). Formations `kickoff` (five a side on the
  line, the kicker 6 yd back) and `kickoffReturn` (five, three, two up
  backs, the returner at the 2), with 2023's positions. The kick at 0.1 s
  (the record times a kickoff from it), the run up before the snap; flight
  kickoff now 18 yd/s. Client: `planKickoff`; the punt's ball (`bootTick`,
  `bootDown`, `bootBall`) is now either kick's; on a return the coverage
  heads him off (to where he will be, then after him) and the return team
  walls and escorts; officials deep with the returner, the referee and the
  umpire behind the kicker. Kicks under 30 yd (onside tries, squibs) are
  skipped as short kicks; the test game's first and second-half kickoffs
  became squibs so its undrawn downs stay. 2023: 45,243 downs drawn
  (98.4%), clean 94.9%; 187 returns late. Lab: kickoff-touchback,
  kickoff-through, kickoff-fair, kickoff-return, kickoff-return-td. Build
  v35. Jon: the fair catch had room to run. In 2023 a kickoff fair caught
  inside the 25 came out at the 25 (the rule, not a threat), but the
  record times those at 4.1 s, so they were kicked high: flight skyKick
  (15 yd/s), and the coverage runs at it flat out. It is still some 25 yd
  off at the catch: no faster kick fits the record's time.
- 2026-12-15: fumbles the offense keeps. Evidence keeps a fumble when its
  holder (the passer sacked, the catch, else the rusher) fumbled it alone
  and the offense has it back where it came out: fallen on (one
  recoverer, within `evidence.MOVED` 3 yd) or out of bounds; a sacked
  passer's out of bounds, lost fumbles and muffs still wait. The hit (the
  tackle, sack or push out of bounds, its tacklers led by who forced it)
  stays the end beat; a new beat `fumble` follows it: the ball bounces
  loose to `lands` (1.2 to 2.2 yd off the pile, or just over the
  sideline) and `by` falls on it at `t`, else none (out). `complete_fumble`
  completes the down to the hit FUMBLE_AFTER (1 s) before the record's
  whistle, then times the recovery: the carrier at once, a teammate from
  his spot (noted when late; 84 are). The whistle is 12 ticks after it;
  `plan.next_spot` chains from where it was fallen on. Client: the down is
  planned to the whistle it would have had, then what the whistle set
  (getting up) waits for the ball; `planFumble`: the recoverer leaves his
  job, runs round the man going down and dives on it, everyone else on
  his feet closes in on a ring round the ball (`PILE_RING`) and works
  round it; he is pinned (`crowd.Body.pinnedFrom`) from his dive. Every
  one of 2023's 196 kept fumbles drew within the contract's rules in a
  sweep. 2023: 45,439 downs drawn (98.8%), clean 94.6%; 312 lost fumbles
  and 112 others (muffs, moved recoveries, fumbled by another) skipped.
  Lab: fumble-self, fumble-mate, fumble-sack, fumble-out. Build v36.
- 2026-12-15: fumbles the defense falls on. Evidence draws a lost fumble
  as it does a kept one (the holder alone, one recoverer, within MOVED),
  marked `how="lost"`; one run back further, or for a touchdown, is
  skipped as `fumble returned`. Completion: a recoverer the record names
  who is not on the field is the first man on the carrier; a defender is
  timed to the ball from his stance (`_at_the_hit`). The ball bounces 1.8
  to 2.6 yd off the pile now. Client: the recoverer is aimed twice, from a
  guess and then from where he was drawn when he went (`recovery.reaim`:
  only he is simulated again, the same up to then); early, he falls on it
  once it is still and lies on it; late, flat out; he eases back onto his
  path from the crowd's push (`crowd.Body.pinnedFrom`, SETTLE). The ring
  round the ball keeps clear of the hit; a tackler or sacker who leaves
  for it is no longer pinned. The contract test checks the ball is his
  where it lay by the whistle. Sweep: 189 of 194 lost and 195 of 196 kept
  draw within the rules: two rushers and one guard reach it after the
  whistle, and three plays crowd the same without their fumble (old
  choreography). 2023: 45,633 downs drawn (99.2%), clean 94.4%; 202 noted
  as fallen on later than the record's second; laterals counted 79 (lost
  fumbles with a lateral now reach that check). Lab: fumble-lost. Build v37.
- 2026-12-15: fumbles the defense runs back. Evidence draws a lost fumble
  run back (further than MOVED, or for a touchdown) as the hit, the
  fumble `how="lost"`, then an end of its own: a tackle by the offense's
  tacklers (`_ids_by`, by the record's team columns), out of bounds, or a
  touchdown; `problems` on both sides allows one end after a fumble.
  Completion: `complete_return` (as kicks) from where it lands, the
  offense the coverage; a fumble return runs at no less than
  RETURN_SLOWEST of a carrier's pace (the rest of the record's time is
  dead, noted); the scoop is timed FUMBLE_SCOOP later than a fall; a
  defender is timed from his zone, a pass protector from his set
  (`_at_the_hit`). Client: the returner, early, comes on to it no sooner
  than lets him run it back at RETURN_PACE; `chaseBack`: named tacklers
  take an angle from him to where the record has him down; the rest of
  the offense goes round the ball till he has it, then trails him (a mark
  behind him, so one he runs at comes round), and one he passes clear of
  the pile dives and misses (MISS_*); his side escorts ahead. Chasers
  read him without depending on him and are drawn again after him. Sweep:
  all 196 kept and 227 of 233 lost draw within the rules (the rest are
  the plain down's crowding and speed, and one late rusher). 2023: 45,672
  downs drawn (99.3%), clean 94.3%. Lab: fumble-return,
  fumble-scoop-score. Contract gains a run returned and a sack scooped
  and scored. Build v38.
- 2026-12-15: kick returners stripped on the return. Evidence: on a punt
  or kickoff run back, a fumble forced on the returner is drawn as on a
  run: the return's end is the hit (the kicking team's tacklers, led by
  who forced it), then the fumble, kept or `lost` to the kicking team;
  muffs (nobody forced it) wait. Completion: `complete` sends a fumble to
  `complete_fumble` before the kick completers; the carrier is the
  returner; on a kick a man is timed to the ball from his way to the
  return (`_at_the_hit`): its tacklers KICK_CLOSE off it, the rest
  KICK_TRAIL (late is safe); the record's time after the hit is the
  scramble, up to KICK_SCRAMBLE. All returns: a vised gunner is ready only
  from his lane once it is caught (`complete_return` held); a short
  return with time to spare runs across toward its tackler's side, else
  the middle (RETURN_SPARE), since a standing returner stops the
  pursuit. Sweep: all 27 drawn within the rules; of 2023's 1,415 plain
  returns 42 still fail (was 78: kickoff returners too quick going to
  the catch; two protectors bursting from the crowd are new). 2023:
  45,699 downs drawn (99.3%), clean 94.2%. Lab: punt-return-fumble.
  Contract gains a punt return stripped and kept, a kickoff return
  stripped and lost. Build v39.
- 2026-12-15: muffed punts. Evidence: a punt its returner fumbled, nobody
  forced, not run back, fair caught or tackled (`_muffed`) is a `muff`
  beat (a new end, on both sides), then the fumble kept, lost or out of
  bounds; one picked up and run on or tackled still waits, as do kickoff
  muffs. Completion (`complete_muff`): the punt as if fair caught, then
  off his hands MUFF_BOUNCE (2 to 5 yd), fallen on by the record's man,
  else the returner (kept) or the nearer gunner (lost); a gunner, his
  vise or the returner is timed to it as a tackler (KICK_CLOSE), the
  shield trails, the rush is jogging back from the punter at MUFF_JOG.
  Client: the returner waits under it and it comes loose there; the
  fumble machinery does the rest. Sweep: all 67 kick fumbles drawn within
  the rules. 2023: 45,740 downs drawn (99.4%), clean 94.2%. Lab:
  punt-muff. Contract gains a muff lost and a muff kept by a teammate.
  Build v40.
- 2026-12-15: fumbled snaps. Most of 2023's laterals (71 of 82) were
  not: the record flags a fumbled snap `aborted_play` and often
  `lateral_recovery`. Evidence (`_fumbled_snap`): an aborted run, the
  quarterback the rusher, fumbled by him or a lineman, nobody forcing it,
  fallen on within MOVED: a `muff` by him (now any ball off a man's
  hands as it reaches him), then the fumble kept or lost; out of bounds,
  run on, or a handoff or pitch gone wrong waits. Completion
  (`complete_fumbled_snap`): the down set up as a run, cut at the snap
  reaching him (the shotgun flight, or TAKE_SNAP); it rolls SNAP_BOUNCE
  back off him and is fallen on by the record's man, else the quarterback
  (kept) or the defender nearest it (lost); the scramble up to
  SNAP_SCRAMBLE. Client: a fumbled snap is a run; the quarterback stands
  where he took it; a read step cut short goes only as far as the time
  allows; `leaveAt` cuts a leg after one that stands (a receiver walking
  a decoy route kept walking it); the pile's ring sits on the side each
  man comes from, so none runs through it. Sweep: all 77 drawn within the
  rules; earlier fumble sweeps no worse (kept 6 failing to 1, all
  pre-existing). 2023: 45,809 downs drawn (99.6%), clean 94.1%. Lab:
  fumble-snap. Contract gains a fumbled snap lost and one kept by a
  teammate. Build v41.
- 2026-12-15: onside kicks. A kickoff under SHORT_KICK nobody fair
  catches or runs back (40 in 2023) is a kickoff then a `fumble` with no
  end between: loose off the tee, fallen on by the receivers (`lost`; the
  record never names them) or the kicking team (named). Both sides'
  `problems` allow it; `length` and `plan.next_spot` take the fumble as
  its end. Completion (`complete_onside`): the kickoff line against the
  hands team (`kickoff_return` with ONSIDE_MIDDLE, the returner at
  ONSIDE_DEEP); the ball to the record's distance, toward a sideline
  (ONSIDE_ACROSS) or straight on for a squib (ONSIDE_SQUIB); fallen on by
  the nearest of his side, timed from the kick at FUMBLE_PACE, once still;
  the scramble up to ONSIDE_SCRAMBLE. Client: ball.ts flight `onside` (a
  big hop, rolling, 11 yd/s; the camera stays on the players); the loose
  ball starts at the kick; a kicker goes for it once he has kicked it.
  A deep kick the kicking team gets back still waits (`Skip("kick
  recovered")`, none in 2023; the test game's two kickoffs are these, to
  keep downs not drawn). Sweep: all 40 drawn within the rules. 2023:
  45,852 downs drawn (99.7%), clean 94.1%. Lab: onside-kick. Contract
  gains one recovered by the receivers and one by the kicking team.
  Build v42.
- 2026-12-15: blocked kicks fallen on. A kick at the posts or a punt the
  record says was blocked (by a named man), with no tackle, touchdown,
  safety or fumble after it, is a `blocked` beat (an end, standing in for
  the attempt; a punt is kicked first), then a fumble lost. The blocker
  comes free off an edge (EDGE or EDGE2 on a kick, DL1 or DL6 on a punt),
  his hands just off the foot on his way in; the ball drops 2 to 6 yd
  back and he falls on it himself (the defender nearest it, which so far
  is always him). The punt returner jogs up watching. Sweep: all 19
  drawn within the rules. 2023: 45,871 downs drawn (99.7%), clean 94.1%;
  14 blocked kicks run back, scored or safeties wait. Lab: kick-blocked.
  Contract gains a field goal and a punt blocked. Build v43.
- 2026-12-15: punt muffs picked up and run back. Capture keeps a new flag,
  `fb_muff` (the text says muffs). A punt its returner fumbled, nobody
  forced, not fair caught, that the record calls a muff and he recovered
  himself, with a return after it (yards, a tackler, out of bounds), is
  the muff, the fumble kept, then the return's end, back the record's
  yards from where it came down (`_picked_up`); lost, it waits. Completion
  (`complete_muff`): it bounces on past him, he scoops it up on the run
  (FUMBLE_SCOOP) and `complete_return` runs it back from there; its
  tacklers come from where they are at the muff (`_at_the_muff`, now also
  the recoverer's timing: the shield away SHIELD_AWAY after the punt at
  SHIELD_PACE, as choreo.ts draws it), MUFF_REACT and MUFF_CHASE; one run
  out of bounds came down toward that sideline. Games captured before
  this have no flag: theirs still wait. Sweep: all 81 kick fumbles drawn
  within the rules (a muff a protector fell on had him late: fixed by the
  shield timing). 2023: 45,885 downs drawn (99.8%), clean 94.1%. Lab:
  punt-muff-return. Contract gains a muff picked up and tackled, and one
  run out of bounds. Build v44.
- 2026-12-15: bobbled snaps. A pass whose snap the quarterback (or the
  center) fumbled and he gathered in himself where it fell, nobody forcing
  it, then threw (`_bobbled`), is a new beat, `bobble`: not an end and
  not a fumble, so nobody else plays it. Completion: the snap off his
  hands as it reaches him drops BOBBLE_DROP away; he has it BOBBLE_GATHER
  after it is still, then drops at BOBBLE_PACE (BOBBLE_SET at least); a
  record's throw too soon for that is moved later and noted. choreo.ts:
  he steps to it and bends (downBall); the ball held, loose, on the
  ground, held again. Found on the way: ROLL_WIND was 0.3 s, but the
  client sets the passer 34 ticks before a throw (6, then a 28 wind-up),
  so roll-outs were drawn too fast: now 34/60. Of 300 2023 roll-outs, 16
  broke a rule before and 8 now (all among the 16). Sweep: all 21 drawn
  within the rules. 2023: 45,906 downs drawn (99.8%), clean 94.1%. Lab:
  pass-bobble. Contract gains a bobble then a catch and one then an
  incomplete pass; the contract now has to cover bobble. Build v45.
- 2026-12-15: timing quality (Jon's pick). Of the late downs, most were a
  named tackler who couldn't get there: (1) a run's tackler being blocked
  was timed free 0.9 s after the handoff, though choreo.ts lets him win his
  bout and go 30 ticks before the tackle; now both sides agree: complete.py
  `freed` (the bout's start, `engagement`, plus ENGAGE_TIP) and the run to
  the tackle at TACKLE_PACE, at least TACKLE_LEAD; choreo.ts lets him go in
  time to get there at that pace (`reachIn`). A pass rusher still sheds
  his protector PASS_SHED after the catch. The old shed also counted man
  coverage as a block (a defender on a receiver): fixed. (2) The record's
  tackler of a catch, in man coverage on someone else: he was on the
  target (he and the target's defender swap men). Sweeps of 400 runs and
  400 passes break the rules on the same 4 plays each as before. 2023:
  clean 94.1% to 95.2%; late-tackle notes 1,119 to 575. Left: a carrier
  the record has faster than flat out (catches, scrambles), zone tacklers
  far from a catch, interceptions. Build v46.
- 2026-12-15: timing quality, the pass's pace. A fixed lob speed is a
  trade: at 20 yd/s instead of 16, late tackles fell but receivers could not
  reach the record's throws (can't-reach notes 143 to 465). So `Throw.pace`
  (yd/s, optional; the kind's speed when absent): `complete.pace_for` picks
  the fastest pace in PACES (touch 19 to 22, lob 16 to 21) at which the
  target still gets under it; choreo.ts flies the pass at it (`passPace`,
  `flightTicks` and `flightAt` take a speed). Sweep of 400 passes: r196 and
  r302 now drawn within the rules, r349 and r361 left. 2023: clean 95.2% to
  95.7%; late tackle notes 575 to 477, out of bounds 329 to 255, can't reach
  unchanged at 143. Build v47.
- 2026-12-15: the record's precision (Jon). The record's length is two feed
  stamps, snap and whistle; half the late downs were under 0.5 s late, within
  that. `complete.ON_TIME` = 0.5: a down drawn within it of the record's time
  keeps to the record and is not noted (the time is claimed as a fact only
  when drawn exactly). 2023: clean 95.7% to 97.3%; late tackle notes 477 to
  215. From here the audit's percentage stops being the guide: next is a
  visual review of sampled downs in the lab. Build v48.
- 2026-12-15: visual review, first pass (Jon). A scratch server serves the
  lab a random 2023 sample (people p1..), sheets of six frames a down, and
  denser strips around moments. Fixed: a breakaway needs BURST_GAIN (10 yd)
  downfield, not a sweep run out of room at the sideline (1,733 to 1,336);
  an incomplete pass's title says how far it was thrown, not a gain. Found,
  next: a short catch the record gives a long time (723 downs: the carrier
  under 2.5 yd/s for over 1 s, a yard after the catch, about 2 s to the
  tackle) drifts about alone. The record's story is forward progress (Jon):
  wrapped up at the catch or handoff, held up (perhaps driven back) while
  the clock runs, whistled dead at the record's time, the ball spotted at
  his furthest point forward (the record's spot, not where he ends up).
- 2026-12-15: a game is played in full (Jon). `fb select` refuses a game
  with a down it can't draw: `plan_game` lists each down not drawn
  (skipped or failed) as "Q3 15:00 (play 401): why", `Built.undrawn`, and
  `build.in_full` makes such a build a failure (a rebuild keeps the earlier
  build). `fb candidates` builds each game in memory as select would
  (`ingest.trial_build`) and marks it plays in full or not selectable, with
  the downs (`--no-check` skips it). Of the games the criteria propose, 62
  of 93 in 2023 and 54 of 84 in 2019 play in full; the rest wait on fumbles
  (45), blocked kicks (15), laterals (10) and aborted kicks (6). Next:
  fumbles. The test game's two kicks the kicking team gets back are onside
  kicks now; `pbp_rows(undrawn=True)` keeps the deep kicks, for the field's
  handling of a down with no call.
- 2026-12-15: fumbles, first pass. Of 118 fumble skips in 2023 and 2019:
  two-fumble chains 24 (19 shapes), handoffs and direct snaps gone wrong 18,
  sack fumbles out of bounds 15, punt muffs the kicking team fell on 13,
  others in ones and twos. Done here: a muff the kicking team fell on and
  was touched down where he lay (`_touched_down`; one it scored waits); a
  sacked passer's fumble out of bounds: he was flushed toward that
  sideline, carrying it out (`Drop.out`, choreo.ts), sacked SQUIRT (6 yd)
  short of it, the sack late enough for him and the sacker
  (`complete._flushed`, FREED_AT); choreo.ts lets a blocked sacker go in
  time to get there (reachIn), and a beaten protector goes after the
  passer. The contract's glued rule counts the sacker as a tackler. All 26
  newly drawn within the rules; 400 passes as before. Contract gains a sack
  fumble out of bounds and a muff fallen on. Proposed games that play in
  full: 2023 62 to 65 of 93, 2019 54 to 57 of 84. Next: a bobbled snap
  before any play (a handoff, a punt, a sack), then exchanges gone wrong.
  Build v49.
- 2026-12-15: fumbles, second pass. A bobbled snap before a handoff: the
  record does not name the quarterback on a run, but he fumbled it and fell
  on it, and it was handed to another (`_bobbled`; checked before the snap
  path, which took it for a handoff gone wrong). `complete.bobbled` times
  it for the throw and the handoff alike: the handoff waits for him to have
  it and be at the mesh. A muff fallen on by the returner's side and touched
  down is drawn as well (`_touched_down` takes either side); a vise, out
  wide with his gunner, is timed to it as trailing (`_at_the_muff`), not as
  close as a tackler (he fell on it after the whistle). All 16 newly drawn
  within the rules; 82 kick fumbles as before but f79, a kickoff returner
  at 10.5 yd/s coming up to the catch (already so at v49: choreo.ts's
  approach, open). Proposed games that play in full: 2023 65 to 67 of 93,
  2019 57 to 58 of 84. Still waiting among fumbles: two-fumble chains,
  catch-and-lateral fumbles, snaps out of bounds or for a safety, bobbles
  before a punt or a sack, an interception then a fumble. Build v50.
- 2026-12-15: fumbles, third pass (one pass over the groups left). A bobble
  may now come before a sack or a quarterback keeping it (one he fell on
  and ran with: tackled, out, or fumbling again), and a fumble after it is
  the record's second (`_after_bobble`; its fumbler unnamed when he was the
  first's). Positions decide whether a bad snap gathered in was the
  quarterback's, so `_skip` and `_bobbled` take them. An interception
  fumbled on the return is drawn as any fumble (the offense's tacklers, the
  pick its carrier). A fumble that came out short of the goal ahead and
  ended in the end zone (`_in_end_zone`) is spotted at the goal line: out
  of it, a touchback; fallen on there by the side going that way, a
  touchdown (a run, a catch, a punt's kicking team; a muff too). A snap
  fumbled may now be picked up by a back who runs on, run back by the
  defense (back from where he picked it up), or go out of the back of the
  end zone for a safety; `_lateral` no longer reads an aborted snap's
  `lateral_recovery` as a lateral. choreo.ts chaseBack runs either way: the
  other side chases, his own side escorts the way he goes;
  `complete_return` takes `ahead`. Timing: a defensive lineman on a run
  may be driven back RUN_DRIVEN (1.5 yd), and a man runs round the pile
  (FUMBLE_ROUND) when the hit is in his way (`_to_loose`). All 40 newly
  drawn within the rules but one: a punt the kicking team picked up and
  ran 14 yd, the record giving the play 20.7 s, so a lineman walks it and a
  chaser stays glued (open). Kept, lost, kick and return fumbles, 400 runs
  and 400 passes fail what they failed before (one lost fumble fixed).
  2023: skipped 77 to 53, drawn 99.9%, clean 97.2%. Proposed games that
  play in full: 2023 67 to 73 of 93, 2019 58 to 61 of 84. Still waiting:
  laterals (a lateral beat; catch-and-lateral fumbles and kickoff laterals),
  two fumbles through different hands (choreo.ts draws one loose ball),
  direct snaps to another man fumbled, bobbles before a punt, kickoff
  muffs, an unforced fumble on a punt return, snaps out over a sideline.
  Contract gains nine shapes. Build v51.
- 2026-12-15: laterals, and a look at fumble chains. A new beat, Lateral
  (call.py and call.ts): the first man (the catch, the handoff, the
  scrambler, the quarterback running) pitches it back at `t` from `at` to
  `to`, who has it at `lands`. evidence.py `_pitched`: one lateral the
  record can place, the first man's yards (air and after the catch, or
  rushing) then the lateral man's adding up to the play's; none after an
  interception (its return yards are ambiguous), back to the passer after
  a catch, or more than one (yards that do not add up). The lateral man
  may fumble at its end (`_loose` takes him as the holder). complete.py
  `complete_lateral`: the down completed as if the first man went down
  where he pitched it, then the pitch PITCH_BACK behind and PITCH_ACROSS
  toward the middle, waiting for the lateral man to come to it from his
  route or his spot at LATERAL_PACE (a quarterback keeps his job), and his
  run on as a return (`complete_return`, now with `starts`: the defense
  from where it was at the hit); the first man's run feats are dropped. A
  fumble is completed before a lateral, so the lateral's man fumbles.
  choreo.ts: the opener carries to the pitch and convoys; the lateral man
  trails him and takes it (`takeLateral`); a spare zone defender's
  bracket side is fixed by the route's end, not the receiver's place (he
  ran through the defender marking as the receiver passed his spot). All
  16 newly drawn within the rules but a throw too quick for the receiver
  (the known class). Kept, lost, kick and return fumbles and 400 passes
  fail no more than before (kept 2 to 1, pass 2 to 1, lost 4); 400 runs
  trade one failure for another (a rusher walking beside a slow scramble,
  on the glued threshold). Fumble chains stay skipped: in most the record
  does not place the second leg (yards gained zeroed, a recovery spot ten
  yards past the line, recovery yards against the text, laterals and
  handoffs among them); two fit (a return the other way fumbled out of
  bounds), one in a proposed game, not worth drawing two loose balls for
  yet. 2023: skipped 53 to 45, drawn 99.9%, clean 97.2%; 61 returns now
  run past the record's time (58 before). Proposed games that play in
  full: 2023 73 to 75 of 93, 2019 61 to 64 of 84. Contract gains four
  shapes. Build v52.
- 2026-12-15: the last skipped downs, first pass (A to C of the list
  above). A try kicked and wiped by a foul has no result in the record:
  wide where its flags say, else good (`_flagged_kick`). A blocked kick
  (`_blocked`) is fallen on, run back by the blocking side, kept and run by
  the kicking side (the side is the tacklers' other one, or the
  touchdown's), or rolls out of the end zone for a safety; the record
  never says who picked it up, nor where the run ended, so it ends where
  the next down starts (`following`, `_next_x`: plan.py and audit pass
  each row its next down). Off the block it may go on past the line or
  back past the kicker, as that spot has it; already in the end zone, it
  is fallen on there. complete.py `_after_block`. A direct snap to a man
  not the quarterback (`_direct`, PartialCall.snapped) is a wildcat
  (`complete_direct`: completed with him and any quarterback traded, then
  each his own position and speed again). A snap fumbled out over a
  sideline skitters to the nearer one, out where the next down starts.
  contract.test: an opponent glued to the carrier counts only while he
  has it (a loose ball is chased together). All 52 newly drawn within the
  rules; kept, lost, kick and return fumbles, runs and passes fail no
  more than before (kick fumbles one fewer). 2023: skipped 45 to 17,
  drawn 100.0%, clean 97.2%. Proposed games that play in full: 2023 75 to
  84 of 93, 2019 64 to 78 of 84. Contract gains eight shapes. Build v53.
- 2026-12-15: the chain: every skipped down drawn. A down that goes on
  after its end carries `chain` (call.py, call.ts): fumbles, laterals, hits
  (by nobody: a stumble, the failure `Stumble`, called out as a feat is)
  and its end. evidence.py `_chain` tells it from the fields alone:
  the first man with it, each fumble's man hit by its forcer in turn and
  the man who fell on it, a lateral to whoever fumbled next, the record's
  lateral man or the scorer, and the end: a touchdown, out of bounds, fallen
  on, or a tackle by the record's other tacklers where the next down
  starts. The down to the first hit or pitch is drawn as any (a row with
  none of what came after). complete.py `complete_chain` times each beat
  from where its men may be (round the ball, up from a hit); chain.ts draws
  it on from the down's hit: pinned runs for the man with it, the pitch's
  man, the man on a loose ball and the hitter, the rest round the ball at
  their own distance, teammates kept apart, then choreo's `simulate`.
  A long snap bobbled before a punt (`_bobbled`, complete_punt, planPunt);
  a snap to the punter is a direct snap (`_direct`: his own fumble, or the
  snapper's that he fell on). A kickoff well short: the returner had come
  up. The muff in two kickoff chains is not a recorded fumble and is told
  as a clean catch. contract.test: a chain's last fumble and tacklers; a
  hit by nobody. All 31 newly drawn within the rules; sweeps as before
  (returns 8 fewer failures). 2023: skipped 17 to 0, drawn 100.0%, clean
  97.1%. Proposed games that play in full: 2023 93 of 93, 2019 84 of 84.
  Contract gains eleven shapes. Build v54.
- 2026-12-16: the lab's real plays gain a search box (every word typed,
  any order; `find=` in the URL keeps it) and a `[chain]` tag on a chained
  down whose id does not say so. The contract now holds every chained down
  of 2023 (13) and 2019 (11), named `<season> chain: ...` by their beats
  (the seven chained shapes before are among them, renamed); all 226 draw
  within the rules. A feat's star and name over a man off the frame are
  pinned inside its edge, clear of the pointers (`offscreen.pinned`); in
  the contract no star lands wholly off screen at 16 px per yard, and six
  at the edge now slide in whole.
- 2026-12-16: Jon's look at the chains, first: a man with it ran back toward
  his own goal in 7 of the 24 (a recovery's or return's yards negative in
  the record). Middle hits are soft, so one behind him is told as far
  ahead (noted); a last spot behind a lateral is reached by a throwback,
  the pitcher running across while his man drops (noted). A QB falling
  back to throw (facing forward) is not needed yet: none of the 7 is a QB.
  Build v55.
- 2026-12-16: the last feat kinds. A rusher who wins his bout spins past
  his man (a full turn, a facing every 3 ticks) in 40% of wins, seeded
  apart from the struggle (`line.ts` SPIN_SHARE); else he swims, as
  before; under the sack's star. The reach (`Reach`: by, on, t, a fill):
  on 30% of touchdowns run 4 yd or more, a defender free to be at the
  goal line by the lunge (not blocked, got by, or put down) meets the
  carrier there; he lunges over with the ball out (diveOver), lands
  across, gets up and celebrates; star BROKE THE PLANE. The defender goes
  once the carrier has it, toward him and then the goal line, never past
  his top speed. A dive from 2 yd or less wins over it. Lab: run-reach.
  2023: 163 reaches; clean 97.1%. Build v56. Diving and leaping catches
  were already drawn (v20): struck.
- 2026-12-16: polish, the designed QB run. It stays a quick scramble (no
  `keep` beat: everyone already plays it as a run), but the QB no longer
  drops and sets first: he has it where he took the snap and goes
  (complete.py starts the run there, choreo.ts carries from the snap; a
  bobbled snap keeps its step back). A sneak (FTN) goes through the A gap
  beside the center and does not weave to use spare time: a push into the
  pile, slow as it takes. 2023 clean 97.1%, notes as before. Build v57.
- 2026-12-16: polish, downs drawn longer than the record. Measured 2023
  (1,311 noted): tackles median +1.0 s (p90 +3.4), fumbles fallen on +1.5
  (+3.3), returns +1.1 to +1.2 (+2.3 to +2.4), sacks +0.7 (+1.4), worst
  +12.4 s (a run out of bounds). In the game their text and score came at
  the record's whistle, before the drawn end. Decided with Jon: hold them.
  The snap's `DownOut` carries `whistle` (complete.length); the client
  holds that down's play till its drawn whistle, the next snap, or the
  session's end. The game clock still stops at the record's whistle.
- 2026-12-16: polish, speeds and crowding. A seeded sample of 3,000 of
  2023's downs, completed and drawn under the contract's rules: 30 broke
  them. Fixed: a kickoff returner under a short kick drifted at 3 yd/s and
  then dashed to it at up to 21 yd/s (now as fast as he needs, up to his
  top speed); a back on a screen worked open toward the middle, across the
  passer, and broke to the catch through his spot (now to the catch's
  side, BACK_CLEAR 1.5 yd off the passer's line, and round behind him when
  he has the time); a pursuer who may not tackle kept 2.5 yd off a slow
  scrambler, the glued line (now 3). Left, 19, all marginal: a few men at
  10.5 to 13.3 yd/s (one a receiver completion cannot get to a quick
  throw, already noted; one a man put off by a feat sliding as he falls),
  idles of 2.0 to 2.9 s, linemen in bouts close for 16 to 26 ticks, one
  glued safety, two backs by a blocker or the passer. Client only.
- 2026-12-16: polish, the end of a down. The record's first tackler (or
  the sacker) goes down with the carrier: his tackle, then tackled, down,
  and up TACKLER_UP (15 ticks) before the carrier, who now lies there till
  PILE_UP (75 ticks) after the whistle, not 50; one already down from a
  feat (a shoestring tackle) is left as he is, and a chain draws its own.
  460 of 460 tacklers in the sample's first 800 downs go down. On a throw,
  only the ON_THE_BALL (3) defenders meant to be nearest where it comes
  down (a zone's spot, a man's receiver's route end) break on it flat out;
  the rest drift toward it at DRIFT (0.45) of top speed, eyes on it, where
  all used to sprint to it. The sample: 20 of 3,000 over the rules (19
  before; one fixed, two marginal new: a stiff-armed man early beside the
  carrier, two backs close 16 ticks). Client only.
