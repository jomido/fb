# scrambles

It's likely we can infer, from the timings, how often a quarterback may have been in a "scramble" (FTN data, maybe, not sure of other sources). A scramble is evading defensive tacklers, and then throwing the ball. Sometimes that is a catch, other times a miss, other times throwing the ball away. Rarest is throwing it away and drawing a foul. (Well, maybe that foul is in the data, in which case we can have more evidence of a scramble.)

A successful scramble is a feat of heroism (a star).

I guess this is multiple escape feats in a row.

# understanding the data model

Amend this body of text so that it accurately represents what the code base does. I want to ensure my mental model matches. Here it is:

---

Raw football data from:
 - [list sources here]

Build phase. Game specific. We take the raw data and build something (the entire game, play by play, right?) What is the name for this again, and where does it live in the db? A build for a given game can be redone at any time.

Action strip phase. For any given play in a build, we construct an action strip. We don't store this, right? It's done on the fly? Is it seeded? Or do subsequent calls change the result? If seeded, can a seed be passed?

A session. An instance of a built game. Action strips are created on-the-fly. A session is tied to a build. A new game build doesn't affect a session that began with an older build of the same game.

Choreographer. I've seen this mentioned several times in various sessions. Does it take the action strip and "try to make it so?" Not sure what it is. I thought the action strip contained the position and actions for all players throughought the entire timeline of a given play. If so, then what does the choreographer, well, choreograph?

---

# action strip fidelity (rules, feats and failures)

> Making stories (action strips) fit the facts (from the built plays of a game; its facts).

Some of the action strips are obviously lacking. I can see someone running out of bounds (because the play says it must), but the action strip has plenty of room for the runner to go down field. There is no reason why they should have gone out of bounds, visually (no defenders near). (No, I don't have a specific example at hand, yet, but I did see it yesterday.)

Another one I saw is the front offensive line staying in place, guarding, even while the defensive line has left to chase the ball down field, behind the defensive line. So the offensive line is guarding ghosts.

Another one I saw is in http://localhost:5173/lab.html?page=downs&team=MON&opponent=CAP&scale=4&real=2023-chain-a-catch-pitched-hit-fumbled-and-lost-hit&seed=1&find=chain, near tick 622, when the lateral happens.There is no reason for the lateral as the runner is ahead with no defenders near; laterals happen when danger is near. So if a lateral is written, we need to then change the action strip to suit that fact.

In this one, http://localhost:5173/lab.html?page=downs&team=MON&opponent=CAP&scale=4&real=2023-chain-a-kickoff-return-pitched-hit-fumbled-and-lost&seed=1&find=chain, there seems to be a bug where everyone is running very slowly after the kick return reciever catches the ball. Then, they all start running quickly again. I've seen this in other ones, too. If it's the case that we are attempting to fit the action strip onto the timing of a play (it's duration fact), then we need to smooth this out. We kind of want speed to be more or less consistent (with some variation between players, and some varation in general) in a game (barring feats or failures).

In this one, http://localhost:5173/lab.html?page=downs&team=MON&opponent=CAP&scale=4&real=2019-chain-a-punt-return-pitched-hit&seed=1&find=chain, near tick 688, the defenders are running away from the receiver who has the ball. That can't happen. They know who has the ball, and they should be attempting to tackle him. Breaking tackles can cover this so that the action strip honors the duration fact of the play.

We will likely need to improve this.

I think we can do that by adding rules about how an action strip is formed. For instance, no running out of bounds unless being pressured by 1 or more opponents. That's an example rule. Another is, unless someone is down, players generally tend to move towards wherever the ball is. In some action strips (especially chains) it appears as though players get confused. Now, players _do_ get confused (see failures below, we don't want to never have them get confused), but as a general state of affairs, most of the players on the field know where the ball is at all times. That's another example rule. We can make more like these examples.

Now how rules are applied and ordered might need some care. Because applying one rule to an action strip may make it break another rule. So we'll have to construct a method that allows the strip to be moulded correctly. (I think these are created on the fly (you can confirm this), so we don't want them to take too long to make, either).

Secondly, after the rules list, we can use known things about football games in general to both cover over/fix issues and also create variety. That is, take advantage of things we know to happen in order to craft the story of an action strip, which always fits the outcome (the facts).

Some examples:
- defensive and offensive linemen fall over all the time; we can just add that in to open a hole for someone who needs to get somewhere in time
- sometimes a defensive back will trip and fall (receiver now open, when they were not before), or a receiver will get jammed by a defensive back (receiver no longer open when they would have been)
- etc. That's just a handful of examples. Let's get a big list of these kind of events (way more than three), and then we can use them in order to enforce the story demanded of the play in the resulting action strip
  - these are sort of the opposite of "feats", aren't they? They are all _negative_ as thus far outlined; sort of like "failures of heroism/athleticism" vs "feats" of the same; feats allow us to match and bend the action strip, and so can these failures. Feats and failures.

The offensive line just standing there and blocking while the defensive line departs, does not fit into the above failures. That's just a bug, and a rule can likely cover it.