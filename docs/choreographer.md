# The choreographer

Not written yet. This page says what it will be, at a high level only.

The choreographer turns a `Down` (one down as the record has it, sent by the
server) into an action strip (`web/src/plays/strip.ts`): every man's pose on
every tick, and the ball's. The field and the lab draw the strip
(`web/src/plays/view.ts`); they never decide what happens.

- **On the client.** The server sends only the record, and fills only what
  an older source lacks, so that every down looks like one from the newest
  data. Everything about how a down looks is decided here: where men line up,
  their jobs, their paths, who meets whom and when, feats and failures.
- **Deterministic and seeded.** The same `Down` and seed always make the same
  strip, so every watcher sees the same down.
- **Every man plays his part**, as a player in that spot would.
- **Every fact of the `Down` is met:** who has the ball, where each beat
  happens, who makes it, when the record times it, and where the down ends.

What it may need to be judged by is in `docs/rules.md`.
