# Plan: Jon watches plays

Jon watches downs in the lab and names what does not look like football;
each fault he names becomes a rule, and the choreographer is fixed until
the rule is at zero. The plan ends when Jon says the strips look like
football. Decisions here are Jon's; change them only with him.

Rewritten 2026-12-19 from the rules plan (its full text is
`plans/current.md` at commit 7436ff3), when rule 1 was fixed and the work
became Jon's watching.

## How it works (decided, Jon, 2026-12-19)

- **A rule comes from a fault Jon saw**, never from a list made ahead
  (the old R1 to R17 were, and gating on them stalled all work; they are
  at commit 186780c, a source of ideas only).
- **Jon looks, the session writes it up.** He sends a lab link and says
  what looks wrong; the session writes it as a candidate rule in plain
  words, with the down, for his yes or no. Nothing is coded before his yes.
- **Rules report; they do not gate.** The sweep's count by rule, before
  and after each change, goes in the log. A rule becomes a hard test only
  at zero over the sweep and when Jon says so; it then stays at zero.
- **Fix one rule at a time, in Jon's order.** Change the choreographer,
  sweep before and after, Jon looks at downs it moved. A change better on
  the whole lands even if some count rises; the rise is named in the log.
- **The sweep's sample** is the 2023 library, all 284 games.

## Start here

1. Read this file, `docs/rules.md` (the rules and how they work),
   `docs/choreographer.md` (what draws a down), `web/src/plays/rules.ts`
   and `web/CLAUDE.md`.
2. **Ask Jon what he saw.** He is watching; the session waits for his
   links and words, and writes each fault up (below, then `docs/rules.md`
   once he says yes).
3. **The lab:** `vp dev` in `web/`, then `/lab.html?page=downs`. For your
   own checks use a spare port (`--port 5180 --strictPort`), never 5173.
   It searches every down of the library by situation, look, play and
   outcome; plays, scrubs and steps them; shows the record and its beats;
   lists the rules a down breaks and outlines the men; draws a second seed
   beside the first. The URL holds the frame, so Jon's links open the same
   down. The page is `web/src/lab/downs.ts`.
4. **The library:** 2023, `fb library 2023` (`server/src/fb/nfl/library.py`)
   into `~/.local/share/fb/library` (`FB_LIBRARY`). Run it again after a
   build VERSION bump.
5. **The sweep:** from `web/`,
   `node scripts/season.ts ~/.local/share/fb/library/games/*.json` (about
   3.5 min; every fifth game for a quick look, about 40 s). It prints
   downs drawn, facts met, each rule's downs and men by kind of play and
   its worst downs as lab links, and draw times. Draw times are noisy
   under load: time a slow down again alone, or A/B old against new back
   to back, before believing a rise.
6. **Tracing a man:** a scratch script outside the repo that imports
   `scripts/resolve.ts`, choreographs one library down (`choreograph(down,
   seedOf(ref, down))`) and prints a man's pose and state tick by tick
   between two events. A new random draw in a plan shifts every later
   choice in the down; derive from an existing draw instead.

## Now

- [ ] **Jon looks at rule 1's fix.** Passes now have the line jog after
      the ball: 5 yd/s, turning 4 to 12 ticks after the throw, to 4 yards
      of the man with it, pulling up when it falls incomplete. Does the
      pace, the turn and how near they come look right? To start:
      `/lab.html?page=downs&game=1e280520a913&seq=87` (a short catch
      tackled near the sideline), `/lab.html?page=downs&game=057831adb24d&seq=53`
      (an incompletion).
- [ ] **Rule 1 to zero, or let it be.** 5 downs left: a pick returned 34
      yards the other way that outruns the linemen, and deep
      incompletions where a lineman still in his set needs most of the
      flight to turn. Jon says whether these are faults; at zero, whether
      to promote it.
- [ ] **Jon watches for the next faults.** Still to look at: lineups
      across personnel (a jumbo set, a dime defense); runs and their
      schemes (zone, power, draw, sneak); dropbacks (play fakes, rolls,
      drops, contested balls, hits on the passer, screens, short throws
      that float up to 1.2 s); the ends of downs (out of bounds,
      touchdowns, the safety signal); kicks; loose balls; feats and
      failures. The lab's search finds each.

## Candidate faults (Jon's words, awaiting his yes)

None yet.

## Aside, outside this plan unless Jon says

The choreographer's own facts: 160 of 45,841 downs in 2023 break one (58
run long, 45 end the ball off its spot, 42 the tackler not at the ball,
the rest few each). Not a rule; Jon has not asked for it.

## Working notes

- Git needs the passphrase in Jon's global CLAUDE.md. Suggest commit
  messages as one lead line and short bullets.
- Never use ports 8000 or 5173; a second stack goes on others with
  `FB_API_PORT` and a scratch database.
- No real names; sweep output and samples never go into the repo.
- Code, comments and tests never mention this plan.

## Log

- 2026-12-19: rule 1 named on Jon's first look in the lab: linemen stand
  around after a pass while everyone else goes after the ball. Baseline
  2023: 11,112 downs (24.2% of drawn), 49,277 men.
- 2026-12-19: rule 1 fixed (7436ff3). Protectors go after the ball once
  it is thrown (`pass.ts`, `tackle.trail`, `teammateMind` with a trailing
  pace); the rule ends at an incompletion, as its words say. 2023: rule 1
  9,056 downs (the rule's fix alone) to 5, 7 men; facts met 45,681 (from
  45,680, none newly broken); draw times as before.
- 2026-12-19: plan rewritten as Jon's watching; handed to a new session.
