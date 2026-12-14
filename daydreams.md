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

# Feats of Heroism

There's a long touchdown example in the lab. The QB throws for a pass, it's caught, then the receiver runs long yards for a TD. The defenders give chase, but I noticed that they are all running at near the same speed. 

How can we make speeds feel more realistic, without falling into simulationism? We want the action strip to contain the full timings. Can we author these so that variable speeds appear to play a factor?

These can be modelled as "feats of heroism". Football abounds with these. Some individual effort that makes the given play (offensive or defensive).

Perhaps we can concoct a bunch of these and add them into the action strips sometimes. The outcome of the action strip is the same. Let me list some:

- diving catch inbounds
- diving defensive pass defense
- sudden burst of speed 
  - to tackle
  - to evade
- spin evasions (running backs and receivers)
  - breaking tackles in general
- anything else?

Maybe we can enumerate a bunch of those, and then:
- add then to action strips from time to time
- indicate it on a player somehow that they are doing a feat of heroism, perhaps some particle effects, streaks of wind for bursts of speed; each one, though, regardless of effect kind, gets a pulsing star that pops out after the feat is over