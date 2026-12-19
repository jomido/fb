# The choreographer

The choreographer turns a `Down` (one down as the record has it, sent by the
server: `web/src/plays/down.ts`) into an action strip
(`web/src/plays/strip.ts`): every man's pose on every tick, and the ball's.
The field and the lab draw the strip (`web/src/plays/view.ts`); they never
decide what happens.

- **On the client.** The server sends only the record, and fills only what
  an older source lacks, so that every down looks like one from the newest
  data. Everything about how a down looks is decided here: where men line up,
  their jobs, their paths, who meets whom and when, feats and failures.
- **Deterministic and seeded** by the game and the down
  (`choreograph.seedOf`): the same `Down` always makes the same strip, so
  every watcher sees the same down.
- **Every man plays his part**, as a player in that spot would.
- **Every fact of the `Down` is met:** who has the ball, where each beat
  happens, who makes it, when the record times it, and where the down ends.
  `plays/facts.ts` is that check, run over real downs of every shape
  (`plays/downs.json`); it grows with each kind of down drawn.

## How a down is made

All in `web/src/plays/`, pure:

1. **The men** (`men.ts`): each man's group (what he plays), build (by his
   weight when the record has it) and skin (from his ref, so the same man
   looks the same every down).
2. **The lineup** (`lineup.ts`): where each man stands at the set, from the
   look and the personnel: the line around the center, tight ends on its
   ends, the quarterback by the formation, receivers spread to both
   sidelines with seven on the line; the front across from it, linebackers
   behind, corners over the widest receivers, safeties deep as the coverage
   keeps them. A kneel lines up in the victory formation. With no
   quarterback on the field, or with him the one the record hands it or
   throws it to (then he lines up as a receiver), a back (else a receiver,
   else the kicker) takes the snap; a receiver or an end handed it stands in
   the backfield the look counts.
3. **The simulation** (`sim.ts`): everyone, officials too, moves through
   one model, tick by tick. Each man's mind says what he wants (a place and
   a pace, where to look, or an act to play); his body gets there as a
   person does, speeding up and slowing at most his `accel`, turning a
   facing at a time, his stride by the ground he covers.
4. **The officials** (`crew.ts`): seven in their places, wing judges level
   with the ball, everyone walking in after the whistle; the nearest throws
   the flag for a foul, and the referee signals: a touchdown, an
   incompletion, a safety (a carry of the offense's that dies in its own
   end zone); out of bounds, the judge on that sideline stops the clock.
