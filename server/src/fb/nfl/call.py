"""The play call: one down, decided before it is drawn. Data, and `problems`, as call.ts
has it.

`PlayCall` mirrors `web/src/plays/call.ts` field for field: it is what the
server sends and the client's choreographer draws. Read that file for what
each field means; this one only adds the Python types. Coordinates are
yards in the play's frame: x downfield from the line of scrimmage, y across
from the ball, + to the offense's right. Times are seconds after the snap.

`PartialCall` is what the record says about a down (evidence.py), in the same
vocabulary, before completion fills it: every field may be missing, people
are person ids (gsis), not slots (choosing slots is completion's job), and a
spot may be known only downfield (`x`), with the side of the field as a
`lane`. Whatever a PartialCall holds is a fact; completion must keep it, and
lists it in the PlayCall's `facts`.

Names match call.ts wherever a shape exists on both sides, so either can be
traced to the other, and none takes the name of a TypeScript built-in
(hence `PartialCall`, not `Partial`) or of a different shape elsewhere
here (hence `Unit` for offense or defense: `wire.Side` is home or away).
"""

import itertools
from typing import Annotated, Literal

from pydantic import BaseModel, Field

Point = tuple[float, float]
Stance = Literal["stance3", "stance2", "underCenter", "shotgun", "idle", "holdReady"]
BuildName = Literal["light", "normal", "heavy"]
FlightKind = Literal["bullet", "touch", "lob"]
Lane = Literal["left", "middle", "right"]  # from the offense's side, as nflverse charts it
# How a kick at the posts ends: good, wide of an upright, off an upright or the crossbar, or
# short. Which side is in where it goes (`Attempt.at`; a partial's `lane`).
KickResult = Literal["good", "wide", "upright", "crossbar", "short"]
# How a punt nobody returns dies: downed by the kicking team, out of bounds, or in the end zone.
DeadHow = Literal["downed", "outOfBounds", "touchback"]
QbLocation = Literal["under center", "shotgun", "pistol"]


# ---- the complete call (mirrors call.ts) ---------------------------------------------


class Alignment(BaseModel):
    slot: str
    pos: str
    build: BuildName
    skin: int
    at: Point
    stance: Stance
    player: str | None = None  # who: the game's PlayerOut.ref, when the record names him
    speed: float | None = None  # his top speed, yd/s (choreo.ts: by position when absent)


class Block(BaseModel):
    kind: Literal["block"] = "block"
    on: str | None = None
    drive: Point | None = None
    finish: Literal["pancake"] | None = None
    pull: Point | None = None  # he pulls: behind the line through here, then to his man


class Protect(BaseModel):
    """Pass protection on `on`; on a screen he lets him by at `release` (seconds) and leads
    the catch from `lead`."""

    kind: Literal["protect"] = "protect"
    on: str | None = None
    release: float | None = None
    lead: Point | None = None


class Route(BaseModel):
    kind: Literal["route"] = "route"
    path: list[Point]


class Qb(BaseModel):
    kind: Literal["qb"] = "qb"


class Mesh(BaseModel):
    kind: Literal["mesh"] = "mesh"
    jab: Point | None = None  # a counter: he steps here first, then to the mesh


class Rush(BaseModel):
    kind: Literal["rush"] = "rush"


class Man(BaseModel):
    kind: Literal["man"] = "man"
    on: str


class Zone(BaseModel):
    kind: Literal["zone"] = "zone"
    at: Point


class Read(BaseModel):
    kind: Literal["read"] = "read"


class Stay(BaseModel):
    kind: Literal["stay"] = "stay"


class Hold(BaseModel):
    """The holder: takes the long snap kneeling and puts the ball down for the kick."""

    kind: Literal["hold"] = "hold"


class Kick(BaseModel):
    """The kicker: a place kick off the hold, or the punter (the beats say which)."""

    kind: Literal["kick"] = "kick"


class Cover(BaseModel):
    """Down the field after a punt: a gunner from the snap, the shield once it is away."""

    kind: Literal["cover"] = "cover"


class Return(BaseModel):
    """The punt returner, deep."""

    kind: Literal["return"] = "return"


