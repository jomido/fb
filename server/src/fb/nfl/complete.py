"""A PartialCall to a complete PlayCall: fill every gap so the play reaches
the outcome the record shows. Pure and seeded: the same partial, styles and
seed always give the same call.

Choices go in the real order (situation, offense personnel, formation,
defense personnel, then the calls on both sides, then what happens), and
each one is drawn from the team's season (`Styles`, tendencies.py) given
the situation and the kind of play the outcome needs. Facts are never
changed: a fact the drawing cannot meet (a tackle too soon for anyone to
reach it) is kept, and noted in `notes`. Two are looser: the record's
tacklers need only take part in the tackle (the client may bring others in
first), and time is bent, below.

Time is a looser fact: a down is drawn at its own natural length, bent
toward the record's only as far as it must to land within BEND of it (`bent`): the feed's
stamps are good to about half a second and the clock reads whole seconds. The clock still
keeps the record's (build.py).

Timing keeps the strip physical: a planned run uses `PACE` of the player's
top speed (`top_speed`: his position's, by weight and who he is; on the call, so
the choreographer uses the same), a pass flies at its flight's speed
(`web/src/players/ball.ts`), and the end of the play waits for whoever has
to get there.
"""

import hashlib
import itertools
import math
import random
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field, replace

from fb.nfl import calls, evidence, tendencies
from fb.nfl.call import ENDS as call_ends
from fb.nfl.call import (
    Alignment,
    Assignment,
    Attempt,
    Beat,
    Block,
    Blocked,
    Bobble,
    BuildName,
    Burst,
    Catch,
    Cover,
    Dead,
    DeadHow,
    Defense,
    Drop,
    Evasion,
    EvasionKind,
    Failure,
    FairCatch,
    Fake,
    Feat,
    Fielded,
    FlightKind,
    Foul,
    Fumble,
    Handoff,
    Hold,
    Incomplete,
    Interception,
    Juggle,
    Kick,
    Kickoff,
    Kneel,
    Knockdown,
    Lateral,
    LeadBlock,
    Likely,
    Man,
    Mesh,
    Moment,
    Muff,
    Offense,
    OutOfBounds,
    PartialBeat,
    PartialCall,
    PlayCall,
    Point,
    Pressure,
    Protect,
    Punt,
    Qb,
    QbLocation,
    Reach,
    Read,
    Return,
    Route,
    Rush,
    Sack,
    Scramble,
    Situation,
    Spike,
    Stay,
    Stumble,
    Tackle,
    Throw,
    Touchdown,
    Unit,
    Zone,
)
from fb.nfl.call import Spot as call_spot
from fb.nfl.formations import (
    END_ROOM,
    HALF_WIDTH,
    KICK_SPOT,
    ONSIDE_DEEP,
    ONSIDE_MIDDLE,
    PUNT_SPOT,
    TEE,
    Spot,
    defense,
    field_goal,
    field_goal_block,
    kickoff,
    kickoff_return,
    offense,
    punt,
    punt_return,
    room,
    victory,
)
from fb.nfl.tendencies import Counts

# Top speeds by position, yards per second (choreo.ts SPEED).
SPEED = {
    "T": 5.5, "G": 5.5, "C": 5.5, "DT": 6.0, "DE": 6.5, "NT": 6.0, "QB": 7.0, "TE": 7.5,
    "FB": 7.0, "LB": 7.5, "RB": 8.5, "WR": 8.5, "CB": 8.5, "S": 8.0,
}  # fmt: skip
PRESSURE_AFTER = 2.0  # a throw this quick left no time to beat a blocker
HIT_AFTER = 0.25  # a hit lands this long after the throw, once the ball has gone
HOLD_FROM = 0.9  # a hold comes once the blocks are on
PANCAKE_RUN = 10.0  # a run this long or longer had a block won outright at the hole
PANCAKE_STAR = 20.0  # ...and on one this long, that pancake made the play (a feat)
BURST_RUN = 20.0  # a carrier's run this long has a burst in it (a feat)...
BURST_GAIN = 10.0  # ...if this much of it is downfield: not a sweep run out of room at the sideline
BURST_AFTER = 1.25  # seconds: a burst needs a run at least twice this long
BURST_QUICK = 1.5  # ...and is this much quicker than the rest of the run (choreo.ts BURST_GAIN)
CHASE_RUN = 6.0  # a tackle ending a run this long may be a chase-down (a feat)...
CHASE_BEHIND = 3.0  # ...by a tackler the carrier passed: he waited this far short of the spot
CHASE_BURST = 1.0  # seconds: he closes in this long, flat out, at the end
CHASE_TRAIL = 2.0  # yards: he trails the carrier by this before it (choreo.ts CHASE_TRAIL)
GAP = 1.4  # yards between the two men in a block (choreo.ts GAP)
ENGAGE_BLOCK = 14  # ticks at least from the snap to a run block (choreo.ts engagement)
PASS_SHED = 0.9  # seconds after a catch a pass rusher a protector has is free
ENGAGE_TIP = 24  # ticks a won bout takes to tip before he is let go (choreo.ts resultOf)
FREED_AT = 1.0  # seconds from the snap: a blocked rusher is free of his man no sooner
TACKLE_LEAD = 0.5  # seconds at least a freed tackler has to get to the tackle (choreo.ts)
TACKLE_PACE = 0.9  # ...at this share of his top speed
ROLL_WIDE = 5.5  # yards: a throw out of the pocket rolls out this far at most...
ROLL_MIN = 2.0  # ...and at least this far, or he stays in it
ROLL_WIND = 34 / 60  # seconds he is set before a throw (choreo.ts: 6 ticks, then a 28 wind-up)
ROLL_PACE = 6.0  # yd/s: escaping, he runs it out at this (choreo.ts ROLL_PACE)
ESCAPE_BOUT = 0.6  # seconds: his win over his man, on top of his run to the passer
LEAD_RUN = 20.0  # a run this long may have a lead block in space (a fill)...
LEAD_ALONG = (0.3, 0.8)  # ...on a man who would cut it off this far along...
LEAD_SHORT = 1.5  # ...met this many yards short of its way...
LEAD_EARLY = 0.5  # ...this many seconds before the carrier gets there...
LEAD_SHARE = 0.5  # ...on this share of the runs that have one
SHOESTRING = 0.35  # the share of chase-downs ended by a dive at the ankles (a fill)
DIVE_BREAKUP = 0.4  # the share of starred breakups made laid out (a fill)
TOE_TAP = 1.0  # yards after a catch that ends out of bounds: caught at the line
TOE_IN = 1.0  # yards inside the sideline a toe tap is caught
DIVE_IN = 2  # yards: a touchdown run from this close is punched in with a dive
REACH_SHARE = 0.3  # touchdowns where a defender who can be there meets him at the goal line
REACH_RUN = 4.0  # yards: a run to the end zone at least this long (shorter is a dive)
REACH_LEAD = 10 / 60  # seconds before the touchdown he is hit, lunging (choreo.ts REACH_LEAD)
DIVE_REACH = 1.5  # yards: a created reception ending this near the catch was a diving catch
STIFF_RUN = 10.0  # a run this long may meet a defender on the way and stiff-arm him (a feat)...
STIFF_NEAR = 3.0  # ...one whose job leaves him this close to the run's path...
STIFF_ALONG = (0.15, 0.7)  # ...this far along it (a share of its length)...
STIFF_SHARE = 0.6  # ...on this share of the runs that have one...
EVASIONS: dict[EvasionKind, float] = {  # ...so
    "brokenTackle": 0.25, "stiffArm": 0.28, "juke": 0.22, "spin": 0.17, "hurdle": 0.08,
}  # fmt: skip
CHASE_MAX = 10.0  # yd/s: closing faster than this is not a chase he can make (choreo BURST_MAX)
PACE = 0.8  # the share of top speed a planned run uses
CARRY = 0.9  # a ball carrier runs nearly flat out
CLOSE = 1.0  # and whoever has to catch him runs flat out
FLIGHT_SPEED = {"bullet": 24.0, "touch": 19.0, "lob": 16.0}  # ball.ts FLIGHTS
# A touch pass's or lob's pace, yd/s (Throw.pace): the fastest in its range he still runs under.
PACES = {"touch": (19.0, 22.0), "lob": (16.0, 21.0)}
HASH = evidence.HASH
# The record's length is two feed stamps, snap and whistle, good to about half a second, and
# the clock reads whole seconds: a down is drawn at its own natural length, bent toward the
# record's only as far as it must to land within this (`bent`). Further off is noted.
BEND = 1.0
TACKLE_NATURAL = 0.8  # seconds a tackle takes on its own, met to the whistle: a hold, a pile
HOLD_MIN = 0.25  # seconds to spare at least, for a tackle to hold him up...
HOLD_MAX = 1.0  # ...held up and driven no longer than this...
PILE_MAX = 1.5  # ...the pile then lies down to the whistle no longer than this
HOLD_FREE = (0.3, 0.7)  # held up this long when the record has no time
DRIVEN_HOLD = 0.4  # seconds held up at least before he can be driven back...
DRIVEN_CATCH, DRIVEN_RUN = 0.6, 0.35  # ...as often as this, met at a catch or on a run...
DRIVEN_MAX = 2.0  # ...as far as this, yards, over a whole HOLD_MAX
# Yards after contact: the first tackler, there before the carrier reaches the spot, takes
# hold where he meets him, up to AFTER_MAX yards short of it (in AFTER_STEP steps, AFTER_MIN
# at least), and is driven on to the spot no faster than DRIVE_PACE yards a second.
AFTER_MIN, AFTER_MAX, AFTER_STEP = 1.0, 5.0, 0.25
DRIVE_PACE = 3.0
MAN_MEETS = 0.35  # seconds after the catch a man on the receiver can take hold of him
WAIT_MIN, WAIT_MAX = 0.15, 1.0  # seconds a back with time to spare waits behind the line
DRAG_MIN, DRAG_MAX = 0.3, 0.8  # seconds then spent dragging a man through a broken tackle...
DRAG_PACE = 1.5  # ...going on this many yards a second meanwhile (choreo.ts DRAG_PACE)
FAKE_OVER = 1.0  # seconds to spare past which a back first fakes going out, then comes back
FAKE_WIDE = 3.0  # ...this far out to the side, away from the hole...
FAKE_UP = 0.8  # ...and this far up...
FAKE_PACE = 0.6  # ...there and back at this share of his top speed
# choreo.ts's whistle, in 60 Hz ticks: after the end beat, by its kind (else 12),
# after a dead foul, after an incomplete pass lands, after a spike lands.
HZ = 60
WHISTLE_AFTER = {"touchdown": 6, "outOfBounds": 6, "kneel": 50, "dead": 10}
WHISTLE_AFTER_FOUL, WHISTLE_AFTER_LANDING = 20, 10
STEPS = [i / 10 for i in range(11)]  # how far along a job is bent toward the spot, in turn
BREAK_AFTER = 0.1  # seconds after the throw the record's tackler in a zone breaks on it
STUMBLE_MIN, STUMBLE_MAX = 0.5, 1.0  # seconds a carrier with time to spare stumbles...
STUMBLE_PACE = 2.0  # ...going on this many yards a second meanwhile (choreo.ts STUMBLE_PACE)...
STUMBLE_RUN = 5.0  # ...on a run to a tackle this long at least...
STUMBLE_ALONG = (0.3, 0.6)  # ...somewhere in this share of it, for a chaser to close after...
STUMBLE_LATE = 0.3  # ...when nobody can be at the spot within this of his own time there
JUGGLE_SHARE = 0.5  # on a catch, the time would go to a juggle as he catches it this often...
JUGGLE_MIN, JUGGLE_MAX = 0.4, 0.8  # ...for this many seconds...
JUGGLE_PACE = 3.0  # ...going on this many yards a second meanwhile (choreo.ts JUGGLE_PACE)
WEAVE_PACE = 0.75  # a carrier with time to spare runs at this share of his carrying speed...
WEAVE_SPARE = (0.75, 0.03)  # ...once the yards to spare pass these (least, share of the run)
WEAVE_WIDTH = 6.0  # ...cutting no more than this far either side of his line
SPIKE_RELEASE = 16  # ticks into the spike when the ball leaves his hand (the art, every build)
LOOSE_SPEED = 6.0  # ball.ts FLIGHTS.loose
PLAY_ENDS = call_ends  # every beat that ends a play (call.py ENDS)
KICKS = ("field goal", "extra point")  # concepts drawn by `complete_kick`
KICK_T = (1.25, 1.4)  # seconds from the snap to the kick (a fill)
KICK_SPEED = 19.0  # ball.ts FLIGHTS.fieldGoal (and .shortKick)
WHISTLE_AFTER_KICK = 40  # ticks from the ball reaching the posts to the whistle
POST = 3.08  # yards from the middle of the crossbar to an upright (18 ft 6 in apart)
WIDE = (0.6, 2.5)  # yards a kick wide misses the upright by
SHORT = (2.0, 6.0)  # yards short of the end line a short kick comes down
PUNT_T = (1.95, 2.15)  # seconds from the snap to the punt (a fill)
PUNT_SPEED = 13.0  # ball.ts FLIGHTS.punt
LONG_SNAP_SPEED = 20.0  # ball.ts FLIGHTS.longSnap
PUNT_AFTER_BOBBLE = 0.9  # seconds from gathering a bobbled long snap to the punt (choreo.ts)
BOUNCE_SPEED = 7.0  # ball.ts FLIGHTS.bounce: a punt bouncing on
PUNT_DISTANCE = (38.0, 50.0)  # yards, when the record has none
WHISTLE_AFTER_FAIR = 12  # ticks from a fair catch to the whistle
KNEEL_SETTLE = 0.3  # seconds from a returner's catch in the end zone to his knee down
KNEEL_SHARE = 0.7  # the share of kickoff touchbacks caught and downed, not through the end zone
DEAD_SETTLE = 0.15  # seconds from the ball stopping to it being dead (downed: touched)
KICKOFF_T = 0.1  # seconds from the snap to the kick: the record times a kickoff from it
KICKOFF_SPEED = 18.0  # ball.ts FLIGHTS.kickoff
KICKOFF_SKY_SPEED = 15.0  # ball.ts FLIGHTS.skyKick: a kickoff fair caught was kicked high
KICKOFF_DEEP = 2.0  # yards: the returner waits this far into the field from his goal line
KICKOFF_SHORT = 20.0  # yards: a kick coming down this far short of him or more he came up for...
KICKOFF_UP = 5.0  # ...to this far behind where it comes down
COVER_GO = 0.25  # seconds before the kick the kicking team sets off in stride
FUMBLE_AFTER = 1.0  # seconds from the hit to a fumble fallen on, when the record times it
SQUIRT = 6.0  # yards short of the sideline a flushed passer is sacked, his fumble going out
FUMBLE_BOUNCE = (1.8, 2.6)  # yards a loose ball bounces, clear of the men going down
FUMBLE_CLEAR = 1.6  # yards a man going for a loose ball keeps clear of the hit (choreo.ts)
FUMBLE_ROUND = 1.5  # yards further he runs to go round it
PITCH_SPEED = 9.0  # yd/s: ball.ts FLIGHTS.pitch
PITCH_BACK = (1.5, 3.0)  # yards a lateral goes back...
PITCH_ACROSS = (1.5, 3.5)  # ...and across, toward the middle
LATERAL_PACE = 0.85  # the share of his top speed the lateral's man runs to it at (choreo.ts)
KEPT_FEATS = frozenset({"leapingCatch", "oneHandedCatch", "escape", "pancake", "sack", "hit"})
RUN_DRIVEN = 1.5  # yards a defensive lineman may be driven back by a run block (choreo.ts)
END_ZONE = 10.0  # yards from the goal line to the end line
FUMBLE_DIVE = 0.3  # seconds: whoever falls on it dives this long before he has it
FUMBLE_PACE = 0.85  # the share of top speed a teammate gets to it at (choreo.ts recover)
MUFF_BOUNCE = (2.0, 5.0)  # yards a muffed punt bounces off the returner
MUFF_JOG = 0.6  # the share of his top speed a punt rusher heads back at (choreo.ts)
SHIELD_AWAY = 10 / 60  # seconds after a punt its shield covers (choreo.ts planPunt relax)
SHIELD_PACE = (0.85, 0.75)  # the share of top speed it covers a ball not run back at; center
MUFF_REACT = 0.35  # seconds from a muff to a chaser going after it (choreo.ts FUMBLE_REACT, +)
MUFF_CHASE = 0.9  # the share of his top speed a tackler closes on a muff picked up at
SNAP_SPEED = 14.0  # ball.ts FLIGHTS.snap: a shotgun snap
TAKE_SNAP = 8  # ticks under center from the snap to the ball in his hands (choreo.ts takeSnap)
SNAP_BOUNCE = (1.0, 3.0)  # yards a fumbled snap rolls off him, back from the line
BOBBLE_DROP = (0.6, 1.4)  # yards a bobbled snap drops from him (a step)
BOBBLE_GATHER = (0.3, 0.5)  # seconds from it still to it in his hands again
FAKED = ("play action", "rpo")  # concepts whose throw comes after a fake handoff
DESIGNED_RUN = 1.0  # seconds: a scramble this soon after he has it is a QB run (choreo.ts)
FAKE_OUT = 22 / 60  # seconds from the fake's moment till its taker leaves the mesh (choreo.ts)
HANDOFF_LEAVE = 22  # ticks into the handoff pose when the ball goes (choreo.ts ballMoment)
FAKE_HOLD = 26 / 60  # seconds play action holds the fake out past its moment
RPO_RIDE = 10 / 60  # an RPO's ride: seconds past the moment till he pulls it
DRAW_MESH = -5.2  # yards: a draw's handoff, as deep as a pass drop at least
DRAW_LATE = 0.5  # seconds later than the run's own handoff
JAB_STEP = 1.0  # yards: a counter's first step, away from the hole
JAB_T = 0.25  # seconds: there by then (choreo.ts JAB)
PULL_DEPTH = -1.4  # yards: a pulling guard goes round behind the line this deep
SCREEN_RELEASE = 0.8  # seconds: a screen's linemen let their men by no sooner
SCREEN_EARLY = 0.7  # and this long before the throw
RPO_AIR = 5.0  # yards: an RPO's pass is a short one
RPO_IN = 8  # ticks at least from the snap in his hands to an RPO's moment (choreo.ts)
FAKE_SET = 2.0  # yards play action sets behind where he faked, at most
RPO_SET = 0.5  # an RPO's
FAKE_BACK = 5.0  # yd/s back to set after the fake
THROW_SET = 0.35  # seconds at least from set to the throw
BOBBLE_SET = 0.3  # seconds at least from gathering it to set (choreo.ts drop)
BOBBLE_PACE = 5.5  # yards a second he drops back at from there (as on any drop)
SNAP_SCRAMBLE = 3.0  # seconds a scramble for a fumbled snap lasts at most
ONSIDE_SPEED = 11.0  # ball.ts FLIGHTS.onside: along the ground, a big hop, rolling
ONSIDE_ACROSS = (6.0, 16.0)  # yards toward a sideline an onside kick goes (a fill)
ONSIDE_SQUIB = 15.0  # yards: a short kick this long or more is a squib, straight on
ONSIDE_SCRAMBLE = 3.0  # seconds a scramble for an onside kick lasts at most, once it is still
FREE_IN = (2.2, 1.2)  # yards in front of the kick, and to his side, a free rusher goes for
FREE_PACE = 0.95  # ...at this share of his top speed (choreo.ts planKick, planPunt)
BLOCKED_SPEED = 19.0  # ball.ts FLIGHTS.blocked: low off the foot into his hands
BLOCK_HANDS = 0.5  # yards in front of him his hands meet it
BLOCK_BOUNCE = (2.0, 6.0)  # yards a blocked kick skids back toward the kicking team
KICK_SCRAMBLE = 3.0  # seconds a scramble for a kick returner's fumble lasts at most
FUMBLE_WHISTLE = 0.2  # seconds from a fumble fallen on to the whistle (choreo.ts, 12 ticks)
KICK_CLOSE = 5.0  # yards off a kick return's end its tackler is when it comes loose (a guess)
KICK_TRAIL = 20.0  # ...and anyone else (late is safe)
FUMBLE_SCOOP = 0.5  # seconds more to scoop one up and run (choreo.ts takes it in at his pace)
RETURN_CUT = 10.0  # yards: a punt return this long cuts once on the way
RETURN_SPARE = 0.5  # seconds: a short return with this long to spare runs across the field
RETURN_SIDE = 2.0  # yards: toward his tackler's side when it is this far off his line
RETURN_ACROSS = 8.0  # yards he runs across at most
RETURN_SLOWEST = 0.6  # a fumble return runs no slower than this share of a carrier's pace:
# past it the record's time is the ball dead, not a walk
COVER_PACE = 0.95  # on a return the coverage runs down flat out (choreo.ts cover): a margin
# Usual weights by position, pounds: lighter than his is quicker (`top_speed`).
NORM_WEIGHT = {
    "T": 315, "G": 315, "C": 305, "DT": 305, "DE": 270, "NT": 330, "QB": 220, "TE": 250,
    "FB": 245, "LB": 240, "RB": 215, "WR": 200, "CB": 195, "S": 205,
}  # fmt: skip
PER_POUND = 0.003  # a pound off the usual weight is this share of top speed...
WEIGHT_SWING = 0.06  # ...up to this share either way
OWN_SWING = 0.05  # and each man is his own, up to this share either way
HEAVY, LIGHT = 270, 215  # pounds: the drawn build's edges
ENDS = ("tackle", "outOfBounds", "touchdown")
ALIGNMENTS: dict[str, QbLocation] = {a: a for a in ("shotgun", "under center", "pistol")}


@dataclass
class Styles:
    """How the two teams played that season (tendencies.measure), and the league."""

    offense: Counts = field(default_factory=dict)
    defense: Counts = field(default_factory=dict)
    league: Counts = field(default_factory=dict)


@dataclass
class Completed:
    call: PlayCall
    people: dict[str, str]  # slot -> person id, for those the record names
    notes: list[str]  # facts the drawing could not meet exactly


def ticks(seconds: float) -> int:
    """Seconds to whole ticks, rounding as JavaScript's Math.round does."""
    return math.floor(seconds * HZ + 0.5)


def pace_of(throw: Throw) -> float:
    """How fast a pass flies, yd/s: its own pace, or its kind's (choreo.ts passPace)."""
    return throw.pace or FLIGHT_SPEED[throw.flight]


def pace_for(flight: str, far: float, after: float) -> float:
    """The fastest pace in PACES at which a pass `far` yards takes at least `after` seconds,
    to a tenth, rounded down."""
    lo, hi = PACES[flight]
    if after <= 0:
        return hi
    return max(lo, min(hi, math.floor(far / after * 10) / 10))


def flight_ticks(speed: float, a: Point, b: Point) -> int:
    """ball.ts flightTicks: at least one."""
    return max(1, math.floor(dist(a, b) / speed * HZ + 0.5))


def whistle_after(kind: str) -> float:
    """Seconds from a play's end beat to the whistle, as choreo.ts draws it."""
    return WHISTLE_AFTER.get(kind, 12) / HZ


def run_clock(
    path: list[Point], t0: float, t1: float, stops: list[tuple[float, float, float]]
) -> Callable[[float], float]:
    """When a run along `path` from `t0` to `t1` is `d` yards along: at an even pace but
    for its stops, each (yards along where it starts, seconds, yards gone meanwhile), in
    order along it: a wait at the hole (no yards), a man dragged (a few). choreo.ts
    `profiled` draws the same."""
    busy = sum(st[1] for st in stops)
    slow = sum(st[2] for st in stops)
    pace = max(1e-6, path_length(path) - slow) / max(1e-6, (t1 - t0) - busy)

    def at(d: float) -> float:
        t, done = t0, 0.0
        for where, secs, yards in stops:
            if d <= where:
                break
            t += (where - done) / pace
            done = where
            if d <= where + yards:
                return t + (secs * (d - where) / yards if yards > 0 else 0.0)
            t += secs
            done = where + yards
        return t + (d - done) / pace

    return at


def length(call: PlayCall) -> float:
    """Seconds from the snap to the whistle, exactly as choreo.ts draws it
    (its `whistle`): the play's live time, for the clock. The contract test
    checks the two agree."""
    if call.chain:  # the whistle follows its last beat (chain.ts CHAIN_AFTER)
        last = call.chain[-1]
        after = 12 if last.kind in ("fumble", "tackle") else 6
        return (ticks(getattr(last, "t", 0.0)) + after) / HZ
    beats = {b.kind: b for b in reversed(call.beats)}  # the first of each kind
    foul = beats.get("foul")
    if isinstance(foul, Foul) and foul.dead:
        return (ticks(foul.t) + WHISTLE_AFTER_FOUL) / HZ
    fumble = next((b for b in call.beats if isinstance(b, Fumble)), None)
    if fumble is not None:  # the whistle comes once it is fallen on, or out, or run back
        back = next((b for b in call.beats[call.beats.index(fumble) :] if b.kind in ENDS), None)
        if isinstance(back, Tackle | OutOfBounds | Touchdown):
            return (ticks(back.t) + WHISTLE_AFTER.get(back.kind, 12)) / HZ
        return (ticks(fumble.t) + WHISTLE_AFTER.get("tackle", 12)) / HZ
    end = next(b for b in call.beats if b.kind in PLAY_ENDS)
    qb = next((p for p in call.offense.players if call.assignments[p.slot].kind == "qb"), None)
    qb_set = call.qb.set if call.qb else qb.at if qb else (-1.2, 0.0)
    if isinstance(end, Incomplete):
        throw = beats["throw"]
        assert isinstance(throw, Throw)
        arrive = arrives(call, throw)
        return (
            arrive + flight_ticks(LOOSE_SPEED, throw.at, end.lands) + WHISTLE_AFTER_LANDING
        ) / HZ
    if isinstance(end, FairCatch):
        return (caught_at(call) + WHISTLE_AFTER_FAIR) / HZ
    if isinstance(end, Attempt):
        return (
            ticks(end.t) + flight_ticks(KICK_SPEED, KICK_SPOT, end.at) + WHISTLE_AFTER_KICK
        ) / HZ
    if isinstance(end, Spike):
        a, b = (qb_set[0] + 0.6, qb_set[1]), (qb_set[0] + 2, qb_set[1] + 0.4)
        lands = ticks(end.t) + SPIKE_RELEASE + flight_ticks(LOOSE_SPEED, a, b)
        return (lands + WHISTLE_AFTER_LANDING) / HZ
    if isinstance(end, Tackle) and end.whistle is not None:
        return ticks(end.whistle) / HZ
    return (ticks(getattr(end, "t", 0.0)) + WHISTLE_AFTER.get(end.kind, 12)) / HZ


