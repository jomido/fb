# Rules for drawn downs

What a down drawn by the choreographer (`docs/choreographer.md`) must not look
like, each found by watching downs in the lab's Downs page and named by Jon. They
are checks over an action strip (`web/src/plays/rules.ts`), each saying who broke
it and over which ticks. They report and do not gate: `web/scripts/season.ts`
counts them over a season, before and after each change. A rule becomes a hard
test only when it is at zero over the sweep and Jon says so. The facts a strip
must meet, by its `Down`, are another thing (`web/src/plays/facts.ts`).

## 1. Linemen stand around after a pass

Once a pass is thrown, everyone goes after the ball: the defenders to make the
play, and the offensive linemen too, to block for the man with it or to be there
if it comes loose. A lineman who stays where he blocked while the play runs on
downfield looks wrong.

- **Fault Jon saw (2026-12-19):** a catch and run on 3rd down, 3 blitzers: the
  defenders all chase the ball, the defensive linemen leave the line after it, and
  the offensive linemen just stand around.
- **Check:** from the throw until the ball is dead (the whistle, or the
  incompletion), when it stays live at least 1.5 s after the throw and ends at
  least 10 yards from an offensive lineman, he gets at least 3 yards nearer to where
  it ends. Tuned on that down, where all five moved 1.2 yards or less in 3.6 s.
- **Count:** 2023, 11,112 downs (24.2% of those drawn), 49,277 men, nearly all
  passes (2026-12-19, before any fix); 9,056 once an incompletion ended the
  check; 5 downs, 7 men, once the protectors went after the ball (2026-12-19).
