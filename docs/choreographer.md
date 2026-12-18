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
   keeps them. A kneel lines up in the victory formation.
3. **The simulation** (`sim.ts`): everyone, officials too, moves through
   one model, tick by tick. Each man's mind says what he wants (a place and
   a pace, where to look, or an act to play); his body gets there as a
   person does, speeding up and slowing at most his `accel`, turning a
   facing at a time, his stride by the ground he covers.
4. **The officials** (`crew.ts`): seven in their places, wing judges level
   with the ball, everyone walking in after the whistle; the nearest throws
   the flag for a foul, and the referee signals.
5. **The kind of down** (`choreograph.ts`): what each man's mind does after
   the snap. Drawn so far: kneels, spikes, fouls that stop play before the
   snap, and fouls after the whistle on those. Any other down gives no strip,
   and the field draws nothing for it.

The strip is the set (`SET` ticks), the snap, the down to its whistle, then
`AFTER` ticks of the men easing off.

## Time

A down takes its natural length; one the record timed is held to within a
second of it (`facts.BEND`). The game clock is always the server's.

## Looking at a down

`node web/scripts/sheet.ts` draws a down's frames side by side to a PNG
(`--lineup` for just the set of any down). What it may need to be judged by
is in `docs/rules.md`.