def arrives(call: PlayCall, throw: Throw) -> int:
    """The tick a pass gets there (choreo.ts arrive): from the passer's set, or where he rolled
    out to, half a yard in front of him."""
    qb = next((p for p in call.offense.players if call.assignments[p.slot].kind == "qb"), None)
    qb_set = call.qb.set if call.qb else qb.at if qb else (-1.2, 0.0)
    thrown_from = call.qb.out if call.qb and call.qb.out else qb_set
    pass_from = (thrown_from[0] + 0.5, thrown_from[1])
    return ticks(throw.t) + flight_ticks(pace_of(throw), pass_from, throw.at)


def caught_at(call: PlayCall) -> int:
    """The tick a punt or a kickoff comes down (choreo.ts puntDown)."""
    kicked = next(b for b in call.beats if isinstance(b, Punt | Kickoff))
    sky = any(isinstance(b, FairCatch) for b in call.beats)
    speed, spot = (
        (PUNT_SPEED, PUNT_SPOT) if isinstance(kicked, Punt)
        else (KICKOFF_SKY_SPEED if sky else KICKOFF_SPEED, TEE)
    )  # fmt: skip
    return ticks(kicked.t) + flight_ticks(speed, spot, kicked.at)


# Shading: a zone man who would get to the carrier before the hit lines up and drops
# further off (`shade`).
SHADE_READ = 0.2  # seconds after he has it before a zone man goes for him (open.ts REACT)
SHADE_PACE = 0.95  # ...at this share of his top speed (open.ts PURSUE)
SHADE_LATE = 0.25  # seconds before the hit he may get there, at the earliest
SHADE_STEP = 0.5  # yards moved at a time...
SHADE_MAX = 5.0  # ...and at most
SHADE_UNDER = 9.5  # an underneath man stays shallower than this, yards (its spot and set)
SHADE_DEEP = 12.0  # a spot this deep is a deep zone (rules.ts DEEP_LINE): no depth limit
SHADE_SIDE = 2.0  # yards inside the sideline, at most
OPEN_STOPS = ("fumble", "interception", "lateral", "scramble", "punt", "kickoff", "muff")


def shade(call: PlayCall) -> PlayCall:
    """The call with each zone defender who would reach the carrier too soon set further
    off: on a run or a catch drawn in the open field (open.ts `opening`), a zone man the
    record does not name who, going for him at SHADE_PACE from his spot once he has it,
    would meet him before the hit (less SHADE_LATE) has his spot and where he lines up
    moved away from where he would meet him (never shallower), SHADE_STEP at a time up to
    SHADE_MAX, till he no longer does. A deep zone may go deeper, short of the end line
    (END_ROOM); an underneath man stays under SHADE_UNDER; nobody past SHADE_SIDE from the
    sideline. Blocks are not counted: a man a block would hold is shaded anyway, so this
    only ever takes him further off."""
    kinds = {b.kind for b in call.beats}
    if call.chain or kinds & set(OPEN_STOPS) or not kinds & {"handoff", "catch"}:
        return call
    end = next((b for b in call.beats if isinstance(b, Tackle | OutOfBounds | Touchdown)), None)
    if end is None:
        return call
    handoff = next((b for b in call.beats if isinstance(b, Handoff)), None)
    throw = next((b for b in call.beats if isinstance(b, Throw)), None)
    if handoff is not None:
        start, t0 = handoff.at, handoff.t
    elif throw is not None:
        start, t0 = throw.at, arrives(call, throw) / HZ
    else:
        return call
    t1 = end.contact if isinstance(end, Tackle) and end.contact is not None else end.t
    path = [start, *(end.via or []), end.at]
    far = path_length(path)

    def carrier(u: float) -> Point:
        k = clamp((u - t0) / max(1e-6, t1 - t0), 0.0, 1.0)
        return point_along(path, far * k)

    def meets(at: Point, pace: float) -> tuple[float, Point] | None:
        """When and where a man at `at` going `pace` first meets him before the hit, if he does."""
        u = t0 + SHADE_READ
        while u < t1 - SHADE_LATE:
            c = carrier(u)
            if dist(at, c) <= pace * (u - t0 - SHADE_READ) + 0.5:
                return u, c
            u += 1 / 30
        return None

    named = set(end.by) if isinstance(end, Tackle) else set()
    for f in call.feats:
        named |= {v for k in ("by", "on") if isinstance(v := getattr(f, k, None), str)}
    edge = HALF_WIDTH - SHADE_SIDE - call.situation.hash
    deepest = 110.0 - call.situation.yardline - END_ROOM
    jobs = dict(call.assignments)
    players = []
    for a in call.defense.players:
        job = jobs.get(a.slot)
        if not isinstance(job, Zone) or a.slot in named:
            players.append(a)
            continue
        deep = job.at[0] >= SHADE_DEEP or a.at[0] >= SHADE_UNDER
        pace = (a.speed or SPEED.get(a.pos, 7.0)) * SHADE_PACE
        spot, set_ = job.at, a.at
        moved = 0.0
        while moved < SHADE_MAX and (m := meets(spot, pace)) is not None:
            away = (spot[0] - m[1][0], spot[1] - m[1][1])
            n = math.hypot(*away) or 1.0
            # Never shallower than he was: away from the line, or across.
            step = (max(0.0, away[0] / n * SHADE_STEP), away[1] / n * SHADE_STEP)
            # Under the deep men: no deeper than SHADE_UNDER; nobody past the end line.
            room_x = (SHADE_UNDER if not deep else deepest) - max(spot[0], set_[0])
            step = (min(step[0], max(0.0, room_x)), step[1])
            room_y = edge if step[1] > 0 else -HALF_WIDTH + SHADE_SIDE - call.situation.hash
            if (step[1] > 0 and spot[1] + step[1] > room_y) or (
                step[1] < 0 and spot[1] + step[1] < room_y
            ):
                step = (step[0], 0.0)
            if math.hypot(*step) < 0.05:
                break  # nowhere left to go
            spot = (spot[0] + step[0], spot[1] + step[1])
            set_ = (set_[0] + step[0], set_[1] + step[1])
            moved += SHADE_STEP
        if moved > 0:
            jobs[a.slot] = Zone(at=r2(spot))
            a = a.model_copy(update={"at": r2(set_)})
        players.append(a)
    defense = call.defense.model_copy(update={"players": players})
    return call.model_copy(update={"defense": defense, "assignments": jobs})


def rng_for(seed: str) -> random.Random:
    return random.Random(int.from_bytes(hashlib.sha256(seed.encode()).digest()[:8], "big"))


def pick(rng: random.Random, team: Counts, league: Counts, key: str, default: str) -> str:
    mix = tendencies.shares(team, league, key)
    if not mix:
        return default
    values = sorted(mix)
    return rng.choices(values, weights=[mix[v] for v in values])[0]


def pass_rate(styles: Styles, where: str) -> float:
    def n(c: Counts, k: str) -> int:
        return sum(c.get(f"off.formation|{where}|{k}", {}).values())

    lp, lr = n(styles.league, "pass"), n(styles.league, "run")
    prior = lp / (lp + lr) if lp + lr else 0.55
    tp, tr = n(styles.offense, "pass"), n(styles.offense, "run")
    return (tp + 30 * prior) / (tp + tr + 30)


# ---- geometry --------------------------------------------------------------------------


def dist(a: Point, b: Point) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def path_length(points: list[Point]) -> float:
    return sum(dist(a, b) for a, b in itertools.pairwise(points))


def point_along(path: list[Point], far: float) -> Point:
    """The point `far` yards along a path (its end past it)."""
    for a, b in itertools.pairwise(path):
        d = dist(a, b)
        if far <= d and d > 0:
            return (a[0] + (b[0] - a[0]) * far / d, a[1] + (b[1] - a[1]) * far / d)
        far -= d
    return path[-1]


def cut(path: list[Point], far: float) -> list[Point]:
    """A path's first `far` yards."""
    out, gone = [path[0]], 0.0
    for a, b in itertools.pairwise(path):
        d = dist(a, b)
        if gone + d >= far:
            return [*out, point_along([a, b], far - gone)]
        out.append(b)
        gone += d
    return out


def nearest_on(path: list[Point], q: Point) -> tuple[Point, float, float]:
    """The point of a path nearest `q`: it, how far along the path it lies, and how far from `q`."""
    best: tuple[Point, float, float] = (path[0], 0.0, dist(path[0], q))
    gone = 0.0
    for a, b in itertools.pairwise(path):
        seg = dist(a, b)
        if seg > 0:
            u = clamp(
                ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / seg**2, 0, 1
            )
            pt = (a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u)
            if dist(pt, q) < best[2]:
                best = (pt, gone + seg * u, dist(pt, q))
        gone += seg
    return best


def bent(record: float, natural: float) -> float:
    """When a beat is drawn: at its natural time, bent to within BEND of the record's."""
    return clamp(natural, record - BEND, record + BEND)


def clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def r2(p: Point) -> Point:
    return (round(p[0], 2), round(p[1], 2))


def lane_side(lane: str | None, rng: random.Random) -> int:
    return {"left": -1, "right": 1}.get(lane or "", 0) or rng.choice((-1, 1))


def lane_band(lane: str | None, hash_: float) -> tuple[float, float]:
    """The y range a lane means, inside the sidelines."""
    if lane == "left":
        return (-(room(-1, hash_) - 2), -4.0)
    if lane == "right":
        return (4.0, room(1, hash_) - 2)
    if lane == "middle":
        return (-5.0, 5.0)
    return (-(room(-1, hash_) - 2), room(1, hash_) - 2)


def weave(start: Point, end: Point, length: float, lo: float, hi: float) -> list[Point]:
    """Waypoints from `start` to `end` (exclusive) zigzagging so the path is
    `length` yards: cuts and cutbacks, each across no more than `WEAVE_WIDTH`,
    inside `lo`..`hi` across the field. The width is found by halving, as the
    path is drawn (clamped at the edges); more cuts where the width is not enough."""
    d = dist(start, end)
    u = ((end[0] - start[0]) / d, (end[1] - start[1]) / d) if d > 0.5 else (1.0, 0.0)
    n = (-u[1], u[0])

    def points(k: int, a: float) -> list[Point]:
        out: list[Point] = []
        for i in range(1, k):
            side = 1 if i % 2 else -1
            x = start[0] + u[0] * d * i / k + n[0] * a * side
            y = start[1] + u[1] * d * i / k + n[1] * a * side
            out.append((x, clamp(y, lo, hi)))
        return out

    def long(k: int, a: float) -> float:
        return path_length([start, *points(k, a), end])

    k0 = max(2, round(length / 7))
    k = next((k for k in range(k0, k0 + 8) if long(k, WEAVE_WIDTH) >= length), k0 + 7)
    lo_a, hi_a = 0.0, WEAVE_WIDTH
    for _ in range(30):
        mid = (lo_a + hi_a) / 2
        lo_a, hi_a = (mid, hi_a) if long(k, mid) < length else (lo_a, mid)
    return [r2(p) for p in points(k, hi_a)]


def sideline(side: int, hash_: float) -> float:
    return side * (room(side, hash_) - 0.3)


# ---- people into places ---------------------------------------------------------------

GROUP_OF = {**evidence.GROUPS, "QB": "QB", "WR": "WR"}
# A charted or roster position in the drawing's words (formations.py `pos`).
DRAWN = {
    "ILB": "LB", "OLB": "LB", "MLB": "LB", "FS": "S", "SS": "S", "SAF": "S", "DB": "CB",
    "HB": "RB", "OT": "T", "OG": "G", "DL": "DT", "OL": "G",
}  # fmt: skip


def group_of(pos: str | None) -> str | None:
    return GROUP_OF.get(pos or "")


def place(
    spots: list[Spot], people: list[tuple[str, str | None]], wants: Mapping[str, Point]
) -> dict[str, str]:
    """Slot -> person. People named by a beat (`wants`) take the free slot of
    their group nearest where the beat happens; the rest fill their groups
    in order; anyone left takes any free slot."""
    free = list(spots)
    out: dict[str, str] = {}

    def take(person: str, pos: str | None, near: Point | None) -> None:
        group = group_of(pos)
        # Out of his group's places he takes any other, but never the QB's;
        # within it, a place for his own position first.
        mine = [s for s in free if s.group == group] or [
            s for s in free if s.group != "QB" or group == "QB"
        ]
        if not mine:
            return
        drawn = DRAWN.get(pos or "", pos)
        best = min(
            mine,
            key=lambda s: (s.pos != drawn, dist(s.at, near) if near else mine.index(s)),
        )
        free.remove(best)
        out[best.slot] = person

    named = [(p, g) for p, g in people if p in wants]
    rest = [(p, g) for p, g in people if p not in wants]
    for person, pos in named:
        take(person, pos, wants[person])
    for person, pos in rest:
        take(person, pos, None)
    return out


def pair_up(
    blockers: list[str], defenders: list[str], at: Mapping[str, Point], reach: float = 6.0
) -> dict[str, str]:
    """Blocker -> defender, one each, without crossing: both lines sorted across
    the field and aligned (a sequence alignment), each pair within `reach`
    yards. A crossed pair would have two blockers run through each other."""
    b = sorted(blockers, key=lambda s: at[s][1])
    d = sorted(defenders, key=lambda s: at[s][1])
    skip = reach / 2
    cost = [[0.0] * (len(d) + 1) for _ in range(len(b) + 1)]
    for i in range(len(b) + 1):
        for j in range(len(d) + 1):
            if i == 0 or j == 0:
                cost[i][j] = (i + j) * skip
                continue
            gap = dist(at[b[i - 1]], at[d[j - 1]])
            both = cost[i - 1][j - 1] + gap if gap <= reach else math.inf
            cost[i][j] = min(both, cost[i - 1][j] + skip, cost[i][j - 1] + skip)
    out: dict[str, str] = {}
    i, j = len(b), len(d)
    while i and j:
        gap = dist(at[b[i - 1]], at[d[j - 1]])
        if gap <= reach and math.isclose(cost[i][j], cost[i - 1][j - 1] + gap):
            out[b[i - 1]] = d[j - 1]
            i, j = i - 1, j - 1
        elif math.isclose(cost[i][j], cost[i - 1][j] + skip):
            i -= 1
        else:
            j -= 1
    return out


MIN_SPLIT = 6.0  # a wide receiver lines up at least this far from the ball
SPLIT_GAP = 1.5  # and this far from anyone else on the line


def split_for(
    spots: list[Spot],
    people: Mapping[str, str],
    target: list[str],
    route: str,
    band: tuple[float, float],
) -> list[Spot]:
    """A wide target's split, tightened so the ball finds him halfway along his route's
    break, in the catch's `band` (y): never wider than he was, never under MIN_SPLIT,
    clear of the others."""
    slot = next((sl for sl, person in people.items() if person in target), None)
    mine = next((sp for sp in spots if sp.slot == slot), None)
    if mine is None or mine.pos != "WR":
        return spots
    out = 1.0 if mine.at[1] >= 0 else -1.0
    lateral = calls.SHAPES[route][-1][1] * out * 0.5
    want = clamp(mine.at[1] + lateral, *band) - lateral
    y = out * max(min(out * want, out * mine.at[1]), MIN_SPLIT)
    others = [sp.at[1] for sp in spots if sp.slot != slot]
    while any(abs(y - o) < SPLIT_GAP for o in others) and out * y < out * mine.at[1]:
        y += out * 0.5
    moved = replace(mine, at=(mine.at[0], y))
    return [moved if sp.slot == slot else sp for sp in spots]


def build_of(weight: int | None, pos: str) -> BuildName:
    if weight is None:
        return (
            "heavy"
            if pos in ("T", "G", "C", "DE", "DT", "NT")
            else ("light" if pos in ("WR", "CB", "S", "RB") else "normal")
        )
    return "heavy" if weight >= HEAVY else "light" if weight < LIGHT else "normal"


def top_speed(pos: str, weight: int | None, key: str) -> float:
    """A man's top speed, yd/s: his position's (SPEED), quicker the lighter he is than
    its usual weight, and his own few percent either way, from who he is (`key`), so
    the same man is always the same speed."""
    base = SPEED.get(pos, 7.0)
    norm = NORM_WEIGHT.get(pos)
    by_weight = (
        clamp(-PER_POUND * (weight - norm), -WEIGHT_SWING, WEIGHT_SWING)
        if weight is not None and norm is not None
        else 0.0
    )
    h = int.from_bytes(hashlib.sha256(f"speed:{key}".encode()).digest()[:4], "big")
    own = (h / 0xFFFFFFFF * 2 - 1) * OWN_SWING
    return round(base * (1 + by_weight) * (1 + own), 2)


def skin_of(key: str) -> int:
    return hashlib.sha256(f"skin:{key}".encode()).digest()[0] % 4


# ---- the call -------------------------------------------------------------------------


def _beat(p: PartialCall, kind: str) -> PartialBeat | None:
    return next((b for b in p.beats if b.kind == kind), None)


def _who(p: PartialCall, kind: str) -> list[str]:
    b = _beat(p, kind)
    return b.who if b else []


def timed(b: Beat) -> float | None:
    """A beat's time, for those that have one (catches and incompletions don't)."""
    return getattr(b, "t", None)


def _counts(people: list[str | None]) -> dict[str, int]:
    out: dict[str, int] = {}
    for pos in people:
        g = group_of(pos)
        if g:
            out[g] = out.get(g, 0) + 1
    return out


