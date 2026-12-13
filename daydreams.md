Let's enumerate all of the kinds of down time (time where the clock is not running), and give each a key (dashes instead of space, lowercase). We can encode these as events:
- `key:start` is the start of that type of down time
- `key:end` is the end of that type of downtime

I want to be able to run the game at normal speed, but then:
- show something for each type of downtime, then
- jump forward to the end of the downtime (fires `key:end`)

What this allows:
- running the game in normal time, but shortening down time

If the game is on x2, or x4, etc., then the things shown for downtime kinds are _not_ condensed, like the game play is.