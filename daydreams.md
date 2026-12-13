# Down Time

Let's enumerate all of the kinds of down time (time where the clock is not running), and give each a key (dashes instead of space, lowercase). We can encode these as events:
- `key:start` is the start of that type of down time
- `key:end` is the end of that type of downtime

I want to be able to run the game at normal speed, but then:
- show something for each type of downtime, then
- jump forward to the end of the downtime (fires `key:end`)

What this allows:
- running the game in normal time, but shortening down time

If the game is on x2, or x4, etc., then the things shown for downtime kinds are _not_ condensed, like the game play is.

# Pre-Rendering Downs Based on Evidence and Outcome

Any particular down has a duration and an outcome. A rush for positive or negative yards, same for pass. Missed pass. Interception, fumble, touchdown, field goal, and so on and so forth.

Now, how we render any given down is not specified by the historical data we have. At least, I don't think it is.

First, assess what we have for clues about the deeper fidelity of a given down. We should make use of the evidence we have.

Second, let's devise a way to render the downs. We want deep variation, but some kind of consistency for given teams. Certain line ups, offensive and defensive, may be unrealistic for some kinds of outcomes, so we should avoid those. Otherwise, we should make an informed choice using the outcome, for both offensive and defensive lineup.

My though is we can build all the motions of all the players as data, programmatically, ahead of the play actually happening. Then use that data to just draw the down in action.

A partial action sequence can take place for places where a foul would have stopped play (off sides, extra man, clock violation, etc.). Other times fouls are after the play (pass interference, roughing the passer, etc.)

We can call this data structure something, like ActionStrip. Then use it to run one down from start to completion. This will be useful in a lab, too.