def complete(
    p: PartialCall, styles: Styles, seed: str, spot: float | None = None, *, hold_up: bool = True
) -> Completed:
    """Every gap filled, in the order a snap is decided. `spot` is where the
    ball is across the field when the record doesn't say (chained from the
    play before, plan.py): used, but not a fact. `hold_up` off, a tackle is never
    held up (for a down whose ending is rebuilt after the hit: a fumble, a
    lateral, a muff, a chain)."""
    if p.chain:
        return complete_chain(p, styles, seed, spot)
    if p.snapped is not None:
        return complete_direct(p, styles, seed, spot)
    if p.concept in KICKS:
        return complete_kick(p, seed, spot)
    if _beat(p, "muff"):
        if p.concept == "punt":
            return complete_muff(p, styles, seed, spot)
        return complete_fumbled_snap(p, styles, seed, spot)
    if p.concept == "punt" and _beat(p, "blocked"):
        return complete_punt(p, seed, spot)
    if p.concept == "kickoff" and _onside(p):
        return complete_onside(p, seed)
    if _beat(p, "fumble"):  # (after a lateral too: the lateral's man fumbled)
        return complete_fumble(p, styles, seed, spot)
    if _beat(p, "lateral"):
        return complete_lateral(p, styles, seed, spot)
    if p.concept == "punt":
        return complete_punt(p, seed, spot)
    if p.concept == "kickoff":
        return complete_kickoff(p, seed)
    rng = rng_for(seed)
    facts: list[str] = []
    feats: list[Feat] = []
    failures: list[Failure] = []
    notes: list[str] = []
    held_ok = hold_up

    def fact(path: str, known: object) -> None:
        if known is not None and known != []:
            facts.append(path)

    # 1. The situation.
    down, distance, yardline = p.down or 1, p.distance or 10, p.yardline or 25
    hash_ = (
        p.hash
        if p.hash is not None
        else spot
        if spot is not None
        else rng.choice((-HASH, 0.0, HASH))
    )
    for path, v in (("down", p.down), ("distance", p.distance), ("yardline", p.yardline),
                    ("hash", p.hash)):  # fmt: skip
        fact(f"situation.{path}", v)
    where = tendencies.situation(down, distance, 100 - yardline)

    kneel, spike = _beat(p, "kneel"), _beat(p, "spike")
    foul = _beat(p, "foul")
    presnap = bool(foul and foul.dead)
    invented = p.wiped or presnap
    if p.dropback is not None and not invented:
        kind = "pass" if p.dropback else "run"
    else:
        kind = "pass" if rng.random() < pass_rate(styles, where) else "run"

    o_team, d_team, league = styles.offense, styles.defense, styles.league

    def o_pick(feature: str, default: str) -> str:
        return pick(rng, o_team, league, f"off.{feature}|{where}|{kind}", default)

    def d_pick(feature: str, default: str) -> str:
        return pick(rng, d_team, league, f"def.{feature}|{where}|{kind}", default)

    # A second QB the play goes to (a receiver or a runner) lines up as one.
    as_receiver = set(_who(p, "throw"))
    as_back = set(_who(p, "handoff"))
    off_people = [
        x.model_copy(update={"pos": "WR" if x.person in as_receiver else "RB"})
        if x.unit == "offense" and x.pos == "QB" and x.person in as_receiver | as_back
        else x
        for x in p.players
        if x.unit == "offense"
    ]
    def_people = [x for x in p.players if x.unit == "defense"]
    known_off = len(off_people) == 11 and all(group_of(x.pos) for x in off_people)
    known_def = len(def_people) == 11 and all(group_of(x.pos) for x in def_people)

    # Where the record's people did things, to place them nearest it.
    end = next((b for b in p.beats if b.kind in ("tackle", "outOfBounds", "touchdown")), None)
    throw, sack = _beat(p, "throw"), _beat(p, "sack")
    pick_off, defended = _beat(p, "interception"), _beat(p, "incomplete")
    lane = (end.at.lane if end and end.at else None) or (
        throw.at.lane if throw and throw.at else None
    )
    side = lane_side(lane, rng)
    wants_o: dict[str, Point] = {}
    wants_d: dict[str, Point] = {}
    handoff = _beat(p, "handoff")
    if handoff:
        wants_o |= dict.fromkeys(handoff.who, (-6.0, 0.0))
    if throw:
        # The target lines up where his route starts: across from the catch by half its
        # break (the ball finds him halfway along it).
        want_y = side * 10.0 if lane != "middle" else 4.0
        if p.route in calls.SHAPES and lane in ("left", "right") and not invented:
            lo, hi = lane_band(lane, hash_)
            want_y = (lo + hi) / 2 - calls.SHAPES[p.route][-1][1] * side * 0.5
        wants_o |= dict.fromkeys(throw.who, (0.0, want_y))
    end_x = end.at.x if end and end.at and end.at.x is not None else 3.0
    for b in (end, pick_off, defended, sack):
        if b is None:
            continue
        near: Point = (-6.0, side * 2.0) if b.kind == "sack" else (max(end_x, 1.0), side * 6.0)
        target = wants_o if pick_off and b is end else wants_d
        target |= dict.fromkeys(b.who, near)
    # 2. Offensive personnel and formation (the kneel has its own).
    if kneel:
        spots_o = victory()
        personnel, strong = "victory", 1
        alignment: QbLocation = "under center"
        fact("concept", "kneel")
    else:
        if known_off:
            g = _counts([x.pos for x in off_people])
            backs, ends, linemen = g.get("RB", 0), g.get("TE", 0), g.get("OL", 5)
            facts.append("offense.personnel")
        else:
            code = p.look.offense_personnel or o_pick("personnel", "11")
            fact("offense.personnel", p.look.offense_personnel)
            backs, ends = int(code[0]), int(code[1])
            linemen = p.look.linemen or int(o_pick("linemen", "5"))
        linemen = max(5, linemen)  # the formation always has five
        receivers = 10 - linemen - backs - ends
        while receivers < 0:
            if ends:
                ends -= 1
            elif backs:
                backs -= 1
            else:
                linemen -= 1
            receivers += 1
        personnel = f"{backs}{ends}"
        default_alignment = "shotgun" if kind == "pass" else "under center"
        alignment = ALIGNMENTS.get(
            p.look.formation or o_pick("formation", default_alignment), "shotgun"
        )
        fact("offense.formation", p.look.formation)
        offense_set = p.look.set or (
            o_pick("set", "singleback") if alignment == "under center" else None
        )
        if offense_set == "empty" and not p.look.set and (p.look.backfield or 0) > 0:
            offense_set = "singleback"  # a fill never empties a backfield the record charts
        strong = -1 if hash_ > 0.1 else 1 if hash_ < -0.1 else rng.choice((1, -1))
        spots_o = offense(backs, ends, receivers, linemen, alignment, offense_set, strong, hash_)
        # A target on the wrong side of his throw's lane: the formation was mirrored.
        if throw and throw.who and lane in ("left", "right"):
            offered = [(x.person, x.pos) for x in off_people]
            target_person = throw.who[0]

            def lined_up(spots: list[Spot]) -> float:
                placed = place(spots, offered, wants_o)
                slot = next((k for k, v in placed.items() if v == target_person), None)
                return next((sp.at[1] * side for sp in spots if sp.slot == slot), 0.0)

            mirrored = offense(
                backs, ends, receivers, linemen, alignment, offense_set, -strong, hash_
            )
            if lined_up(spots_o) < -1 and lined_up(mirrored) > lined_up(spots_o):
                spots_o, strong = mirrored, -strong
    formation = alignment if kneel is None else "victory"

    # 3. Defensive personnel, to match.
    if kneel:
        dl, lb, db = 4, 3, 4
    else:
        if known_def:
            g = _counts([x.pos for x in def_people])
            dl, lb, db = g.get("DL", 0), g.get("LB", 0), g.get("DB", 0)
            # Edge rushers are often listed OLB (3-4 ends, 2023+): put them on the line.
            edge = min(sum(x.pos == "OLB" for x in def_people), max(0, 3 - dl))
            dl, lb = dl + edge, lb - edge
            facts.append("defense.personnel")
        else:
            code = p.look.defense_personnel or d_pick("personnel", "4-2-5")
            fact("defense.personnel", p.look.defense_personnel)
            dl, lb, db = (int(n) for n in code.split("-"))
        if dl + lb + db != 11:
            dl, lb, db = 4, 2, 5
    # The coverage is called before the defense lines up: its shell shows at the snap. The
    # record's, else the team's habit (charted on passes) weighed by how well each explains
    # the outcome (calls.py).
    if kneel or spike:
        coverage_label = "none"
    else:
        habit = tendencies.shares(d_team, league, f"def.coverage|{where}|pass")
        result = "other" if invented else calls.outcome(p)
        coverage_label = p.look.coverage or calls.choose(rng, habit, result) or "cover 3"
    shell = calls.shell(coverage_label)
    deepest = 110.0 - yardline - END_ROOM  # nobody lines up or drops past the end line
    spots_d = defense(dl, lb, db, spots_o, strong, shell.high, shell.corners, deepest)
    people_o = place(spots_o, [(x.person, x.pos) for x in off_people], wants_o)
    if throw and p.route in calls.SHAPES and not invented:
        spots_o = split_for(spots_o, people_o, throw.who, p.route, lane_band(lane, hash_))

    people_d = place(spots_d, [(x.person, x.pos) for x in def_people], wants_d)
    people = people_o | people_d
    slot_of = {person: slot for slot, person in people.items()}
    weight = {x.person: x.weight for x in p.players}

    def align(spot: Spot) -> Alignment:
        person = people.get(spot.slot)
        return Alignment(
            slot=spot.slot,
            pos=spot.pos,
            build=build_of(weight.get(person) if person else None, spot.pos),
            skin=skin_of(person or f"{seed}:{spot.slot}"),
            at=r2(spot.at),
            speed=top_speed(
                spot.pos, weight.get(person) if person else None, person or f"{seed}:{spot.slot}"
            ),
            stance=spot.stance,
        )

    o_align = [align(s) for s in spots_o]
    d_align = [align(s) for s in spots_d]
    at_of = {a.slot: a.at for a in [*o_align, *d_align]}
    pos_of = {a.slot: a.pos for a in [*o_align, *d_align]}
    speed_of = {a.slot: a.speed or SPEED.get(a.pos, 7.0) for a in [*o_align, *d_align]}
    qb_slot = "QB"

    def slots_named(b: PartialBeat | None) -> list[str]:
        """The slots of the people a beat names, on the unit that beat belongs to."""
        if b is None:
            return []
        ours = b.kind in ("handoff", "throw", "catch") or (b.kind in ENDS and pick_off is not None)
        # A foul may be on either side.
        unit = (
            set(people_o) | set(people_d) if b.kind == "foul"
            else set(people_o) if ours else set(people_d)
        )  # fmt: skip
        return [slot_of[w] for w in b.who if w in slot_of and slot_of[w] in unit]

    def nearest(candidates: list[str], to: Point, n: int = 1) -> list[str]:
        return sorted(candidates, key=lambda s: dist(at_of[s], to))[:n]

    def reach(slot: str, to: Point, pace: float = PACE) -> float:
        """The earliest a run from the slot's spot gets `to`, at `pace` of top speed."""
        return dist(at_of[slot], to) / (speed_of[slot] * pace)

    o_slots = [a.slot for a in o_align]
    d_slots = [a.slot for a in d_align]
    receivers_o = [s for s in o_slots if pos_of[s] in ("WR", "TE")]
    backs_o = [s for s in o_slots if pos_of[s] in ("RB", "FB")]
    front = [s for s in d_slots if pos_of[s] in ("DE", "DT", "NT")]
    linebackers = [s for s in d_slots if pos_of[s] == "LB"]
    dbs = [s for s in d_slots if pos_of[s] in ("CB", "S")]

    # 5. Both calls, and what happens.
    jobs: dict[str, Assignment] = {}
    beats: list[Beat] = []
    drop: Drop | None = None
    concept = "kneel" if kneel else "spike" if spike else (p.concept or "")
    fact("concept", p.concept)

    def end_beat(
        kind_: str, t: float, at: Point, by: list[str], via: list[Point],
        held: tuple[float, float | None] | None = None, down: Point | None = None,
        after: float | None = None,
    ) -> Beat:  # fmt: skip
        via_ = [r2(v) for v in via] or None
        if kind_ == "touchdown":
            return Touchdown(t=round(t, 2), at=r2(at), via=via_)
        if kind_ == "outOfBounds":
            return OutOfBounds(t=round(t, 2), at=r2(at), via=via_)
        if held is not None:  # met at t, held up and driven, down, the pile till the whistle
            down_t, whistle = held
            if down_t <= t:  # down as he is met
                return Tackle(t=round(t, 2), by=by, at=r2(at), via=via_, whistle=whistle)
            return Tackle(
                t=round(down_t, 2), by=by, at=r2(at), via=via_, contact=round(t, 2),
                after=None if after is None else round(after, 2),
                down=None if down is None else r2(down),
                whistle=None if whistle is None else round(whistle, 2),
            )  # fmt: skip
        return Tackle(t=round(t, 2), by=by, at=r2(at), via=via_)

    def held_up(
        start_t: float, t: float, natural: float, by: list[str],
        ready: Callable[[str], float], timed_: bool,
    ) -> tuple[float, tuple[float, float | None]] | None:  # fmt: skip
        """Time to spare on a tackle, spent as it is on a field: he runs at his own pace to
        the first man (`natural`, or when that man can be there), is held up and driven
        while the others join (up to HOLD_MAX), goes down, and the pile lies till the
        whistle (up to PILE_MAX). What is left over goes back into the run, before the hit.
        The hit's moment and (down, whistle), or None with no time to hold him up."""
        meet = max(natural, ready(by[0])) if by else natural
        if not timed_:  # no record of the time: a short hold, the whistle as usual
            hold = rng.uniform(*HOLD_FREE)
            down_t = max([meet + hold, *(ready(s) for s in by[1:])])
            return meet, (down_t, None)
        spare = t - meet  # t: the record's down, the whistle WHISTLE_AFTER_TACKLE after it
        if spare < HOLD_MIN:
            return None
        hold = min(spare, HOLD_MAX)
        pile = min(spare - hold, PILE_MAX)
        meet = t - hold - pile  # the rest is run before the hit
        down_t = max([meet + hold, *(ready(s) for s in by[1:])])
        if down_t > t:  # a man joining comes too late for the hold: none
            return None
        return meet, (down_t, t + whistle_after("tackle"))

    def broken(
        carrier: str, path: list[Point], start_t: float, t: float,
        stops: list[tuple[float, float, float]], drag: float, men: list[str], by: list[str],
        commit: bool = True,
    ) -> tuple[str, list[tuple[float, float, float]]] | None:  # fmt: skip
        """Time to spend on a broken tackle: the nearest man free to meet the run (as `evade`
        finds them) who can be there in time wraps him up; he drags him on at DRAG_PACE for
        `drag` seconds and slides off (a feat, if `commit`). Who, and the run's stops with
        it; None if no one can be there."""
        total = path_length(path)
        yards = DRAG_PACE * drag
        if total < yards + 2.0:  # no run to be met on
            return None
        blocked = {getattr(j, "on", None) for j in jobs.values()}
        chances = []
        for s in men:
            if s in by or s in blocked or pos_of[s] in ("DE", "DT", "NT", "QB", "T", "G", "C"):
                continue
            post = posted(s)
            pt, gone, off = nearest_on(path, post)
            if off > STIFF_NEAR or not STIFF_ALONG[0] <= gone / total <= STIFF_ALONG[1]:
                continue
            if gone + yards > total - 1.0:
                continue
            trial = sorted([*stops, (gone, drag, yards)])
            meet = run_clock(path, start_t, t, trial)(gone)
            there = max(reach(s, pt, CLOSE), start_t + dist(post, pt) / (speed_of[s] * CLOSE))
            if there + 0.25 <= meet:
                chances.append((off, s, meet, trial))
        if not chances:
            return None
        _, s, meet, trial = min(chances)
        if commit:
            feats.append(
                Evasion(
                    kind="brokenTackle", by=carrier, on=s, t=round(meet, 2), drag=round(drag, 2)
                )
            )
        return s, trial

    def fake_out(
        carrier: str, mesh: Point, t_h: float, hole_y: float, x: float, k: str
    ) -> tuple[Point, float] | None:
        """A run that ends with no pile (out of bounds, a touchdown) and has more than
        FAKE_OVER to spare (the record's time less BEND, the handoff and a run at his own
        pace through the hole): the back first fakes going out, away from the hole, and comes back
        to take it. Where he goes, and the handoff's new moment; None if not."""
        if k not in ("outOfBounds", "touchdown") or p.length is None or invented:
            return None
        hole: Point = (-1.0, hole_y * 0.8)
        natural = (dist(mesh, hole) + dist(hole, (x, hole_y))) / (speed_of[carrier] * CARRY)
        spare = p.length - BEND - whistle_after(k) - t_h - natural
        if spare <= FAKE_OVER:
            return None
        a = at_of[carrier]
        out = (a[0] + FAKE_UP, a[1] - math.copysign(FAKE_WIDE, hole_y or side))
        trip = (dist(a, out) + dist(out, mesh)) / (speed_of[carrier] * FAKE_PACE)
        if trip <= t_h or trip - t_h > spare - WAIT_MIN:
            return None
        return r2(out), trip

    def driven_back(carrier: str, at: Point, hold: float) -> Point | None:
        """Held up, he may be driven back before he goes down: the ball is spotted at `at`,
        his furthest point (forward progress), and he ends up where he is driven to. Likelier
        on a catch, a man met as he catches it; further the longer the hold."""
        caught = any(isinstance(b, Catch) and b.by == carrier for b in beats)
        if hold < DRIVEN_HOLD or rng.random() >= (DRIVEN_CATCH if caught else DRIVEN_RUN):
            return None
        back = -1.0 if carrier in o_slots else 1.0  # toward his own goal
        far = DRIVEN_MAX * (hold / HOLD_MAX) * rng.uniform(0.5, 1.0)
        lo, hi = -(room(-1, hash_) - 1.0), room(1, hash_) - 1.0
        return (at[0] + back * far, clamp(at[1] + rng.uniform(-0.4, 0.4), lo, hi))

    def finish(
        carrier: str, start: Point, start_t: float, x: float, y: float, kind_: str,
        known: list[str], via: list[Point], defenders: list[str], hold: bool = True,
    ) -> Beat:  # fmt: skip
        """The carrier's run from `start` to the end spot, timed for whoever must get there;
        a tackle's time to spare spent holding him up (`hold`), then the pile."""
        at: Point = (x, y)
        run = path_length([start, *via, at])
        t = start_t + run / (speed_of[carrier] * CARRY)

        def ready_from(s: str, post: Point, to: Point = at) -> float:
            """When this pursuer can be at the spot (or `to`), his job having taken him to
            `post`. The choreographer's pursuers keep to their jobs until the ball
            changes hands, then chase; one being blocked wins his bout and is let go
            in time to get there (`freed`)."""
            held = freed(s)
            if held is not None:
                free_t, spot = held
                run_t = max(TACKLE_LEAD, dist(spot, to) / (speed_of[s] * TACKLE_PACE))
                return max(reach(s, to, CLOSE), free_t + run_t) + 0.25
            from_job = start_t + dist(post, to) / (speed_of[s] * CLOSE)
            # A pass rusher a protector has sheds him once the ball is caught.
            shed = (
                PASS_SHED
                if any(isinstance(j, Protect) and j.on == s for j in jobs.values())
                else 0.0
            )
            return max(reach(s, to, CLOSE), from_job) + shed + 0.25

        thrown = next((b for b in beats if isinstance(b, Throw) and b.to == carrier), None)

        def ready(s: str, to: Point = at) -> float:
            job = jobs.get(s)
            # A man defender on the carrier shadows him to where he takes the ball.
            on_him = isinstance(job, Man) and job.on == carrier
            post = start if on_him else posted(s)
            plain = ready_from(s, post, to)
            if s in known and thrown is not None and isinstance(job, Zone):
                # The record's tackler in a zone is cast on the throw (choreo.ts): he can be
                # there by the time he runs from his spot by way of the catch.
                run_ = dist(post, start) + dist(start, to)
                broke = thrown.t + BREAK_AFTER + run_ / (speed_of[s] * CLOSE)
                return min(plain, max(reach(s, to, CLOSE), broke) + 0.25)
            return plain

        def meets(s: str, to: Point) -> float:
            """When the first tackler can meet him at `to` on his way: `ready`; a man on the
            receiver, who keeps to him past the catch (choreo.ts), MAN_MEETS after it; one cast
            on the throw, straight there from his spot as choreo.ts runs him."""
            job = jobs.get(s)
            if thrown is not None and isinstance(job, Man) and job.on == carrier:
                return min(ready(s, to), max(reach(s, to, CLOSE), start_t + MAN_MEETS))
            if thrown is None or not isinstance(job, Zone):
                return ready(s, to)
            straight = thrown.t + BREAK_AFTER + dist(posted(s), to) / (speed_of[s] * CLOSE)
            return min(ready(s, to), max(reach(s, to, CLOSE), straight) + 0.25)

        by = known or (
            sorted(defenders, key=ready)[: 1 if x < 8 else 2] if kind_ == "tackle" else []
        )
        timed_ = p.length is not None and not invented
        record = (p.length or 0.0) - whistle_after(kind_)
        # The end on its own: the last man there, then a tackle's hold and pile.
        own = TACKLE_NATURAL if kind_ == "tackle" else 0.0
        latest = record + BEND - own  # the latest he may be met, for the record
        if timed_ and t > latest:  # the record has him quicker: flat out, as far as it takes
            flat_out = start_t + run / (speed_of[carrier] * CLOSE)
            t = max(latest, flat_out)
        for s in known if timed_ else []:
            if ready(s) > max(t, latest):
                bring(s, at, start_t, lambda q, s=s: ready_from(s, q) <= max(t, latest), carrier)
        for s in by:
            t = max(t, ready(s))
        if timed_:
            want = bent(record, t + own)
            if want >= t - 1 / HZ:
                t = want
                if abs(want - record) < 1 / HZ:  # within a tick is the record's time
                    facts.append(f"beats.{kind_}.t")
            else:
                notes.append(
                    f"the play runs {t:.1f}s to the {kind_}; "
                    f"the record has it over in {record:.1f}s"
                )
        else:
            t *= rng.uniform(1.0, 1.12)

        trip = [0.0]  # seconds of the last weave's time spent stumbling or juggling (`woven`)
        juggles: list[bool | None] = [None]  # ...juggling the catch, not stumbling (drawn once)

        def woven(t_: float, trips: bool = True) -> list[Point]:
            """Time to spare (the record's length, or a tackler still coming): he cuts and
            weaves at a runner's pace, woven into his last stretch, and never crawls; but
            a sneak is a push into the pile, slow as it takes. On a whole down's run to a
            tackle in the open (`open_lane`), time he would weave goes first to a stumble, up
            to STUMBLE_MAX, or on a catch maybe a juggle (`juggles`), up to JUGGLE_MAX (`trip`;
            not with `trips` off, when the time is a broken tackle's drag)."""
            pace = speed_of[carrier] * CARRY * WEAVE_PACE
            spare = (t_ - start_t) * pace - run
            trip[0] = 0.0
            weaves = spare > max(WEAVE_SPARE[0], run * WEAVE_SPARE[1]) and concept != "sneak"
            if trips and holds and weaves and run >= STUMBLE_RUN and open_lane:
                if juggles[0] is None:  # drawn only here, so no other down's draws move
                    juggles[0] = caught and rng.random() < JUGGLE_SHARE
                # The time that would weave, stumbling (or juggling) instead: he goes on slowed.
                lo_, hi_, slow = (
                    (JUGGLE_MIN, JUGGLE_MAX, JUGGLE_PACE)
                    if juggles[0]
                    else (STUMBLE_MIN, STUMBLE_MAX, STUMBLE_PACE)
                )
                secs = min(hi_, spare / (pace - slow))
                if secs >= lo_:
                    trip[0] = secs
                    spare -= secs * (pace - slow)
            if spare > max(WEAVE_SPARE[0], run * WEAVE_SPARE[1]) and concept != "sneak":
                lo, hi = -(room(-1, hash_) - 2), room(1, hash_) - 2
                last = via[-1] if via else start
                return [*via, *weave(last, at, dist(last, at) + spare, lo, hi)]
            return via

        def runs_down(chaser: str | None, t_: float, path: list[Point]) -> bool:
            """A chase-down (a feat): the carrier got past the tackler, who is quick enough to
            keep with him and closes the last of it flat out (choreo.ts trails him first). A
            run-down breakaway never bursts himself: no one could close on that."""
            if not chaser or run < CHASE_RUN or t_ - start_t < CHASE_BURST + 1.0:
                return False
            way = math.copysign(1.0, at[0] - start[0])
            pace = path_length([start, *path, at]) / (t_ - start_t)  # woven, if he weaves
            # Passed by the carrier: he waited CHASE_BEHIND or more short of the spot.
            behind = (at[0] - posted(chaser)[0]) * way >= CHASE_BEHIND
            closes = (CHASE_TRAIL + pace * CHASE_BURST) / CHASE_BURST <= CHASE_MAX
            return behind and closes and speed_of[chaser] >= pace

        chaser = by[0] if kind_ == "tackle" and by else None
        held: tuple[float, float | None] | None = None
        stops: list[tuple[float, float, float]] = []
        holds = kind_ == "tackle" and hold and held_ok and concept != "sneak"
        # Nobody can be at the spot by the time he would get there at his own pace: weaving
        # in the open looks like waiting, so he stumbles first (`woven`).
        natural_t = start_t + run / (speed_of[carrier] * CARRY)
        open_lane = all(ready(s) > natural_t + STUMBLE_LATE for s in defenders)
        caught = any(isinstance(b, Catch) and b.by == carrier for b in beats)
        plain = woven(t)
        # The record's tackler in a zone breaking on the throw meets him and holds him up: the
        # time to spare is the hit and the pile (and a stumble), not a chase-down's run.
        cast = chaser is not None and thrown is not None and isinstance(jobs.get(chaser), Zone)
        if chaser and not (holds and cast) and runs_down(chaser, t, plain):
            # Run down: the time goes into the run, for him to be caught.
            via = plain
            dives = rng.random() < SHOESTRING
            feats.append(
                Burst(by=chaser, start=round(t - CHASE_BURST, 2), end=round(t, 2), shoestring=dives)
            )
        else:
            # A tackle's spare time is the hit, the hold-up and the pile (held_up); not on a
            # sneak, a push into the pile, nor when the ball comes out on the hit.
            if holds:
                natural = start_t + run / (speed_of[carrier] * CARRY)
                got = held_up(start_t, t, natural, by, ready, timed_)
                if got is not None:
                    t, held = got
                    if held[1] is not None and f"beats.{kind_}.t" in facts:
                        facts.remove(f"beats.{kind_}.t")  # the record's time is the whistle's
                        facts.append(f"beats.{kind_}.whistle")
            # What is left (with no pile, or more than the pile takes) goes before the open
            # field: patience at the hole, a broken tackle, a wider path, in that order.
            spare = (t - start_t) - run / (speed_of[carrier] * CARRY)
            hand = next((b for b in beats if isinstance(b, Handoff) and b.to == carrier), None)
            handed = hand is not None and dist(hand.at, start) < 0.01 and concept != "sneak"
            wait = min(spare, WAIT_MAX) if handed and spare >= WAIT_MIN else 0.0
            spare -= wait
            drag = min(spare, DRAG_MAX) if spare >= DRAG_MIN and concept != "sneak" else 0.0
            if wait:
                stops = [(dist(start, (via or [at])[0]), wait, 0.0)]
                assert hand is not None
                beats[beats.index(hand)] = hand.model_copy(update={"wait": round(wait, 2)})
            # Who can be met, on the run as it is; then, woven, where he meets him.
            plain_path = [start, *via, at]
            first = (
                broken(carrier, plain_path, start_t, t, stops, drag, defenders, by, False)
                if drag
                else None
            )
            drag = drag if first is not None else 0.0
            via = woven(t - wait - drag, trips=not drag)
            if first is not None:
                got = broken(carrier, [start, *via, at], start_t, t, stops, drag, [first[0]], by)
                if got is None:  # woven, he cannot be met: the time goes to the run
                    via = woven(t - wait)
                else:
                    stops = got[1]
        if trip[0] and juggles[0]:
            # The juggle: as he catches it, before he is away.
            stops = sorted([*stops, (0.0, trip[0], trip[0] * JUGGLE_PACE)])
            t0 = round(start_t, 2)
            failures.append(Juggle(by=carrier, t=t0, end=round(t0 + trip[0], 2)))
        elif trip[0]:
            # The stumble: somewhere along the middle of his run, before the chaser closes.
            path = [start, *via, at]
            gone = max(
                [path_length(path) * rng.uniform(*STUMBLE_ALONG), *(st[0] + 1.0 for st in stops)]
            )
            stops = sorted([*stops, (gone, trip[0], trip[0] * STUMBLE_PACE)])
            t0 = round(run_clock(path, start_t, t, stops)(gone), 2)
            failures.append(Stumble(by=carrier, t=t0, end=round(t0 + trip[0], 2)))
        chased = any(f.by == chaser for f in feats) if chaser else False
        gain = abs(at[0] - start[0])
        if (
            run >= BURST_RUN
            and gain >= BURST_GAIN
            and t - start_t >= BURST_AFTER * 2
            and not chased
            and not stops  # time to spare spent: no other gear
        ):
            # A long gain: somewhere along it he finds another gear (a feat), so long as the
            # rest of it is still a runner's pace (choreo.ts `paced`): with time to spare, there
            # is no other gear.
            b0 = start_t + (t - start_t) * rng.uniform(0.3, 0.55)
            b1 = min(t - BURST_AFTER / 2, b0 + rng.uniform(0.9, 1.4))
            rest = path_length([start, *via, at]) / (t - start_t + (BURST_QUICK - 1) * (b1 - b0))
            if rest >= speed_of[carrier] * CARRY * WEAVE_PACE:
                feats.append(Burst(by=carrier, start=round(b0, 2), end=round(b1, 2)))
        clock = run_clock([start, *via, at], start_t, t, stops)
        # Held up with the first man there early: he takes hold where he meets him, and is
        # driven on to the spot (yards after contact). The run up to there keeps its clock.
        met = (
            yards_after([start, *via, at], clock, held[0], stops, lambda q: meets(by[0], q))
            if held is not None and held[0] > t and by
            else None
        )
        before = [start, *via, at] if met is None else cut(path=[start, *via, at], far=met[1])
        if run >= STIFF_RUN:
            evade(carrier, before, start_t, defenders, by, clock)
        if run >= LEAD_RUN:
            lead_block(carrier, before, start_t, defenders, by, clock)
        if kind_ == "touchdown" and run >= REACH_RUN:
            goal_line(carrier, t, defenders, ready)
        if met is not None:
            after, _, t = met
            return end_beat(kind_, t, at, by, via, held, None, after)
        down = driven_back(carrier, at, held[0] - t) if held is not None else None
        return end_beat(kind_, t, at, by, via, held, down)

    def yards_after(
        path: list[Point], clock: Callable[[float], float], down_t: float,
        stops: list[tuple[float, float, float]], ready_at: Callable[[Point], float],
    ) -> tuple[float, float, float] | None:  # fmt: skip
        """Yards after contact: as far short of the spot as AFTER_MAX, the first point on the
        run where the first tackler can be by the time the carrier gets there (`ready_at`),
        AFTER_MIN past the run's stops, after a burst, and from where he drives him on to the
        spot by `down_t` no faster than DRIVE_PACE. The yards, how far along the run, and
        when; None if under AFTER_MIN."""
        total = path_length(path)
        clear = max((w + y + AFTER_MIN for w, _, y in stops), default=0.0)
        burst = max((f.end for f in feats if isinstance(f, Burst)), default=0.0)
        after = min(AFTER_MAX, total - clear)
        while after >= AFTER_MIN - 1e-9:
            gone = total - after
            m = clock(gone)
            pace = after / max(1e-6, down_t - m)
            if m >= burst and pace <= DRIVE_PACE and ready_at(point_along(path, gone)) <= m:
                return after, gone, m
            after -= AFTER_STEP
        return None

    def goal_line(carrier: str, t: float, men: list[str], ready: Callable[[str], float]) -> None:
        """A man free to be at the goal line when the carrier gets there (not blocked, not
        one he got by, not put down) meets him there, and he stretches the ball over (a
        feat, a fill), on REACH_SHARE of the touchdowns that have one; its own draw, so
        nothing else moves."""
        if rng_for(f"{seed}:reach").random() >= REACH_SHARE:
            return
        blocked = {getattr(j, "on", None) for j in jobs.values()}
        got_by = {f.on for f in feats if isinstance(f, Evasion | LeadBlock)}
        passers = {s for s, j in jobs.items() if isinstance(j, Qb)}
        hit = any(isinstance(b, Pressure) and b.hit for b in beats)
        downed = (passers if hit else set()) | {  # put down: a passer hit, a man pancaked
            getattr(jobs.get(f.by), "on", None)
            for f in feats
            if isinstance(f, Knockdown) and f.kind == "pancake"
        }
        gone = blocked | got_by | downed
        able = [s for s in men if s not in gone and ready(s) + REACH_LEAD <= t]
        if able:
            feats.append(Reach(by=carrier, on=min(able, key=ready), t=round(t, 2)))

    def evade(
        carrier: str, path: list[Point], start_t: float, men: list[str], by: list[str],
        clock: Callable[[float], float],
    ) -> None:  # fmt: skip
        """A man on the run's way, free to meet it (not blocked, not on the line, not the
        passer, not a tackler) and able to get there in time, is got by (EVASIONS): a feat, on
        STIFF_SHARE of the runs that have one, and none already got by. Timed by the run's
        `clock`."""
        if any(isinstance(f, Evasion) and f.by == carrier for f in feats):
            return
        total = path_length(path)
        blocked = {getattr(j, "on", None) for j in jobs.values()}
        chances = []
        for s in men:
            if s in by or s in blocked or pos_of[s] in ("DE", "DT", "NT", "QB", "T", "G", "C"):
                continue
            post = posted(s)
            pt, gone, off = nearest_on(path, post)
            meet = clock(gone)
            share = gone / total
            if off > STIFF_NEAR or not STIFF_ALONG[0] <= share <= STIFF_ALONG[1]:
                continue
            there = max(reach(s, pt, CLOSE), start_t + dist(post, pt) / (speed_of[s] * CLOSE))
            if there + 0.25 <= meet:
                chances.append((off, s, meet))
        if chances and rng.random() < STIFF_SHARE:
            _, s, meet = min(chances)
            kind = rng.choices(list(EVASIONS), weights=list(EVASIONS.values()))[0]
            feats.append(Evasion(kind=kind, by=carrier, on=s, t=round(meet, 2)))

    def lead_block(
        carrier: str, path: list[Point], start_t: float, men: list[str], by: list[str],
        clock: Callable[[float], float],
    ) -> None:  # fmt: skip
        """A man free to cut the run off (as `evade` finds them, and not the man it gets by)
        is met LEAD_SHORT short of its way, LEAD_EARLY before the carrier gets there, by a
        teammate free to go (a receiver or a back with no man to block) who can get there
        first, each from where his job has him as the ball changes hands: a feat, on
        LEAD_SHARE of the long runs that have one. Timed by the run's `clock`."""
        if carrier not in o_slots:
            return  # a return: his blockers would be the defense, all busy chasing
        total = path_length(path)
        blocked = {getattr(j, "on", None) for j in jobs.values()}
        got = {f.on for f in feats if isinstance(f, Evasion)}
        mates = [
            s for s in [*receivers_o, *backs_o]
            if s != carrier and getattr(jobs.get(s), "on", None) is None
        ]  # fmt: skip
        chances = []
        for s in men:
            if s in by or s in blocked or s in got or pos_of[s] in ("DE", "DT", "NT"):
                continue
            post = posted(s)
            pt, gone, off = nearest_on(path, post)
            share = gone / total
            if off < LEAD_SHORT + 0.5 or not LEAD_ALONG[0] <= share <= LEAD_ALONG[1]:
                continue
            k = clock(gone) - LEAD_EARLY
            at = (pt[0] + (post[0] - pt[0]) * LEAD_SHORT / off,
                  pt[1] + (post[1] - pt[1]) * LEAD_SHORT / off)  # fmt: skip
            if start_t + dist(post, at) / (speed_of[s] * CLOSE) + 0.2 > k:
                continue
            # From where his job has him as the ball changes hands, when he may go.
            ready = [
                (when, m) for m in mates
                if (when := start_t + dist(posted(m), at) / (speed_of[m] * CLOSE)) + 0.3 <= k
            ]  # fmt: skip
            if ready:
                chances.append((off, s, min(ready)[1], k, at))
        if chances and rng.random() < LEAD_SHARE:
            _, s, m, k, at = min(chances)
            feats.append(LeadBlock(by=m, on=s, t=round(k, 2), at=r2(at)))

    def bring(s: str, at: Point, by_t: float, fits: Callable[[Point], bool], carrier: str) -> None:
        """A tackler the record names, too far off to make its time: his job is
        invented (coverage is never a fact past its shell), so bend it toward the
        spot, no further than it takes to fit and no further than he (or his man)
        can run by `by_t`, when the ball changes hands. A zone slides; a man
        defender's man ends his route nearer; a rusher after a catch drops into a
        short zone instead (a zone blitz), and when the record counts the
        rushers, a coverage player rushes in his place."""
        job, here = jobs.get(s), at_of[s]
        speed = speed_of[s]
        if isinstance(job, Rush):
            if not isinstance(jobs.get(carrier), Route):
                return  # a run or a scramble: the front is busy with the line
            swap = None
            if p.look.rushers is not None:
                spare = [
                    d for d in d_slots
                    if isinstance(jobs.get(d), (Zone, Read)) and d not in (s, carrier)
                ]  # fmt: skip
                swap = min(spare, key=lambda d: at_of[d][0], default=None)
                if swap is None:
                    return
            blockers = [o for o, j in jobs.items() if isinstance(j, Protect) and j.on == s]
            for o in blockers:  # dropping, he is no longer blocked
                jobs[o] = Protect()
            start: Point = (max(4.0, here[0] + 3.0), here[1] * 0.6)
            if not zone_slide(s, start, at, by_t, fits, speed):
                for o in blockers:
                    jobs[o] = Protect(on=s)
                return
            if swap is not None:
                jobs[swap] = Rush()
        elif isinstance(job, Zone):
            zone_slide(s, job.at, at, by_t, fits, speed)
        elif isinstance(job, Man) and isinstance(mark := jobs.get(job.on), Route) and mark.path:
            if job.on == carrier:
                return
            base, end_ = at_of[job.on], posted(s)
            pace = speed_of[job.on] * PACE
            for f in STEPS[1:]:
                q = (end_[0] + (at[0] - end_[0]) * f, end_[1] + (at[1] - end_[1]) * f)
                if dist(base, q) <= pace * by_t and fits(q):
                    jobs[job.on] = Route(path=[r2((q[0] - base[0], q[1] - base[1]))])
                    return

    def zone_slide(
        s: str, start: Point, at: Point, by_t: float, fits: Callable[[Point], bool],
        speed: float,
    ) -> bool:  # fmt: skip
        """Give `s` the first zone from `start` toward `at` that he can drop to
        by `by_t` (choreo.ts drops at 0.75 of top speed) and that fits."""
        for f in STEPS:
            q = (max(0.5, start[0] + (at[0] - start[0]) * f), start[1] + (at[1] - start[1]) * f)
            if dist(at_of[s], q) / (speed * 0.75) + 0.1 <= by_t and fits(q):
                jobs[s] = Zone(at=r2(q))
                return True
        return False

    def posted(s: str) -> Point:
        """Where a player's job has taken him by the time the ball changes hands."""
        job, here = jobs.get(s), at_of[s]
        if isinstance(job, Zone):
            return job.at
        if isinstance(job, Man):
            mark = jobs.get(job.on)
            end_ = mark.path[-1] if isinstance(mark, Route) and mark.path else (5.0, 0.0)
            return (at_of[job.on][0] + end_[0], at_of[job.on][1] + end_[1])
        if isinstance(job, Route) and job.path:
            return (here[0] + job.path[-1][0], here[1] + job.path[-1][1])
        if isinstance(job, Rush):
            # On a run he steps into his block (choreo.ts); on a pass he gets upfield.
            return (here[0] - 1.2, here[1]) if running() else (-3.0, here[1] * 0.5)
        return here

    def freed(s: str) -> tuple[float, Point] | None:
        """When and where a man a run blocker has can first be let go to make a tackle
        (choreo.ts `engagement` and `resultOf`): his bout begins, at its spot, and tips
        ENGAGE_TIP later. None when no run blocker has him (a pass rusher sheds his
        protector once the ball is caught: PASS_SHED)."""
        b = next((k for k, j in jobs.items() if isinstance(j, Block) and j.on == s), None)
        if b is None:
            return None
        a, d = at_of[b], at_of[s]
        o: Point = ((a[0] + d[0]) / 2 - GAP / 2, (a[1] + d[1]) / 2)
        spot = (o[0] + GAP, o[1])
        job = jobs[b]
        via = job.pull if isinstance(job, Block) else None
        mine = dist(a, via) + dist(via, o) if via else dist(a, o)  # a puller goes round
        travel = max(mine, dist(d, spot))
        meet = max(ENGAGE_BLOCK, round(travel / 4.5 * HZ))
        return (meet + ENGAGE_TIP) / HZ, spot

    def running() -> bool:
        """choreo.ts `running`: a handoff, or a designed QB run (`designedRun`: a scramble
        within DESIGNED_RUN of his having the snap, gathered if bobbled, with no throw)."""
        has = next((b.gathered for b in beats if isinstance(b, Bobble)), 0.0)
        early = any(isinstance(b, Scramble) and b.t < has + DESIGNED_RUN for b in beats)
        return any(isinstance(b, Handoff) for b in beats) or (
            early and not any(isinstance(b, Throw) for b in beats)
        )

    def end_kind() -> str:
        return end.kind if end else "tackle"

    def end_y(base: float, x: float, kind_: str) -> float:
        if kind_ == "outOfBounds":
            return sideline(side, hash_)
        drift = rng.gauss(0, 0.2 * max(x, 0.0)) + (
            0.15 * max(x, 0.0) * side if lane != "middle" else 0
        )
        return clamp(base + drift, -(room(-1, hash_) - 1.5), room(1, hash_) - 1.5)

    def mark_end(x_known: bool) -> None:
        k = end_kind()
        if x_known:
            facts.append(f"beats.{k}.at.0")
        if end and end.who and k == "tackle":
            facts.append("beats.tackle.by")

    def pull_guard(hole_y: float) -> None:
        """Power and counter: the backside guard pulls behind the line and leads through
        the hole onto the playside linebacker nearest it."""
        guard = "LG" if hole_y >= 0 else "RG"
        if guard not in at_of or not linebackers:
            return
        lb = min(linebackers, key=lambda d: abs(at_of[d][1] - hole_y))
        lean = round(0.3 * math.copysign(1, hole_y or 1), 2)
        through = (PULL_DEPTH, round(hole_y * 0.6, 2))
        jobs[guard] = Block(on=lb, drive=(1.0, lean), pull=through)

    def run_blocking(hole_y: float) -> None:
        lean = round(0.3 * math.copysign(1, hole_y or 1), 2)
        blockers = [
            x
            for x in o_slots
            if x not in jobs and (pos_of[x] in ("T", "G", "C", "TE") or x in backs_o)
        ]
        taken = {j.on for j in jobs.values() if isinstance(j, Block) and j.on}
        paired = pair_up(blockers, [d for d in front + linebackers if d not in taken], at_of)
        # The rest climb to the second level: a linebacker left free (he reads the run, so
        # he meets the block; a safety in his zone would not).
        spare = [x for x in blockers if x not in paired]
        free = [x for x in linebackers if x not in paired.values() and x not in taken]
        paired |= pair_up(spare, free, at_of, reach=10.0)
        for s, on in paired.items():
            jobs[s] = Block(on=on, drive=(1.0, lean))
        for s in blockers:  # no one left to block: lead up the field
            jobs.setdefault(s, Block(drive=(4.0, lean * 4)))
        if concept == "rpo":
            # The pass he read away from: the receivers run a short pattern, then block.
            routes(set(), name=calls.pattern(rng, None, 0, RPO_AIR))
        for s in receivers_o:
            jobs.setdefault(s, Route(path=[(5.0, 0.0)]))

    def pancake(hole_y: float, end_: Beat, star: bool) -> None:
        """A long run was opened by someone: the block on the lineman nearest the hole is
        won outright (choreo.ts `resultOf`), unless that lineman made the tackle; with
        `star`, a feat."""
        by = end_.by if isinstance(end_, Tackle) else []
        won = [
            (s, j)
            for s, j in jobs.items()
            if isinstance(j, Block) and j.on in front and j.on not in by
        ]
        if won:
            s, j = min(won, key=lambda sj: abs(at_of[sj[1].on or ""][1] - hole_y))
            jobs[s] = j.model_copy(update={"finish": "pancake"})
            if star:
                feats.append(Knockdown(kind="pancake", by=s))

    def on_passer(throw_t: float, set_: Point, busy: list[str]) -> Pressure | None:
        """A rusher wins his bout and reaches the passer as the ball goes: a hit by
        whoever the record says hit him (`qb_hit`), else pressure (`was_pressure`) from
        the edge rusher away from the throw. None when the throw came too quick to win,
        or the record's man is busy with the rest of the play."""
        hitters = [slot_of[w] for w in p.qb_hit if slot_of.get(w) in d_slots]
        if invented or not (hitters or p.pressure) or throw_t < PRESSURE_AFTER:
            return None
        rushers = [d for d, j in jobs.items() if isinstance(j, Rush)]
        edge = [d for d in rushers if pos_of[d] == "DE"] or rushers
        by = hitters[0] if hitters else next(iter(nearest(edge, (0.0, -side * 6.0))), None)
        if by is None or by in busy:
            return None
        if not isinstance(jobs.get(by), Rush):
            if pos_of[by] not in ("LB", "S") or isinstance(jobs.get(by), Man):
                return None
            jobs[by] = Rush()  # a blitz
        t = throw_t + (HIT_AFTER if hitters else 0.0)
        if reach(by, set_, CLOSE) > t:
            notes.append(f"{by} can't reach the passer by {t:.1f}s")
            return None
        fact("beats.pressure.hit", True if hitters else None)
        fact("beats.pressure.by", hitters or None)
        return Pressure(t=round(t, 2), by=by, hit=bool(hitters))

    def holding(name: str, by: str) -> tuple[int, float] | None:
        """A hold by a blocker on a man the rest of the play doesn't need happens
        while the ball is live, before the throw or the end: where it goes in the
        beats, and when. The choreographer has him grab his man then (choreo.ts)."""
        job = jobs.get(by)
        if "holding" not in name or not isinstance(job, Block | Protect) or not job.on:
            return None
        busy = {
            *(b.by for b in beats if isinstance(b, Sack | Pressure)),
            *(x for b in beats if isinstance(b, Tackle) for x in b.by),
        }
        stops = [b.t for b in beats if isinstance(b, Throw | Scramble | Sack | Pressure)]
        hi = min(stops or [timed(beats[-1]) or 0.0]) - 0.3
        if job.on in busy or hi <= HOLD_FROM:
            return None
        t = round(rng.uniform(HOLD_FROM, hi), 2)
        at = next(
            (i for i, b in enumerate(beats) if (bt := timed(b)) is not None and bt > t), len(beats)
        )
        return at, t

    def coverage(passing: bool) -> str:
        """Every defender's job in the coverage (calls.py): the rushers, the deep men
        to their zones, the rest on a man or in an underneath zone. On a run the deep men
        keep the shell, a step back from where they stand, and the linebackers read it."""
        label = coverage_label
        fact("defense.coverage", p.look.coverage)
        man = p.look.man if p.look.man is not None else shell.man
        rushers = (
            p.look.rushers
            if p.look.rushers is not None
            else calls.rushers(label, int(d_pick("rushers", "4")))
        )
        rush = list(front)
        if passing:
            rush += nearest(linebackers, (0.0, 0.0), max(0, rushers - len(front)))
            rush = rush[: max(3, rushers)]
        sackers = slots_named(sack)
        rush += [s for s in sackers if s not in rush]
        for s in rush:
            jobs[s] = Rush()
        cover = [s for s in d_slots if s not in rush]

        # The deep men, by role: the outside corners by side, the safeties by name.
        outside = sorted(
            (s for s in cover if s in ("CB1", "CB2")), key=lambda s: -at_of[s][1] * strong
        )
        roles = {
            "CB strong": outside[0] if outside else None,
            "CB weak": outside[-1] if len(outside) > 1 else None,
            "FS": "FS" if "FS" in cover else None,
            "SS": "SS" if "SS" in cover else None,
            "NB": "NB" if "NB" in cover else None,
        }
        edge = HALF_WIDTH - 3.0
        deep: set[str] = set()
        for d in shell.deep:
            who = roles.get(d.role)
            if who is None or who in deep:
                continue
            deep.add(who)
            if passing:
                way = {"strong": strong, "weak": -strong, "middle": 0}[d.side]
                y = clamp(-hash_ + way * d.across, -edge - hash_, edge - hash_)
                jobs[who] = Zone(at=r2((min(d.depth, deepest), y)))
            else:
                jobs[who] = Zone(at=r2((min(at_of[who][0] + 1.0, deepest), at_of[who][1])))

        targets = sorted(receivers_o + backs_o, key=lambda r: -abs(at_of[r][1]))
        robber = label == "cover 1"
        for s in cover:
            if s in deep:
                continue
            if man and targets:
                mark = min(targets, key=lambda r: dist(at_of[r], at_of[s]))
                targets.remove(mark)
                jobs[s] = Man(on=mark)
            elif man and label == "cover 0" and passing:
                jobs[s] = Rush()  # nobody left to cover: he comes too
            elif not passing and pos_of[s] == "LB":
                jobs[s] = Read()
            elif man and robber and pos_of[s] in ("S", "CB"):
                jobs[s] = Zone(at=(9.0, 0.0))  # the robber, under the deep middle
                robber = False
            else:
                y = at_of[s][1]
                depth = 6.0 if pos_of[s] == "LB" else 5.0 if s in outside else 7.0
                jobs[s] = Zone(at=r2((depth, clamp(y, -18, 18))))
        if not passing:
            for s in linebackers:
                jobs[s] = Read()
        return label

    def protection(sackers: list[str], free: bool = False) -> None:
        """Blockers on rushers; a `free` sacker is left unblocked (he came clean)."""
        rushers = [
            d for d, j in jobs.items() if isinstance(j, Rush) and not (free and d in sackers)
        ]
        line = [x for x in o_slots if x not in jobs and pos_of[x] in ("T", "G", "C")]
        backs = [x for x in backs_o if x not in jobs]
        pairs = pair_up(line + backs, rushers, at_of)
        for s in line + backs:
            jobs[s] = Protect(on=pairs.get(s))

    pattern_name: str | None = None

    def outside_in(way: int) -> list[str]:
        """The receivers on one side of the ball (+1 the offense's right), outside in."""
        mine = [r for r in receivers_o if (1 if at_of[r][1] >= 0 else -1) == way]
        return sorted(mine, key=lambda r: -abs(at_of[r][1]))

    def routes(skip: set[str], near: int = 0, name: str | None = None) -> None:
        """Everyone free to go out runs the pattern (`name`, else any): the `near` side (the
        target's, else the strong side) its near routes, outside in."""
        nonlocal pattern_name
        pattern_name = name or calls.pattern(rng, None, 0, None)
        near = near or strong
        edge = HALF_WIDTH - 1.0
        for way in (near, -near):
            for i, s in enumerate(outside_in(way)):
                if s in skip or s in jobs:
                    continue
                a = at_of[s]
                route = calls.route_of(pattern_name, way == near, i)
                path = [
                    (x, clamp(a[1] + y, -edge - hash_, edge - hash_) - a[1])
                    for x, y in calls.shape(route, way)
                ]
                jobs[s] = Route(path=[r2(q) for q in path])
        for s in backs_o:
            if s not in skip and s not in jobs:
                jobs[s] = Route(path=calls.shape("SWING", 1 if at_of[s][1] >= 0 else -1))

    def qb_drop(throw_t: float | None) -> Drop:
        quick = throw_t is not None and throw_t < 1.6
        if alignment == "under center":
            set_, t = ((-4.5, 0.0), 0.8) if quick else ((-7.0, 0.0), 1.25)
        elif alignment == "pistol":
            set_, t = (-5.5, 0.0), 0.6
        else:
            set_, t = ((-5.5, 0.0), 0.45) if quick else ((-6.0, 0.0), 0.7)
        if throw_t is not None:
            t = min(t, max(0.3, throw_t - 0.3))
        return Drop(set=set_, t=t)

    def screen(catch: Point, throw_t: float, presser: str | None) -> None:
        """The linemen nearest the catch let their men by before the throw and get out in
        front of it, staggered downfield and toward the middle (choreo.ts leads them)."""
        line = {
            s: j for s, j in jobs.items()
            if isinstance(j, Protect) and pos_of[s] in ("T", "G", "C") and j.on != presser
        }  # fmt: skip
        release = round(max(SCREEN_RELEASE, throw_t - SCREEN_EARLY), 2)
        inward = -math.copysign(1, catch[1] or 1)
        for i, s in enumerate(sorted(line, key=lambda s: abs(at_of[s][1] - catch[1]))[:3]):
            lead = (max(catch[0], 0.0) + 2.0 + 2.0 * i, catch[1] + inward * 1.5 * i)
            jobs[s] = line[s].model_copy(update={"release": release, "lead": r2(lead)})

    def fake(faker: str, drop: Drop, throw_t: float | None) -> Drop | None:
        """The drop with a fake handoff first: to the mesh as for a run (choreo.ts stands him
        there, in his handoff pose), the ball held out, kept, then back to set by the
        throw (`throw_t`, when the record has it). Play action holds it out and sets up to
        FAKE_SET behind; an RPO rides it a moment and throws from about there. None when
        the throw comes too soon for it."""
        a = at_of[faker]
        gun = alignment != "under center"
        if alignment == "under center":
            way = math.copysign(1, a[1]) if abs(a[1]) > 0.3 else -side
            mesh, t_f = (-3.6, way * 0.7), 0.85
        elif alignment == "pistol":
            way = math.copysign(1, a[1]) if abs(a[1]) > 0.3 else -side
            mesh, t_f = (-5.0, way * 0.6), 0.8
        else:
            way = math.copysign(1, a[1] or 1)
            mesh, t_f = (-4.6, way * 0.8), 0.75
        took = flight_ticks(SNAP_SPEED, (0.0, 0.0), at_of[qb_slot]) if gun else TAKE_SNAP
        # Bobbled: he has it once he has gathered it and stood (choreo.ts starts him there).
        bobble = next((b for b in beats if isinstance(b, Bobble)), None)
        if bobble is not None:
            took = max(took, math.ceil((bobble.gathered + BOBBLE_SET) * HZ))
        rpo = concept == "rpo"
        # In his pose by then, the ball out at its moment: an RPO's ride starts partway in.
        earliest = (took + (RPO_IN if rpo else HANDOFF_LEAVE)) / HZ
        t_f = max(earliest if rpo else t_f, earliest, reach(faker, mesh))
        kept = t_f + (RPO_RIDE if rpo else FAKE_HOLD)
        latest = (throw_t - THROW_SET) if throw_t is not None else math.inf
        if latest < kept:
            return None
        depth = clamp((latest - kept) * FAKE_BACK, 0.0, RPO_SET if rpo else FAKE_SET)
        stand = (mesh[0] + 0.3, mesh[1] - 0.9 * way)
        set_ = (stand[0] - depth, 0.0)
        set_t = kept + dist(stand, set_) / FAKE_BACK
        if set_t > latest:  # across to the middle too: he throws from where he stood
            set_, set_t = stand, kept
        fk = Fake(t=round(t_f, 2), to=faker, at=r2(mesh), kept=round(kept, 2))
        return Drop(set=r2(set_), t=round(set_t, 2), fake=fk)

    def bobbled(to: Point) -> float | None:
        """The record's bobble, if it has one: the snap off his hands as it reaches him, a
        step away; he bends and has it. Its beat, and when he can be at `to` with it."""
        if not _beat(p, "bobble"):
            return None
        qb_at = at_of[qb_slot]
        gun = alignment != "under center"
        got = (flight_ticks(SNAP_SPEED, (0.0, 0.0), qb_at) if gun else TAKE_SNAP) / HZ
        way, r = rng.uniform(0.3 * math.pi, 1.7 * math.pi), rng.uniform(*BOBBLE_DROP)
        lands = (qb_at[0] + r * math.cos(way), qb_at[1] + r * math.sin(way))
        bounce = flight_ticks(LOOSE_SPEED, qb_at, lands) / HZ
        gathered = got + bounce + rng.uniform(*BOBBLE_GATHER)
        beats.append(Bobble(t=round(got, 2), by=qb_slot, at=r2(lands), gathered=round(gathered, 2)))
        facts.append("beats.bobble")
        return gathered + max(BOBBLE_SET, dist(lands, to) / BOBBLE_PACE)

    def foul_slot(name: str, by: list[str]) -> str:
        if by:
            return by[0]
        if name in (
            "false start",
            "illegal formation",
            "illegal motion",
            "illegal shift",
        ) or name.startswith("offensive"):
            return rng.choice([s for s in o_slots if pos_of[s] in ("T", "G")])
        if name in ("delay of game", "illegal substitution"):
            return "C"
        if name.startswith("defensive pass") or "holding" in name:
            return rng.choice(dbs or d_slots)
        return rng.choice(front or d_slots)

    if kneel:
        for s in o_slots + d_slots:
            jobs[s] = Stay()
        jobs[qb_slot] = Qb()
        beats.append(Kneel(t=0.25))
        coverage_label = "none"
    elif spike:
        for s in o_slots + d_slots:
            jobs[s] = Stay()
        jobs[qb_slot] = Qb()
        beats.append(Spike(t=0.2))
        coverage_label = "none"
        facts.append("beats.spike")
    elif presnap:
        coverage_label = coverage(kind == "pass")
        jobs[qb_slot] = Qb()
        protection([])
        routes(set())
        assert foul is not None
        by = foul_slot(foul.foul or "foul", slots_named(foul))
        beats.append(Foul(t=-0.3, by=by, foul=foul.foul or "foul", dead=True))
        facts.append("beats.foul.foul")
        if foul.who:
            facts.append("beats.foul.by")
        concept = concept or "dropback"
    elif kind == "run":
        coverage_label = coverage(False)
        qb_run = handoff is None and not invented
        kept: Point = (at_of[qb_slot][0] - 0.4, 0.0)
        back = bobbled(
            kept if qb_run else (-3.6, 0.0) if alignment == "under center" else (-4.6, 0.0)
        )
        if qb_run and back is None:  # a designed run: he goes from where he takes the snap
            kept = (at_of[qb_slot][0], 0.0)
        jobs[qb_slot] = Qb()
        gap = p.gap or ("end" if lane in ("left", "right") and rng.random() < 0.35 else "guard")
        if lane == "middle":
            hole_y = rng.uniform(-0.6, 0.6)
        else:
            hole_y = side * {"end": 7.5, "tackle": 3.4, "guard": 1.8}[gap]
        if concept == "sneak":  # behind the center, in the A gap beside him
            hole_y = side * 0.5
        if not concept and not qb_run:  # the record never names these: weighed by fit
            concept = calls.run(rng, gap, where, "other" if invented else calls.outcome(p))
        concept = concept or ("outside zone" if gap == "end" else "inside zone")
        shape = calls.RUNS.get(concept)
        x_known = end is not None and end.at is not None and end.at.x is not None
        x = end_x if x_known else float(rng.choice((1, 2, 3, 4, 5, 6)))
        k = end_kind() if not invented else "tackle"
        if k == "touchdown":
            x = max(x, float(100 - yardline)) + 1.0
        tacklers = slots_named(end) if end and not invented else []
        if qb_run:  # after a bobble, once he has it again and is there
            go = max(0.4, back or 0.0)
            drop = Drop(set=r2(kept), t=round(go - 0.1, 2))
            beats.append(Scramble(t=round(go, 2)))
            start, start_t, carrier = drop.set, go, qb_slot
        else:
            carrier = (slots_named(handoff) or backs_o or receivers_o)[0]
            if alignment == "under center":
                mesh: Point = (-3.6, side * 0.7)
                t_h = 0.85
            elif alignment == "pistol":
                mesh, t_h = (-5.0, side * 0.6), 0.8
            else:
                mesh, t_h = (-4.6, math.copysign(0.8, at_of[carrier][1] or 1)), 0.75
            if shape and shape.draw:  # he drops as if to pass, and hands it off late
                mesh = (min(mesh[0], DRAW_MESH), mesh[1])
                t_h += DRAW_LATE
            t_h = max(t_h, reach(carrier, mesh), (back or 0.0) + BOBBLE_SET)
            jab: Point | None = None
            if shape and shape.jab:  # a counter: a step away from the hole first
                c = at_of[carrier]
                jab = r2((c[0], c[1] - math.copysign(JAB_STEP, hole_y or side)))
                t_h = max(t_h, JAB_T + dist(jab, mesh) / (speed_of[carrier] * PACE))
            out = (
                fake_out(carrier, mesh, t_h, hole_y, x, k)
                if not (shape and (shape.jab or shape.draw))
                else None
            )
            if out is not None:
                out, t_h = out
            beats.append(Handoff(t=round(t_h, 2), to=carrier, at=r2(mesh), out=out))
            if handoff and handoff.who:
                facts.append("beats.handoff.to")
            jobs[carrier] = Mesh(jab=jab)
            start, start_t = mesh, t_h
        if shape and shape.pull:
            pull_guard(hole_y)
        run_blocking(hole_y)
        y = end_y(hole_y, x, k)
        if x > 1:
            via: list[Point] = [(-1.0, hole_y * 0.8), (1.0, hole_y)]
            if x > 10:
                via.append((x * 0.5, (hole_y + y) / 2))
        else:
            via = [((start[0] + x) / 2, (start[1] + y) / 2)]
        beats.append(finish(carrier, start, start_t, x, y, k, tacklers, via, d_slots))
        mark_end(x_known)
        if k == "touchdown" and 100 - yardline <= DIVE_IN:
            feats[:] = [f for f in feats if not isinstance(f, Reach)]  # over the top instead
            feats.append(Moment(kind="dive", by=carrier))
        if x >= PANCAKE_RUN:
            pancake(hole_y, beats[-1], x >= PANCAKE_STAR)
    else:
        coverage_label = coverage(True)
        jobs[qb_slot] = Qb()
        concept = concept or "dropback"
        throw_t_known = throw is not None and throw.t is not None and not invented
        if sack and not invented:
            drop = qb_drop(None)
            back = bobbled(drop.set)
            if back is not None:  # the drop waits for him
                drop = drop.model_copy(update={"t": round(max(drop.t, back), 2)})
            sack_x = sack.at.x if sack.at and sack.at.x is not None else drop.set[0] - 1.0
            if sack_x > drop.set[0] + 1:  # he stepped up into it
                drop = Drop(set=r2((min(sack_x - 0.5, -1.5), 0.0)), t=drop.t)
            at: Point = (sack_x, rng.uniform(-0.8, 0.8))
            by = slots_named(sack) or nearest(front, (0.0, side * 4.0))
            t = max(drop.t + 0.8, rng.uniform(2.6, 3.6))
            for s in by:
                t = max(t, reach(s, at, CLOSE) + 0.6)
            if p.length is not None:
                record = p.length - whistle_after("sack")
                want = bent(record, t)
                if want >= t - 1 / HZ:
                    t = want
                    if abs(want - record) < 1 / HZ:
                        facts.append("beats.sack.t")
                else:
                    notes.append(
                        f"the sack needs {t:.1f}s; the record has the play over in {record:.1f}s"
                    )
            for s in by:
                jobs[s] = Rush()
            beats.append(Sack(t=round(t, 2), by=by[0], at=r2(at)))
            feats.append(Knockdown(kind="sack", by=by[0]))
            fact("beats.sack.by", sack.who or None)
            fact("beats.sack.at.0", sack.at.x if sack.at else None)
            # The choreographer frees a blocked sacker 0.75 s before the sack, from
            # about two yards deep: further than he can run in that, he came clean.
            protection(by, free=dist((-2.0, at_of[by[0]][1]), at) > 5.5)
            routes(set())
        elif _beat(p, "scramble") and not invented:
            drop = qb_drop(None)
            t_s = max(drop.t + 0.6, rng.uniform(2.2, 3.0))
            beats.append(Scramble(t=round(t_s, 2)))
            x = end_x
            k = end_kind()
            if k == "touchdown":
                x = max(x, float(100 - yardline)) + 1.0
            y = end_y(side * 4.0, x, k)
            via = [(drop.set[0] + 1.0, side * 3.5)]
            beats.append(finish(qb_slot, drop.set, t_s, x, y, k, slots_named(end), via, d_slots))
            mark_end(end is not None and end.at is not None and end.at.x is not None)
            protection([])
            routes(set())
        else:
            # A throw: to whom, how deep, where, and when.
            air_known = (
                throw is not None
                and throw.at is not None
                and throw.at.x is not None
                and not invented
            )
            if air_known:
                assert throw is not None and throw.at is not None and throw.at.x is not None
                air = throw.at.x
            else:
                depth_side = o_pick("pass", "short middle").split(" ")
                air = rng.uniform(2, 12) if depth_side[0] == "short" else rng.uniform(16, 32)
                lane = lane or (depth_side[1] if len(depth_side) > 1 else None)
                side = lane_side(lane, rng)
            fact("beats.throw.at.0", air if air_known else None)
            targets = [s for s in slots_named(throw) if not invented] or nearest(
                receivers_o or backs_o, (0.0, sum(lane_band(lane, hash_)) / 2)
            )
            target = targets[0]
            fact("beats.throw.to", throw.who if throw and not invented else None)
            tackler = next(iter(slots_named(end)), None) if _beat(p, "catch") else None
            mine = jobs.get(tackler) if tackler else None
            if tackler and isinstance(mine, Man) and mine.on != target and not invented:
                # In man coverage the record's tackler of a catch was on the target: he takes
                # him, and whoever had him takes the tackler's man.
                had = next(
                    (k for k, j in jobs.items() if isinstance(j, Man) and j.on == target), None
                )
                if had:
                    jobs[had] = Man(on=mine.on)
                jobs[tackler] = Man(on=target)
            lo, hi = lane_band(lane, hash_)
            y = clamp(at_of[target][1] + rng.uniform(-3, 3), lo, hi)
            # Caught and out of bounds with no more than a yard after: he caught it at the
            # sideline, his feet down inside it (a toe tap).
            x_end_known = end is not None and end.at is not None and end.at.x is not None
            toe_tap = (
                end_kind() == "outOfBounds" and _beat(p, "catch") is not None and not invented
                and air_known and x_end_known and end_x - air <= TOE_TAP
            )  # fmt: skip
            if toe_tap:
                y = side * (room(side, hash_) - TOE_IN)
            elif end_kind() == "outOfBounds":  # caught near the sideline he goes out at
                y = clamp(sideline(side, hash_) - side * rng.uniform(2, 6), lo, hi)
            throw_t = throw.t if throw_t_known and throw is not None else None
            if throw_t is not None and throw_t < 0.5:  # quicker than a snap: bad data
                notes.append(f"time to throw {throw_t}s is impossible: filled")
                throw_t, throw_t_known = None, False
            drop = qb_drop(throw_t)
            back = bobbled(drop.set)
            if back is not None:  # the drop and the throw wait for him
                drop = drop.model_copy(update={"t": round(max(drop.t, back), 2)})
                if throw_t is not None and throw_t < drop.t + 0.35:
                    notes.append(
                        f"the throw after the bobble needs {drop.t + 0.35:.1f}s; "
                        f"the record has {throw_t:.1f}s"
                    )
                    throw_t, throw_t_known = drop.t + 0.35, False
            flight: FlightKind = "bullet" if air <= 8 else "touch" if air <= 22 else "lob"
            if throw_t is None:
                window = (
                    (0.9, 1.3) if air < 0 else (1.5, 2.2) if air < 8
                    else (2.2, 2.9) if air < 20 else (2.6, 3.3)
                )  # fmt: skip
                throw_t = max(drop.t + 0.35, rng.uniform(*window))
            elif throw_t_known:
                facts.append("beats.throw.t")
            # The fake goes to a back; to the target if he is the only one (he goes out after).
            faker = next((b for b in backs_o if b != target), None)
            if faker is None and target in backs_o:
                faker = target
            if concept in FAKED and faker and not invented:
                faked = fake(faker, drop, throw_t if throw_t_known else None)
                if faked is None or faked.fake is None:
                    notes.append(f"no time for the fake: the record throws at {throw_t:.1f}s")
                else:
                    drop = faked
                    throw_t = max(throw_t, drop.t + THROW_SET)
                    if faker != target:
                        # The faker carries it on through the line, then out to the flat.
                        a, mesh = at_of[faker], faked.fake.at
                        way = math.copysign(1, mesh[1])
                        flat = [(1.0, mesh[1] + way * 1.5), (2.5, way * 7.0)]
                        jobs[faker] = Route(path=[r2((x - a[0], y - a[1])) for x, y in flat])
            if p.out_of_pocket and not invented:
                # Out of the pocket (FTN): he rolls out toward the throw's side, as far as he
                # can by the time he winds up to throw.
                wide = min(ROLL_WIDE, speed_of[qb_slot] * CLOSE * (throw_t - drop.t - ROLL_WIND))
                if wide >= ROLL_MIN:
                    out = (drop.set[0] + 1.0, drop.set[1] + math.copysign(wide, y))
                    drop = drop.model_copy(update={"out": r2(out)})
                    facts.append("qb.out")
            thrown_from = drop.out or drop.set
            pass_from: Point = (thrown_from[0] + 0.5, thrown_from[1])

            pace = FLIGHT_SPEED[flight]

            def arrival(c: Point, t: float) -> float:
                return t + dist(pass_from, c) / pace

            a = at_of[target]
            t_way = 1 if a[1] >= 0 else -1
            t_at = outside_in(t_way).index(target) if target in receivers_o else 0
            charted = p.route if not invented else None
            pattern_name = calls.pattern(rng, charted, t_at, air)
            t_route = charted or (
                calls.route_of(pattern_name, True, t_at) if target in receivers_o else None
            )

            # The target faked to goes out from the mesh once he has taken the fake.
            start, delay = a, 0.0
            if drop.fake is not None and drop.fake.to == target:
                start, delay = drop.fake.at, drop.fake.t + FAKE_OUT

            def route_for(c: Point) -> tuple[list[Point], float]:
                rel = calls.target_path(t_route, (c[0] - start[0], c[1] - start[1]))
                points = [(start[0] + q[0], start[1] + q[1]) for q in rel]
                # Kept from where he lined up, as every route is.
                path = [(x - a[0], y - a[1]) for x, y in points]
                return path, path_length([start, *points, c])

            catch: Point = (air, y)
            path, run_len = route_for(catch)
            speed = speed_of[target] * 0.9
            for _ in range(20):  # bring the catch toward him, then wait for him
                if flight in PACES:  # as fast as he can get under it
                    after = run_len / speed + delay + 0.1 - throw_t
                    pace = pace_for(flight, dist(pass_from, catch), after)
                if run_len <= speed * (arrival(catch, throw_t) - 0.1 - delay):
                    break
                ny = catch[1] + (start[1] - catch[1]) * 0.25
                if lo <= ny <= hi and abs(ny - catch[1]) > 0.05:
                    catch = (air, ny)
                elif not throw_t_known:
                    throw_t += 0.1
                else:
                    notes.append(f"{target} can't reach the catch by the throw at {throw_t:.1f}s")
                    break
                path, run_len = route_for(catch)
            jobs[target] = Route(path=[r2(q) for q in path])
            beats.append(
                Throw(
                    t=round(throw_t, 2), to=target, flight=flight, at=r2(catch),
                    pace=pace if flight in PACES else None,
                )
            )  # fmt: skip
            t_arrive = arrival(catch, throw_t)
            busy = [*slots_named(end), *slots_named(pick_off), *slots_named(defended)]
            pressed = on_passer(throw_t, thrown_from, busy)
            if pressed:
                beats.append(pressed)
                far = dist((-2.0, at_of[pressed.by][1]), thrown_from) > 5.5
                protection([pressed.by], free=far)  # as for a sack
            else:
                protection([])
            if concept == "screen" and not invented:
                screen(catch, throw_t, pressed.by if pressed else None)
            if drop.out and pressed and not pressed.hit:
                # An escape: the rusher gets to him in the pocket before he runs it out, and
                # he cuts away (choreo.ts escapeTick). Only if there is time for that story.
                e = throw_t - ROLL_WIND - dist(drop.set, drop.out) / ROLL_PACE
                if e - drop.t >= 0.2 and reach(pressed.by, drop.set, CLOSE) + ESCAPE_BOUT <= e:
                    feats.append(Moment(kind="escape", by=qb_slot))
            routes({target}, t_way, pattern_name)
            picked = pick_off is not None and not invented
            caught = _beat(p, "catch") is not None and not invented
            if picked:
                assert pick_off is not None
                by = slots_named(pick_off) or nearest(dbs or d_slots, catch)
                beats.append(Interception(by=by[0]))
                fact("beats.interception.by", pick_off.who or None)
                jobs[by[0]] = Zone(at=r2(catch))
                x_known = end is not None and end.at is not None and end.at.x is not None
                x = end_x if x_known else air - rng.uniform(0, 10)
                k = end_kind()
                if k == "touchdown":
                    x = -float(yardline) - 1.0
                y_end = end_y(catch[1], abs(air - x), k)
                # The choreographer never sends the intended receiver after the ball.
                chasers = [s for s in o_slots if s != target]
                feats.append(Moment(kind="leapingPick" if p.contested else "pick", by=by[0]))
                beats.append(
                    finish(by[0], catch, t_arrive, x, y_end, k, slots_named(end), [], chasers)
                )
                mark_end(x_known)
            elif caught:
                beats.append(Catch(by=target))
                x_known = end is not None and end.at is not None and end.at.x is not None
                x = end_x if x_known else air + rng.uniform(0, 5)
                if toe_tap:
                    feats.append(Moment(kind="toeTap", by=target))
                elif p.created and x_known and x - air <= DIVE_REACH:
                    feats.append(Moment(kind="divingCatch", by=target))
                elif p.created:  # made on a hard ball, and he ran on with it
                    feats.append(Moment(kind="oneHandedCatch", by=target))
                elif p.contested:
                    feats.append(Moment(kind="leapingCatch", by=target))
                k = end_kind()
                if k == "touchdown":
                    x = max(x, float(100 - yardline)) + 1.0
                y_end = end_y(catch[1], max(0.0, x - air), k)
                beats.append(
                    finish(target, catch, t_arrive, x, y_end, k, slots_named(end), [], d_slots)
                )
                mark_end(x_known)
            else:
                lands = (catch[0] + 1.5, catch[1] + side * 1.0)
                by_d = slots_named(defended) if defended and not invented else []
                beats.append(Incomplete(defended=by_d[0] if by_d else None, lands=r2(lands)))
                if by_d and p.contested:
                    # The record names the breakup; laid out for it is a fill.
                    dives = rng.random() < DIVE_BREAKUP
                    feats.append(Moment(kind="divingBreakup" if dives else "breakup", by=by_d[0]))
                fact("beats.incomplete.defended", by_d or None)
    if foul and not presnap:
        by = foul_slot(foul.foul or "foul", slots_named(foul))
        held = holding(foul.foul or "foul", by)
        if held is not None:
            beats.insert(held[0], Foul(t=held[1], by=by, foul=foul.foul or "foul", dead=False))
        elif p.wiped:
            # The foul happened during a play we can't see: flag it before the end.
            lo = max((t for b in beats[:-1] if (t := timed(b)) is not None), default=0.3) + 0.1
            hi = max(lo, (timed(beats[-1]) or lo + 0.6) - 0.1)
            t_f = round(rng.uniform(lo, hi), 2)
            beats.insert(len(beats) - 1, Foul(t=t_f, by=by, foul=foul.foul or "foul", dead=False))
        else:
            last = max((t for b in beats if (t := timed(b)) is not None), default=1.0)
            beats.append(Foul(t=round(last + 0.4, 2), by=by, foul=foul.foul or "foul", dead=False))
        facts.append("beats.foul.foul")
        if foul.who:
            facts.append("beats.foul.by")
    for s in o_slots + d_slots:
        jobs.setdefault(s, Stay())

    rushing = sum(1 for s in d_slots if isinstance(jobs.get(s), Rush))
    if known_off and known_def:
        facts += ["offense.players", "defense.players"]
    pass_caught = any(isinstance(b, Catch) for b in beats)
    feats += [
        Knockdown(kind="hit", by=b.by)
        for b in beats
        if isinstance(b, Pressure) and b.hit and not pass_caught  # the hit spoiled the throw
    ]
    call = PlayCall(
        id=p.id,
        title=title(p, concept),
        situation=Situation(down=down, distance=distance, yardline=yardline, hash=hash_),
        offense=Offense(
            personnel=personnel, formation=formation, players=o_align, pattern=pattern_name
        ),
        defense=Defense(
            personnel={4: "base", 5: "nickel", 6: "dime"}.get(db, f"{db} DB"),
            front=f"{dl}-{lb}",
            coverage=coverage_label,
            players=d_align,
        ),
        concept=concept,
        qb=drop,
        assignments=jobs,
        beats=beats,
        facts=sorted(set(facts)),
        feats=feats,
        failures=failures,
        likely=[
            Likely(kind=k, p=v)
            for k, v in sorted(
                calls.likely(concept, coverage_label, kind == "pass", rushing).items()
            )
        ],
    )
    # (A down rebuilt after the hit, `hold_up` off, is shaded as a whole or not at all.)
    return Completed(call=shade(call) if hold_up else call, people=people, notes=notes)


