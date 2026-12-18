"""One down as the record has it. Data only; `web/src/plays/down.ts` names the same shapes.

A `PartialDown` is a down as one source row has it (evidence.py): every field may be
missing, people are person ids (gsis), and it never leaves the server. A `Down` is the
same shape filled to look like one from the newest data (fill.py), with people as the
game's refs (`p1..`): what the server sends, and the client's choreographer draws.

Whatever a PartialDown holds is a fact. A Down adds only **true fills**: values an older
source lacks that the newest has (the 22 men before participation, the hash before FTN,
the look at the snap, a length the record did not time), each named in `filled`. Nothing
the newest source lacks is ever filled: alignments, jobs, paths, times beyond the
record's, contact, feats, failures. Those are the choreographer's (docs/choreographer.md).

Spots are yards in the down's frame: `x` downfield from the line of scrimmage (the
offense attacks +x), and the side of the field as a `lane`, from the offense's view (as
nflverse charts it). Times are seconds after the snap. A kickoff is seen from the kicking
team's side: its units are the kicking team's offense, the record's posteam its defense.

Names are the same on both sides wherever a shape is, and none takes the name of a
TypeScript built-in or of a different shape elsewhere here (hence `Unit` for offense or
defense: `wire.Side` is home or away).
"""

from typing import Literal

from pydantic import BaseModel

Lane = Literal["left", "middle", "right"]  # from the offense's side, as nflverse charts it
# How a kick at the posts ends: good, wide of an upright, off an upright or the crossbar, or
# short. Which side is in its spot's `lane`.
KickResult = Literal["good", "wide", "upright", "crossbar", "short"]
# How a punt nobody returns dies: downed by the kicking team, out of bounds, or in the end zone.
DeadHow = Literal["downed", "outOfBounds", "touchback"]
QbLocation = Literal["under center", "shotgun", "pistol"]
BeatKind = Literal[
    "handoff", "throw", "catch", "incomplete", "interception", "scramble", "sack", "kneel",
    "spike", "tackle", "outOfBounds", "touchdown", "attempt", "punt", "kickoff", "fielded",
    "fairCatch", "muff", "blocked", "bobble", "lateral", "dead", "fumble", "foul",
]  # fmt: skip
Unit = Literal["offense", "defense"]


class Spot(BaseModel):
    """Where something happened, as far as the record says."""

    x: float | None = None  # yards downfield from the line of scrimmage
    lane: Lane | None = None


class Beat(BaseModel):
    """A moment of the down: `who` is the person (or people) it names (the ball's man, the
    tacklers, the kicker...)."""

    kind: BeatKind
    t: float | None = None
    who: list[str] = []
    at: Spot | None = None
    foul: str | None = None  # the foul's name, lower case
    dead: bool | None = None  # a foul that stops play before the snap
    result: KickResult | None = None  # a kick at the posts: how it ended
    # A kick nobody returned, or a fumble: how it died (a fumble `lost` to the defense).
    how: DeadHow | Literal["lost"] | None = None


class Man(BaseModel):
    """One of the men on the field. `person` is who he is (a gsis id in a PartialDown, a
    ref in a Down), or None for a man the record does not name (fill.py)."""

    person: str | None
    unit: Unit
    pos: str | None = None  # participation's position (T, G, C...) or else the roster's
    height: int | None = None  # inches
    weight: int | None = None  # pounds


class Look(BaseModel):
    """What the charting saw before and at the snap (participation, FTN)."""

    formation: QbLocation | None = None  # where the QB takes the snap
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


class PartialDown(BaseModel):
    """One down as the record has it: the facts, and nothing else. Never sent."""

    id: str  # the source row's play_id
    # Situation: down and distance are missing on a try.
    two_point: bool = False  # a try after a touchdown: good when it ends in the end zone
    down: int | None = None
    distance: int | None = None
    yardline: int | None = None  # yards from the offense's own goal line
    hash: float | None = None  # yards from the middle, + to the offense's right
    look: Look = Look()
    players: list[Man] = []  # all 22 when participation has them, else those named
    # kneel, spike, play action, rpo, screen, sneak, trick, field goal, extra point, punt,
    # kickoff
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
    beats: list[Beat] = []
    length: float | None = None  # seconds the ball was live, when timed
    wiped: bool = False  # an accepted live-ball foul: what happened is unknown
    snapped: str | None = None  # a direct snap: the man it went to (not the quarterback)
    # The down goes on after its end: a fumble's `who` fell on it (none: out), a lateral's
    # went to; a tackle's made it (none: he stumbled); `at.x` soft but the last, where the
    # next down starts.
    chain: list[Beat] = []


class Down(PartialDown):
    """One down as the record has it, filled to look like one from the newest data
    (fill.py): its `id` is the play's seq, people are the game's refs, and `filled` names
    each field a true fill made (`hash`, `look.box`, `players`, `beats.2.t`, `length`...)."""

    filled: list[str] = []