Assignment = Annotated[
    Block
    | Protect
    | Route
    | Qb
    | Mesh
    | Rush
    | Man
    | Zone
    | Read
    | Stay
    | Hold
    | Kick
    | Cover
    | Return,
    Field(discriminator="kind"),
]


class Fake(BaseModel):
    """A fake handoff: the passer holds the ball out to `to` at `at`, at `t`, and has it back
    and moves on at `kept`."""

    t: float
    to: str
    at: Point
    kept: float


class Drop(BaseModel):
    """The passer sets at `set` by `t`; with `out` he then leaves the pocket, rolling out to
    it by the throw, and throws from there (the record's out-of-pocket throw). With `fake`
    he first fakes a handoff (play action, an RPO thrown)."""

    set: Point
    t: float
    out: Point | None = None
    fake: Fake | None = None


class Handoff(BaseModel):
    """The ball handed to `to` at `at` at `t`. With `out`, he first fakes going out there,
    then comes back to take it; with `wait`, he waits that long behind the line (at the
    run's first via point) for his hole."""

    kind: Literal["handoff"] = "handoff"
    t: float
    to: str
    at: Point
    out: Point | None = None
    wait: float | None = None


class Throw(BaseModel):
    kind: Literal["throw"] = "throw"
    t: float
    to: str
    flight: FlightKind
    at: Point
    pace: float | None = None  # the ball's speed, yd/s (ball.ts FLIGHTS: the kind's when absent)


class Catch(BaseModel):
    kind: Literal["catch"] = "catch"
    by: str


class Incomplete(BaseModel):
    kind: Literal["incomplete"] = "incomplete"
    defended: str | None = None
    lands: Point


class Interception(BaseModel):
    kind: Literal["interception"] = "interception"
    by: str


class Scramble(BaseModel):
    kind: Literal["scramble"] = "scramble"
    t: float


class Sack(BaseModel):
    kind: Literal["sack"] = "sack"
    t: float
    by: str
    at: Point


class Pressure(BaseModel):
    """`by` beats his man and reaches the passer at `t`, as the ball goes; with `hit` he
    knocks him down once it has gone."""

    kind: Literal["pressure"] = "pressure"
    t: float
    by: str
    hit: bool


class Kneel(BaseModel):
    kind: Literal["kneel"] = "kneel"
    t: float


class Spike(BaseModel):
    kind: Literal["spike"] = "spike"
    t: float


class Tackle(BaseModel):
    """The carrier is brought down at `t`, the ball spotted at `at`, having run through
    `via`. With `contact`, the first of `by` takes hold of him at `at` (his furthest point),
    or `after` yards short of it along his way (yards after contact: he drives him on to
    `at`), and he is held up and driven until `t`, to `down` if he is driven back (forward
    progress keeps the ball at `at`); the pile then lies until `whistle`, when it is set."""

    kind: Literal["tackle"] = "tackle"
    t: float
    by: list[str]
    at: Point
    via: list[Point] | None = None
    contact: float | None = None
    after: float | None = None
    down: Point | None = None
    whistle: float | None = None


class OutOfBounds(BaseModel):
    kind: Literal["outOfBounds"] = "outOfBounds"
    t: float
    at: Point
    via: list[Point] | None = None


class Touchdown(BaseModel):
    kind: Literal["touchdown"] = "touchdown"
    t: float
    at: Point
    via: list[Point] | None = None


class Attempt(BaseModel):
    """A kick at the posts (a field goal or an extra point): `by` kicks it off the hold at
    `t`, and it ends as `result` says, reaching `at` (where it passes the end line, meets
    the post, or comes down short)."""

    kind: Literal["attempt"] = "attempt"
    t: float
    by: str
    result: KickResult
    at: Point


class Punt(BaseModel):
    """`by` punts at `t`; the ball comes down at `at` (caught there, or where it lands)."""

    kind: Literal["punt"] = "punt"
    t: float
    by: str
    at: Point