def special_teams(
    p: PartialCall,
    seed: str,
    spots_o: list[Spot],
    spots_d: list[Spot],
    named: list[tuple[str, Unit, Callable[[tuple[str, str | None]], bool]]],
) -> tuple[list[Alignment], list[Alignment], dict[str, str]]:
    """A kicking play's people into its places: those `named` first (a slot, his unit, and
    who fits it: the first that does, a slot taken once), the rest by group."""
    pool: dict[Unit, list[tuple[str, str | None]]] = {
        u: [(x.person, x.pos) for x in p.players if x.unit == u] for u in ("offense", "defense")
    }
    people: dict[str, str] = {}
    for slot, unit, fits in named:
        who = next((q for q in pool[unit] if fits(q)), None)
        if who and slot not in people:
            people[slot] = who[0]
            pool[unit].remove(who)
    for spots, unit in ((spots_o, "offense"), (spots_d, "defense")):
        people |= place([sp for sp in spots if sp.slot not in people], pool[unit], {})
    weight = {x.person: x.weight for x in p.players}

    def align(sp: Spot) -> Alignment:
        person = people.get(sp.slot)
        key = person or f"{seed}:{sp.slot}"
        return Alignment(
            slot=sp.slot,
            pos=sp.pos,
            build=build_of(weight.get(person) if person else None, sp.pos),
            skin=skin_of(key),
            at=r2(sp.at),
            speed=top_speed(sp.pos, weight.get(person) if person else None, key),
            stance=sp.stance,
        )

    return [align(sp) for sp in spots_o], [align(sp) for sp in spots_d], people