5. **The kind of down**: a plan (`script.ts`: the snap, the whistle, each
   man's mind, the ball, where it is dead) made by the kind's module, which
   may first recast who stands where: a man the record names trades spots
   with a mate nearer where he is needed (`lineup.nearer`), at his position,
   or, when even that one could not run there by the record's time from a
   stand, with any receiver (the target of a quick throw), any back of the
   defense (its breakup, near where the ball comes down by its target; its
   pick; its tackler; on a scramble, always the nearest; on a run, any
   back or backer). A punt's named tacklers are its gunners. `snapped.ts` makes kneels,
   spikes and fouls that stop play before the snap; `run.ts` makes runs
   that end in a tackle: the hole from the lane and gap, blocks a man each,
   the back's patience (none where waiting would make him late). A run out
   of bounds short of 8 yards bounces outside the edge on its side. How the
   line blocks it is the scheme (`run.schemeOf`): a sneak where the record
   charts one (the quarterback behind the center, the line driving); else,
   seeded, among those the down allows: zone (the line steps to the play's
   side together, farther round the end), power (the far guard pulls
   behind the line and leads through the hole onto a linebacker, who reads
   till he comes) or a draw (the line sets and the quarterback shows pass,
   the linebackers dropping, and the handoff comes late: only inside, and
   only out of time the record has to spare). `pass.ts` makes dropbacks: the pocket and the rush
   (a man each, the record's rushers), man or zone coverage from the look,
   routes (the target's as charted, or straighter when it would leave too
   little of the record's time for what follows; at a hitch's break in time
   to come back to the ball from a stand, and caught still coming back,
   unless the record has him gain ground sooner than he could turn),
   the throw at the record's time timed to meet him where it comes down (a
   short one lofted up to 1.2 s to wait for him) (near a lineman who knocks it
   down, if he could not get to the target; he goes straight at it), then a catch, a pick (its man sitting deeper and coming
   forward to it) or an incompletion; a sack, the sacker shedding to meet
   the passer at the spot, who drops no deeper than a step behind it; a scramble out of the pocket to the spot.
   What the record charts of a dropback is drawn: a play fake (the nearest
   back who is not the target crosses the quarterback, who shows him the
   ball before he drops, and the linebackers step up; not when the throw
   comes too soon for one); out of the pocket, he rolls toward the side he
   throws to and throws from there; a drop comes down in the hands of its
   man, who went straight to it and is set, and falls at his feet (any other
   incompletion a step past him); a contested ball has the nearest man in
   coverage who can be there go up for it with the target, whose catch is
   then a leaping one, with its star; a man the record has hit the passer
   sheds in time to be on him just after the ball leaves, and puts him
   down (QB HIT, its star); a screen's two nearest linemen let their men go
   before the throw and get out in front of it. Once it is thrown, the
   protectors go after the ball at a jog, to where it comes down and the
   man with it, stopping a few yards off; they pull up when it falls
   incomplete. The other receivers' routes
   are a combination for each side of the ball (a hitch under a corner, a
   slant and a flat, verticals, a flood), a back swinging out or sitting
   over the ball; one that would end where the ball comes down runs deep.
   A man the record has make the tackle is placed to: one in coverage sits
   just past where he meets a catch, or past where a scramble ends, even in
   man (coming from deep, he stops in front of the carrier); a picked-off
   passer goes after the man with it; a
   rusher sheds in time from where the rush took him, at a lineman's pace,
   or drops off the rush when he could not; one of the passing side after a
   pick runs short of the throw.
   Every carry ends one of three ways (`tackle.ts`): the tacklers named by
   the record meet him short of the spot and drive him to it (the hit stops
   him harder than his legs could: `Intent.accel`), everyone else to the
   ball; or he runs out of bounds there, the nearest man forcing him; or he
   runs into the end zone, and his side comes to celebrate with him, the
   referee signalling. A carry over 15 yards runs at breakaway pace till he
   is met. A catch that goes out of bounds is made near enough the sideline
   to get there in the time the record leaves (after the throw's flight);
   far upfield of it, on the run when his route already heads that way.
   Any catch with a run after it the way his route goes is made in stride,
   unless he got there early to wait; the run after a catch drifts across
   only as the record's time allows, and a catcher (or a returner nobody
   stops) runs free at his own top speed (planned at nine tenths of it
   where the record did not time the down, so a man he slips costs him
   nothing). A throw away comes down short of
   the sideline when the whistle leaves too little time to reach it. A kick
   returned out of bounds is caught nearer that sideline when the time after
   its fastest hang is too short to get there; a return's time after the
   hang counts his speeding up from the catch. A
   tackler judges whether he is late at his own top speed, and the hit stops
   him as hard as the carrier; where a catch, a scramble or a return ends is
   timed by when its tacklers get there at their own top speed; a man falling on a loose ball lands on it. A run may be the quarterback's own (or a direct
   snap's man's), or a jet sweep by a receiver or an end handed it from
   the line (in motion, crossing in front of a shotgun quarterback; one
   lined up as a back runs as a back). A catch made on or over the goal
   line scores where it is made; an incomplete throw may come down a step
   or two ahead of its man.
   `kicks.ts` makes kicks in their own lineups: a field goal or a try (the
   long snap, the hold, the kick through the posts, wide, off the iron or
   short; a timed one's whistle as it passes the posts); a punt or a
   kickoff (the hang fitted to what follows it in the record, the coverage
   down its lanes, the gunners from the snap, the kicker a safety; the
   return team walling for a returner who catches it and runs, signals a
   fair catch, or kneels in the end zone; a kick downed, out of bounds or
   in the end zone left to lie; a kickoff's clock starts with the kick, so
   the kicker runs up through the set).
   `loose.ts` draws a down that goes on past a break (a fumble, a muff, a
   block, a lateral, and the record's chain of them after the down's end):
   its base by its own kind up to the break, then a stretch at a time, each
   planned from where everyone really is at its break (the plan so far is
   simulated to that tick). A hit knocks it loose when a named tackler is
   really on him; the ball squirts toward the man the record has fall on
   it, who is recast nearer and brought in on the hit (a man of the
   carrier's own side named in it is not: he goes for the ball, and the
   rest gather round it, a man the record names close enough to be in on
   it); a pitch waits for
   its man, who trails the carrier; a blocker rushes the kicker's foot.
   Where the whole runs past the record, the base is planned again
   shorter; one that still cannot be fitted runs long (the story over the
   clock). A hit no named man quite gets on lands when one is nearest him,
   if he comes within two and a half yards; if none does, the down is not
   drawn yet. A wiped play (an accepted foul,
   what happened unknown) is drawn as a plain short run. Each plan is timed
   backwards from where and when the record ends it, allowing for a man
   speeding up from a stand (`tackle.runTicks`), stopping first when he is
   running the other way (a pick's man going on the way he came to it), or
   on his way already (a catch going out of bounds is made on the way
   there), and slowing for a turn of more than 60 degrees (`script.sharp`,
   `tackle.pathTicks`).
   `encounter.ts` guards every carry as it is simulated: a man of the
   other side the plan does not send at the carrier, about to be on him
   before he is met, is stopped by something chosen then (seeded by the
   down, the man and the tick): a block by a mate near him; else his
   failure (a dive at air, a bad angle, a slip) or the carrier's feat (a
   juke, a stiff arm, a broken tackle, a hurdle, at most two a carry, only
   where the carry goes on past him), with its star. A man stopped once,
   or busy at something of his own, keeps off him after; the carrier bends
   round men on his line, as fast along it as he meant, never onto the
   sideline unless he is going out there. On a carry that
   scores, the last failure is called out (the down arrow). The plans add
   the feats the record names: a sack, a pick, a breakup. `choreograph.ts`
   adds what every kind shares: fouls after the whistle, men easing off,
   the officials. Any other down gives no strip, and the field draws nothing
   for it.

The strip is the set (`SET` ticks), the snap, the down to its whistle, then
`AFTER` ticks of the men easing off.

## Time

A down takes its natural length; one the record timed is held to within a
second of it (`facts.BEND`), but a down where the ball comes loose may run
longer rather than tell a worse story. The game clock is always the server's.

## A season at once

`node web/scripts/season.ts DUMPS...` draws every down of `fb downs` dumps
(a game each; they stay out of the repo): how many are drawn, how many meet
every fact, the shapes not drawn and the facts broken (`--show N` of each),
the first downs breaking them, and the draw times against the budget
(median under 30 ms, worst under 100 ms; `--slow N` lists the slowest).

## Looking at a down

`node web/scripts/sheet.ts` draws a down's frames side by side to a PNG
(`--lineup` for just the set of any down, `--from`/`--to` for a span of
ticks). What it may need to be judged by
is in `docs/rules.md`.