class Kickoff(BaseModel):
    """`by` kicks off the tee at `t`; the ball comes down at `at` (caught there, or where it
    lands). With a `fumble` straight after it it is an onside kick: along the ground, a big
    hop and rolling, to `at`, where it is fallen on."""

    kind: Literal["kickoff"] = "kickoff"
    t: float
    by: str
    at: Point


class Fielded(BaseModel):
    """The returner `by` catches the kick where it comes down and runs it back."""

    kind: Literal["fielded"] = "fielded"
    by: str


class FairCatch(BaseModel):
    """The returner `by` waves for a fair catch and catches the kick where it comes down."""

    kind: Literal["fairCatch"] = "fairCatch"
    by: str


class Muff(BaseModel):
    """The kick comes down at `at` at `t` onto the returner `by`, and off his hands: a
    `fumble` follows (where it bounces, who falls on it)."""

    kind: Literal["muff"] = "muff"
    t: float
    by: str
    at: Point


class Bobble(BaseModel):
    """The snap comes off the quarterback `by`'s hands as it reaches him at `t` and drops at
    `at`, a step from him; he bends and has it again at `gathered`, then drops back as on
    any pass. Not a fumble: nobody else plays it, and the down goes on."""

    kind: Literal["bobble"] = "bobble"
    t: float
    by: str
    at: Point
    gathered: float


class Lateral(BaseModel):
    """The carrier `by` pitches it back at `t` from `at` (his run with it ends there, not
    downed) to `to`, who has it at `lands`, behind him: `to` carries on to the play's end."""

    kind: Literal["lateral"] = "lateral"
    t: float
    by: str
    to: str
    at: Point
    lands: Point


class Blocked(BaseModel):
    """The kick (at the posts, or a punt) meets the hands of `by`, a rusher come free, at `at`
    at `t`, just off the foot: a `fumble` follows (where it bounces, who falls on it). It
    stands in for a kick at the posts' `attempt`; a punt's `at` is where it is blocked."""

    kind: Literal["blocked"] = "blocked"
    t: float
    by: str
    at: Point


class Dead(BaseModel):
    """A kick nobody runs back dies at `at` at `t`: a punt bounces on from where it lands,
    downed by `by`, out of bounds, or in the end zone; a kickoff goes out of bounds, or is
    a touchback, through the end zone or caught in it by `by`, who takes a knee."""

    kind: Literal["dead"] = "dead"
    t: float
    at: Point
    how: DeadHow
    by: str | None = None


class Fumble(BaseModel):
    """The ball comes out as the carrier goes down (the play's tackle, sack or push out of
    bounds), off a man's hands (a muff), or off the tee (an onside kick), and bounces loose to
    `lands`, where `by` (either side's) has fallen on it by `t`; with no `by` it bounces out
    of bounds there. The whistle follows: it follows the end beat (an onside kick has none),
    and ends the play itself."""

    kind: Literal["fumble"] = "fumble"
    t: float
    lands: Point
    by: str | None = None


class Foul(BaseModel):
    kind: Literal["foul"] = "foul"
    t: float
    by: str
    foul: str
    dead: bool


Beat = Annotated[
    Handoff | Throw | Catch | Incomplete | Interception | Scramble | Sack | Pressure | Kneel
    | Spike | Tackle | OutOfBounds | Touchdown | Attempt | Punt | Kickoff | Fielded | FairCatch
    | Muff | Blocked | Bobble | Lateral | Dead | Fumble | Foul,
    Field(discriminator="kind"),
]  # fmt: skip


class Burst(BaseModel):
    """A feat: `by` runs flat out, quicker than before and after, from `start` to `end`
    (seconds). It shapes his pace between beats, never where or when they land. A chase-down
    may end in a `shoestring` tackle: he dives at the carrier's ankles (a fill)."""

    kind: Literal["burst"] = "burst"
    by: str
    start: float
    end: float
    shoestring: bool = False


class Knockdown(BaseModel):
    """A feat: `by` puts a man down, and so makes the play: a `pancake` (the man he
    blocks), a `sack`, or a `hit` on the passer that spoils the throw. It has no time of
    its own: it lands when the beats and the line put the man down (choreo.ts finds it)."""

    kind: Literal["pancake", "sack", "hit"]
    by: str