def players_known(p: PartialCall) -> list[str]:
    """The units whose eleven the record names (participation)."""
    return [
        f"{u}.players" for u in ("offense", "defense") if sum(x.unit == u for x in p.players) == 11
    ]


def kick_situation(
    p: PartialCall, rng: random.Random, spot: float | None, middle: bool
) -> tuple[Situation, list[str]]:
    """A kick's situation, and which of it is fact; the ball across the field from the record,
    else chained, else the middle (`middle`: a try is spotted there) or a hash."""
    known = {"down": p.down, "distance": p.distance, "yardline": p.yardline, "hash": p.hash}
    facts = [f"situation.{path}" for path, v in known.items() if v is not None]
    hash_ = (
        p.hash if p.hash is not None
        else spot if spot is not None
        else 0.0 if middle
        else rng.choice((-HASH, 0.0, HASH))
    )  # fmt: skip
    yardline = p.yardline or 85
    return Situation(
        down=p.down or 1, distance=p.distance or 10, yardline=yardline, hash=hash_
    ), facts


def _free_rush(a: Alignment, spot: Point, kick_t: float) -> Point:
    """Where a rusher nobody blocks gets to as the kick goes (choreo.ts planKick, planPunt):
    away 6 ticks after the snap for just in front of the kick, FREE_IN, at FREE_PACE of his
    top speed, and up with his arms 6 ticks before it."""
    want = (spot[0] + FREE_IN[0], spot[1] + (-1 if a.at[1] < 0 else 1) * FREE_IN[1])
    most = (a.speed or SPEED.get(a.pos, 7.0)) * FREE_PACE * (ticks(kick_t) - 12) / HZ
    return want if dist(a.at, want) <= most else point_along([a.at, want], most)


def _block(
    rng: random.Random, kick_from: Point, kick_t: float, blocker: Alignment,
    defense: list[Alignment], hash_: float, length: float | None, notes: list[str],
) -> tuple[Blocked, Fumble]:  # fmt: skip
    """A kick blocked: off the foot at `kick_t` (low, BLOCKED_SPEED) into the hands of the
    `blocker`, come free (`_free_rush`), BLOCK_HANDS in front of him; it skids back
    BLOCK_BOUNCE toward the kicking team and is fallen on by the defender nearest it (the
    record never says who), timed from his stance (the blocker, from where he blocked it) at
    FUMBLE_PACE; the record's time after the block is the scramble, up to KICK_SCRAMBLE."""
    free = _free_rush(blocker, kick_from, kick_t)
    at = point_along([free, kick_from], BLOCK_HANDS)
    hit = (ticks(kick_t) + flight_ticks(BLOCKED_SPEED, kick_from, at)) / HZ
    lo, hi = -(room(-1, hash_) - 1.0), room(1, hash_) - 1.0
    lands = (
        at[0] - rng.uniform(*BLOCK_BOUNCE),
        clamp(at[1] + rng.uniform(-3.0, 3.0), lo, hi),
    )
    there = {d.slot: free if d.slot == blocker.slot else d.at for d in defense}
    by = min(there, key=lambda s: dist(there[s], lands))
    a = next(d for d in defense if d.slot == by)
    speed = (a.speed or SPEED.get(a.pos, 7.0)) * FUMBLE_PACE
    bounce = flight_ticks(LOOSE_SPEED, at, lands) / HZ
    wait = max(bounce, dist(there[by], lands) / speed) + FUMBLE_DIVE
    after = wait
    if length is not None:
        after = min(KICK_SCRAMBLE, max(wait, length - FUMBLE_WHISTLE - hit))
        if wait > after + BEND:
            notes.append(
                f"the block is fallen on {wait:.1f}s after it; the record has {after:.1f}s"
            )
    loose = Fumble(t=round(hit + max(wait, after), 2), lands=r2(lands), by=by)
    return Blocked(t=round(hit, 2), by=blocker.slot, at=r2(at)), loose


def _after_block(
    p: PartialCall, rng: random.Random, situation: Situation, block: Blocked, loose: Fumble,
    o_align: list[Alignment], d_align: list[Alignment], people: dict[str, str],
    notes: list[str], facts: list[str],
) -> list[Beat]:  # fmt: skip
    """What became of a blocked kick's loose ball, as the record has it (`evidence._blocked`):
    fallen on (`loose` as `_block` has it); rolled out of the kicking side's end zone for a
    safety (out the back, nobody on it); or picked up and run (a scoop, FUMBLE_SCOOP more),
    by the blocking side's man nearest it back the other way, or by the kicking side's the way
    it was going, as a kick is returned (`complete_return`), the other side chasing from the
    block. The record never says who picked it up, or where the run ended but by the next
    down's spot (evidence `_next_x`)."""
    told = _beat(p, "fumble")
    end = (
        next((b for b in p.beats[p.beats.index(told) :] if b.kind in ENDS), None) if told else None
    )
    if told is not None and told.how == "outOfBounds":
        goal = told.at.x if told.at and told.at.x is not None else -float(situation.yardline)
        lands = (
            goal - END_ZONE - 1.0,
            clamp(loose.lands[1], 2.0 - room(-1, situation.hash), room(1, situation.hash) - 2.0),
        )
        bounce = flight_ticks(LOOSE_SPEED, block.at, lands) / HZ
        return [block, Fumble(t=round(block.t + bounce, 2), lands=r2(lands), by=None)]
    if told is None or end is None:
        return [block, loose]
    lost = told.how == "lost"
    ahead = -1 if lost else 1
    us, them = (d_align, o_align) if lost else (o_align, d_align)
    own, theirs = -float(situation.yardline), 100.0 - situation.yardline
    lands = loose.lands
    known = end.at is not None and end.at.x is not None
    goal = own if lost else theirs
    scored = end.kind == "touchdown" and ahead * (goal - lands[0]) <= 0.5
    if (
        known
        and not scored
        and end.at
        and end.at.x is not None
        and ahead * (end.at.x - lands[0]) < 0
    ):
        # Off the block it went the other way (on past the line, or back past the kicker):
        # it comes to rest short of where the record's next down has the run end.
        x = clamp(
            end.at.x - ahead * rng.uniform(2.0, 8.0), own - END_ZONE + 1.0, theirs + END_ZONE - 1.0
        )
        lands = (round(x, 2), lands[1])
    if scored:
        # At rest in the end zone already: fallen on there for the touchdown.
        lands = (clamp(lands[0], own - END_ZONE + 1.0, theirs + END_ZONE - 1.0), lands[1])
    there = {a.slot: block.at if a.slot == block.by else a.at for a in us}
    by = min(there, key=lambda s: dist(there[s], lands))
    a = next(a for a in us if a.slot == by)
    speed = (a.speed or SPEED.get(a.pos, 7.0)) * FUMBLE_PACE
    bounce = flight_ticks(LOOSE_SPEED, block.at, lands) / HZ
    wait = max(bounce, _to_loose(there[by], lands, block.at) / speed)
    if scored:
        t = round(block.t + wait + FUMBLE_DIVE, 2)
        return [block, Fumble(t=t, lands=r2(lands), by=by)]  # as `complete_fumble` draws one
    t = round(block.t + wait + FUMBLE_DIVE + FUMBLE_SCOOP, 2)
    picked = Fumble(t=t, lands=r2(lands), by=by)
    if end.kind != "touchdown" and not known:
        # No spot for it: a short run, then he is stopped.
        x = lands[0] + ahead * rng.uniform(2.0, 8.0)
        end = end.model_copy(update={"at": call_spot(x=round(x, 1), lane=None)})
    chasers = {c.slot: block.t for c in them}
    back = complete_return(
        p.model_copy(update={"beats": [end]}), rng, situation, lands, t, by, chasers,
        them, us, people, notes, RETURN_SLOWEST, ahead=ahead,
        starts={c.slot: block.at if c.slot == block.by else c.at for c in them},
    )  # fmt: skip
    if known:
        facts.append(f"beats.{back.kind}.at.0")
    if end.who and isinstance(back, Tackle):
        facts.append(f"beats.{back.kind}.by")
    return [block, picked, back]


