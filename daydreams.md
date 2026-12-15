# scrambles

It's likely we can infer, from the timings, how often a quarterback may have been in a "scramble" (FTN data, maybe, not sure of other sources). A scramble is evading defensive tacklers, and then throwing the ball. Sometimes that is a catch, other times a miss, other times throwing the ball away. Rarest is throwing it away and drawing a foul. (Well, maybe that foul is in the data, in which case we can have more evidence of a scramble.)

A successful scramble is a feat of heroism (a star).

I guess this is multiple escape feats in a row.

# understanding the data model

Amend this body of text so that it accurately represents what the code base does. I want to ensure my mental model matches. Here it is:

---

Raw football data from:
 - [list sources here]

Build phase. Game specific. We take that and build something (the entire game, play by play, right?) What is the name for this again, and where does it live in the db? A build for a given game can be redone at any time.

Action strip phase. For any given play in a build, we construct an action strip. We don't store this, right?

A session. An instance of a built game. Action strips are created on-the-fly. A session is tied to a build. A new game build doesn't affect a session that began with an older build of the same game.

Choreographer. I've seen this mentioned several times. Does it take the action strip and "try to make it so?" Not sure what it is. I thought the action strip contained the position and actions for all players throughought the entire timeline of a given play. If so, then what does the choreographer, well, choreograph?

---