EvasionKind = Literal["stiffArm", "spin", "juke", "hurdle", "brokenTackle"]


class Evasion(BaseModel):
    """A feat: the carrier `by` meets `on` on his way at `t` (seconds) and gets by him: a
    stiff arm (`on` trips and falls), a spin (`on` grabs at air and stumbles), a juke (`on`
    dives and misses), a hurdle (`on` dives at his legs and he leaps over) or a broken
    tackle (`on` wraps him up, is dragged and slides off: for `drag` seconds, slowed, when
    it has one); `on` gets up and chases on. A fill: no record names one."""

    kind: EvasionKind
    by: str
    on: str
    t: float
    drag: float | None = None


class Moment(BaseModel):
    """A feat the record names, at a beat the call already has: `by` makes a leaping catch
    (a contested ball), a diving catch (a created reception, down where he caught it), a
    one-handed catch (a created reception he ran on with), a toe tap (caught at the
    sideline, out of bounds within a yard after), a breakup (a contested ball he broke up;
    laid out for it, a divingBreakup, is a fill), a pick (a leapingPick on a contested
    ball), an escape (a throw out of the pocket under pressure), or a dive (a touchdown run
    punched in from the goal line)."""

    kind: Literal[
        "leapingCatch", "divingCatch", "oneHandedCatch", "toeTap", "breakup",
        "divingBreakup", "pick", "leapingPick", "escape", "dive",
    ]  # fmt: skip
    by: str


class LeadBlock(BaseModel):
    """A feat: `by`, out ahead of the carrier, meets `on` at `at` at `t` (seconds), short of
    the carrier's way, as `on` comes to cut him off, and drives him off it and down; `on`
    gets up and chases on. A fill: no record names one."""

    kind: Literal["leadBlock"] = "leadBlock"
    by: str
    on: str
    t: float
    at: Point


class Reach(BaseModel):
    """A feat: the carrier `by` is met at the goal line by `on` at `t` (the touchdown) and
    stretches the ball over as he is taken down. A fill: no record names one."""

    kind: Literal["reach"] = "reach"
    by: str
    on: str
    t: float


Feat = Annotated[
    Burst | Knockdown | Evasion | Moment | LeadBlock | Reach,
    Field(discriminator="kind"),
]


class Stumble(BaseModel):
    """A failure: the carrier `by` stumbles at `t`. With an `end` he keeps his feet, off
    balance and slowed (STUMBLE_PACE) until then, and a chaser closes; with none he goes down
    untouched (a chain's tackle by nobody)."""

    kind: Literal["stumble"] = "stumble"
    by: str
    t: float
    end: float | None = None


class Juggle(BaseModel):
    """A failure: the catch's target `by` has it off his hands as he catches it at `t`,
    bobbles it and has it at `end`, going on slowed (JUGGLE_PACE) meanwhile, and a chaser
    closes."""

    kind: Literal["juggle"] = "juggle"
    by: str
    t: float
    end: float


# The opposite of a feat: one that decided the down is called out, the rest happen unlabelled.
Failure = Annotated[Stumble | Juggle, Field(discriminator="kind")]


class Situation(BaseModel):
    down: int
    distance: int
    yardline: int  # yards from the offense's own goal line
    hash: float  # yards from the middle, + to the offense's right


class Offense(BaseModel):
    personnel: str
    formation: str
    players: list[Alignment]
    pattern: str | None = None  # the routes the receivers run together on a pass


class Defense(BaseModel):
    personnel: str
    front: str
    coverage: str
    players: list[Alignment]


class Likely(BaseModel):
    """An event both calls make likely on the down, and its chance."""

    kind: str
    p: float


class PlayCall(BaseModel):
    id: str
    title: str
    situation: Situation
    offense: Offense
    defense: Defense
    concept: str
    qb: Drop | None = None
    assignments: dict[str, Assignment]
    beats: list[Beat]
    facts: list[str]
    feats: list[Feat] = []  # feats of heroism: how men move between beats
    failures: list[Failure] = []  # and their opposite
    # The down goes on after its end (call.ts `chain`): fumbles, laterals, hits and its end.
    chain: list[Beat] = []
    likely: list[Likely] = []  # events the two calls make likely (the client picks among them)