def complete_kick(p: PartialCall, seed: str, spot: float | None) -> Completed:
    """A field goal or an extra point: the kick unit against the block unit (formations.py),
    the line holding up the rush, the holder and the kicker, and the ball to the posts as
    the record says it went. A foul on the kick is not drawn."""
    rng = rng_for(seed)
    notes: list[str] = []
    situation, facts = kick_situation(p, rng, spot, p.concept == "extra point")
    yardline, hash_ = situation.yardline, situation.hash
    attempt = _beat(p, "attempt")
    blocked = _beat(p, "blocked")
    if _beat(p, "foul"):
        notes.append("a foul on the kick is not drawn")

    to_goal = float(100 - yardline)
    spots_o = field_goal()
    spots_d = field_goal_block(min(12.0, to_goal + 8.0))
    # The kicker, the holder (the punter, or else a QB) and the long snapper by name.
    kicker = attempt.who[0] if attempt and attempt.who else None
    # A block: the man who made it comes free off an edge.
    hand = blocked.who[0] if blocked and blocked.who else None
    edge = rng.choice(("EDGE", "EDGE2")) if blocked else "EDGE"
    named: list[tuple[str, Unit, Callable[[tuple[str, str | None]], bool]]] = [
        ("K", "offense", lambda q: q[0] == kicker), ("K", "offense", lambda q: q[1] == "K"),
        ("H", "offense", lambda q: q[1] == "P"), ("H", "offense", lambda q: q[1] == "QB"),
        ("C", "offense", lambda q: q[1] == "LS"), (edge, "defense", lambda q: q[0] == hand),
    ]  # fmt: skip
    o_align, d_align, people = special_teams(p, seed, spots_o, spots_d, named)
    at_of = {a.slot: a.at for a in [*o_align, *d_align]}
    blockers = ["LT", "LG", "C", "RG", "RT", "TE", "TE2", "W", "W2"]
    rushers = [sp.slot for sp in spots_d if sp.slot != "S" and not (blocked and sp.slot == edge)]
    pairs = pair_up(blockers, rushers, at_of)
    if blocked:
        rushers.append(edge)
    jobs: dict[str, Assignment] = {s: Protect(on=pairs.get(s)) for s in blockers}
    jobs |= {"H": Hold(), "K": Kick(), "S": Stay()} | {s: Rush() for s in rushers}

    # Where the ball goes: the posts are in the middle of the field, at the end line.
    result = attempt.result if attempt and attempt.result else "good"
    lane = attempt.at.lane if attempt and attempt.at else None
    side = -1 if lane == "left" else 1 if lane == "right" else rng.choice((-1, 1))
    end_line, middle = to_goal + 10.0, -hash_
    at: Point = {
        "good": (end_line, middle + rng.uniform(-2.2, 2.2)),
        "wide": (end_line, middle + side * (POST + rng.uniform(*WIDE))),
        "upright": (end_line, middle + side * POST),
        "crossbar": (end_line, middle + rng.uniform(-1.5, 1.5)),
        "short": (end_line - rng.uniform(*SHORT), middle + rng.uniform(-2.0, 2.0)),
    }[result]
    if attempt and attempt.result:
        facts.append("beats.attempt.result")
    if kicker:
        facts.append("beats.attempt.by")
    facts += players_known(p)
    kick_t = round(rng.uniform(*KICK_T), 2)
    beats: list[Beat] = [Attempt(t=kick_t, by="K", result=result, at=r2(at))]
    if blocked:
        if hand:
            facts.append("beats.blocked.by")
        free = next(a for a in d_align if a.slot == edge)
        block, loose = _block(rng, KICK_SPOT, kick_t, free, d_align, hash_, p.length, notes)
        facts = [f for f in facts if not f.startswith("beats.attempt")] + ["beats.blocked"]
        beats = _after_block(
            p, rng, situation, block, loose, o_align, d_align, people, notes, facts
        )
    call = PlayCall(
        id=p.id,
        title=title(p, p.concept or "field goal"),
        situation=situation,
        offense=Offense(personnel="kick", formation="field goal", players=o_align),
        defense=Defense(
            personnel="block", front="field goal block", coverage="none", players=d_align
        ),
        concept=p.concept or "field goal",
        assignments=jobs,
        beats=beats,
        facts=sorted(set(facts)),
    )
    return Completed(call=call, people=people, notes=notes)


def complete_punt(p: PartialCall, seed: str, spot: float | None) -> Completed:
    """A punt: the spread punt against the return (formations.py), the line holding up the
    rush, the gunners away at the snap with two on each, the punter, and the ball down the
    field to where the record says it ended: fair caught there, landing short of it and
    bouncing on to be downed, to go out of bounds or into the end zone, or caught there and
    run back (`complete_return`). A foul on the punt is not drawn."""
    rng = rng_for(seed)
    notes = ["a foul on the punt is not drawn"] if _beat(p, "foul") else []
    situation, facts = kick_situation(p, rng, spot, False)
    hash_, to_goal = situation.hash, float(100 - situation.yardline)
    kicked, fair, dead = _beat(p, "punt"), _beat(p, "fairCatch"), _beat(p, "dead")
    fielded = _beat(p, "fielded")
    how = _dead_how(dead) or "downed"
    known = kicked.at.x if kicked and kicked.at and kicked.at.x is not None else None
    if known is not None:
        facts.append("beats.punt.at.0")
    x = min(to_goal, known if known is not None else rng.uniform(*PUNT_DISTANCE))
    lo, hi = sideline(-1, hash_) + 3, sideline(1, hash_) - 3
    y = clamp(-hash_ + rng.uniform(-8.0, 8.0), lo, hi)
    run_out = (fielded or fair) and any(b.kind == "outOfBounds" for b in p.beats)
    if run_out:  # a return that goes out of bounds was caught toward that sideline (a muff too)
        toward = 1 if y > -hash_ else -1
        y = toward * (room(toward, hash_) - rng.uniform(8.0, 14.0))
    # Where it dies, and where it came down short of that to bounce on.
    if fair or fielded:
        lands = end_at = (x, y)
    elif how == "outOfBounds":
        side = 1 if y > -hash_ else -1
        end_at = (x, side * (room(side, hash_) + 0.5))
        lands = (x - rng.uniform(2.0, 5.0), end_at[1] - side * rng.uniform(2.0, 5.0))
    elif how == "touchback":
        end_at = (to_goal + rng.uniform(3.0, 8.0), y)
        lands = (to_goal + rng.uniform(-3.0, 2.0), y + rng.uniform(-1.5, 1.5))
    else:
        end_at = (x, y)
        lands = (x - rng.uniform(3.0, 8.0), y + rng.uniform(-2.0, 2.0))
    deep = clamp(lands[0] + rng.uniform(1.0, 4.0), 10.0, to_goal + 8.0)
    back = (deep, clamp(lands[1] + rng.uniform(-3.0, 3.0), lo, hi))

    spots_o = punt(hash_, situation.yardline)
    spots_d = punt_return(spots_o, back)
    punter = kicked.who[0] if kicked and kicked.who else None
    caught = fair or fielded
    returner = caught.who[0] if caught and caught.who else None
    # A block: the man who made it comes free off an edge.
    blocked = _beat(p, "blocked")
    hand = blocked.who[0] if blocked and blocked.who else None
    edge = rng.choice(("DL1", "DL6")) if blocked else "DL6"
    named: list[tuple[str, Unit, Callable[[tuple[str, str | None]], bool]]] = [
        ("P", "offense", lambda q: q[0] == punter), ("P", "offense", lambda q: q[1] == "P"),
        ("C", "offense", lambda q: q[1] == "LS"), ("PR", "defense", lambda q: q[0] == returner),
        (edge, "defense", lambda q: q[0] == hand),
    ]  # fmt: skip
    o_align, d_align, people = special_teams(p, seed, spots_o, spots_d, named)
    facts += players_known(p)
    at_of = {a.slot: a.at for a in [*o_align, *d_align]}
    shield = ["LT", "LG", "C", "RG", "RT", "W", "W2"]
    rushers = [f"DL{i}" for i in range(1, 7)]
    pairs = pair_up(shield, [r for r in rushers if not (blocked and r == edge)], at_of)
    jobs: dict[str, Assignment] = {s: Protect(on=pairs.get(s)) for s in shield}
    jobs |= {"PP": Protect(), "G": Cover(), "G2": Cover(), "P": Kick(), "PR": Return()}
    jobs |= {s: Rush() for s in rushers}
    jobs |= {"V1": Man(on="G"), "V2": Man(on="G"), "V3": Man(on="G2"), "V4": Man(on="G2")}

    t = round(rng.uniform(*PUNT_T), 2)
    beats: list[Beat] = []
    if _beat(p, "bobble"):
        # The long snap off his hands as it reaches him, a step away; he bends and has it,
        # then steps up and punts it (choreo.ts planPunt).
        hands = (at_of["P"][0] + 0.5, at_of["P"][1])
        got = flight_ticks(LONG_SNAP_SPEED, (at_of["C"][0] + 0.6, at_of["C"][1]), hands) / HZ
        way, r = rng.uniform(0.3 * math.pi, 1.7 * math.pi), rng.uniform(*BOBBLE_DROP)
        drops = (hands[0] + r * math.cos(way), hands[1] + r * math.sin(way))
        bounce = flight_ticks(LOOSE_SPEED, hands, drops) / HZ
        gathered = got + bounce + rng.uniform(*BOBBLE_GATHER)
        beats.append(Bobble(t=round(got, 2), by="P", at=r2(drops), gathered=round(gathered, 2)))
        facts.append("beats.bobble")
        t = round(max(t, gathered + PUNT_AFTER_BOBBLE), 2)
    beats.append(Punt(t=t, by="P", at=r2(lands)))
    if blocked:
        if hand:
            facts.append("beats.blocked.by")
        free = next(a for a in d_align if a.slot == edge)
        block, loose = _block(rng, PUNT_SPOT, t, free, d_align, hash_, p.length, notes)
        facts = [f for f in facts if f != "beats.punt.at.0"] + ["beats.blocked"]
        after = _after_block(
            p, rng, situation, block, loose, o_align, d_align, people, notes, facts
        )
        beats = [*beats[:-1], Punt(t=t, by="P", at=block.at), *after]
    elif fair:
        beats.append(FairCatch(by="PR"))
        facts.append("beats.fairCatch")
    elif fielded:
        beats.append(Fielded(by="PR"))
        catch_t = (ticks(t) + flight_ticks(PUNT_SPEED, PUNT_SPOT, lands)) / HZ
        # The gunners are away at the snap, the shield once the ball is.
        go = {a.slot: 0.07 if a.slot in ("G", "G2") else t + 0.2 for a in o_align}
        del go["P"]
        beats.append(
            complete_return(
                p,
                rng,
                situation,
                lands,
                catch_t,
                "PR",
                go,
                o_align,
                d_align,
                people,
                notes,
                held=frozenset({"G", "G2"}),
            )
        )
        facts += ["beats.fielded", f"beats.{beats[-1].kind}.at.0"]
        if returner:
            facts.append("beats.fielded.by")
    else:
        down = ticks(t) + flight_ticks(PUNT_SPEED, PUNT_SPOT, lands)
        stop = down + flight_ticks(BOUNCE_SPEED, lands, end_at)
        by = None
        if how == "downed":  # the gunner nearer it gets there
            by = min(("G", "G2"), key=lambda g: abs(at_of[g][1] - end_at[1]))
        beats.append(Dead(t=round(stop / HZ + DEAD_SETTLE, 2), at=r2(end_at), how=how, by=by))
        facts.append("beats.dead.how")
    if punter:
        facts.append("beats.punt.by")
    call = PlayCall(
        id=p.id,
        title=title(p, "punt"),
        situation=situation,
        offense=Offense(personnel="punt", formation="punt", players=o_align),
        defense=Defense(personnel="return", front="punt return", coverage="none", players=d_align),
        concept="punt",
        assignments=jobs,
        beats=beats,
        facts=sorted(set(facts)),
    )
    return Completed(call=call, people=people, notes=notes)


def _dead_how(b: PartialBeat | None) -> DeadHow | None:
    """How a kick nobody returned died, as the record has it."""
    return b.how if b is not None and b.how != "lost" else None


def _at_the_hit(call: PlayCall, slot: str, hit: Tackle | Sack | OutOfBounds | None = None) -> Point:
    """Where a man may be when the ball comes out, timing him to it: on the offense a
    route's end, a pass protector set back (choreo.ts engagement: 1.2 yd, drifting), else a
    step on from his stance; a defender, at his zone, else in his stance
    (choreo.ts has him fall on it once he is there, and run a return back at his own pace).
    On a kick return (`hit` its end) everyone closes on the returner, the coverage down to
    the catch and back after him as far as COVER_PACE takes them from the kick: its tacklers
    to KICK_CLOSE, the rest of either side trailing KICK_TRAIL (choreo.ts pursue, a return
    team's rushers walling late: late is safe, the man early falls on it once it is still)."""
    a = next(a for a in [*call.offense.players, *call.defense.players] if a.slot == slot)
    kick = next((b for b in call.beats if isinstance(b, Punt | Kickoff)), None)
    if hit is not None and kick is not None:
        covers = any(p.slot == slot for p in call.offense.players)
        path = [a.at, kick.at, hit.at] if covers else [a.at, hit.at]
        tackles = isinstance(hit, Tackle) and slot in hit.by
        far = path_length(path) - (KICK_CLOSE if tackles else KICK_TRAIL)
        if covers:
            far = min(far, (a.speed or SPEED.get(a.pos, 7.0)) * COVER_PACE * (hit.t - kick.t))
        return point_along(path, max(0.0, far))
    job = call.assignments.get(slot)
    if isinstance(job, Route) and job.path:
        return (a.at[0] + job.path[-1][0], a.at[1] + job.path[-1][1])
    if isinstance(job, Zone):
        return job.at
    if isinstance(job, Protect):
        return (a.at[0] - 2.0, a.at[1])
    defense = any(p.slot == slot for p in call.defense.players)
    if (
        defense
        and group_of(a.pos) == "DL"
        and not any(isinstance(b, Throw | Sack) for b in call.beats)
    ):
        return (a.at[0] - RUN_DRIVEN, a.at[1])  # on a run, his blocker may drive him back
    return a.at if defense else (a.at[0] + 1.0, a.at[1])


def complete_fumble(p: PartialCall, styles: Styles, seed: str, spot: float | None) -> Completed:
    """A fumble fallen on, or out: the down completed as if the hit had ended it (its tackle
    or sack; out of bounds, he is driven out), FUMBLE_AFTER sooner than the record's
    whistle; then the ball bounces loose from there and is fallen on by the man the record
    names (else the carrier, or lost, the first man on him), or out of bounds just past him.
    The record's length when he can get there in time. Run back (an end after the fumble), he
    scoops it up and returns it as a kick is returned (`complete_return`), the offense the
    coverage; the return, not the hit, takes the record's length."""
    loose = _beat(p, "fumble")
    assert loose is not None
    at_loose = p.beats.index(loose)
    returned = next((b for b in p.beats[at_loose:] if b.kind in ENDS), None)
    # On a kick, the record's time is mostly the scramble for it: the return runs at its own
    # pace, and the ball is fallen on as late as the record has it, up to KICK_SCRAMBLE.
    kick = p.concept in ("punt", "kickoff")
    plain = p.model_copy(
        update={
            "beats": [b for b in p.beats if b is not loose and b is not returned],
            "length": None
            if p.length is None or returned is not None or kick
            else p.length - FUMBLE_AFTER,
        }
    )
    done = complete(plain, styles, seed, spot, hold_up=False)
    call, notes = done.call, done.notes
    hit = next(b for b in call.beats if isinstance(b, Tackle | Sack | OutOfBounds))
    rng = rng_for(f"{seed}:fumble")
    hash_ = call.situation.hash
    lo, hi = -(room(-1, hash_) - 1.0), room(1, hash_) - 1.0
    near, far = FUMBLE_BOUNCE
    x, y = hit.at
    if loose.how == "outOfBounds":  # it squirts out ahead of him, over the sideline
        side = 1 if y > -hash_ else -1
        if isinstance(hit, Sack) and call.qb is not None:
            call, hit = _flushed(call, hit, side, notes)
            x, y = hit.at
        lands = (x + rng.uniform(0.5, far), side * (room(side, hash_) + 1.0))
    else:  # any way, off the pile; back in from a sideline
        way, r = rng.uniform(0, 2 * math.pi), rng.uniform(near, far)
        ly = y + r * math.sin(way)
        lands = (x + r * math.cos(way), ly if lo <= ly <= hi else y - r * math.sin(way))
    goal = loose.at.x if loose.at is not None else None
    if goal is not None and loose.how == "outOfBounds":  # out of the end zone over a sideline
        lands = (goal + rng.uniform(1.0, END_ZONE - 2.0), lands[1])
    elif goal is not None:  # just over the goal line he went down at, for him (or one by him)
        lands = (max(goal, x) + rng.uniform(0.5, 1.0), y + rng.uniform(-0.6, 0.6))
    bounce = flight_ticks(LOOSE_SPEED, hit.at, lands) / HZ
    # The carrier: the sacked passer, the lateral's man, the catch, the handoff, the kick's
    # returner, else the passer running.
    carrier = next(
        (
            b.to if isinstance(b, Handoff | Lateral) else b.by
            for b in reversed(call.beats)
            if isinstance(b, Handoff | Lateral | Catch | Fielded | Interception)
        ),
        "QB",
    )
    carrier = "QB" if isinstance(hit, Sack) else carrier
    slot_of = {who: slot for slot, who in done.people.items()}
    by = None
    facts = list(call.facts)
    lost = loose.how == "lost"
    first = (
        hit.by[0]
        if isinstance(hit, Tackle) and hit.by
        else hit.by
        if isinstance(hit, Sack)
        else None
    )
    if loose.how != "outOfBounds":
        named = slot_of.get(loose.who[0]) if loose.who else None
        fallback = (first or "MLB") if lost else carrier
        by = named or fallback
        if named:
            facts.append("beats.fumble.by")
        else:
            did = "the tackler" if lost else "the carrier"
            notes.append(f"whoever fell on the fumble is not on the field: {did} did")
    takes = FUMBLE_DIVE + (FUMBLE_SCOOP if returned is not None else 0.0)
    wait = bounce + takes
    if by is not None and (by not in (carrier, first) or goal is not None):
        there = _at_the_hit(call, by, hit)
        a = next(a for a in [*call.offense.players, *call.defense.players] if a.slot == by)
        speed = (a.speed or SPEED.get(a.pos, 7.0)) * FUMBLE_PACE
        wait = max(wait, _to_loose(there, lands, hit.at) / speed + takes)
    timed_ = p.length is not None and returned is None
    after = FUMBLE_AFTER
    if kick and p.length is not None:
        after = min(KICK_SCRAMBLE, max(FUMBLE_AFTER, p.length - FUMBLE_WHISTLE - hit.t))
    t = hit.t + max(wait, after if timed_ else wait)
    if timed_ and wait > after + BEND:
        notes.append(
            f"the fumble is fallen on {wait:.1f}s after the hit; the record has {after:.1f}s"
        )
    elif kick and timed_ and t + FUMBLE_WHISTLE < p.length - BEND:
        notes.append(
            f"the fumble is fallen on at {t:.1f}s; the record has {p.length - FUMBLE_WHISTLE:.1f}s"
        )
    fumble = Fumble(t=round(t, 2), lands=r2(lands), by=by)
    facts.append("beats.fumble.how" if by is None else "beats.fumble")
    # In time order: before any beat (a flag after the play) timed later.
    beats = list(call.beats)
    at = next((i for i, b in enumerate(beats) if (timed(b) or 0) > fumble.t), len(beats))
    beats.insert(max(at, beats.index(hit) + 1), fumble)
    if returned is not None and by is not None:
        # The other side chases: the offense a return the defense runs back, the defense a
        # ball the offense's own picked up and ran on with (a punt's, the kicking team's).
        ours = any(a.slot == by for a in call.offense.players)
        them, us = (
            (call.defense.players, call.offense.players) if ours
            else (call.offense.players, call.defense.players)
        )  # fmt: skip
        chasers = {a.slot: hit.t for a in them if a.slot != carrier}
        back = complete_return(
            p.model_copy(update={"beats": [returned]}), rng, call.situation, lands,
            fumble.t, by, chasers, them, us, done.people, notes, RETURN_SLOWEST,
            ahead=1 if ours else -1,
        )  # fmt: skip
        beats.insert(beats.index(fumble) + 1, back)
        facts.append(f"beats.{back.kind}.at.0")
        if returned.who and isinstance(back, Tackle):
            facts.append(f"beats.{back.kind}.by")
    call = call.model_copy(update={"beats": beats, "facts": sorted(set(facts))})
    return Completed(call=call, people=done.people, notes=notes)


def _to_loose(there: Point, lands: Point, hit: Point) -> float:
    """How far a man runs to a loose ball: straight, or round the man going down when he is
    in the way (choreo.ts planFumble: in from a side clear of him by FUMBLE_CLEAR)."""
    far = dist(there, lands)
    return far + FUMBLE_ROUND if nearest_on([there, lands], hit)[2] < FUMBLE_CLEAR else far


def complete_lateral(p: PartialCall, styles: Styles, seed: str, spot: float | None) -> Completed:
    """A lateral: the down completed as if the first man (the catch, the handoff, the
    scrambler) went down where he pitched it (the record's spot), then he pitches it there
    instead, PITCH_BACK behind him and PITCH_ACROSS toward the middle, to the record's lateral
    man (else the nearest teammate), who comes to it from his job (his route, else his spot)
    at LATERAL_PACE: the pitch waits for him. From there he runs it on as a return the other
    way (`complete_return`, `ahead`), the defense chasing from the snap; his run takes the
    record's length. Feats of the first man's run (it was cut short) are dropped: only his
    catch's and the line's stay."""
    pitch = _beat(p, "lateral")
    assert pitch is not None
    end = next(b for b in p.beats[p.beats.index(pitch) :] if b.kind in ENDS)
    lane = end.at.lane if end.at else None
    cut = PartialBeat(kind="tackle", at=call_spot(x=pitch.at.x if pitch.at else None, lane=lane))
    plain = p.model_copy(
        update={
            "beats": [cut if b is pitch else b for b in p.beats if b is not end],
            "length": None,
        }
    )
    done = complete(plain, styles, seed, spot, hold_up=False)
    call, notes = done.call, done.notes
    hit = next(b for b in call.beats if isinstance(b, Tackle))
    first = next(
        (
            b.to if isinstance(b, Handoff) else b.by
            for b in reversed(call.beats)
            if isinstance(b, Handoff | Catch)
        ),
        "QB",
    )
    slot_of = {who: slot for slot, who in done.people.items()}
    facts = [f for f in call.facts if not f.startswith("beats.tackle")]
    mates = [a for a in call.offense.players if a.slot != first]
    named = slot_of.get(pitch.who[0]) if pitch.who else None
    to = named if named and named != first else None
    if to is None:
        to = min(mates, key=lambda a: dist(a.at, hit.at)).slot
        notes.append("the lateral's man is not on the field: the nearest teammate took it")
    else:
        facts.append("beats.lateral.to")
    rng = rng_for(f"{seed}:lateral")
    hash_ = call.situation.hash
    lo, hi = -(room(-1, hash_) - 1.5), room(1, hash_) - 1.5
    x, y = hit.at
    toward = -1.0 if y > -hash_ else 1.0
    lands = (x - rng.uniform(*PITCH_BACK), clamp(y + toward * rng.uniform(*PITCH_ACROSS), lo, hi))
    a = next(a for a in call.offense.players if a.slot == to)
    job = call.assignments.get(to)
    route = [(a.at[0] + px, a.at[1] + py) for px, py in job.path] if isinstance(job, Route) else []
    far = path_length([a.at, *route, lands])
    pace = (a.speed or SPEED.get(a.pos, 7.0)) * LATERAL_PACE
    flight = flight_ticks(PITCH_SPEED, hit.at, lands) / HZ
    t = max(hit.t, 7 / HZ + far / pace - flight)  # choreo.ts: from s + 4, ticks rounded up
    catch_t = t + flight
    jobs = dict(call.assignments)
    if not isinstance(job, Route | Qb):  # off his block (or his spot) for it
        jobs[to] = Stay()
    lateral = Lateral(t=round(t, 2), by=first, to=to, at=r2(hit.at), lands=r2(lands))
    # The defense goes after it from its jobs as the first man has it (choreo.ts react).
    had = next(
        (
            (b.t if isinstance(b, Handoff | Scramble) else arrives(call, b) / HZ)
            for b in call.beats
            if isinstance(b, Handoff | Scramble | Throw)
        ),
        hit.t,
    )
    react = had + (10 if _beat(p, "throw") is None else 6) / HZ
    back = complete_return(
        p.model_copy(update={"beats": [end]}), rng, call.situation, lands, catch_t, to,
        {d.slot: react for d in call.defense.players}, call.defense.players,
        call.offense.players, done.people, notes, None, ahead=1,
        starts={d.slot: _at_the_hit(call, d.slot) for d in call.defense.players},
    )  # fmt: skip
    at = call.beats.index(hit)
    beats = [*call.beats[:at], lateral, back, *call.beats[at + 1 :]]
    facts += ["beats.lateral.at.0", f"beats.{back.kind}.at.0"]
    if end.who and isinstance(back, Tackle):
        facts.append(f"beats.{back.kind}.by")
    feats = [f for f in call.feats or [] if f.kind in KEPT_FEATS]
    call = call.model_copy(
        update={
            "beats": beats,
            "assignments": jobs,
            "feats": feats,
            "facts": sorted(set(facts)),
            "title": title(p, call.concept or "run"),
        }
    )
    return Completed(call=call, people=done.people, notes=notes)


