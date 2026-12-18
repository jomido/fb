# Plan: action strips that make sense (rules, feats and failures)

Retired 2026-12-18 (Jon): not getting through its rules, with sessions taking longer and
longer. Followed by `plans/current.md`: the server sends the record, nothing invented.

Written 2026-12-16 at build v57. It follows `plans/retired/drawing-downs.md`
(every down is drawn). Decisions here are Jon's; change them only with him.

## Goal

Every action strip tells a story that makes sense to watch and still fits the
facts. A man runs out of bounds because someone forced him out. A lateral goes
because the man with the ball is about to be hit. Defenders go for the ball.
Nobody blocks a man who has left, and nobody slows down to wait for the clock.

## Start here (next session)

1. Read this file, then the docstrings of `web/src/plays/open.ts`,
   `choreo.ts`, `chain.ts`, `strip.ts` and `server/src/fb/nfl/complete.py`.
2. Milestones 1 to 3 are done. The contract enforces R16 everywhere and R7
   on every call with no chain (`contract.test.ts` ENFORCED, ENFORCED_ON).
3. **Milestone 4 is under way, with catches in it from the start (Jon).**
   `open.ts` redraws everyone not pinned on a run or a catch, after the
   runner has it: blocks taken and held, defenders leading the carrier. See
   the first log entry. The first item is not ticked: it has no up-front
   cast (method step 3) and no events (step 5) yet.
