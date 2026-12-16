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

# action strip fidelity

Some of these are obviously lacking. I can see someone running out of bounds (because the play says it must), but the action strip has plenty of room for the runner to go down field. There is no reason why they should have gone out of bounds, visually. (No, I don't have a specific example at hand, yet.)

Another one I saw is the front offensive line staying in place, guarding, even while the defensive line has left to chase the ball down field.

We will likely need to improve this.

I think we can do that by adding rules about how an action strip is formed. For instance, no running out of bounds unless being pressured by 1 or more opponents. Things like that.

Then, we can use known things about football games in general to create variety. That is, take advantage of things we know to happen in order to craft the story that of an action strip, which always fits the outcome (the facts).

Some examples:
- defensive and offensive linemen fall over all the time; we can just add that in to open a hole for someone who needs to get somewhere in time
- sometimes a defensive back will trip and fall (receiver now open, when they were not before), or a receiver will get jammed by a defensive back (receiver no longer open when they would have been)
- etc. That's just three examples. Let's get a big list of these kind of events (way more than three), and then we can use them in order to enforce the story demanded of the play in the resulting action strip
  - these are sort of the opposite of "feats", aren't they? They are all _negative_ as thus far outlined; sort of like "failures of heroism/athleticism" vs "feats" of the same; feats allow us to match and bend the action strip, and so can these failures. Feats and failures.

The offensive line just standing there and blocking while the defensive line departs, does not fit into the above failures. That's just a bug.