def _flushed(call: PlayCall, sack: Sack, side: int, notes: list[str]) -> tuple[PlayCall, Sack]:
    """A sacked passer whose fumble goes out of bounds was flushed toward that sideline: he
    runs it out from his set (choreo.ts: `Drop.out`, carrying it to the sack) and is sacked
    SQUIRT short of it, so the ball has a short way to go. The sack waits until he and the
    sacker (flat out, or freed of his man and running at TACKLE_PACE) can be there."""
    assert call.qb is not None
    at = (sack.at[0], side * (room(side, call.situation.hash) - SQUIRT))
    men = {a.slot: a for a in [*call.offense.players, *call.defense.players]}
    passer, sacker = men["QB"], men[sack.by]
    pace = (sacker.speed or SPEED.get(sacker.pos, 7.0)) * TACKLE_PACE
    blocked = any(getattr(j, "on", None) == sack.by for j in call.assignments.values())
    ready = max(
        call.qb.t + dist(call.qb.set, at) / min(ROLL_PACE, passer.speed or ROLL_PACE),
        (FREED_AT if blocked else 0.0) + dist(sacker.at, at) / pace + 0.25,
    )
    t = max(sack.t, ready)
    if t > sack.t + BEND:
        notes.append(
            f"flushed to the sideline, the sack needs {t:.1f}s; the record has {sack.t:.1f}s"
        )
    moved = sack.model_copy(update={"t": round(t, 2), "at": r2(at)})
    beats = [moved if b is sack else b for b in call.beats]
    qb = call.qb.model_copy(update={"out": r2(at)})
    facts = [f for f in call.facts if t == sack.t or f != "beats.sack.t"]
    return call.model_copy(update={"beats": beats, "qb": qb, "facts": facts}), moved


def _at_the_muff(call: PlayCall, slot: str, kicked: Punt, catch_t: float) -> Point:
    """Where a man is as a punt comes off the returner's hands at `catch_t` (choreo.ts
    planPunt, for a ball fair caught): a gunner or the returner down under it, as close as a
    tackler; a vise, out wide with his gunner, trailing; the shield away SHIELD_AWAY after
    the punt at SHIELD_PACE (its center slower), short of where it comes down; the rush,
    who went for the punter, jogging back at MUFF_JOG."""
    a = next(a for a in [*call.offense.players, *call.defense.players] if a.slot == slot)
    top = a.speed or SPEED.get(a.pos, 7.0)
    job = call.assignments.get(slot)
    if isinstance(job, Cover | Return):
        return _at_the_hit(call, slot, Tackle(t=catch_t, by=[slot], at=kicked.at))
    if isinstance(job, Man):  # a vise, out wide with his gunner: trailing (late is safe)
        return _at_the_hit(call, slot, Tackle(t=catch_t, by=[], at=kicked.at))
    path = [a.at, kicked.at]
    if any(d.slot == slot for d in call.defense.players):
        back = top * MUFF_JOG * (catch_t - kicked.t)
        return point_along(path, min(back, path_length(path)))
    pace = SHIELD_PACE[1] if a.pos == "C" else SHIELD_PACE[0]
    far = top * pace * max(0.0, catch_t - kicked.t - SHIELD_AWAY)
    return point_along(path, clamp(far, 0.0, path_length(path) - 2.0))


def complete_muff(p: PartialCall, styles: Styles, seed: str, spot: float | None) -> Completed:
    """A punt off the returner's hands: the punt completed as if he fair caught it (under it
    as it comes down), then muffed there instead: it bounces MUFF_BOUNCE off him (out of
    bounds, over the nearer sideline) and is fallen on by the man the record names (else
    the returner, or lost, the nearer gunner), timed from his way to it (`_at_the_hit`, the
    catch for the hit); the record's time after the catch is the scramble, up to
    KICK_SCRAMBLE. One that rolled on into his end zone (the fumble's spot, his goal line) is
    fallen on there. One he picks up himself (an end after the fumble) he scoops up on the
    run, FUMBLE_SCOOP after he gets to it, and runs back to the record's end
    (`complete_return`, from where he picked it up)."""
    muffed, loose = _beat(p, "muff"), _beat(p, "fumble")
    assert muffed is not None and loose is not None
    picked = next((b for b in p.beats[p.beats.index(loose) :] if b.kind in ENDS), None)
    plain = p.model_copy(
        update={
            "beats": [
                PartialBeat(kind="fairCatch", who=muffed.who) if b is muffed else b
                for b in p.beats
                if b is not loose and (b is not picked or b.kind == "outOfBounds")
            ],
            "length": None,
        }
    )
    done = complete(plain, styles, seed, spot, hold_up=False)
    call, notes = done.call, done.notes
    kicked = next(b for b in call.beats if isinstance(b, Punt))
    catch_t = (ticks(kicked.t) + flight_ticks(PUNT_SPEED, PUNT_SPOT, kicked.at)) / HZ
    rng = rng_for(f"{seed}:muff")
    hash_ = call.situation.hash
    lo, hi = -(room(-1, hash_) - 1.0), room(1, hash_) - 1.0
    x, y = kicked.at
    if loose.how == "outOfBounds":
        side = 1 if y > -hash_ else -1
        lands = (x + rng.uniform(-2.0, 4.0), side * (room(side, hash_) + 1.0))
    elif picked is not None:  # off his hands and on, for him to run after
        way, r = rng.uniform(-0.8, 0.8), rng.uniform(*MUFF_BOUNCE)
        lands = (x + r * math.cos(way), clamp(y + r * math.sin(way), lo, hi))
    else:
        way, r = rng.uniform(0, 2 * math.pi), rng.uniform(*MUFF_BOUNCE)
        ly = y + r * math.sin(way)
        lands = (x + r * math.cos(way), ly if lo <= ly <= hi else y - r * math.sin(way))
    if loose.at is not None and loose.at.x is not None:  # on into his end zone, fallen on there
        lands = (loose.at.x + rng.uniform(0.5, 2.0), lands[1])
    bounce = flight_ticks(LOOSE_SPEED, kicked.at, lands) / HZ
    slot_of = {who: slot for slot, who in done.people.items()}
    facts = [f for f in call.facts if not f.startswith("beats.fairCatch")]
    facts.append("beats.muff")
    by = None
    if loose.how != "outOfBounds":
        named = slot_of.get(loose.who[0]) if loose.who else None
        at_of = {a.slot: a.at for a in call.offense.players}
        nearer = min(("G", "G2"), key=lambda g: abs(at_of[g][1] - lands[1]))
        by = named or (nearer if loose.how == "lost" else "PR")
        if named:
            facts.append("beats.fumble.by")
        else:
            did = "a gunner did" if loose.how == "lost" else "the returner did"
            notes.append(f"whoever fell on the muff is not on the field: {did}")
    wait = bounce + FUMBLE_DIVE
    if by is not None and by != "PR":
        a = next(a for a in [*call.offense.players, *call.defense.players] if a.slot == by)
        speed = (a.speed or SPEED.get(a.pos, 7.0)) * FUMBLE_PACE
        there = _at_the_muff(call, by, kicked, catch_t)
        wait = max(wait, dist(there, lands) / speed + FUMBLE_DIVE)
    after_t = wait
    if p.length is not None and picked is None:
        after_t = min(KICK_SCRAMBLE, max(wait, p.length - FUMBLE_WHISTLE - catch_t))
        if wait > after_t + BEND:
            notes.append(
                f"the muff is fallen on {wait:.1f}s after it; the record has {after_t:.1f}s"
            )
        elif catch_t + after_t + FUMBLE_WHISTLE < p.length - BEND:
            notes.append(
                f"the muff is fallen on at {catch_t + after_t:.1f}s; "
                f"the record has {p.length - FUMBLE_WHISTLE:.1f}s"
            )
    if picked is not None:
        # He goes after it as it bounces on, and has it on the run; then the return.
        a = next(a for a in call.defense.players if a.slot == "PR")
        top = a.speed or SPEED.get(a.pos, 7.0)
        wait = max(bounce, dist(kicked.at, lands) / (top * FUMBLE_PACE)) + FUMBLE_SCOOP
        go = {a.slot: 0.07 if a.slot in ("G", "G2") else kicked.t + 0.2
              for a in call.offense.players if a.slot != "P"}  # fmt: skip
        noted = len(notes)
        ret = complete_return(
            p.model_copy(update={"beats": [picked]}), rng, call.situation, lands,
            catch_t + wait, "PR", go, call.offense.players, call.defense.players,
            done.people, notes, held=frozenset({"G", "G2"}),
        )  # fmt: skip
        if isinstance(ret, Tackle) and ret.by:
            # Its tacklers come from where they are at the muff (the shield trailing), not
            # from covering it: the tackle waits for the last of them (choreo.ts chaseBack).
            def reach(s: str) -> float:
                a = next(a for a in [*call.offense.players, *call.defense.players] if a.slot == s)
                there = _at_the_muff(call, s, kicked, catch_t)
                pace = (a.speed or SPEED.get(a.pos, 7.0)) * MUFF_CHASE
                return catch_t + MUFF_REACT + dist(there, ret.at) / pace

            late = max(reach(s) for s in ret.by)
            if late > ret.t:
                del notes[noted:]  # the return's own timing note: this one says it
                want = p.length - whistle_after("tackle") if p.length is not None else late
                if late > want + BEND:
                    notes.append(
                        f"the return's tackler is there at {late:.1f}s; the record has {want:.1f}s"
                    )
                ret = ret.model_copy(update={"t": round(late, 2)})
        after_t = wait
        facts.append(f"beats.{ret.kind}.at.0")
    t = catch_t + max(wait, after_t)
    beats: list[Beat] = [
        Muff(t=round(catch_t, 2), by="PR", at=kicked.at) if isinstance(b, FairCatch) else b
        for b in call.beats
    ]
    at = next((i for i, b in enumerate(beats) if isinstance(b, Muff)), len(beats)) + 1
    beats.insert(at, Fumble(t=round(t, 2), lands=r2(lands), by=by))
    if picked is not None:
        beats.insert(at + 1, ret)
    facts.append("beats.fumble.how" if by is None else "beats.fumble")
    call = call.model_copy(
        update={"beats": beats, "facts": sorted(set(facts)), "title": title(p, "punt")}
    )
    return Completed(call=call, people=done.people, notes=notes)


def complete_direct(p: PartialCall, styles: Styles, seed: str, spot: float | None) -> Completed:
    """A direct snap to a man not the quarterback: the down completed with them traded (he
    stands where the quarterback would, and any quarterback on the field where he would: a
    wildcat), then each given his own position and speed again."""
    snapped = next((x for x in p.players if x.person == p.snapped), None)
    qbs = [x.person for x in p.players if x.unit == "offense" and x.pos == "QB"]
    if snapped is None:  # not on the field: the quarterback took it
        return complete(p.model_copy(update={"snapped": None}), styles, seed, spot)
    own = snapped.pos or "RB"
    swap = {snapped.person: "QB"} | {q: own for q in qbs}
    players = [x.model_copy(update={"pos": swap.get(x.person, x.pos)}) for x in p.players]
    done = complete(p.model_copy(update={"snapped": None, "players": players}), styles, seed, spot)
    call = done.call
    weight = {x.person: x.weight for x in p.players}
    real = {x.person: x.pos for x in p.players}

    def own_pos(a: Alignment) -> Alignment:
        person = done.people.get(a.slot)
        if person not in swap:
            return a
        pos = DRAWN.get(str(real[person]), str(real[person]))
        return a.model_copy(
            update={"pos": pos, "speed": top_speed(pos, weight.get(person), person)}
        )

    offense = call.offense.model_copy(
        update={"players": [own_pos(a) for a in call.offense.players]}
    )
    call = call.model_copy(update={"offense": offense})
    return Completed(call=call, people=done.people, notes=done.notes)


def complete_fumbled_snap(
    p: PartialCall, styles: Styles, seed: str, spot: float | None
) -> Completed:
    """A snap off the quarterback's hands: the down completed as if he kept it and went down
    where he stood (his line and the defense set and away as on any run), then cut at the
    snap reaching him (in the shotgun, its flight; under center, TAKE_SNAP): it rolls
    SNAP_BOUNCE back off him and is fallen on by the man the record names (else the
    quarterback, or lost, the defender nearest it), timed from his spot at the snap; the
    record's time after the snap is the scramble, up to SNAP_SCRAMBLE. Out of bounds, it went
    over his head and out of the back of the end zone (the fumble's spot his own goal line),
    or past him to the nearer sideline, out at the fumble's spot (the next down's). With an
    end after the fumble, the man on it picked it up and ran: on, his own side's
    (the record's spot), or back, the defense's (the record's yards back from where he picked
    it up), as a kick is returned (`complete_return`); the run, not the scramble, takes the
    record's length."""
    muffed, loose = _beat(p, "muff"), _beat(p, "fumble")
    assert muffed is not None and loose is not None
    ran = next((b for b in p.beats[p.beats.index(loose) :] if b.kind in ENDS), None)
    plain = p.model_copy(
        update={
            "beats": [
                PartialBeat(kind="tackle", at=call_spot(x=0.0)) if b is muffed else b
                for b in p.beats
                if b is not loose and b is not ran
            ],
            "concept": None,
            "length": None,
        }
    )
    done = complete(plain, styles, seed, spot, hold_up=False)
    call, notes = done.call, done.notes
    qb = next(a for a in call.offense.players if a.slot == "QB")
    gun = qb.stance == "shotgun"
    got = (flight_ticks(SNAP_SPEED, (0.0, 0.0), qb.at) if gun else TAKE_SNAP) / HZ
    rng = rng_for(f"{seed}:snap")
    hash_ = call.situation.hash
    lo, hi = -(room(-1, hash_) - 1.0), room(1, hash_) - 1.0
    x, y = qb.at
    way, r = rng.uniform(0.6 * math.pi, 1.4 * math.pi), rng.uniform(*SNAP_BOUNCE)
    ly = y + r * math.sin(way)  # back off him, away from the line
    lands = (x + r * math.cos(way), ly if lo <= ly <= hi else y - r * math.sin(way))
    out = loose.how == "outOfBounds"
    own = -float(call.situation.yardline)
    out_at = loose.at.x if loose.at is not None and loose.at.x is not None else None
    if out and (out_at is None or out_at <= own + 0.5):  # over his head, out over the end line
        goal = out_at if out_at is not None else x - 1.0
        lands = (goal - END_ZONE - 1.0, clamp(y + rng.uniform(-3.0, 3.0), lo, hi))
    elif out and out_at is not None:  # past him, skittering away to the nearer sideline
        side = 1 if hash_ < 0 else -1 if hash_ > 0 else rng.choice((-1, 1))
        lands = (out_at, side * (room(side, hash_) + 1.0))
    bounce = flight_ticks(LOOSE_SPEED, qb.at, lands) / HZ
    slot_of = {who: slot for slot, who in done.people.items()}
    facts = [f for f in call.facts if not f.startswith("beats.tackle")]
    facts.append("beats.muff")
    by: str | None = None
    if not out:
        named = slot_of.get(loose.who[0]) if loose.who else None
        nearest = min(call.defense.players, key=lambda d: dist(d.at, lands)).slot
        by = named or (nearest if loose.how == "lost" else "QB")
        if named:
            facts.append("beats.fumble.by")
        else:
            did = "the nearest defender did" if loose.how == "lost" else "the quarterback did"
            notes.append(f"whoever fell on the snap is not on the field: {did}")
    takes = FUMBLE_DIVE + (FUMBLE_SCOOP if ran is not None else 0.0)
    wait = bounce + takes
    if by is not None and by != "QB":
        a = next(a for a in [*call.offense.players, *call.defense.players] if a.slot == by)
        there = _at_the_hit(call, by, Tackle(t=got, by=[], at=qb.at))
        speed = (a.speed or SPEED.get(a.pos, 7.0)) * FUMBLE_PACE
        wait = max(wait, dist(there, lands) / speed + takes)
    after = wait
    if p.length is not None and ran is None:
        after = min(SNAP_SCRAMBLE, max(wait, p.length - FUMBLE_WHISTLE - got))
        if wait > after + BEND:
            notes.append(f"the snap is fallen on {wait:.1f}s after it; the record has {after:.1f}s")
        elif got + after + FUMBLE_WHISTLE < p.length - BEND:
            notes.append(
                f"the snap is fallen on at {got + after:.1f}s; "
                f"the record has {p.length - FUMBLE_WHISTLE:.1f}s"
            )
    t = got + max(wait, after)
    # Nothing of the run he never made: only what came before the snap (a foul) stays.
    beats: list[Beat] = [b for b in call.beats if isinstance(b, Foul)]
    fumble = Fumble(t=round(t, 2), lands=r2(lands), by=by)
    beats += [Muff(t=round(got, 2), by="QB", at=qb.at), fumble]
    facts.append("beats.fumble" if by is not None else "beats.fumble.how")
    if ran is not None and by is not None:
        ours = any(a.slot == by for a in call.offense.players)
        them, us = (
            (call.defense.players, call.offense.players) if ours
            else (call.offense.players, call.defense.players)
        )  # fmt: skip
        if not ours and ran.kind != "touchdown" and ran.at is not None and ran.at.x is not None:
            # Back from where he picked it up (the record's spot for it is the line's).
            ran = ran.model_copy(update={"at": call_spot(x=lands[0] + ran.at.x)})
        back = complete_return(
            p.model_copy(update={"beats": [ran]}), rng, call.situation, lands, fumble.t, by,
            {a.slot: got for a in them}, them, us, done.people, notes, RETURN_SLOWEST,
            ahead=1 if ours else -1,
        )  # fmt: skip
        beats.append(back)
        facts.append(f"beats.{back.kind}.at.0")
        if ran.who and isinstance(back, Tackle):
            facts.append(f"beats.{back.kind}.by")
    call = call.model_copy(
        update={"beats": beats, "facts": sorted(set(facts)), "title": title(p, "run")}
    )
    return Completed(call=call, people=done.people, notes=notes)


def _onside(p: PartialCall) -> bool:
    """A kickoff loose off the tee: a fumble with no end before it."""
    loose = _beat(p, "fumble")
    return loose is not None and not any(b.kind in ENDS for b in p.beats[: p.beats.index(loose)])


def complete_onside(p: PartialCall, seed: str) -> Completed:
    """An onside kick, from the kicking team's side: their kickoff line against the hands
    team (`kickoff_return` all up), the ball off the tee along the ground, a big hop and
    rolling, to the record's distance (toward a sideline, a fill: ONSIDE_ACROSS; a squib
    further on, ONSIDE_SQUIB, comes straight on), and fallen on there by the man the record
    names, else the nearest of his side to it (the kicking team, from his stride level with
    the tee as it goes; the receivers, from where they stand), timed from the kick at
    FUMBLE_PACE; the record's time is the scramble, up to ONSIDE_SCRAMBLE after it is still.
    A foul on it is not drawn."""
    rng = rng_for(seed)
    notes = ["a foul on the kickoff is not drawn"] if _beat(p, "foul") else []
    situation, facts = kick_situation(p, rng, None, True)
    situation = situation.model_copy(update={"yardline": p.yardline or 35})
    hash_ = situation.hash
    kicked, loose = _beat(p, "kickoff"), _beat(p, "fumble")
    assert loose is not None
    known = kicked.at.x if kicked and kicked.at and kicked.at.x is not None else None
    if known is not None:
        facts.append("beats.kickoff.at.0")
    x = known if known is not None else rng.uniform(10.0, 12.0)
    lo, hi = sideline(-1, hash_) + 3, sideline(1, hash_) - 3
    across = (
        rng.choice((-1, 1)) * rng.uniform(*ONSIDE_ACROSS)
        if x < ONSIDE_SQUIB
        else rng.uniform(-8.0, 8.0)
    )
    lands: Point = (x, clamp(-hash_ + across, lo, hi))
    spots_o = kickoff(hash_)
    spots_d = kickoff_return(hash_, (ONSIDE_DEEP, clamp(-hash_, lo, hi)), ONSIDE_MIDDLE)
    kicker = kicked.who[0] if kicked and kicked.who else None
    named: list[tuple[str, Unit, Callable[[tuple[str, str | None]], bool]]] = [
        ("K", "offense", lambda q: q[0] == kicker), ("K", "offense", lambda q: q[1] == "K"),
    ]  # fmt: skip
    o_align, d_align, people = special_teams(p, seed, spots_o, spots_d, named)
    facts += players_known(p)
    cover = [a.slot for a in o_align if a.slot != "K"]
    jobs: dict[str, Assignment] = {"K": Kick(), "KR": Return()} | {s: Cover() for s in cover}
    jobs |= {a.slot: Protect() for a in d_align if a.slot != "KR"}
    t = KICKOFF_T
    still = (ticks(t) + flight_ticks(ONSIDE_SPEED, TEE, lands)) / HZ
    # Where each is as it goes: the kicking team in stride, level with the tee.
    there = {a.slot: (-0.2, a.at[1]) for a in o_align if a.slot != "K"} | {
        a.slot: a.at for a in d_align
    }
    slot_of = {who: slot for slot, who in people.items()}
    named_by = slot_of.get(loose.who[0]) if loose.who else None
    ours = loose.how != "lost"
    side = [s for s in (cover if ours else [a.slot for a in d_align]) if s in there]
    by = named_by or min(side, key=lambda s: dist(there[s], lands))
    if named_by:
        facts.append("beats.fumble.by")
    elif ours:  # the record names the kicking team's man, never a receiver
        notes.append("whoever fell on the onside kick is not on the field: the nearest did")
    a = next(a for a in [*o_align, *d_align] if a.slot == by)
    speed = (a.speed or SPEED.get(a.pos, 7.0)) * FUMBLE_PACE
    wait = max(still, t + dist(there[by], lands) / speed) + FUMBLE_DIVE
    at = wait
    if p.length is not None:
        at = max(wait, min(p.length - FUMBLE_WHISTLE, still + ONSIDE_SCRAMBLE))
        if wait > p.length - FUMBLE_WHISTLE + BEND:
            notes.append(
                f"the onside kick is fallen on at {wait:.1f}s; "
                f"the record has {p.length - FUMBLE_WHISTLE:.1f}s"
            )
    beats: list[Beat] = [
        Kickoff(t=t, by="K", at=r2(lands)),
        Fumble(t=round(at, 2), lands=r2(lands), by=by),
    ]
    facts.append("beats.fumble")
    if kicker:
        facts.append("beats.kickoff.by")
    call = PlayCall(
        id=p.id,
        title=title(p, "kickoff"),
        situation=situation,
        offense=Offense(personnel="kickoff", formation="kickoff", players=o_align),
        defense=Defense(
            personnel="return", front="kickoff return", coverage="none", players=d_align
        ),
        concept="kickoff",
        assignments=jobs,
        beats=beats,
        facts=sorted(set(facts)),
    )
    return Completed(call=call, people=people, notes=notes)