# ---- the partial call (evidence) -----------------------------------------------------

BeatKind = Literal[
    "handoff", "throw", "catch", "incomplete", "interception", "scramble", "sack", "kneel",
    "spike", "tackle", "outOfBounds", "touchdown", "attempt", "punt", "kickoff", "fielded",
    "fairCatch", "muff", "blocked", "bobble", "lateral", "dead", "fumble", "foul",
]  # fmt: skip
Unit = Literal["offense", "defense"]


class Spot(BaseModel):
    """Where something happened, as far as the record says."""

    x: float | None = None  # yards downfield from the line of scrimmage
    y: float | None = None
    lane: Lane | None = None


class PartialBeat(BaseModel):
    """A beat the record shows. `who` is the person (or people) the call.ts
    beat names in `to` or `by`; everything unset is for completion."""

    kind: BeatKind
    t: float | None = None
    who: list[str] = []
    at: Spot | None = None
    foul: str | None = None  # the foul's name, lower case
    dead: bool | None = None  # a foul that stops play before the snap
    result: KickResult | None = None  # a kick at the posts: how it ended
    # A kick nobody returned, or a fumble: how it died (a fumble `lost` to the defense).
    how: DeadHow | Literal["lost"] | None = None


class PartialPlayer(BaseModel):
    person: str
    unit: Unit
    pos: str | None = None  # participation's position (T, G, C...) or else the roster's
    height: int | None = None  # inches
    weight: int | None = None  # pounds


class Look(BaseModel):
    """What the charting saw before and at the snap (participation, FTN)."""

    formation: QbLocation | None = None  # where the QB takes the snap
    set: str | None = None  # 2016-22 only: singleback, i form, empty, jumbo, wildcat
    offense_personnel: str | None = None  # '11': backs, then tight ends
    linemen: int | None = None  # offensive linemen (more than five: jumbo)
    defense_personnel: str | None = None  # '4-2-5': linemen, linebackers, backs
    box: int | None = None  # defenders in the box
    rushers: int | None = None
    blitzers: int | None = None
    backfield: int | None = None  # offensive players in the backfield
    coverage: str | None = None  # 'cover 3', 'cover 1', '2 man'...
    man: bool | None = None  # man coverage (else zone)
    no_huddle: bool | None = None
    motion: bool | None = None


class PartialCall(BaseModel):
    """One down as the record has it: the facts, and nothing else."""

    id: str  # the source row's play_id
    # Situation: down and distance are missing on a try.
    two_point: bool = False  # a try after a touchdown: good when it ends in the end zone
    down: int | None = None
    distance: int | None = None
    yardline: int | None = None  # yards from the offense's own goal line
    hash: float | None = None
    look: Look = Look()
    players: list[PartialPlayer] = []  # all 22 when participation has them, else those named
    # kneel, spike, play action, rpo, screen, sneak, trick, field goal, extra point, punt
    concept: str | None = None
    dropback: bool | None = None  # the QB drops to pass (a pass, sack or scramble)
    gap: Literal["end", "tackle", "guard"] | None = None  # a run's hole, beside the lane
    route: str | None = None  # the target's route, as charted
    pressure: bool | None = None
    qb_hit: list[str] = []  # who hit the passer
    out_of_pocket: bool | None = None
    throwaway: bool | None = None
    drop: bool | None = None
    contested: bool | None = None
    created: bool | None = None  # a created reception (FTN): the receiver made it himself
    beats: list[PartialBeat] = []
    length: float | None = None  # seconds the ball was live, when timed
    wiped: bool = False  # an accepted live-ball foul: what happened is unknown and invented
    snapped: str | None = None  # a direct snap: the man it went to (not the quarterback)
    # The down goes on after its end (PlayCall.chain): a fumble's `who` fell on it (none:
    # out), a lateral's went to; a tackle's made it (none: he stumbled); `at.x` soft but the
    # last, where the next down starts.
    chain: list[PartialBeat] = []


# ---- checks (call.ts `problems`) -----------------------------------------------------