4. **Next: the events item.** Jon chose (a) and (b) of the last log
   entry's options (2026-12-17); both are in, with modest gains (third log
   entry). Early arrivals left, 0.25 s or more before the hit: 1,364 on
   runs, 1,960 on catches. On catches most are zone men within a few yards
   of the catch when the ball is thrown: choreo's three nearest break on it
   flat out to 2 to 3.6 yd off (`ON_THE_BALL`). A defender who would reach
   the carrier first, with no block on him, still *trails* him 3.2 yd
   behind (`trails` in `open.ts`, the stand-in). Replace trailing with
   misses, arm tackles and bad angles (`Failure`, the down arrow; existing
   poses `diveTackle`, `tackle` then `tackled`, `cut`; Jon looks at each in
   the lab). All three are in. R17 is in and counted. The stumble, the
   down arrow, the cast on catches and the juggled catch are in, and the
   record's tacklers no longer shadow the carrier, receivers stalk a man
   on runs, and the facts are looser (Jon's decision "How strict the
   facts are": the record's tackler takes part; time bends a second).
   **Milestone 4a is under way**, reassessing what the strict facts built,
   with Jon choosing the order. Yards after contact is in (log): the
   record's first tackler there early takes hold where he meets him and is
   driven on to the spot, a man on the receiver from MAN_MEETS after the
   catch. The open field has a last resort (Jon, 2026-12-18: detect it in
   our code, then change the story to suit): a man on the carrier with
   nothing to explain it slips, or the carrier jukes him. The contract
   caps each rule (`CEILING`): lower one as it falls, never raise it,
   except reset after a structural change Jon approves (Decisions).
   The contract caps every rule but R9; out of bounds has a presser; the
   last resort has a spin and a stumble too (first log entry).
   **In progress, not green: see the first log entry** (what is in, the
   sample, what fails, the newly broken calls and the open questions).
   **Redirected by the decision "One model decides contact"
   (2026-12-18):** take the server's arrival model out on open-field downs
   and let the open field's first honest arrival be contact; then judge on
   the sweep against the VERSION 76 baseline (R3, R4 and R14 are well up
   now) and Jon's look in the lab, reset `CEILING` once he approves, then
   VERSION 77 and gen:plays. Land pieces that stand alone separately.
   **The change (Jon, 2026-12-18: bigger pieces, not small fixes; see "The
   order from here"):** stop holding the defense back, as one change: the
   whole "Who on defense" group of 4a. Everyone chases to tackle;
   contact comes from the first man who can be there; the record's
   tackler only has to take part. Remove trailing (`open.ts` `trails`,
   KEEP_OFF), the pursuers held back (`choreo.ts` `pursue`, `headOff`,
   FALL_AWAY, CHASE_TRAIL, ON_THE_BALL), the record's tacklers timed to
   arrive exactly (`chaseThenHit`, the shadow, the cast's timing), and
   the server making him first (`complete.py` `held_up`, `meet`, `bring`,
   `runs_down`, `freed`); change both sides together (Risks). Then look
   again at the last resorts and the failures as stoppers: they should
   become occasional stories, not rescues. Read 4a's entries first, and
   measure the sweep before and after; the ceilings may fall a lot.
   The repair pass proposed earlier is parked: after this and milestones
   5 to 7, little should be left for it.
5. Measure before and after: `uv run fb sample --season 2023 --games 24
   --seed 7 --out <scratch>/x.jsonl` (server), then `node scripts/sweep.ts
   <file> [--rule Rn]` (web). Baseline now (completion VERSION 76):
   R1 245, R2 1, R3 376, R4 424, R5 1925, R6 37, R7 0, R8 18, R9 3821,
   R10 297, R11 193, R12 27, R13 25, R14 12, R15 0, R16 35, R17 51.
   Draw cost budget:
   median under 30 ms, worst under 100 ms warm. Time warm (draw each down
   once first, then time it): median 22 ms. The worst downs are the longest
   (up to 1,150 ticks), about 150 to 200 ms before this work too, mostly in
   `crowd.ts` `separate`: over budget, and not new.
6. Habits that worked: trace one bad down tick by tick (a scratch script
   that imports `scripts/sweep.ts`, then `choreograph`, printing x, y, speed,
   state per man), and break a rule's count down by state and by whether the
   man was pinned before changing anything. To show Jon a down from the
   sweep, run the stack with `FB_LAB_SAMPLE=<the sample file>` and give
   the full lab URL, `?page=downs&sample=g1-708`. Hand off to a new session after
   a compaction or two: long sessions get slow (Jon, 2026-12-16).

## What is wrong, and why

Measured on 3,891 downs of 24 random 2023 games (`random.seed(7)`), completed
in memory and drawn with the real choreographer. The table covers the 2,526
with a run, catch, scramble, pick or kick return and no fumble, lateral or
chain; 375 of those end out of bounds.

| Fault | How often | Cause in the code |
|---|---|---|
| Out of bounds, no free defender within 5 yd in the last 0.5 s | 251 of 375, with all 59 runs and all 48 scrambles | `complete.py` picks the sideline spot; no defender is given the job of forcing him there |
| A lineman blocks nobody (no opponent within 2.5 yd) for over 0.5 s | 670 of 1,107 runs | `choreo.ts` `resultOf` lets the defender go 50 ticks after the handoff; the blocker's leg lasts to `e.until` (whistle + 20) |
| Any other blocker does the same, mostly receivers on runs | 1,098 of 1,107 runs | the `route` job on a run blocks on the spot to the whistle, with or without a man |
| A defender level with or behind the carrier moves away from him for over 0.5 s | 1,005 of 2,526 | `pursue` aims at a point 3 yd or more off the carrier that falls further back each second |
| The carrier averages under 4 yd/s | 732 of 1,107 runs, 679 of 1,105 catches | spare time is spent by slowing him down or weaving |
| The carrier drops under 3 yd/s with nobody within 4 yd | 300 of 2,526 | the same |

Four causes sit under all of it:

1. **Only the record's tackler may tackle** (loosened 2026-12-17: he need
   only take part; see "How strict the facts are"). So everyone else is written to
   stay away (`pursue`, `headOff`; `chain.ts` `CHASE_NEAR` 3.2 yd, chosen to
   stay outside the contract test's 2.5 yd `GLUED_MAX` rule).
2. **Everyone's speed hangs off the carrier's.** `pursue` and `convoy` cap a
   man at 0.8 to 0.95 of the carrier's average pace. One slow carrier slows
   all 22.
3. **The beat's time is set first, then someone waits for it.** Spare time is
   1.8 s on the median run and 1.3 s on a catch (90th percentile 3.3 and 2.7):
   the time from having the ball to the end, less a straight run there at 0.8
   of his top speed.
4. **The same behaviour is written about four times:** scrimmage (`planSnap`),
   kicks (`planPunt`, `planKickoff`), loose balls (`planFumble`, `chaseBack`)
   and `chain.ts`, which has its own simulation.

### Jon's examples

All three are in the lab (`seed=1`); use them as the check on milestones 6
and 7.

- **`2023 chain: a catch, pitched, hit, fumbled and lost, hit`.** The receiver
  jogs at 2.8 yd/s for five seconds, then pitches at tick 627 with the nearest
  defender 4.5 yd off. `complete_chain` times the pitch by when its receiver
  can be there (`when`), never by pressure. After it, the man who will make
  the tackle runs ahead of the carrier to the tackle's spot.
- **`2023 chain: a kickoff return, pitched, hit, fumbled and lost`.** The
  returner walks at 1.6 yd/s from tick 274 to 580, and nearly everyone walks
  with him. The first leg is 2 yd long, but `complete_return` made it wait for
  a tackler, and `complete_chain` then removed that tackler (`cut`).
- **`2019 chain: a punt return, pitched, hit`.** Around tick 688 the coverage
  reaches the returner and then circles away from him: the ring in `chain.ts`
  (3.4 yd or more, always turning).

## Decisions (Jon, 2026-12-16)

- **Spare time is contact, then the pile.** The carrier runs at a natural
  speed. Then he is hit, held up and driven while others join, sometimes after
  a broken tackle. What is left is the pile on the ground before the whistle.
  The record's time is still met (since 2026-12-17, to within a second: the
  natural length comes first).
- **Failures are the opposite of feats, and never get a star.** Only the one
  that decided the down is called out (two at most). Its mark is a **down
  arrow in cold blue that drops into place** where a star would pop up, with
  the failure's name. The rest happen with no label.
- **One shared simulation** for all 22 players once the ball changes hands.
  Rule checks come first; then each kind of play moves onto it in turn.
- **New poses are drawn as their failure is built**, and Jon looks at each in
  the lab.
- **The story starts from each side's call.** The offense picks a play and the
  defense a scheme, each chosen to suit the outcome, and everything that
  follows is told as those two calls being played (see "The two calls").
- **Likely events go with the call as a list** (Jon, 2026-12-16): one entry
  per event kind with its chance, such as `{kind: "pressure", p: 0.3}`.
- **A tackle's spare time has a shape** (Jon, 2026-12-16): `at` stays where
  the ball is spotted (the record's yardage). Three optional fields join it:
  `contact` (when the first man takes hold; held up and driven from then to
  `t`), `down` (where he ends up when not at `at`: driven back after his
  furthest point, forward progress) and `whistle` (the pile lies from `t` to
  it). All null draws as before.
- **A run's spare time, with no pile** (Jon, 2026-12-16): `Handoff.wait` is
  how long the back waits behind the line for his hole (1 s or less: he
  stands, patient); with more to spend he first fakes going out somewhere
  (`Handoff.out`) and comes back to take the ball. A broken tackle's
  `Evasion.drag` is how long he drags the man before he slides off. The
  wider path stays as via points. Both sides time the run from these.
  Spent in that order: patience (or the fake out), a broken tackle where a
  man can meet him, a wider path, then even pace.
- **Simulate honestly, then pop in an event** (reassess with 4a: since the
  looser facts, far fewer arrivals are ones the facts forbid) (Jon, 2026-12-17, after
  seeing the missed tackle in the lab): let every man play as he really
  would, and where one would arrive where the facts say he can't, drop in
  a failure or feat that stops him (a missed tackle, or any other that
  does the same). Chosen as it is about to happen, carried on from there.
- **Plan backward, so nothing has to give.** Jon's point: the outcome is fixed
  and everything else is ours to write, so a rule should never lose to the
  clock. The sample agrees. On 365 of 381 runs out of bounds, a free defender
  could be within 2 yd of the spot from where he already stood when the
  carrier got the ball. From the snap, it is all 381, and all 19 laterals
  looked at (17 of them the lab's).
  That checks distance at 0.9 of top speed, not his coverage job. If a down
  turns up where a rule and the record's time cannot both hold, don't choose a
  loser in code: count it and bring it to Jon.
- **How strict the facts are** (Jon, 2026-12-17). Hard: the outcome (spot,
  possession, score, touchdown, turnover, the clock between snaps), how
  (run or pass, complete, sack, scramble, kick, out of bounds), what
  happened to the ball (fumbles, laterals, recoveries, picks), who had it
  (passer, carrier, target, picker, recoverer), and the calls where
  charted. **Looser: who on defense.** The record's tackler must take part
  in the tackle, not be first there nor the only one near: anyone well
  placed may hit first, slow him or pile on (sacker and picker stay hard).
  **Looser: time.** A down is drawn at its own natural length, bent toward
  the record's only as far as it must to land within a second
  (`complete.BEND`); the clock keeps the record's.
- **The client picks contact** (Jon, 2026-12-18). With everyone chasing,
  the server cannot say when the first man gets to the carrier (its bound
  is about half a second off either way). The server's `contact` is the
  latest; the open field sets it at the first honest arrival from when
  the carrier can still be driven on to the spot by the down (AFTER_MAX,
  DRIVE_PACE), and redraws him held up from there. Who takes hold is the
  client's; the down's time, the spot and the clock stay the server's.
- **One model decides contact, and caps reset after a change Jon approves**
  (Jon, 2026-12-18, after asking why progress was slow). Why: the server
  (`complete.py`: `ready`, `meets`, OPEN_READ) and the open field
  (`open.ts`) each modelled when a defender gets to the carrier, and every
  gap between the two showed up as a broken rule (R4 early men with
  nothing to do, R14 a man forced in from afar, R3 men held back). Fixing
  one gap opened another, and the contract's caps, which no rule may rise
  past, made a change that is better overall land only once every call
  was patched. So:
  - **The client's simulation alone says when contact comes** on a down the
    open field draws. The server gives the facts (spot, outcome, who had
    it, the record's tacklers) and a window for the down's time; it no
    longer predicts arrivals there (`meets`, `firsts`, the `first` bound in
    `held_up`, OPEN_READ, OPEN_ACCEL go). `contact` from the server is at
    most a hint. Off the open field (QB runs, kick returns, picks, loose
    balls, chains) the server keeps timing until each kind moves onto the
    simulation (milestones 5 to 7). The time still lands within BEND of the
    record's, and the clock stays the server's.
  - **A structural change lands on the sweep and Jon's look in the lab,
    not on per-call caps.** When the sweep's totals improve on the whole
    and Jon has looked, the contract's `CEILING` is reset to the new
    counts in the same change, and from there lowered as rules fall, never
    raised. Between such changes the caps hold as before. A rule that rises
    in a structural change is named in the log with why.
  - **Smaller pieces where they stand alone**: a step whose sweep can be
    judged by itself lands by itself (removing trailing apart from moving
    contact, for instance), rather than one change held until every rule
    is back under its cap.

## The method

Today the story is written forward: line up, run the play, then see who is
near. Fixing one fault afterwards breaks something else. Instead:

1. **Pin the facts.** Who has the ball, where and when: the beats. The client
   never moves a beat, because the server's clock depends on them.
2. **Choose both calls to suit the outcome.** They give every man his job and
   say which events are likely.
3. **Cast backward from the end.** Give each beat that needs a cause a man to
   cause it, before anyone moves: who forces him out, who is about to hit the
   man who pitches, who makes the tackle, who blocks whom and until when. A
   man who could not get there from his job shades toward it from the snap.
4. **Simulate forward, all 22 together, tick by tick.** Each man does the
   first of these that applies:
   1. keeps his pinned appointment;
   2. plays his part in an event (a fall, a block, a miss);
   3. does his cast job;
   4. goes to the ball: defenders by the angle that meets the carrier,
      teammates to the most dangerous defender they can reach;
   5. keeps his own space.
5. **Explain early arrivals before they happen.** When a defender who is not
   the tackler will reach the carrier within about 30 ticks, choose an event
   that stops him: a teammate blocks him, or a feat or failure from the
   catalogue. It is chosen ahead of contact and played from there, so there is
   one forward pass and no repair loop.
6. **Check.** The rules run over the finished strip in tests, in the sweep and
   in the lab. The game itself does not run them.

**Expect many early arrivals.** With honest chasing and today's blocks, five
or more defenders reach the carrier before the record's tackler on 87% of
runs, 82% of kick returns, 74% of scrambles and 26% of catches. So the first
answer is always a block that holds. Misses and falls are for the few left
over: aim for no more than three on a down.

### The two calls

Both are in the PlayCall already: `concept` for the offense, `defense.front`
and `defense.coverage` for the defense. But they are mostly labels:

- **The choreographer never reads any of them.** It sees only each man's job.
- **Play action has no fake.** `complete.py` draws it, a screen, an RPO and a
  trick play like any other pass or run; only a sneak is special.
- **Coverages barely differ.** Outside man or zone, cover 2 sets its corners
  at 9 yd, not 13, and every safety gets the same deep zone. On a run the
  fill is always cover 3.
- **Routes are random** and separate: no two receivers run a pattern together.
  The record's route for the target (`PartialCall.route`) is captured, then
  never used.
- **The fill ignores the outcome.** A coverage the record lacks is drawn from
  the team's habits, whatever the play then does.

Of 3,112 runs and passes in the sample, the record names the coverage on 1,957
and a special concept on 739 (2023, a well-charted season; before 2016 it has
neither).

How to choose:

1. **The record wins.** A charted call is a fact and stays.
2. **Else weigh habit by fit:** the team's tendency for the situation, times
   how well the call explains the outcome. A long touchdown suits a blitz with
   nobody deep; a sack suits a blitz or tight man; a short catch suits soft
   zone.
3. **If a charted call fits badly, keep it** and let a failure explain it: a
   deep catch against cover 4 is a blown coverage.

The choice stays on the **server**: it has the record and the habits, and a
call can change times (a fake delays the throw). The client plays it.

What each call should look like, and the events it makes likely:

| Call | On the field | Likely events |
|---|---|---|
| Inside zone, outside zone | the line steps together; the back reads and cuts | a lineman loses his feet; the back cuts back |
| Power, counter (**new**) | a guard pulls through the hole | a pancake; the puller misses |
| Draw (**new**) | shows pass, hands off late | rushers run past him |
| Play action | a fake handoff; the line blocks as on a run | a linebacker bites |
| RPO | the passer reads one defender, then hands off or throws | that man picks wrong |
| Screen | the line lets rushers by and leads the catch | rushers overrun it; a lead block |
| Dropback: quick, deep, flood (**new** patterns) | routes that work together | a slip; a mix-up where routes cross |
| Man (cover 0, 1, 2 man) | each defender follows his man | a slip, a jam, a collision on crossing routes |
| Zone (cover 2, 3, 4, 6, 9) | the right number deep, eyes on the passer | a gap between zones; a mix-up |
| Blitz | extra rushers, fewer in coverage | a hurried throw; nobody deep |

### Who decides what

- **The server** (`complete.py`) decides both calls, and what changes the ball's path or its
  times: the route of the run, when contact comes, when a pitch goes.
- **The client** decides what the other 21 do and which events explain it,
  because only the client knows where everyone is. Its choices are seeded from
  the call's id: same call, same strip, for every viewer.
- **Evasions and lead blocks move to the client** (`StiffArm`, spin, juke,
  hurdle, broken tackle, `LeadBlock`). The server picks them today by guessing
  where a defender will be, which is why a stiff-armed man can arrive early
  and run alongside. Feats the record names stay on the server.
- **The rule (Jon, 2026-12-17): the server writes the script, the client
  stages it.** The script is what happens, who does it and when: beats,
  the ball's path and the carrier's (one thing), the length, both calls,
  what the record names. Staging is how everyone else gets where the
  script needs them, and which events explain it. The smell is the server
  needing an unnamed man's position at a moment; a bound ("from here he
  can be there by t") is fine. The server's times leave slack, and the
  client takes it up with events. Staging still on the server today:
  `shade`, `bring`'s choice of route, the chase-down (`runs_down`),
  blocking pairs (used only to time `freed`); `evade` and `lead_block`
  are already milestone 5's.

### What it covers

Every strip the choreographer makes, in the lab and in live games. The outcome
never changes; details we invented (a path, when a pitch goes) may.

- **Runs, catches, scrambles, picks, returns, loose balls, chains:** nearly all
  change, as their milestone lands.
- **Sacks and incompletions:** no run in the open, so less changes, mostly in
  milestones 2 and 8.
- **Kneels, spikes, kicks at the posts, fouls before the snap:** should look
  almost the same. A big change there is a bug.

How a change reaches the screen:

- **The lab's real plays** are completed again on each load: everything shows.
- **The lab's hand-written plays** (`examples.ts`) get the client's changes
  only. Their times and paths are typed in, so one that breaks a rule is
  edited by hand.
- **Live games** get the client's changes at once. The server's (times, the
  ball's path) are stored in the build, so they need `fb build --all`, which
  is Jon's to run. A session already started keeps its old build.

### Cost

Strips are built on the client at the snap (`ecs/systems/field.ts`), not
stored. Today: median 12 ms, 95th percentile 21 ms, worst 69 ms, in Node on
Jon's machine. Keep the median under 30 ms and the worst under 100 ms. If that
fails, move `choreograph` to a Web Worker (it is pure, and the call arrives 45
ticks before the snap) rather than cutting rules.

## The rules

Each is a pure function over the strip and its call, returning who broke it,
from when to when. Thresholds are first guesses; tune them in the lab and
record changes in the log.

"Free" means on his feet, not in a block, and not in an event.

| # | Rule | Broken when |
|---|---|---|
| R1 | Nobody goes out of bounds unpressed | no free opponent within 3 yd in the 0.5 s before he is out |
| R2 | A lateral escapes danger | no free opponent within 2.5 yd, or closing and 0.5 s away, as it leaves |
| R3 | Defenders go to the ball | a free defender moves away from the carrier at over 1 yd/s for 0.5 s; one ahead of him may give ground at first (a safety's cushion) |
| R4 | Who reaches the carrier tries to bring him down | a free defender is within 1.5 yd for 0.3 s with no tackle, block or event |
| R5 | Blockers have a man | a blocking pose with no opponent within 2.5 yd for 0.5 s |
| R6 | A blocker whose man leaves finds work | 0.75 s with no new man and not moving with the play |
| R7 | A carrier in the open runs | under 60% of his top speed for 0.5 s with no opponent within 4 yd, once he is under way. Not for a passer in the pocket, a runner waiting for his hole (the handoff's `wait`, 1 s at most: Jon, 2026-12-16), or a man giving himself up |
| R8 | Nobody's pace hangs on another's | the median free man is under 3 yd/s for 1 s while the carrier is in the open |
| R9 | Speed changes are human | anyone changes speed by more than 12 yd/s² outside a fall, a hit or a cut |
| R10 | The tackler goes for the man | he is ahead of the carrier and running away from him for 0.5 s |
| R11 | Everyone knows where the ball is | a free man faces and moves away from it for 1 s, unless a failure has him fooled |
| R12 | Teammates help | no teammate within 8 yd of a long run (15 yd or more) makes or seeks a block |
| R13 | A loose ball draws a crowd | fewer than two from each side go for it, when they are within 8 yd |
| R14 | Every fall has a cause | a man goes down with no hit, dive or event |
| R15 | Not too much | over three failures in a down, over two called out, or the same one twice (but two missed tackles by two men: Jon, 2026-12-17) |
| R16 | Both sides play their call | play action with no fake; the wrong number of defenders deep for the coverage; a man defender who leaves his receiver before the throw with no event |
| R17 | A carrier heads for the goal | he moves across or back for over 0.5 s while he could reach the goal line before any defender could reach him (Jon, 2026-12-17) |

The contract test's rules stay: top speed, idling, crowding, the ball where
the beats say. Its "glued" rule becomes R4.

## The catalogue

Each event says who may do it, what it does, how long it takes him out, and
which pose it uses. "Opens" helps the offense; "closes" helps the defense.
**New** marks a pose to draw; the rest use existing ones.

**On the line**

| Failure | Effect | Pose |
|---|---|---|
| Defensive lineman loses his feet | opens a hole | `offBalance`, `tackled` |
| Defensive lineman shoots the wrong gap | opens | `rushMove` |
| Two rushers collide on a stunt | opens, buys the passer time | **new:** collide |
| Blocker loses his feet | closes: frees a tackler | `offBalance`, `tackled` |
| Blocker whiffs, lunging | closes | `offBalance` |
| Blocker is driven back into the runner | closes: he bounces wide or stops | `anchor`, `offBalance` |
| Two blockers take the same man | closes: frees the other | `block` |
| Men trip over the pile | either | `tackled` |

**Receivers and coverage**

| Failure | Effect | Pose |
|---|---|---|
| Defensive back slips on the break | opens | **new:** slip |
| Defensive back bites on a fake or double move | opens | `cut` |
| Defensive back turns the wrong way | opens | `backpedal`, `run` |
| Two defenders run into each other on crossing routes | opens | **new:** collide |
| Coverage mix-up: two take one man | opens | `run` |
| Defensive back jumps the route and misses | opens, long run after | `diveBat` |
| Receiver is jammed at the line | closes | **new:** jam |
| Receiver slips out of his break | closes | **new:** slip |
| Receiver is rerouted by a linebacker | closes | `offBalance` |
| Receiver runs the wrong route or stops early | closes | `idle`, `cut` |
| Receiver never finds the ball in the air | closes | `run` |
| Receiver drops it, or it goes off his hands | incomplete | `catch` |

**Passer and backfield**

| Failure | Effect | Pose |
|---|---|---|
| Passer trips dropping back | a sack, or a hurried throw | `offBalance` |
| Passer holds it too long | a sack | `pocket` |
| Passer throws off his back foot | a poor throw | `throw` |
| Back runs into his own blocker | closes | `offBalance` |
| Back misses his block | pressure | `offBalance` |
| Back slips on his cut | closes | **new:** slip |

**In the open field**

| Failure | Effect | Pose |
|---|---|---|
| Missed tackle: dives and gets air | opens | `diveTackle` |
| Arm tackle that slides off | opens | `shed` |
| Bad angle: overruns him | opens | `cut` |
| Frozen by a fake | opens | `offBalance` |
| Two tacklers collide | opens | **new:** collide |
| Chaser trips over a man on the ground | opens | `tackled` |
| Chaser runs out of steam | opens on a long run | `run`, `walk` |
| Carrier stumbles and keeps his feet | closes: he is caught | `offBalance` |
| Carrier cuts back into trouble | closes | `cut` |
| Escort overruns the man to block | closes | `run` |
| Escort blocks nobody, looking the wrong way | closes | `run` |

**Kicks and loose balls**

| Failure | Effect | Pose |
|---|---|---|
| Coverage man is knocked off his feet | opens a lane | `tackled` |
| Coverage man leaves his lane | opens | `run` |
| Returner misjudges the kick and backs up | closes | `backpedal` |
| Blockers collide setting up the return | closes | **new:** collide |
| Man falls on the ball and it squirts out | a longer scramble | `diveTackle` |
| Man overruns a loose ball | a longer scramble | `cut` |

**Not a failure, but needed:** held up and driven, for spare time. The carrier
stays on his feet, wrapped up, while others join. **New pose, the first to
draw**, because milestone 3 depends on it.

Choosing one:

- It must fit the men, the place and the outcome. Nothing "opens" for a man
  the record stops there.
- Weights make the everyday ones common and the rest rare; the seed picks.
- A failure that decides the down is called out. If the same moment is also a
  feat (a broken tackle is the tackler's miss), the feat's star wins.
- **Variety:** where nothing needs explaining, some downs still have one
  unlabelled failure away from the ball. Start at 1 in 4 and tune in the lab.

## Milestones

### The order from here (Jon, 2026-12-18)

1. **Stop holding the defense back:** 4a's "Who on defense" group as one
   change (Start here).
2. **The other kinds of play onto the shared simulation:** milestones 6,
   5 and 7, kick returns first (the worst: of 125, R3 72, R10 52, R11 42),
   then scrambles and picks (every scramble out of bounds breaks R1), then
   loose balls and chains. Milestone 9 deletes the old paths as each goes.
3. **The biggest counts:** R9, speed changes are human (3,821 of 3,891
   downs: men move by fixed-speed legs, so speed jumps at every leg's ends;
   an acceleration model for every man), and R5, blockers have a man
   (1,925: backs in protection with nobody, the line after the throw;
   milestone 8's sacks and incompletions).

4a's "Time" entries go with whichever of these they touch.

Each ends with the sweep run before and after (counts in the log), the
contract green, `vp run verify` green, the hand-written plays it touches
keeping its rules, and Jon's look in the lab. Bump
`build.VERSION` whenever completion changes, then `vp run gen:plays` (and
`vp run gen:api` if a wire type changed), and tell Jon when live games need
`fb build --all`.

### 1. Measure

- [x] `web/src/plays/rules.ts`: R1 to R16, pure, each with a test that breaks
      it and one that keeps it
- [x] A committed sweep: the server writes a seeded sample of a season's
      completed calls to a file outside the repo; a web script draws them and
      prints counts by rule and kind of play, the worst few ids, and the draw
      times. The earlier sweeps were scratch scripts and are gone. Node runs
      the TypeScript directly, with a resolve hook for the missing extensions
- [x] The table above repeated with it, as the baseline in the log
- [x] The contract test prints the new rules' counts without failing on them;
      each milestone then turns its own rules on (`ENFORCED` in
      `contract.test.ts`; `--reporter=verbose` shows the counts)
- [x] The lab's Downs page lists a down's broken rules, each a link to its tick

### 2. The two calls

Before the movement work, because each man's job comes from it.

- [x] One table of calls on the server: each call's jobs, its fit with each
      outcome, and the events it makes likely. Data, not branches
- [x] Fills weigh habit by fit; charted calls stay facts
- [x] Coverages differ where it shows: how many deep, how deep, who blitzes;
      runs get a real coverage too
- [x] Route patterns replace random routes, built round the target's charted
      route where the record has one
- [x] The fake on play action, the RPO's read, the screen's release. Reuse
      `handoff` and `takeHandoff`; a pose for keeping the ball if it needs one
- [x] Power, counter and draw, as fills only: the record never names them
- [x] The client gets the likely events with the call (milestones 4 and 8 use
      them), as a list of `{kind, p}` (Jon settled it)
- [x] The sweep counts calls by outcome, so a bad fit shows. Check each
      coverage's share against the charted seasons, so fit does not swamp habit
- [x] R16 holds on runs and passes

### 3. Spare time (server, with the client drawing it)

- [x] The shape, in `call.py` and `call.ts` under the same names: a tackle
      gains when contact comes and when the whistle goes; `t` stays the moment
      he is down. Settle it with Jon before building
- [x] `length()` and the strip's whistle agree (the contract checks this)
- [x] `complete.finish`: natural speed first; then the hold-up (up to about
      1 s); then the pile. Weaving only where there is room and a reason
- [x] Short catches with a long time are forward progress: held up at the
      catch, the ball spotted at his furthest point (Jon, 2026-12-15)
- [x] Runs out of bounds and touchdowns have no pile, so spend the time before
      the open field: patience behind the line, a wider path, a broken tackle
- [x] New pose: held up and driven (first pass; Jon to look at it in the lab)
- [x] R7 holds on runs and catches (the contract enforces it on every call with no chain)

### 4. The shared simulation, on runs and catches

Catches come in with runs from the start (Jon, 2026-12-16): a long catch with
time to spare drew the two teams as two packs, the defense trailing behind
(`pursue`) and the offense running ahead of him (`convoy`), and nobody
blocking anyone.

- [ ] A new module for everything after the ball changes hands: the cast, the
      priorities, events, spacing. It takes positions and speeds in and gives
      a path for each man; `simulate` in `choreo.ts` still draws them.
      `chain.ts` already works this way (a step for everyone each tick), so
      start from its structure, not its ring
- [x] Linemen hold their man while he is there, and let go when he leaves
- [x] Receivers on a run block a real man, or go and find one (stalks;
      one in man coverage on him still blocks where his route ends)
- [ ] The first events: a held block, a missed tackle, an arm tackle, a
      lineman losing his feet, a bad angle
- [ ] `Failure`, a type beside `Feat`, and its own list on the strip. The
      chain's `Stumble` moves to it and loses its star
- [x] The down arrow: cold blue from `palette.ts`, drops into place, its name
      in the same font; Jon's look in the lab. (`ui/help.ts` does not explain
      feats, so nothing there)
- [x] R17 in `rules.ts` (with a test that breaks it and one that keeps
      it) and in the sweep; count it before changing anything
- [ ] A carrier who would otherwise weave with an open lane to the goal
      spends the time on a failure instead: a stumble that keeps his feet
      (`offBalance`), or a juggled catch. The server times it
      (`complete.py`, it changes when he gets where), the client draws it
      and lists it among the strip's failures; the chaser then catches
      him honestly. The weave stays where nothing better explains the time
      (R7 must still hold). Jon's example: `2023 snap bobbled, then
      caught` at seed=1, open to the end zone from tick 385
- [x] `failures` on the PlayCall beside `feats` (`call.py`, `call.ts`):
      the server's failures; the chain's `Stumble` moved there (Jon,
      2026-12-17). `stumble` and `juggle` are in
- [x] The cast on the client (`choreo.ts`, on catches): the record's
      tackler in a zone takes a route from the throw that meets the
      carrier at the contact time. The server keeps only a bound (log).
      Runs and other jobs not yet
- [ ] `shade` and `bring`'s choice of route move to the client with it;
      the server keeps only a bound that the time can be made
- [ ] R3 to R6, R8 to R10, R14, R15 and R17 hold on runs and catches

### 4a. Reassess what the strict facts built (Jon, 2026-12-17)

Much of milestones 1 to 4 was built to keep only the record's tackler on
the carrier (level 5) and to fill the record's exact time (level 6). Both
are looser now ("How strict the facts are"). Before more is built on them,
look at each: keep, simplify, or remove. Measure each change with the
sweep. A first guess is given with each entry; nothing here is decided.

**Who on defense (much looser):**

- [ ] **Trailing** (`open.ts` `trails`, KEEP_OFF 3.2, BACK_OFF, TRAIL_ANGLE,
      STEAM). The stand-in that keeps an early man off the carrier. Guess:
      remove; he makes first contact or joins, and the server's contact
      time comes from whoever can be there first (the record's tackler
      joins before he is down: "yards after contact", next).
- [ ] **Failures as stoppers** (`open.ts` charging, SOON, MISS_SPARE, the
      R15 budget). Once the only way an early man could touch him. Guess:
      keep as stories, chosen for likelihood, not need; fewer of them.
- [ ] **The record's tacklers timed to arrive exactly** (`choreo.ts`
      `chaseThenHit`, the shadow: SHADOW_OFF, SHADOW_CLOSE, SHADOW_IN,
      TIGHT; the cast on catches: CAST_OFF, CAST_LEAD). Guess: simplify;
      he goes for the man, and an early arrival hits early.
- [ ] **Pursuers held back** (`choreo.ts` `pursue` with FALL_AWAY 0.8,
      `headOff`, CHASE_TRAIL; ON_THE_BALL: zone men break on the ball to
      2 to 3.6 yd off). Guess: they chase to tackle; whoever gets there
      takes part.
- [ ] **The chain's ring** (`chain.ts` CHASE_NEAR 3.2, always turning; Jon's
      punt return example). Guess: remove with trailing.
- [ ] **The server making the record's tackler first** (`complete.py`:
      `held_up` meets only him, `meet = max(natural, ready(by[0]))`;
      `bring` bends his job; `runs_down`; `freed` timing his bout win).
      Guess: contact from the first man who can be there; `bring` only so
      the record's tackler can join by the down.
- [ ] **The rules and the contract** (`rules.ts` R4 counts the record's
      tackler waiting by him; `contract.test.ts` GLUED_MAX; R10). Guess: R4
      stays (a man by him does something); its waiting tackler goes away
      with the entries above.
- [ ] **"Simulate honestly, then pop in an event"** (decision above): the
      event was needed wherever a man "can't" arrive; now far fewer can't.

**Time (somewhat looser):**

- [ ] **Spending spare time** (`complete.py`: weave WEAVE_*, stumble and
      juggle, WAIT at the hole, the fake out FAKE_OVER, the broken tackle's
      drag DRAG_*, hold and pile HOLD_*, PILE_MAX, TACKLE_NATURAL, driven
      back, RETURN_SPARE across the field). Each exists to fill time the
      bend now takes first. Count how often each fires before and after;
      guess: thresholds and order want another look, and whether a second
      is the right bend.
- [ ] **Loose balls and chains still on the record's full time**
      (`complete_fumble` and kin: FUMBLE_AFTER, the *_SCRAMBLE caps;
      `complete_chain`). Guess: bend them too, then see whether men still
      stand round a ball fallen on early.
- [ ] **Provenance**: `beats.*.t` is now rarely a fact; the lab shows it.
- [ ] **Live**: a down's text comes at the record's whistle, up to a second
      after a shorter drawing ends (`live/state.ts` `held`). Guess: fine;
      or send it at the drawn whistle.

### 5. Scrambles, picks and the sideline

- [ ] These move onto the shared simulation (catches came with milestone 4)
- [ ] Someone is cast to force every run out of bounds; R1 holds everywhere
- [ ] Evasions and lead blocks move from `complete.py` to the client
- [ ] R3 to R10 and R12 hold on them, and R7, R8 and R12 on catches

### 6. Kick returns

- [ ] Punt and kickoff returns move over: lanes, blocks, the coverage closing
- [ ] `complete_return` stops making a returner wait near the catch: he runs,
      and contact or the wedge takes the time
- [ ] R7 and R8 hold on returns, Jon's kickoff and punt examples included

### 7. Loose balls, laterals and chains

- [ ] Fumbles and chains move over; the ring in `chain.ts` goes
- [ ] A lateral is timed by danger: run on until someone closes, then pitch.
      A middle leg's yards are soft, so he may run further to meet the danger
- [ ] A chain's first leg never waits for a tackler who was removed
- [ ] R2, R11 and R13 hold, all three of Jon's examples included

### 8. Before the ball changes hands, and variety

- [ ] The rest of the catalogue: jams, slips, bites, collisions, with their
      poses
- [ ] They explain the result: a man is open because his defender slipped; a
      target is covered because he was jammed
- [ ] Sacks and incompletions: the rush, the blocks and the coverage follow
      the rules to the whistle (R4 for the passer, R5, R6, R11, R14, R15)
- [ ] The 1 in 4 unlabelled failure away from the ball

### 9. Clean up

- [ ] Delete what the shared simulation replaced (`pursue`, `convoy`,
      `escort`, `headOff`, `chaseThenHit`, `chaseBack`, the chain's ring)
- [ ] Remove each constant `complete.py` mirrors from `choreo.ts` that nothing
      needs any more; list the ones that stay
- [ ] Every rule on for every down in the contract and every hand-written play
- [ ] Docstrings say what is true now, without naming this plan

## Risks

- **The server's guesses.** `complete.py` times a tackle from constants copied
  from `choreo.ts` (`PASS_SHED`, `ENGAGE_TIP`, `TACKLE_PACE` and others). If a
  block now holds longer, its tackler can be late. Change both sides together.
- **Too much slapstick.** If R15 fails often, blocks are not holding. Fix
  that; don't raise the limit.
- **Old paths beside new.** From milestone 4 to 7 both exist. Move one kind of
  play completely before starting the next.

## Working notes

- Git needs the passphrase in Jon's global CLAUDE.md. Suggest commit messages
  as one lead line and short bullets.
- Never use ports 8000 or 5173; run a second stack on others with
  `FB_API_PORT` and a scratch database.
- No real names in the sample's output, and no sample committed to the repo.
- Code, comments and tests never mention this plan or its milestones.

## Progress log

- 2026-12-18: Jon decided "One model decides contact, and caps reset
  after a change Jon approves" (Decisions), after asking why progress was
  slow. Start here redirected. No code changed.

- 2026-12-18: milestone 4a, stop holding the defense back: **in progress,
  not green** (contract fails; VERSION not bumped, still 76). Measured
  first: the first free unblocked defender could meet the carrier at his
  own pace a median 0.08 s before the server's contact, but over 0.25 s
  early on 668 of 1,725 tackles. In so far. Server (`complete.finish`):
  `opened` (the open field draws the down: a tackle after a handoff or
  catch, no OPEN_STOPS, `hold_up`, the runner no QB); there, contact is
  no sooner than the first man who can be there, any defender no blocker
  has (`firsts`, `meets`: from his post at the open field's pace,
  OPEN_READ, OPEN_ACCEL, or a zone man from the throw, BREAK_AFTER, by way
  of the catch); off the open field, as before (`ready(by[0])`, the cast
  on the throw, the cast guard on `runs_down`). The down still waits for
  each record's tackler by `ready` (by `meets` it raised R3, R4, R6, R11,
  R17). Client: the record's tacklers are not pinned in the open field
  (`stagedTacklers`, all but a feat's) nor drawn by `chaseThenHit` or the
  cast; trailing gone (`trails`, KEEP_OFF, STEAM, BACK_OFF, TRAIL_ANGLE);
  `hold` (the first man, the record's tacklers by the down, JOIN_MAX
  others; clear of men kept as drawn from the hit to the down,
  `apartFrom`); the client picks contact (`earliest`, `canMeet`,
  `meetAt`, carrier and ball redrawn held up; `memo.met`, `memo.way`,
  `memo.taker`); a man blocked near contact may shed it; the man on the
  receiver sees it at once; a block on a record's tackler lets go when he
  is due (`gone`, DUE_SPARE); a record's tackler never fails and commits
  to the down when due; failures only before `earliest`; past JUKES_MAX
  and SPINS_MAX, unlabelled, once a man; a man with no hold after contact
  keeps BESIDE the carrier (EASE_OFF). choreo: the pile reads the met
  tick and keeps its rings RING_CLEAR off where the carrier is driven.
  Sample, VERSION 76 baseline to now: R10 297 to 143, R1 245 to 243;
  worse R3 376 to 542 (runs 142 to 225), R4 424 to 483 (runs 123 to 238;
  catches 174 to 118), R14 12 to 104 (catches 79; one-tick falls into
  `tackle` by DBs and linebackers with nobody near: likely forced holds,
  started far off), R17 51 to 64, R11 193 to 208, R6 37 to 40, R15 0 to
  3. Draw median 19.0 ms. Contract: ceilings R3 60/58, R4 50/47, R15
  1/0, R17 9/7; nothing else. Newly broken against HEAD: R4 on `2019
  foul`, `2019 handoff outOfBounds`, `2023 snap bobbled, then handed off`,
  `behind the line` (a man reaches the carrier before he may be met, too
  far from the spot for `canMeet`, and runs past with no last resort);
  R17 on `impossible throw time` and `2023 snap bobbled, then caught`
  (the record runs him to the sideline, and with trailing gone nobody is
  ahead of him: the way to the goal reads clear); R3 on `2012 handoff
  tackle foul`, `2019 scramble tackle`; R15 on `2023 throw catch
  outOfBounds foul`. Open questions for the next step: a window to meet
  him sooner on plain tackles (`canMeet` needs at most AFTER_MAX yards
  left, driven no faster than DRIVE_PACE); a man there before he may be
  met needs a story (a last resort or a failure), not nothing; the
  forced first man (nobody honestly there by the latest) should not come
  from afar; `chaseThenHit` still draws kick returns and picks.

- 2026-12-18: Jon set the order from here (Milestones, "The order from
  here"): stop holding the defense back, then the other kinds of play
  onto the shared simulation, then R9 and R5. The repair pass is parked.
  No code changed.

- 2026-12-18: milestone 4a, the method applied wider (Jon: do all three;
  ceilings, R1 and more of R4, a repair pass). (1) The contract caps
  every rule but R9 (`CEILING`), lowered to what it breaks now: R1 27,
  R12 2, R17 7. (2) `open.ts`: out of bounds, a free defender presses him
  to the sideline: the man already within 3 yd in the last PUSH_TICKS,
  else the one with least to spare who can be PRESS_OFF inside him
  PRESS_LEAD before he goes out, not running from him to get there, sent
  no sooner than PRESS_WINDOW (240 ticks; 90 cost most of the gain, no
  window broke the contract's crowding on 2023 handoff outOfBounds). He
  runs to the first place inside him he can reach in time, and inside
  PUSH_NEAR shoves him out (`tackle`). Blockers may still take him. Two
  more last resorts after the juke or slip: a spin (a feat, SPINS_MAX 1:
  the carrier turns a full circle, the man grabs air, then `offBalance`)
  and an unlabelled stumble (STUMBLES_MAX 2, once a man: `offBalance`,
  slowing on his way); both need room for the man (`roomFor`). Sample:
  R1 290 to 245, R4 443 to 424, R3 385 to 376, R17 60 to 51; R6, R11, R12
  up 1. Draw median 23.9 ms. R1 left: mostly nobody can get there at
  0.9 of his pace; scrambles (48) and kick returns (23) have no open
  field. (3) The repair pass is not started. What it would reach, from
  R4's 424 downs by where the break is: in the open field about 370
  stretches (the last resorts spent, or the man scripted or boxed in);
  with no open field about 230 (scrambles 137, kick returns 53, loose
  balls 22, picks 8). The second group has no tick-by-tick redraw, so it
  is the case for a pass after the draw.

- 2026-12-18: milestone 4a, the last resort (Jon: if our code does not
  detect it, it is worthless; once detected, change the story to suit).
  The SS on g1:708 stood a yard off the back because the open field had
  no option left: 29 ticks to the hit (MISS_SPARE 30), the join's spot
  taken (JOIN_APART), and keeping off from inside it backs away at 0.9
  yd/s. Now (`open.ts`) a defender within LAST_NEAR (2 yd) of the
  carrier before the hit, with none of the rest, gets one of: a juke (a
  feat, JUKES_MAX 1 a down: the carrier `cut`s away, his way as drawn;
  the man dives past to his own side, down, up; not from behind) or a
  slip (a failure, once a down within R15: new pose `slip`, feet out,
  sat back on a hand, rolled to the turf; skids SLIP_SKID ticks of his
  pace). Seeded which first; each needs a clear landing. `slip` joined
  the state sets (rules FALL, choreo NOT_FREE and LYING, open PINNED,
  strip BUSY, crowd FIXED, chain STILL); OpenKit has `frameOf`. The
  contract now fails if more calls break R4 than 47 (`CEILING`). Sample:
  R4 516 to 443, R3 444 to 385, R14 13 to 12; R1 283 to 290, R11 190 to
  192, R17 59 to 60. 331 slips and 183 jukes in 3,891 downs. What is
  left of R4 on runs: mostly downs with the slip or the juke already
  spent (about 60 of 100 stretches). Draw time: median 23 ms.

- 2026-12-18: the lab draws a sweep's down as swept. `FB_LAB_SAMPLE`
  names an `fb sample` file; dev-only `GET /api/lab/sample/{down}`
  (`lab_api.py`, id or slug, read each request) returns its completed
  call; the Downs page's `sample=g1-708` draws it, before `real` and
  `play`, and says why when it cannot. Tests on both sides. Checked
  through Vite's proxy on spare ports, not drawn in a browser.

- 2026-12-18: milestone 4a, a man on the receiver meets him early. The
  biggest R4 bucket left on catches was the first tackler in man on the
  receiver, backpedalling through the catch till contact (about 95). He
  keeps to the receiver past the catch (choreo's `react`), but the
  server bounded him as running from the catch spot with a 0.25 s
  margin, so contact could not come within about 4 yd of the catch.
  Now (`complete.py` `meets`) a man on the carrier can take hold
  anywhere on his way from MAN_MEETS (0.35 s) after the catch. Sample:
  R4 570 to 516, R10 330 to 297, R3 446 to 444, R6 37 to 36, R11 191
  to 190; one-tick jumps over 12 yd/s 18 to 20 (both new ones 12.1 and
  12.9). VERSION 76. What is left of R4 (unnamed men, sample): on runs 62 stretches
  idle within 1.5 yd on a plain tackle, 35 hovering before a join, 13
  before a bad angle; on catches 59 idle on plain tackles, 40 idle on
  held-up ones, 30 before a join, 33 before a bad angle. Two shapes:
  a carrier cutting back into a man in front, who stands by him (he is
  past MISS_SPARE, or his failure is spent), and a man beside a slow
  carrier long before the hit, trailing too close.

- 2026-12-17: milestone 4a, yards after contact. R4 broken down first
  (VERSION 74 sample): of its stretches, the record's first tackler at
  the carrier early on a held-up tackle, 139 on runs and 219 on catches,
  median 4 yd and 0.6 to 0.7 s before contact, keeping pace beside him
  (his last leg went straight to the hit spot, the carrier's way too).
  Now (`complete.py` `yards_after`, after the run is timed, so nothing
  before it moves): on a held-up tackle, the furthest point back along
  the run, AFTER_MIN to AFTER_MAX (1 to 5 yd), where the first tackler
  can be by the time the carrier gets there; clear of the run's stops by
  AFTER_MIN and after a burst; driven on to the spot by the down no
  faster than DRIVE_PACE (3 yd/s). For a zone man cast on the throw,
  straight from his spot (`meets`), as the client runs him. `Tackle.after`
  (yards) on both sides; contact moves there; no `down` with it;
  evasions and lead blocks only before it. Client (`choreo.ts`):
  `metWay`/`metAt` (`shortOf`), the run to there by contact, then
  `heldUp` driven on to the spot; the first tackler's hit, hold and cast
  aim there; a cast with no time for its spot goes straight to the hit
  (it had made one-tick legs: jumps to 315 yd/s). Fires on 588 of 1,601
  held-up tackles at first (median 3 yd). Tried: a man on him met as he
  catches it (no margin): contact on the catch tick, his legs not yet
  done, jumps in the contract; dropped. Sample: R4 773 to 570 (runs 278
  to 157, catches 365 to 286), R10 486 to 330, R3 503 to 446, R11 222 to
  191, R14 16 to 13; R16 34 to 35, R17 58 to 59. First tacklers early on
  runs 139 to 32. Men with a one-tick jump over 12 yd/s: 24 to 18. Tests:
  a run's contact to down allows the drive; the held-up pile counts a man
  still `tackled` at the whistle as down in it (the drive gives the
  others time to wrap him). VERSION 75, completed.json and the API types
  regenerated.

- 2026-12-17: milestone 4, the looser facts (decision above). Server:
  `bent` draws the end of a run or catch at its natural time (the last
  named man there, plus TACKLE_NATURAL 0.8 s for a tackle's hold and
  pile), the sack and the kick return likewise, within BEND (1 s) of the
  record; ON_TIME became BEND. The clock keeps the record's live time
  (drawing it at the strip's length broke a quarter run out in a play).
  Build VERSION 74. Client: a man there too late to fail joins the tackle
  (`joinHit`, plain tackles, two a down); two may go in to fail at once;
  a carrier held up draws a pile-on (two too late to wrap him dive on);
  a kick tackler pressed for time runs straight to the hit (`TIGHT`); a
  missed tackle lands clear of pinned men while he lies there; the men
  round a loose ball take their side from where they are as they go; the
  crowd's REACH holds before the pushes, not after (it had held men on a
  pile). Sample: R4 872 to 771, R3 552 to 502, R11 278 to 222, R17 85 to
  58, R10 506 to 486, R8 27 to 18, R7 1 to 0; R1 259 to 284, R14 11 to
  16. What is left of R4 is mostly the record's own tacklers at the
  carrier early, backpedalling beside him till their tick (runs 125,
  catches about 200). Joins fire 127 times; most late men (2,723) are on
  carriers held up, where the pile takes them. Tests changed with it: the
  server's timing tests allow BEND; a held-up pile needs one unnamed man
  down, not two; the open field's two-pack check skips the last half
  second of a long run (both sides strung out behind a man who outran
  them).

- 2026-12-17: milestone 4, receivers stalk a man on a run. Counting the
  unnamed men behind R4 first (open.ts, at the tick each starts trailing,
  held-up downs counted twice): 3,903 from in front never blocked in the
  open, 627 blocked and let go; behind him 1,607. From in front, why no
  failure: within MISS_SPARE of the hit 1,609, pinned later (a pile-goer)
  1,562, another man already charging (one at a time) 1,094, too soon
  after a failure 261, the down's budget 4. Most had a free teammate, but
  by then the defender is within 6 yd of the carrier. Now (`choreo.ts`
  `stalks`): on a run each receiver picks a man in coverage (the one on
  him in man, else the nearest on his side within STALK_REACH, 14 yd;
  never a tackler, a blocked man, or one a feat names) and from the snap
  goes straight at him, blocking from his own side; unless that man's
  part follows him (man coverage), then where his route ends, as before
  (decided once the defense is planned, by the plans' dependencies). The
  open field takes them (`OpenMemo.stalks`): his own man, taken once he is
  free and nobody has him. Sample: R5 1,973 to 1,931, R3 563 to 552, R6
  44 to 39, R4 876 to 872; R17 83 to 85. Small: the receivers do block,
  but most early arrivals come through elsewhere (on g0:4044 the SS is
  the right tackle's, who is late). What could come next (for Jon): two
  men going in at once where the down has room (the 1,094); a man there
  within the last half second joins the tackle, unlabelled (the 1,609).

- 2026-12-17: milestone 4, tacklers stop shadowing. R4 broken down by
  who: of 1,577 stretches, 687 were the record's own tacklers, at the
  carrier early and hanging on him till their tick (262 of them the other
  tacklers on runs). `chaseThenHit`'s long approach (over 90 ticks)
  followed the carrier to 0.5 yd. Now (`choreo.ts`) its target is kept
  SHADOW_OFF (4 yd) off the carrier on the tackler's own side, less and
  less over SHADOW_CLOSE (30) ticks to the spot where he meets him, but
  only while he can still be at that spot at 0.8 of his top; then in
  over SHADOW_IN (16). A follow leg's target now sees where the man is.
  Tried: 2 to 5 yd (4 best); a fixed 30 ticks in without the taper
  (speeds over 10.5 in the contract). Sample: R4 1,030 to 876 (the other
  tacklers on runs 262 to 37), R3 632 to 563, R10 593 to 507, R11 330 to
  275; worse R8 23 to 27 (kick returns' slow medians, mostly there
  before) and R17 80 to 83. Tacklers standing within 6 yd of the carrier
  for a second: 303 to 299 (a slow punt return's G2 stands 3.5 yd off
  instead of on him: the record's pace, not this). Client only: no
  VERSION change.

- 2026-12-17: milestone 4, the juggled catch. `Juggle` (kind, by, t,
  end) beside `Stumble` in `Failure`, a discriminated union on both
  sides. Server (`complete.finish` `woven`): where the time would go to a
  stumble and the carrier caught it, half the time (JUGGLE_SHARE) it goes
  to a juggle instead, 0.4 to 0.8 s at the catch, going on at
  JUGGLE_PACE (3 yd/s), a stop at yard 0 of his run. The draw is made
  only there, so no other down's draws move (drawn up front, it moved a
  completed call's tackle 0.3 s and crowded its linemen). Client: a
  `juggle` act over its span, the run slowed through `profiled`, a called
  failure JUGGLE with the down arrow. New pose `juggle` (Jon to look):
  off the right hand, out to the right, batted back across by the left,
  trapped, pulled in, then the carry's stride to the end. 10 juggles and
  14 stumbles in the sample; every rule flat. Jon's example juggles at
  seed 2. VERSION 73.

- 2026-12-17: milestone 4, the cast on catches. Client (`choreo.ts`): the
  record's tackler in a zone, on a completed throw, no longer holds his
  zone to the catch; from the throw (release + 6) he runs a timed leg to
  CAST_OFF (3 yd) short of where he meets the carrier, there CAST_LEAD
  (24) ticks before contact, then `chaseThenHit`. A first try (breaking
  flat out to 3 yd off the catch, then to the tackle spot) arrived early
  and ran beside or ahead of the carrier: R10 +63, then +88. Timed, he
  arrives on time. Server (`complete.finish` `ready`): that man can be
  there by the throw plus BREAK_AFTER plus his run from his spot by way
  of the catch; and with a hold-up he meets him (contact plus pile)
  instead of a chase-down. On Jon's example CB1 meets TE2 at 7.13 s and
  holds him up: no weave, no stumble. Stumbles on catches 27 to 16 (a
  cast man closes the lane). Every rule at or below the last baseline:
  R3 692 to 632, R10 654 to 594, R17 97 to 81 (all: Start here).
  VERSION 72.

- 2026-12-17: milestone 4, the down arrow (Jon). A called failure drops an
  11 px arrow (`feats.ts` ARROW, `sky` 2 to 4, ink outline) into the
  star's place over the man from when the failure starts: it falls
  DROP_FROM px over DROP ticks, slow then fast, settles with a pixel's
  bounce, and stays FEAT_SHOW ticks, no pulse; its name above in `sky` 4
  on the ink shadow once it lands. `view.ts` places it with the stars
  (pinned inside the frame the same way). Brings back a label for the
  chain's stumble (lost when it became a failure) and shows the new one.
  On Jon's example: STUMBLE over TE2 from tick 464. Tests for its drop,
  colours and name.

- 2026-12-17: milestone 4, the stumble (Jon chose the wire shape:
  `failures` on the PlayCall beside `feats`). `Stumble` left `Feat`: with
  an `end` the carrier keeps his feet, off balance (`offBalance`) and
  going on at STUMBLE_PACE (2 yd/s) to then; with none he goes down (the
  chain's, which chain.ts now puts among the strip's failures, called
  out, no star). Server, `complete.finish` `woven`: on a whole down's run
  to a tackle (not a sneak, not with a broken tackle's drag, 5 yd or
  more) that would weave, and with an open lane (nobody `ready` at the
  spot within STUMBLE_LATE of his own time there: a bound, not a
  position), up to STUMBLE_MAX (1 s) of the weave's time goes to a
  stumble 30 to 60% along the run, a stop in `run_clock` like a drag.
  Client: `profiled` draws it as a drag; `finish` gives him `offBalance`;
  the strip lists it as a called failure. Without the open-lane test it
  came on 457 downs (every weave): R4 -86, R3 +47, R11 +33. With it: 32
  downs; R3 688 to 692, R4 1,039 to 1,033, R6 46 to 45, R10 652 to 654,
  R17 100 to 97. Jon's example: a 1 s stumble from 6.98 s; he still
  weaves 389 to 463 before it (R17), since CB1 is 15 yd back: the
  client cast's job. Build VERSION 71, completed.json regenerated: live
  games need `fb build --all`. A test on each side; the knockdown test
  has 4 fewer cases (chain stumbles are no longer feats).
  Jon saw `offBalance` (a lineman's sway, arms out) read as dancing on
  the receiver. New pose `stumble` (poses.ts, 60 ticks): his toe catches
  and he lurches; pitched forward, his hand goes to the turf; two short
  stagger steps still pitched forward, the hand reaching ahead; he
  gathers into his stride. The ball stays tucked. A stumble shorter than
  1 s cuts it short. Rules count it as an event (as `offBalance`).
  Jon also saw the camera leave the receiver just there. Not the
  stumble: the camera (`view.ts` `cameraPath`) centred on the ball when
  the players did not all fit and shifted to take them all in when they
  did, a jump at the threshold; with the players spread about as wide as
  the frame it swung 250 to 300 px each way (up to 19 px a tick). Now
  one rule, continuous: toward taking them all in, else one end of the
  play, and the ball never outside the middle half of the frame
  (BALL_KEEP). Largest step off kicks 19 to 6 px a tick; a test.

- 2026-12-17: milestone 4, a cast on the server, tried and taken out (Jon).
  For Jon's example the record's tackler (CB1) is 15 yd behind at the
  catch; the carrier would have to lose 1.7 s for him to make the spot
  honestly. Of 29 R17 downs ending in a tackle, 17 need 0.7 s or less (a
  stumble's), 12 need more. Tried in `complete.finish`: bend the named
  tackler's zone so he meets the carrier at the spot by the carrier's own
  pace, then the hold-up and pile instead of a chase-down. Toward the
  spot: R17 100 to 80, R10 +29 (he waits in front and backpedals).
  Toward the catch, not ahead of it, 0.25 s early allowed: R17 84, R4
  +61, R10 +51 (in reach at the catch; glued while the leftover weaves).
  Strict: R17 98, and Jon's example lost. Cause: the server guesses where
  a zone man is when the ball changes hands, and the client's drop (0.75
  of top) and break on the throw put him elsewhere. Next: the stumble on
  the server, then the cast on the client (`open.ts`), the server keeping
  the contact time. The patch was scratch-only.

- 2026-12-17: milestone 4, R17 counted. Astray is moving at 1 yd/s or
  more with under 0.71 of it toward the goal (over 45 degrees off, or
  back) for 0.5 s, in a running pose or still making the catch on the
  move (the catch pose: without it Jon's example slipped through, its
  first 30 ticks being the catch). Clear is: running straight for the
  goal line at his top speed, he crosses it before any defender on his
  feet, at his top, could come within 1 yd of him on the way. Not during
  a back's wait at the hole. Sweep (VERSION 70, sample regenerated, the
  other counts as after the last entry): **R17 100**: runs 23, catches 61,
  scrambles 8, picks 3, loose balls 3, kick returns 2. 52 of the 100 also
  break R1. On runs and catches, by how the down ends: out of bounds 49
  stretches (he drifts to the sideline with nobody to stop him: R1's
  cause, milestone 5's caster), tackle 23 (weaves, most with `cut`),
  touchdown 10 (weaving inside 7 yd of the goal, `2023 power: touchdown,
  +1` waiting a second and then weaving at the 1), foul 3. Jon's example
  `2023 snap bobbled, then caught` (seed=1) breaks it at ticks 389 to
  439; from 445 the FS trailing 3 yd behind could reach him, so the rest
  of that weave is the trailing stand-in's, not R17's.

- 2026-12-17: milestone 4, the arm tackle and the bad angle. A charge now
  picks, seeded, one of the failures the down still has room for (R15):
  - Missed tackle, as before.
  - Arm tackle: within ARM_NEAR he takes hold (`tackle`), is dragged
    ARM_HOLD ticks while the carrier shows `shed` (his pose only; his
    way is pinned), then slides off to his own side or behind
    (`tackled`, `down`, `getUp`). Only on a carrier in `carry` or `cut`
    the whole while; with nowhere clear to fall, or not at him in half
    the charge, he dives instead.
  - Bad angle, from the side only: he goes for a spot ANGLE_BEHIND
    behind the carrier, crosses behind him, runs on OVERRUN ticks, plants
    (`cut`) and chases again.
  A man going in is no longer kept ROOM_THEM off the carrier (he could
  never reach ARM_NEAR). Few arm tackles come off (62 in the sample): the
  carrier is often still catching it, or nothing near enough is clear.
  Sample: misses 675, arm tackles 62, bad angles 90; downs with one, two
  or three failures 663, 70, 8. Sweep against two misses: R1 263 to 258,
  R3 670 to 688 (3 of them the failing men), R4 1,035 to 1,039, R11 332
  to 334. Draw median 22.5 ms. Lab at seed=1: arm tackle on `2023 throw
  catch outOfBounds foul` (FS), bad angle on `2023 snap bobbled, then
  caught` (FS); hand-written: `run-reach` (arm, DT2), `run-juke`,
  `run-broken`, `pass-hit` (bad angle, NB).

- 2026-12-17: milestone 4, two missed tackles a down (Jon). R15 lets
  `missedTackle` come twice by two men (TIMES); `open.ts` MISSES 2, the
  second at least MISS_APART ticks after the first, and a dive's landing
  is checked against where men already falling land (two had dived onto
  each other in `run-inside`). Two fixes it shook out:
  - A trailer a weave cuts back at, inside KEEP_OFF, eases off him
    (BACK_OFF, at most 0.9 yd/s: a full back-off broke R3 70 more times).
  - Gathering's second drawing started a pile-goer from his first plan's
    path, not where the open field had him, so he came from the wrong
    side (FS on `2019 handoff tackle`). It now follows the first
    drawing tick by tick to the tick he goes (`Goer.path`).
  Sweep against one miss: R4 1,046 to 1,035, R3 669 to 670, R1 253 to
  263, R11 326 to 332, R14 13 to 12. Two misses on 18 runs and 60
  catches. Lab at seed=1: `2019 throw catch outOfBounds foul` (CB2, SS),
  `2023 throw catch outOfBounds foul` (NB, CB1), `2023 screen to the
  back, across behind the passer` (DT1, MLB).

- 2026-12-17: milestone 4, the first event: a missed tackle. Trailers
  first (sample at VERSION 70): 3 a down at the median, 6 at the 90th
  percentile, 11 at most; on runs 1,731 come from in front, 782 from the
  side, 275 from behind. Counting only those from in front or the side
  more than 0.5 s before the hit, more than three on 16% of runs and 11%
  of catches: failures alone (R15: three at most, never the same twice)
  can't explain them all, so blocks are still needed.
  The strip has `failures` (`FailureSpan`: kind, label, by, from, to,
  called); rules treat a failure's span as an event, and R15 counts them.
  In `open.ts`, a defender who would get there too soon from in front or
  the side, with over MISS_SPARE ticks to the hit, charges and dives past
  the carrier: behind him and wide, to a spot nobody is near
  (CLEAR_LANDING; else he keeps going in, giving up after SOON ticks to
  trail), down DOWN_FOR ticks, up, and after him again. Once a down,
  unlabelled. Misses on 287 of 1,107 runs and 503 of 1,106 catches.
  Sweep: R4 1,170 to 1,046, R3 694 to 669, the rest level (R6 47, R10
  653, R11 326, R14 13, R15 0). Draw median 21.5 ms.
  For Jon's look (the lab completes with seed `lab:N`, not the contract's,
  so check misses under that seed): at seed=1, `2019 handoff tackle` (NT),
  `2019 handoff outOfBounds` (CB2), `2012 handoff touchdown foul` (CB2),
  `2023 throw catch touchdown` (SS), `2023 throw catch outOfBounds` (CB2).
  Next, after his look: the arm tackle and the bad angle.

- 2026-12-17: milestone 4, early arrivals: Jon chose (a) and (b).
  - (a) `complete.shade` (server): on a run or a catch the open field
    draws, a zone man the record does not name who would meet the carrier
    over 0.25 s before the hit (from his spot once the carrier has it, at
    0.95 of top) lines up and drops further off, half a yard at a time up
    to 5 yd, never shallower; underneath men stay under 9.5 yd (R16's
    shell), nobody within 2 yd of the sideline. Whole downs only (not the
    base of a fumble, lateral, muff or chain). VERSION 69, completed.json
    regenerated: live games need `fb build --all`.
  - (b) `open.ts`: a trailer who comes from behind the carrier runs out of
    steam: no faster than 0.9 of the carrier once he is KEEP_OFF away.
  - Tried and taken out: on a catch, stopping the defenders who break on
    the ball short of an early meeting (choreo). Small gain, and on Jon's
    long screen it left the safety stuck beside the carrier at the
    sideline, in the trailing stand-in.
  - Shading cost the one contract down whose pile had a wrapper not named
    (`2023 handoff tackle`: the safety, half a yard deeper, is now blocked
    when the carrier is met). `gathering` now lets a defender blocked
    within 3 yd of the spot shed it to wrap him (never to stand round), and
    men still busy keep standers off, not wrappers. Back to one down with
    a wrapper among the contract's held-up downs, as before.
  Sample (new completion, same 24 games): early arrivals of 0.25 s or more
  on runs 1,673 to 1,364, on catches 2,021 to 1,960; R3 718 to 694, R4
  1,213 to 1,170; worse R6 38 to 48, R11 320 to 327, R1 222 to 226.
  Jon found FS lined up past the end line (2023 handoff touchdown, from the
  2). A new rule in both `problems`: "{slot} lines up out of bounds" (past
  an end line or a sideline). In the old sample it caught 110 safeties by
  the goal line and 4 punters backed up at their own 4. Now nobody lines
  up or drops deeper than a yard inside the end line (`defense(deepest)`,
  deep zones, `shade`), and a backed-up punter stands half a yard inside
  his. The hand-written examples keep the same yard. The new sample has none.
  VERSION 70.

- 2026-12-17: milestone 4, the line holds in the open. Counting the
  trailers first: before this, 6+ unblocked early arrivals on 653 of
  1,107 runs and 432 of 1,105 catches. On runs most came loose 50 ticks
  after the handoff, 4 yd from him: `resultOf` lets a run's undecided bout
  go then, while the blocker stands in `block` to the whistle, on nobody.
  In `open.ts` now:
  - A blocking pose with no opponent within 2.6 yd pins nobody: he is free
    (judged as drawn, and tick by tick as the open field moves them).
  - A man let go of while a blocker (his own, else the nearest in a
    blocking pose or `offBalance`) is still on him is not let go: both come
    free that tick and the bout carries on as an open-field pair, held till
    the carrier is 7 yd past it (no seeded end). Not where the carrier is
    within 2 yd of it: that bout stays as drawn.
  - A blocker free before his drawn bout starts goes to his own man.
  - With nobody free to take, a blocker goes after the nearest defender
    not in a struggle (free or not), else on 5 yd ahead of the carrier.
  - A losing pair is never driven back toward a carrier within 3 yd; up
    to 4 room passes a tick (one squeezed between two pinned men needs
    them); after the play, a man inside his ring walks out to it (he had
    aimed where he stood).
  - A held-up down is drawn twice. The second drawing takes who comes
    free and which bouts carry on from the first (`OpenMemo`), and a
    pile-goer's spots and poses before he came free, so both agree up to
    the pile. `gathering` places standers clear of men still busy nearby.
  - `open.test.ts`: the line holds past its drawn release; nobody poses
    blocking with nobody to block (both fail before this).
  Sample: R5 2,803 to 1,971 (runs 1,103 to 260), R4 1,344 to 1,213, R3 783
  to 718, R10 656 to 652; worse R6 15 to 38, R11 314 to 320, R1 218 to 222.
  Every R5 left on runs and catches starts before the ball changes hands
  (backs and fullbacks blocking air, pass sets before the catch): milestone
  8. Scrambles (Jon's lab down `2023 tackle`) wait for milestone 5.
  Trailers on runs 6,130 to 2,481; downs with 6+: runs 653 to 248, catches
  432 to 416. Draw median 24 ms warm.
  What is left (question for Jon): run trailers are mostly safeties (1,000)
  and corners (618) nobody blocks; on catches, corners (1,023), safeties
  (702) and linebackers (605), already 3 to 4 yd off at the catch with any
  blocker 6 to 12 yd away. About a third of catch trailers come from
  behind, faster than a carrier the server keeps at weave pace. Blocks
  cannot reach them, and R15 allows three failures a down, all different.
  Options: (a) cast backward: defenders who would be early shade off from
  the snap (deeper, wider coverage), on the server; (b) chasers from behind
  who cannot catch him by the record's time run out of steam (a failure
  with no label, outside R15's count); (c) a carrier who could speed up
  does, and the server takes the time elsewhere.

- 2026-12-16: milestone 4 started: `web/src/plays/open.ts`, the open field.
  On a run or a catch (no fumble, chain, pick, lateral, scramble or kick),
  after the runner has it, everyone not pinned is worked out together tick by
  tick, as the chain is, and drawn by `simulate`. Pinned: the carrier, the
  passer, the record's tacklers, anyone a feat names, anyone in a line bout
  or on the ground until he leaves it, and the men a hold-up draws in (from
  their go tick; `drawDown(opened)` puts each exactly where the open field
  had him then). Free men see it 6 to 18 ticks after he has it. Defenders
  lead the carrier (his way smoothed, up to 0.8 s); each teammate takes the
  most dangerous defender he can reach in time and meets him on his side of
  the carrier; pairs hold 1.5 to 3.5 s (seeded) or till the carrier is 7 yd
  off, the heavier build driving; a blocker never retakes a man he let go.
  Spacing moves a pair as one; from the carrier only sideways. Avoidance bends
  a man round anyone within 2 yd ahead. Speed changes no faster than 10.
  An early arrival nothing explains yet (meeting him within 45 ticks, or
  within 4.2 yd of him) trails him, 3.2 yd behind at his pace, closing on
  that spot no faster than he is off it: the placeholder for the events item.
  Sample against the same calls without it: R1 308 to 218, R3 849 to 783,
  R11 334 to 314, R8 26 to 23, R12 28 to 24, R5 2820 to 2803; worse: R4 1165
  to 1344 (trailers within 1.5 yd of him) and R6 4 to 15. Draw median 23 ms,
  worst warm 68 ms. The hoard play no longer splits into two packs
  (open.test.ts); its unblocked defenders still trail the carrier, which the
  events item is for.

- 2026-12-16: milestone 3 done: R7 holds on runs and catches. Three causes,
  none of them the rule:
  - `weave` fell short of the length asked (the first and last legs cross
    half as wide; the width cap and the sideline clamp cut more), so the time
    left went into a jog. It now finds the width by halving on the drawn,
    clamped path, and adds cuts when the width is not enough.
  - A burst slows the rest of the run to keep its end (`paced`); with time to
    spare that is under R7's line. A burst now needs the rest still at
    WEAVE_PACE; else no burst, he weaves.
  - WEAVE_PACE 0.7 to 0.75 and the slack before weaving 15% to 3% (least
    0.75 yd), so the slowest unwoven pace (0.65 of top) is clear of R7's 0.6.
  - The wait at the hole (Jon's 1 s) is exempt from R7 for the handoff's own
    `wait`; the R7 line above says so.
  Sample (24 games): R7 14 to 1 (a kick return, milestone 6), R3 910 to 849,
  R4 1268 to 1165, R8 49 to 26, R11 385 to 334, R12 35 to 28, R1 314 to 308,
  R5 2816 to 2820, the rest the same. The contract enforces R7 on every call
  with no chain (5 chain calls break it). VERSION 68.

- 2026-12-16: milestone 3, the held-up pose. `heldUp` in `poses.ts`: leaning
  in, the ball tucked high with the other forearm clamped across it over the
  pads, feet churning, a little sway; a 4-frame loop. The carrier holds it
  from the hit to the down in place of the held carry frame. It is fixed and
  contact in `crowd.ts`, not free in the gathering, and an event in
  `rules.ts` (so R7 does not judge him while he is held). The lab's players
  page has it in the sheet and on U (held up, driven, down).
  `end.test.ts` checks he holds it from contact to the down. No completion
  change, so no VERSION bump.

- 2026-12-16: milestone 3, a run's spare time with no pile (Jon's shape:
  `Handoff.wait`, `Handoff.out`, `Evasion.drag`). `complete.run_clock` and
  choreo's `profiled` time a run the same way: even, but for a wait at the
  first via point and a man dragged at DRAG_PACE. In `finish`, what the hold
  and pile leave is spent: a wait at the hole (to 1 s, on a handoff), then
  a broken tackle on the nearest man free to meet the run (to 0.8 s), then
  weaving. A run out of bounds or to a touchdown with more than 1 s to spare
  has the back fake out first (3 yd to the side, away from the hole) and
  come back for the handoff. `evade` and `lead_block` time by the clock; no
  breakaway burst on a run with stops. Sample: of 107 handed-off runs out of
  bounds or in, weaving 13 to 1; 79 fake out, 69 wait, 7 drag a man;
  across all handoffs 459 wait, 31 drags. R7 23 to 16, R3 945 to 910, R4
  1,476 to 1,448. Fake outs are common on runs out of bounds (52 of 59):
  watch for sameness.

- 2026-12-16: milestone 3, forward progress. Held up 0.4 s or more, he is
  driven back (`Tackle.down`) on 60% of catches and 35% of runs, up to 2 yd
  over a whole second's hold, toward his own goal; `at` stays the record's
  spot. The rest who join (the record's later tacklers, the pile) meet him
  where he is driven to; a man wrapping on now comes to the carrier as he
  is driven and stays on him, timed on the carrier's drawn path (he had
  wrapped on air at the end spot: R14 14 to 28, now 13). Sample: 500 of
  1,251 held tackles driven back; R3 945, R4 1,476, R10 654, R11 385.

- 2026-12-16: milestone 3, the hold-up and the pile. `Tackle` has `contact`,
  `down` and `whistle` on both sides (Jon's shape); `length` and choreo's
  whistle read `whistle`. `complete.held_up`: he runs at his own pace to the
  first man, is held up and driven (to HOLD_MAX 1 s) while the rest join,
  goes down, and the pile lies (to PILE_MAX 1.5 s) till the record's
  whistle; only what is left over is woven into the run. A chase-down keeps
  the old timing (the time goes into the run, for him to be caught). Plain
  downs only: `complete(hold_up=False)` for fumbles, laterals, muffs and
  chains, whose endings are rebuilt after the hit. Choreo: his run ends at
  the hit, he is held at `at` in a stand-in (the carry pose, still) till
  `t`; the first tackler wraps at the hit and keeps hold (the tackle's
  middle frame) till he goes down; a blocked first tackler is let go in time
  for the hit. Followers' pace has a floor (FOLLOW_MIN 3 yd/s), so a carrier
  held where he caught it no longer stops his teammates. The contract's
  idle check stops at the down and its glued check at the hit. Sample: 1,251
  of 2,030 tackles held up, median hold 1.0 s and pile 0.9 s (308 at the
  pile's cap); R10 1,107 to 662, R11 907 to 508, R4 1,779 to 1,587, R3 1,514
  to 1,354, R7 24 to 23; R6 4 to 9 (picks, where the offense tackles).
  `down` is never set yet (forward progress is next).
  Then the pile itself (Jon: "There is no pile. Just the two of them"): the
  down is drawn once, and from where everyone is as he is met (`gathering`)
  the free men near enough go to him 8 ticks after the hit. Up to two more
  defenders who can get there before he goes down wrap him up and go down
  in the pile; the nearest four of each side who can get there before the
  whistle stand round it, 2 to 3.2 yd off, every man at his own angle, clear
  of the record's tacklers' hit points. Then it is drawn again with them
  sent there. Men blocking or blocked at the hit stay on their blocks.
  Sample: R3 1,354 to 932, R4 1,587 to 1,464, R11 508 to 388, R6 9 to 5,
  R14 12 to 14; draw median 11.8 to 14.6 ms.

- 2026-12-16: milestone 2 done. A designed QB run is one helper on each
  side (`designedRun` in choreo.ts, `running` in complete.py): a scramble
  within a second of his having the snap, counted from when he gathers a
  bobble. Play action and RPOs fake after a bobble too. With only one back,
  the target takes the fake and goes out from the mesh. R16 leaves out the
  men the record names (the tackler, the picker, the man who breaks up the
  pass), allowing one fewer deep for each, and skips the shell count when
  there are fewer than 4 yd behind its deep line (the goal line). An
  underneath zone man held at 10.5 yd stands 1.5 yd to the side of a
  receiver running past, instead of in his path, where the crowd pass had
  shoved him 3 to 4 yd deeper (this was the play-action drift). The contract
  now enforces R16. Sample: R16 189 to 35 (catch 16, incomplete 17, sack
  1, foul 1); other rules unchanged.

- 2026-12-16: milestone 2, runs and likely events. `calls.RUNS`: inside and
  outside zone, power, counter, draw, each with its gaps, a share (guesses:
  the record never names them), its fit with each outcome and how much
  likelier by situation (a draw on third and long, power short). A run with
  no charted concept takes one by `calls.run`. Power and counter pull the
  backside guard (`Block.pull`: round behind the line, through the hole,
  onto the playside linebacker; completion's `freed` counts the longer
  trip); a counter's back jabs away first (`Mesh.jab`); a draw hands off
  0.5 s later, at 5.2 yd deep. `PlayCall.likely` (`Likely`, both sides) is
  the events the two calls make likely, `calls.LIKELY` (guesses), merged
  by largest chance: the offense's concept, man or zone on a pass, a blitz
  at five rushers or more. Nothing reads them yet. Sample: inside zone 359,
  outside 294, power 185, counter 88, draw 42 of the runs; rules barely
  move (R10 1,111 to 1,105, R11 906 to 897); notes 105 to 104.

- 2026-12-16: milestone 2, the RPO's read and the screen. An RPO handed off
  has its receivers run a short pattern (the pass he read away from), then
  block at its end as on any run. A screen's three linemen nearest the
  catch get `release` and `lead` on their `Protect` (both sides): set, let
  their men by at the later of 0.8 s and 0.7 s before the throw, then run
  to a spot in front of the catch and lead the carrier. A man let by goes
  on at the passer, 2.5 yd off him, till the ball goes, then chases. Sample:
  counts barely move (screens are 154 downs, RPOs 171); R5 on RPOs 135 to
  131. R4 on screens stays high (99 of 154), and did before: it is the
  catch and run after, for milestones 4 and 5.

- 2026-12-16: milestone 2, the fake. A thrown play action or RPO with a
  back to fake to gets `qb.fake` (`Fake`: to whom, where, its moment, and
  `kept`, when he has it back and moves on), on both sides. The passer goes
  to the mesh as on a run and holds the ball out (the handoff pose, held on
  its last frame with the ball); the back takes the fake with empty hands,
  carries it through the line and leaks to the flat (a Route, so he no
  longer stands idle in protection); zone linebackers step 1.2 yd downhill
  till 10 ticks after it, then drop. Play action sets up to 2 yd behind the
  mesh, an RPO rides it a moment and throws from about there; both fit the
  record's throw time, else no fake and a note. A hand-written
  `pass-play-action` is in the lab. Also fixed: a filled set never empties
  a backfield FTN charts (the habit could pick "empty" under center and put
  the back out wide). Sample: R16 428 to 189 (left: 135 deep counts off,
  46 play action without a fake, 9 man), R5 2,974 to 2,812, notes 93 to
  105 (11 of them throws too quick for any fake). Play action throws
  with no fake: 21 to the only back (he would have to fake and then run
  his route from the mesh), 2 with no back, a few too quick.

- 2026-12-16: milestone 2, pass patterns. `calls.py` now holds the 13
  charted routes as shapes (`SHAPES`) and eight patterns built from them
  (quick, stick, smash, mesh, flood, dagger, verticals, post wheel), each
  routes by side, outside in. A pass takes a pattern with the target's
  charted route where he lines up (else anywhere, else one as deep as the
  ball went); the others run it, and the target runs his route's stem and
  break to the record's catch. The record never says where receivers line
  up, so a wide target's split is tightened (never under 6 yd) to start
  where the ball finds him halfway along his break; without that, digs to
  the middle from 16 yd wide could not be reached in time. `offense.pattern`
  is new on the PlayCall (both sides, the lab shows it). Sample: R3 1,550 to
  1,499, R10 1,126 to 1,108, R1 303 to 320 (out routes take men toward the
  sideline), notes 95 to 93. A target who can't reach the catch: 12 throws, mostly
  bombs of 36 yd and more thrown early (26 before the split was tightened).

- 2026-12-16: milestone 2, the defense. `server/src/fb/nfl/calls.py` is the
  table: each coverage's shell (high safeties, corner depth), its deep zones
  by role, man or zone underneath, its rush range, and its fit with each
  outcome. `complete.py` picks the coverage first (charted, else the habit
  weighed by fit), lines up by its shell and gives jobs from it; runs get
  the coverage too (deep men hold their zone, shuffling). `choreo.ts` keeps a
  deep zone man from coming up more than 2 yd before the throw and an
  underneath one under 10.5 yd. The pass fits are measured, not guessed:
  P(coverage | outcome) / P(coverage) on 2023's 21,734 charted passes. They
  are mild (0.5 to 2.1); the run fits and prevent stay guesses, as charted
  runs carry no outcome. A charted label with no shell (combo, blown)
  counts toward its alias in the habit. Sample (2023, 24 games, seed 7):
  - filled coverages were 96% cover 3; now cover 1 31%, cover 3 17%, cover 2
    17%, cover 4 12%, cover 6 10%, 2 man 6%, cover 0 5%; charted: 32, 19, 17,
    10, 10 (with combo), 7, 3.
  - R16 2,680 to 433 (runs 1,090 to 5). R16 judges a run by its high men
    at the snap, a pass by its deep men at the throw (or 2 s), man defenders
    left out; a man whose receiver stays in to block is exempt. What is left
    is mostly play action without a fake, then a few deep counts off.
  - Other rules barely moved (R1 303, R3 1,550, R4 1,799, R5 2,974).
  - Offense concepts are not in the table yet.

- 2026-12-16: milestone 1 done. `rules.ts` (R1 to R16, a break and a keep
  test each), `fb sample` (seeded games of a season, completed in memory, a
  call a line, refused inside the repo; `audit.plan` now shared with the
  audit), `web/scripts/sweep.ts` (Node runs it with a resolve hook), the
  contract printing counts, the lab listing broken rules. Baseline: 2023,
  24 games, seed 7: the same 3,891 downs as the table above (draw times
  match: median 11.8 ms, 95th 21.2, worst 74.2). Downs breaking each rule:

  | Rule | All | Run 1,107 | Catch 1,106 | Incompl. 570 | Kick 527 | Scramble 160 | Return 125 | Sack 105 | Loose 45 | Pick 29 |
  |---|---|---|---|---|---|---|---|---|---|---|
  | R1 | 308 | 59 | 165 | 0 | 0 | 48 | 23 | 0 | 5 | 8 |
  | R2 | 2 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
  | R3 | 1,533 | 870 | 458 | 0 | 0 | 85 | 91 | 0 | 14 | 15 |
  | R4 | 1,788 | 901 | 699 | 0 | 0 | 93 | 55 | 0 | 18 | 22 |
  | R5 | 2,983 | 1,103 | 897 | 496 | 89 | 157 | 81 | 99 | 34 | 26 |
  | R6 | 2 | 0 | 0 | 0 | 0 | 1 | 1 | 0 | 0 | 0 |
  | R7 | 27 | 10 | 11 | 0 | 0 | 2 | 1 | 0 | 0 | 3 |
  | R8 | 50 | 4 | 21 | 0 | 0 | 0 | 22 | 0 | 2 | 1 |
  | R9 | 3,821 | 1,107 | 1,106 | 570 | 527 | 160 | 125 | 105 | 45 | 29 |
  | R10 | 1,160 | 692 | 324 | 0 | 0 | 51 | 76 | 0 | 10 | 7 |
  | R11 | 912 | 576 | 205 | 0 | 0 | 42 | 66 | 0 | 14 | 8 |
  | R12 | 42 | 0 | 41 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
  | R13 | 24 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 22 | 0 |
  | R14 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
  | R15 | 0 | | | | | | | | | |
  | R16 | 2,680 | 1,090 | 861 | 469 | 0 | 133 | 0 | 78 | 27 | 21 |

  70 downs (2%) break none: kneels, spikes, fouls before the snap. What the
  counts say, and choices made in building them:
  - **R5** is mostly receivers blocking nobody on runs, then backs in pass
    protection with no rusher to pick up; **R16** is mostly the deep count:
    every coverage lines up two deep, so cover 3 on a run always fails. A
    run's shell is judged where it lines up (10 yd or deeper), a pass's at
    the throw (12 yd or deeper).
  - **R9** breaks on 98%: men move by fixed-speed legs, so speed jumps at
    every leg's start and end. It floods the lab's list with short spans.
  - **R3 and R10** judge a man's own velocity away from the carrier, not the
    gap opening (a carrier outrunning a chaser is not the chaser's fault).
    R10 is the tackler running ahead to the tackle's spot.
  - **R4** counts the record's tackler too, when he sits within 1.5 yd for
    0.3 s before his tackle pose starts: about 40% of R4's cases.
  - **R7 is low (27)**, not the 300 in the table above: a carrier slowed
    with chasers held 3 yd off is never "in the open" (4 yd), and a
    check of the old measure (under 3 yd/s, nobody within 4 yd, 0.5 s) finds
    1.5% of runs and catches. The slow-carrier fault shows in R3, R4, R10
    instead. Jon: R7 stays as it is for now; the 300 came from a measure
    that is gone and was likely never comparable.
  - **R1** presses with any opponent on his feet and not blocking, a tackler
    included; **R15** counts only the chain's stumble until `Failure` lands.
  - Rules take about 2 ms a down; the sweep of 3,891 runs in under a minute.
  - The contract's 228 calls (none enforced yet): R9 227, R5 168, R16 123,
    R3 83, R4 77, R11 50, R13 39, R10 36, R1 34, R8 12, R6 7, R2 6, R7 2,
    R12 1, R14 1.
- 2026-12-16: Jon's addition: the story starts from each side's call. Now
  milestone 2; the later ones moved down one.
- 2026-12-16: plan written. No code changed. The figures above came from
  scratch scripts on 24 games of 2023.