def complete_kickoff(p: PartialCall, seed: str) -> Completed:
    """A kickoff, from the kicking team's side: five a side and the kicker against the
    return (formations.py), the kick off the tee down the field to where the record says it
    came down: fair caught there, a touchback (caught in the end zone and downed by the
    returner, KNEEL_SHARE of them, else through it), out of bounds (where, the record does not
    keep), or caught and run back (`complete_return`). A foul on it is not drawn."""
    rng = rng_for(seed)
    notes = ["a foul on the kickoff is not drawn"] if _beat(p, "foul") else []
    situation, facts = kick_situation(p, rng, None, True)
    situation = situation.model_copy(update={"yardline": p.yardline or 35})
    hash_, to_goal = situation.hash, float(100 - situation.yardline)
    kicked, fair, dead = _beat(p, "kickoff"), _beat(p, "fairCatch"), _beat(p, "dead")
    fielded = _beat(p, "fielded")
    how = _dead_how(dead)
    known = kicked.at.x if kicked and kicked.at and kicked.at.x is not None else None
    if known is not None:
        facts.append("beats.kickoff.at.0")
    lo, hi = sideline(-1, hash_) + 3, sideline(1, hash_) - 3
    y = clamp(-hash_ + rng.uniform(-8.0, 8.0), lo, hi)
    returned = fair or fielded
    caught_by = returned.who if returned else dead.who if dead and how == "touchback" else []
    # Caught in the end zone and downed: the record never names him (a fill).
    downs = how == "touchback" and (bool(caught_by) or rng.random() < KNEEL_SHARE)
    if how == "touchback":
        deep = rng.uniform(1.0, 7.0) if downs else rng.uniform(4.0, 9.0)
        lands: Point = (to_goal + deep, y)
        end_at = lands if downs else (to_goal + 10.0 + rng.uniform(1.0, 3.0), y)
    elif how == "outOfBounds":
        side = 1 if y > -hash_ else -1
        end_at = (to_goal - rng.uniform(8.0, 25.0), side * (room(side, hash_) + 0.5))
        lands = (end_at[0] - rng.uniform(2.0, 5.0), end_at[1] - side * rng.uniform(2.0, 5.0))
    else:
        x = min(to_goal + 8.0, known if known is not None else to_goal - rng.uniform(0.0, 5.0))
        lands = end_at = (x, y)
    # He waits deep, and goes to the ball from there (choreo.ts); for a kick well short (a
    # squib, a pooch) he had come up, KICKOFF_UP behind where it comes down.
    deep = to_goal - KICKOFF_DEEP
    if lands[0] < deep - KICKOFF_SHORT:
        deep = lands[0] + KICKOFF_UP
    deep_at = (deep, clamp(lands[1] * 0.5 + rng.uniform(-2.0, 2.0), lo, hi))

    spots_o = kickoff(hash_)
    spots_d = kickoff_return(hash_, deep_at)
    kicker = kicked.who[0] if kicked and kicked.who else None
    returner = caught_by[0] if caught_by else None
    named: list[tuple[str, Unit, Callable[[tuple[str, str | None]], bool]]] = [
        ("K", "offense", lambda q: q[0] == kicker), ("K", "offense", lambda q: q[1] == "K"),
        ("KR", "defense", lambda q: q[0] == returner),
    ]  # fmt: skip
    o_align, d_align, people = special_teams(p, seed, spots_o, spots_d, named)
    facts += players_known(p)
    cover = [a.slot for a in o_align if a.slot != "K"]
    jobs: dict[str, Assignment] = {"K": Kick(), "KR": Return()} | {s: Cover() for s in cover}
    jobs |= {a.slot: Protect() for a in d_align if a.slot != "KR"}

    t = KICKOFF_T
    beats: list[Beat] = [Kickoff(t=t, by="K", at=r2(lands))]
    # Fair caught, it was a sky kick: high, the coverage near as it comes down (the record's
    # time: 2023's median 4.1 s, 0.5 s past an ordinary kick's).
    down = ticks(t) + flight_ticks(KICKOFF_SKY_SPEED if fair else KICKOFF_SPEED, TEE, lands)
    if fair:
        beats.append(FairCatch(by="KR"))
        facts.append("beats.fairCatch")
    elif fielded:
        beats.append(Fielded(by="KR"))
        go = {s: t - COVER_GO for s in cover}
        beats.append(
            complete_return(
                p, rng, situation, lands, down / HZ, "KR", go, o_align, d_align, people, notes
            )
        )
        facts += ["beats.fielded", f"beats.{beats[-1].kind}.at.0"]
        if returner:
            facts.append("beats.fielded.by")
    else:
        stop = down if downs else down + flight_ticks(BOUNCE_SPEED, lands, end_at)
        settle = KNEEL_SETTLE if downs else DEAD_SETTLE
        beats.append(
            Dead(
                t=round(stop / HZ + settle, 2),
                at=r2(end_at),
                how=how or "touchback",
                by="KR" if downs else None,
            )
        )
        facts.append("beats.dead.how")
    if kicker:
        facts.append("beats.kickoff.by")
    call = PlayCall(
        id=p.id,
        title=title(p, "kickoff"),
        situation=situation,
        offense=Offense(personnel="kickoff", formation="kickoff", players=o_align),
        defense=Defense(
            personnel="return", front="kickoff return", coverage="none", players=d_align
        ),
        concept="kickoff",
        assignments=jobs,
        beats=beats,
        facts=sorted(set(facts)),
    )
    return Completed(call=call, people=people, notes=notes)


def complete_return(
    p: PartialCall, rng: random.Random, situation: Situation, catch: Point, catch_t: float,
    returner: str, go: Mapping[str, float], o_align: list[Alignment],
    d_align: list[Alignment], people: dict[str, str], notes: list[str],
    slowest: float | None = None, held: frozenset[str] = frozenset(), ahead: int = -1,
    starts: Mapping[str, Point] | None = None,
) -> Beat:  # fmt: skip
    """A kick return from the catch at `catch_t`: back toward the kicker the record's yards
    (or, `ahead` 1, on the way the offense goes: a loose ball its own side picked up),
    to its tackle (by the record's tacklers, or the one or two of the coverage there first),
    out of bounds or a touchdown. The coverage, each away at his `go` (the rest never tackle
    unless the record says so), runs down to the catch (COVER_PACE), then closes flat out
    (from his alignment, or where `starts` has him when he goes);
    the run takes its own length, bent to within BEND of the record's when they can make it,
    and with `slowest` no longer
    than a run at that share of his pace (the rest is dead time) unless a tackler needs it."""
    hash_ = situation.hash
    end = next((b for b in p.beats if b.kind in ENDS), None)
    kind = end.kind if end else "tackle"
    known = end.at.x if end and end.at and end.at.x is not None else None
    goal = -float(situation.yardline) if ahead < 0 else 100.0 - situation.yardline
    x = goal + ahead * 1.0 if kind == "touchdown" else known if known is not None else catch[0]
    x = x if kind == "touchdown" else (max if ahead < 0 else min)(goal - ahead * 0.5, x)
    lo, hi = -(room(-1, hash_) - 1.5), room(1, hash_) - 1.5
    if kind == "outOfBounds":
        y = sideline(1 if catch[1] > -hash_ else -1, hash_)
    else:
        y = clamp(catch[1] + rng.gauss(0, 0.25 * abs(catch[0] - x)), lo, hi)
    at: Point = (x, y)
    via: list[Point] = []
    if ahead * (x - catch[0]) >= RETURN_CUT:  # one cut on the way, away from the side he ends on
        along = rng.uniform(0.3, 0.6)
        cut_y = clamp(catch[1] + (catch[1] - y) * 0.5 + rng.uniform(-4.0, 4.0), lo, hi)
        via = [(catch[0] + (x - catch[0]) * along, cut_y)]
    speed = {a.slot: a.speed or SPEED.get(a.pos, 7.0) for a in [*o_align, *d_align]}
    start = {a.slot: (starts or {}).get(a.slot, a.at) for a in o_align}
    run = path_length([catch, *via, at])
    t = catch_t + run / (speed[returner] * CARRY)

    def ready(s: str) -> float:
        """When a coverage man can be at the end: down to the catch, then flat out, or on
        an angle straight there; one `held` (a vised gunner) only from out on his lane, level
        with the catch, once it is caught."""
        if s in held:
            lane = (catch[0], start[s][1])
            return catch_t + dist(lane, at) / (speed[s] * CLOSE) + 0.25
        away = go.get(s, catch_t)
        down = max(catch_t, away + dist(start[s], catch) / (speed[s] * COVER_PACE))
        straight = away + dist(start[s], at) / (speed[s] * COVER_PACE)  # an angle on it
        return min(down + dist(catch, at) / (speed[s] * CLOSE), max(catch_t, straight)) + 0.25

    slot_of = {who: slot for slot, who in people.items()}
    named = [slot_of[w] for w in (end.who if end else []) if slot_of.get(w) in start]
    by = named or (
        sorted(go, key=ready)[: 1 if run < 8 else 2]
        if kind == "tackle" else []
    )  # fmt: skip
    want = (p.length or 0.0) - whistle_after(kind)
    # A short return with time to spare before he is hit runs it across the field, looking
    # for room, not standing: toward the side his tackler comes from (met, not run down),
    # else toward the middle.
    spare = max([want - BEND if p.length is not None else t, *(ready(s) for s in by)]) - t
    if kind == "tackle" and not via and spare > RETURN_SPARE:
        side = start[by[0]][1] - y if by else 0.0
        toward = side if abs(side) > RETURN_SIDE else -hash_ - y
        across = min(spare * speed[returner] * CARRY * 0.5, RETURN_ACROSS)
        y = clamp(y + math.copysign(across, toward), lo, hi)
        at = (x, y)
        run = path_length([catch, at])
        t = catch_t + run / (speed[returner] * CARRY)
    if p.length is not None and t > want + BEND:
        t = max(want + BEND, catch_t + run / (speed[returner] * CLOSE))
    t = max([t, *(ready(s) for s in by)])
    latest = catch_t + run / (speed[returner] * CARRY * slowest) if slowest else math.inf
    if p.length is not None:
        t = max(t, min(bent(want, t), latest))
        if abs(t - want) > BEND + 1 / HZ:
            notes.append(f"the return runs {t:.1f}s to the {kind}; the record has {want:.1f}s")
    else:
        t *= rng.uniform(1.0, 1.12)
    via_ = [r2(v) for v in via] or None
    if kind == "touchdown":
        return Touchdown(t=round(t, 2), at=r2(at), via=via_)
    if kind == "outOfBounds":
        return OutOfBounds(t=round(t, 2), at=r2(at), via=via_)
    return Tackle(t=round(t, 2), by=by, at=r2(at), via=via_)


CHAIN_RING = 5.0  # yards off the ball the rest keep in a chain (chain.ts: 3.4 to 8.5)
CHAIN_APPROACH = 0.65  # the share of top speed a man is timed to his next spot at (chain.ts 0.7)
CHAIN_DOWN = 2.2  # seconds a man in a hit is down before he can go again (chain.ts LIE, getUp)
CHAIN_PACE = 0.8  # the share of his top speed a man with it in a chain runs at
CHAIN_SPARE = 0.25  # seconds to spare on every meeting


def complete_chain(p: PartialCall, styles: Styles, seed: str, spot: float | None) -> Completed:
    """A down that goes on after its end (PlayCall.chain): the down completed to its hit (a
    tackle or a sack: by nobody when the record has none, a stumble, or where a lateral is
    pitched from), then each beat of the chain timed from where its men may be: the rest
    keep round the ball (chain.ts), so a man goes from the ring (CHAIN_RING off it, or nearer
    from his own spot) at CHAIN_APPROACH, and one down in a hit gets up first (CHAIN_DOWN).
    The man with it runs at CHAIN_PACE. A loose ball bounces off the hit as any fumble; a
    pitch goes back and toward the middle as a lateral does, waiting for its man; an end
    has the record's spot, the last the next down's (outcome first). The man with it never
    runs back toward his own goal: a middle hit the record has behind him is told as far
    ahead, and a last spot behind a lateral is reached by a throwback past it. Story over
    clock: a chain longer than the record's live time is noted."""
    plain = p.model_copy(update={"chain": [], "length": None})
    done = complete(plain, styles, seed, spot, hold_up=False)
    call, notes = done.call, done.notes
    rng = rng_for(f"{seed}:chain")
    hit = next(b for b in reversed(call.beats) if isinstance(b, Tackle | Sack))
    cut = p.chain[0].kind == "lateral" or (
        isinstance(hit, Tackle) and not next(
            (b.who for b in reversed(p.beats) if b.kind == "tackle"), []
        )
    )  # fmt: skip
    facts = list(call.facts)
    feats = list(call.feats or [])
    failures = list(call.failures or [])
    if cut and isinstance(hit, Tackle):  # nobody made it: a stumble, or the pitch's spot
        gone = set(hit.by)
        hit2 = hit.model_copy(update={"by": []})
        call = call.model_copy(update={"beats": [hit2 if b is hit else b for b in call.beats]})
        facts = [f for f in facts if not f.startswith("beats.tackle.by")]
        feats = [f for f in feats if f.by not in gone]
        failures = [f for f in failures if f.by not in gone]
        hit = hit2
    players = [*call.offense.players, *call.defense.players]
    speed = {a.slot: min(9.5, a.speed or SPEED.get(a.pos, 7.0)) for a in players}
    side = {a.slot: "o" for a in call.offense.players} | {a.slot: "d" for a in call.defense.players}
    slot_of = {who: slot for slot, who in done.people.items()}
    hash_ = call.situation.hash
    lo, hi = -(room(-1, hash_) - 1.5), room(1, hash_) - 1.5
    # Where each man may be, and from when: his spot at the hit, then round the ball.
    known: dict[str, tuple[Point, float]] = {
        a.slot: (_at_the_hit(call, a.slot, hit if isinstance(hit, Tackle) else None), hit.t)
        for a in players
    }
    carrier = next(
        (
            b.to if isinstance(b, Handoff | Lateral) else b.by
            for b in reversed(call.beats)
            if isinstance(b, Handoff | Lateral | Catch | Fielded | Interception)
        ),
        "QB",
    )
    holder = "QB" if isinstance(hit, Sack) else carrier
    at: Point = hit.at
    t = hit.t
    downed: dict[str, float] = {}  # who went down in a hit, and when he can go again
    if not cut or p.chain[0].kind != "lateral":
        for s_ in [holder, *(hit.by if isinstance(hit, Tackle) else [hit.by])]:
            downed[s_] = hit.t + CHAIN_DOWN
            known[s_] = (hit.at, hit.t)

    def when(slot: str, to: Point, t_from: float) -> float:
        """When he can be at `to`: from where he was, or round the ball since, or up."""
        there, since = known[slot]
        ready = max(t_from, downed.get(slot, 0.0))
        d = dist(there, to)
        if slot not in downed or downed[slot] <= since:
            d = min(d, max(CHAIN_RING, d - speed[slot] * CHAIN_PACE * max(0.0, ready - since)))
        return ready + d / (speed[slot] * CHAIN_APPROACH) + CHAIN_SPARE

    def slot(who: list[str]) -> str | None:
        return next((slot_of[w] for w in who if w in slot_of), None)

    beats: list[Beat] = []
    goal_o, goal_d = 100.0 - call.situation.yardline, -float(call.situation.yardline)
    for i, b in enumerate(p.chain):
        last = i == len(p.chain) - 1
        if b.kind == "fumble":
            near, far = FUMBLE_BOUNCE
            way, r = rng.uniform(0, 2 * math.pi), rng.uniform(near, far)
            ly = at[1] + r * math.sin(way)
            lands = (at[0] + r * math.cos(way), ly if lo <= ly <= hi else at[1] - r * math.sin(way))
            by = slot(b.who)
            bounce = flight_ticks(LOOSE_SPEED, at, lands) / HZ
            if b.how == "outOfBounds" or not b.who:
                sl = 1 if at[1] > -hash_ else -1
                lands = (at[0] + rng.uniform(0.5, 2.0), sl * (room(sl, hash_) + 1.0))
                bounce = flight_ticks(LOOSE_SPEED, at, lands) / HZ
                beats.append(Fumble(t=round(t + bounce + 0.1, 2), lands=r2(lands), by=None))
                facts.append(f"chain.{i}.how")
                break
            if by is None:  # not on the field: the nearest of the side the record has
                lost = b.how == "lost"
                mine = side[holder]
                pool = [a.slot for a in players if (side[a.slot] != mine) == lost]
                by = min(pool, key=lambda s_: when(s_, lands, t))
                notes.append("a chain's fumble fell to a man not on the field: the nearest had it")
            else:
                facts.append(f"chain.{i}.by")
            takes = (16 / HZ) if last else 0.0
            r_t = max(t + bounce + takes, when(by, lands, t))
            beats.append(Fumble(t=round(r_t, 2), lands=r2(lands), by=by))
            known[by] = (lands, r_t)
            downed.pop(by, None)
            holder, at, t = by, lands, round(r_t, 2)
            continue
        if b.kind == "lateral":
            to = slot(b.who)
            mates = [a.slot for a in players if side[a.slot] == side[holder] and a.slot != holder]
            if to is None or to == holder:
                to = min(mates, key=lambda s_: when(s_, at, t))
                notes.append("a chain's lateral man is not on the field: the nearest took it")
            else:
                facts.append(f"chain.{i}.to")
            ahead = 1 if side[holder] == "o" else -1
            goal = goal_o if ahead > 0 else goal_d
            # The down's end, if it is the next beat and the record has it behind: the pitch
            # goes back past it (a throwback), so his man runs on to it, never back.
            nxt = p.chain[i + 1] if i + 2 == len(p.chain) else None
            end_x = (
                nxt.at.x
                if nxt and nxt.kind in ("tackle", "outOfBounds") and nxt.at and nxt.at.x is not None
                else None
            )
            back = end_x is not None and (end_x - at[0]) * ahead < -PITCH_BACK[1]
            # He runs on with it till his man can be there: never standing with it.
            wait = max(0.0, when(to, at, t) - t)
            far = clamp(wait * speed[holder] * CHAIN_PACE * 0.6, 1.0, 15.0)
            x = b.at.x if b.at and b.at.x is not None else at[0] + ahead * (1.0 if back else far)
            x = clamp(x, min(goal - ahead * 2.0, at[0]), max(goal - ahead * 2.0, at[0]))
            across = rng.uniform(-2.0, 2.0)
            if back:  # across the field while his man drops (a throwback), toward more room
                across = (1.0 if at[1] < (lo + hi) / 2 else -1.0) * far
            pitch_at = (x, clamp(at[1] + across, lo, hi))
            run = dist(at, pitch_at)
            l_t = t + max(0.35, run / (speed[holder] * CHAIN_PACE))
            toward = -1.0 if pitch_at[1] > -hash_ else 1.0
            lands = (
                pitch_at[0] - ahead * rng.uniform(*PITCH_BACK),
                clamp(pitch_at[1] + toward * rng.uniform(*PITCH_ACROSS), lo, hi),
            )
            if back and end_x is not None:
                lands = (end_x - ahead * rng.uniform(*PITCH_BACK), lands[1])
                notes.append(
                    f"a chain's lateral man ends {abs(end_x - at[0]):.0f} yd back: "
                    "told as a throwback he runs on from"
                )
            flight = flight_ticks(PITCH_SPEED, pitch_at, lands) / HZ
            ready = when(to, lands, t)
            l_t = max(l_t, ready - flight)
            l_t = round(l_t, 2)
            beats.append(Lateral(t=l_t, by=holder, to=to, at=r2(pitch_at), lands=r2(lands)))
            catch_t = (ticks(l_t) + flight_ticks(PITCH_SPEED, r2(pitch_at), r2(lands))) / HZ
            known[holder] = (pitch_at, l_t)
            known[to] = (lands, catch_t)
            holder, at, t = to, lands, catch_t
            continue
        # An end: a tackle (a hit, if a fumble follows), out of bounds or a touchdown.
        ahead = 1 if side[holder] == "o" else -1
        goal = goal_o if ahead > 0 else goal_d
        x = b.at.x if b.at and b.at.x is not None else at[0] + ahead * rng.uniform(1.0, 6.0)
        # A hit the record has behind him (a middle spot, soft): told as a run on, never back.
        told = not (b.kind == "tackle" and not last and (x - at[0]) * ahead < -1.0)
        if not told:
            notes.append(
                f"a chain's man ran it back {abs(x - at[0]):.0f} yd in the record: told running on"
            )
            x = at[0] + ahead * abs(x - at[0])
        if b.kind == "touchdown":
            x = goal + ahead * 1.0
        else:
            x = clamp(x, min(goal_d + 0.5, goal_o - 0.5), max(goal_d + 0.5, goal_o - 0.5))
        if b.kind == "outOfBounds":
            sl = 1 if at[1] > -hash_ else -1
            y = sideline(sl, hash_)
        else:
            y = clamp(at[1] + rng.gauss(0, 0.25 * abs(x - at[0]) + 0.5), lo, hi)
        end: Point = (x, y)
        run = dist(at, end)
        k = t + max(0.4, run / (speed[holder] * CHAIN_PACE))
        if b.at and b.at.x is not None and told:
            facts.append(f"chain.{i}.at.0")
        if b.kind == "tackle":
            by_ = [s_ for w in b.who if (s_ := slot_of.get(w)) and side[s_] != side[holder]]
            stumble = not by_ and not last
            if not by_ and last:  # unnamed: the nearest of the other side
                pool = [a.slot for a in players if side[a.slot] != side[holder]]
                by_ = [min(pool, key=lambda s_: when(s_, end, t))]
            elif by_:
                facts.append(f"chain.{i}.by")
            k = max([k, *(when(s_, end, t) for s_ in by_)])
            k = round(k, 2)
            beats.append(Tackle(t=k, by=by_, at=r2(end)))
            if stumble:
                failures.append(Stumble(by=holder, t=k))
            for s_ in [holder, *by_]:
                downed[s_] = k + CHAIN_DOWN
                known[s_] = (end, k)
            at, t = end, k
            continue
        k = round(k, 2)
        kind = OutOfBounds if b.kind == "outOfBounds" else Touchdown
        beats.append(kind(t=k, at=r2(end)))
        known[holder] = (end, k)
        at, t = end, k
    call = call.model_copy(
        update={
            "chain": beats,
            "facts": sorted(set(facts)),
            "feats": feats,
            "failures": failures,
        }
    )
    total = length(call)
    if p.length is not None and total > p.length + BEND:
        notes.append(f"the chain runs {total:.1f}s; the record has {p.length:.1f}s")
    return Completed(call=call, people=done.people, notes=notes)


def title(p: PartialCall, concept: str) -> str:
    """A short line for the lab: what happened, in plain words."""
    end = next(
        (
            b
            for b in p.beats
            if b.kind
            in ("tackle", "outOfBounds", "touchdown", "sack", "incomplete", "kneel", "spike")
        ),
        None,
    )
    foul = _beat(p, "foul")
    attempt = _beat(p, "attempt")
    kickoff_ = _beat(p, "kickoff")
    loose = _beat(p, "fumble")
    loose_how = "out of bounds" if loose and loose.how == "outOfBounds" else (
        "lost" if loose and loose.how == "lost" else "kept"
    )  # fmt: skip
    if kickoff_ is not None:
        dead = _beat(p, "dead")
        if loose and not _beat(p, "fielded"):
            whose = "the receivers" if loose.how == "lost" else "the kicking team"
            x0 = f", {kickoff_.at.x:.0f} yd" if kickoff_.at and kickoff_.at.x is not None else ""
            return f"onside kick: recovered by {whose}{x0}"
        if _beat(p, "fielded"):
            ends = {"tackle": "tackled", "outOfBounds": "out of bounds"}
            how = ends.get(end.kind if end else "tackle", "touchdown")
            x0 = kickoff_.at.x if kickoff_.at else None
            x1 = end.at.x if end and end.at else None
            back = f", {x0 - x1:.0f} yd" if x0 is not None and x1 is not None else ""
            return f"kickoff return: {how}{back}"
        how = "fair catch" if _beat(p, "fairCatch") else {
            "touchback": "touchback", "outOfBounds": "out of bounds",
        }.get(dead.how if dead and dead.how else "touchback", "touchback")  # fmt: skip
        return f"kickoff: {how}"
    kicked = _beat(p, "punt")
    if kicked is not None and _beat(p, "blocked"):
        return "punt: blocked"
    if kicked is not None:
        dead = _beat(p, "dead")
        if _beat(p, "fielded"):
            how = {"tackle": "tackled", "outOfBounds": "out of bounds"}.get(
                end.kind if end else "tackle", "touchdown"
            )
            back = (
                f", {kicked.at.x - end.at.x:.0f} yd"
                if kicked.at and kicked.at.x is not None and end and end.at and end.at.x is not None
                else ""
            )
            return f"punt return: {how}{back}"
        if _beat(p, "muff") and end is not None:  # picked up and run back
            how = {"tackle": "tackled", "outOfBounds": "out of bounds"}.get(end.kind, "touchdown")
            back = (
                f", {kicked.at.x - end.at.x:.0f} yd"
                if kicked.at and kicked.at.x is not None and end.at and end.at.x is not None
                else ""
            )
            return f"punt: muffed, picked up and {how}{back}"
        if _beat(p, "muff"):
            return f"punt: muffed, {loose_how}"
        how = "fair catch" if _beat(p, "fairCatch") else {
            "downed": "downed", "outOfBounds": "out of bounds", "touchback": "touchback",
        }[dead.how if dead and dead.how else "downed"]  # fmt: skip
        x = kicked.at.x if kicked.at and kicked.at.x is not None else None
        return f"punt: {how}" + (f", {x:.0f} yd" if x is not None else "")
    if _beat(p, "blocked"):
        return f"{concept}: blocked"
    if _beat(p, "muff"):
        if end is not None:  # picked up and run, on or back
            how = {"tackle": "tackled", "outOfBounds": "out of bounds"}.get(end.kind, "touchdown")
            way = "run back" if loose and loose.how == "lost" else "run on"
            return f"fumbled snap: picked up and {way}, {how}"
        if loose and loose.how == "outOfBounds" and loose.at and loose.at.x is not None:
            return "fumbled snap: out of the end zone, a safety"
        return f"fumbled snap: {loose_how}"
    if attempt is not None:
        how = {
            "good": "good", "wide": "no good, wide", "upright": "no good, off the upright",
            "crossbar": "no good, off the crossbar", "short": "no good, short",
        }[attempt.result or "good"]  # fmt: skip
        if attempt.at and attempt.at.lane and attempt.result == "wide":
            how += f" {attempt.at.lane}"
        yards = f", {100 - p.yardline + 17} yd" if p.yardline and concept == "field goal" else ""
        return f"{concept}: {how}{yards}"
    if foul and foul.dead:
        return f"{foul.foul}, before the snap"
    if p.wiped and foul:
        return f"{foul.foul}: the play doesn't count"
    if end is None:
        return concept or "a down"
    if p.two_point:
        return f"two-point try: {'good' if end.kind == 'touchdown' else 'no good'}"
    x = end.at.x if end.at and end.at.x is not None else None
    gained = (
        "" if x is None else f", thrown {x:.0f} yd" if end.kind == "incomplete" else f", {x:+.0f}"
    )
    words = {
        "tackle": "tackled", "outOfBounds": "out of bounds", "touchdown": "touchdown",
        "sack": "sacked", "incomplete": "incomplete", "kneel": "kneel", "spike": "spike",
    }  # fmt: skip
    bobbled = "the snap bobbled, then " if _beat(p, "bobble") else ""
    bobbled += "a lateral, then " if _beat(p, "lateral") else ""
    return f"{concept or ('pass' if p.dropback else 'run')}: {bobbled}{words[end.kind]}{gained}"