ENDS = (
    "tackle", "outOfBounds", "touchdown", "incomplete", "sack", "kneel", "spike", "attempt",
    "fairCatch", "muff", "blocked", "dead",
)  # fmt: skip


FIELD_HALF_WIDTH = 160 / 6  # yards from the middle of the field to a sideline


def inside(s: Situation, at: Point) -> bool:
    """Whether a spot is in the field of play, end zones included: short of both end
    lines and both sidelines."""
    x, y = at
    return -(s.yardline + 10) < x < 110 - s.yardline and abs(y + s.hash) < FIELD_HALF_WIDTH


def problems(call: PlayCall) -> list[str]:
    """Every reason a call can't be drawn; empty when it can. The same rules,
    in the same words, as call.ts `problems`."""
    out: list[str] = []
    players = [*call.offense.players, *call.defense.players]
    slots = [a.slot for a in players]
    known = set(slots)
    if len(known) != len(slots):
        out.append("a slot is used twice")
    if len(call.offense.players) != 11:
        out.append("the offense is not 11")
    if len(call.defense.players) != 11:
        out.append("the defense is not 11")
    out += [f"{a.slot} lines up offside" for a in call.offense.players if a.at[0] >= 0]
    out += [f"{a.slot} lines up offside" for a in call.defense.players if a.at[0] <= 0]
    out += [f"{a.slot} lines up out of bounds" for a in players if not inside(call.situation, a.at)]
    for slot, job in call.assignments.items():
        if slot not in known:
            out.append(f"assignment for unknown {slot}")
        on = getattr(job, "on", None)
        if on and on not in known:
            out.append(f"{slot} is assigned unknown {on}")
    out += [f"{s} has no assignment" for s in slots if s not in call.assignments]
    for b in call.beats:
        who = getattr(b, "to", None) or getattr(b, "by", None)
        for w in who if isinstance(who, list) else [who] if who else []:
            if w not in known:
                out.append(f"{b.kind} names unknown {w}")
    # A fumble returned: the hit ends the run, and the return has an end of its own after it.
    loose = next((i for i, b in enumerate(call.beats) if b.kind == "fumble"), len(call.beats))
    ends = [b for b in call.beats[:loose] if b.kind in ENDS]
    if len([b for b in call.beats[loose:] if b.kind in ENDS]) > 1:
        out.append("a fumble is run back to more than one end")
    dead = any(isinstance(b, Foul) and b.dead for b in call.beats)
    # An onside kick is loose off the tee: the fumble is its end.
    onside = (
        loose < len(call.beats)
        and not ends
        and any(b.kind == "kickoff" for b in call.beats[:loose])
    )
    if len(ends) != 1 and not dead and not onside:
        out.append("a play needs exactly one way to end")
    for b in call.chain:
        who = getattr(b, "to", None) or getattr(b, "by", None)
        for w in who if isinstance(who, list) else [who] if who else []:
            if w not in known:
                out.append(f"{b.kind} names unknown {w}")
        if b.kind not in ("fumble", "lateral", "tackle", "outOfBounds", "touchdown"):
            out.append(f"a chain has no {b.kind}")
    if call.chain:
        start = next((b for b in reversed(call.beats) if b.kind in ("tackle", "sack")), None)
        if start is None:
            out.append("a chain goes on from a tackle or a sack")
        for i, b in enumerate(call.chain):
            before = start if i == 0 else call.chain[i - 1]
            if b.kind == "fumble" and (before is None or before.kind not in ("tackle", "sack")):
                out.append("a fumble in a chain comes out on a hit")
            if b.kind != "fumble" and i > 0 and before is not None and before.kind == "tackle":
                out.append("a tackle in a chain ends it, or the ball comes out")
            over = b.kind in ("outOfBounds", "touchdown") or (
                isinstance(b, Fumble) and b.by is None
            )
            if over and i < len(call.chain) - 1:
                out.append("a chain goes on after the play is over")
    times = [t for b in [*call.beats, *call.chain] if (t := getattr(b, "t", None)) is not None]
    if any(b < a for a, b in itertools.pairwise(times)):
        out.append("beats are out of order")
    return out
