"""The built game: everything fb needs to play one game, as one document. Data only.

Every `at` is seconds of real broadcast time from the opening kickoff, at
speed 1, untrimmed. The clock is a list of spans when it ran; between spans it
was stopped, and each stop has a reason; a reset jumps it back while stopped.
`moments` is what a session sends, in order: plays (at the whistle), clock
starts, stops and resets, and down time starting and ending.

**Down time** is every stretch with the clock stopped (a `Stop`), each one
period of one kind (`DowntimeKind`): a break the record states (a timeout, a
review...) names it, else the stop's own reason; an inferred TV break names
only a stop whose reason is unknown. A session shortens each period
(pacing.shorten); the build keeps them whole.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, Field

from fb.nfl.down import Down
from fb.nfl.wire import GameOut, PlayerOut, PlayOut, Side

StopReason = Literal[
    "timeout", "foul", "score", "incomplete", "out_of_bounds", "change_of_possession", "spike",
    "review", "injury", "two_minute_warning", "quarter_end", "halftime", "suspension",
    "clock_reset", "unknown",
]  # fmt: skip
BreakKind = Literal[
    "halftime", "quarter", "timeout", "two_minute_warning", "review", "injury", "suspension", "tv",
]  # fmt: skip

DowntimeKind = Literal[
    "incomplete-pass", "out-of-bounds", "score", "change-of-possession", "penalty", "spike",
    "timeout", "review", "injury", "two-minute-warning", "end-of-quarter", "halftime",
    "tv-break", "suspension", "clock-reset", "unknown",
]  # fmt: skip


class ClockSpan(BaseModel):
    """The clock running from `clock_from` to `clock_to` (seconds left in the quarter)."""

    qtr: int
    start: float
    end: float
    clock_from: float
    clock_to: float


class ClockReset(BaseModel):
    """The officials putting the clock back (it ran when it should not have)."""

    qtr: int
    at: float
    clock_from: float
    clock_to: float


class Stop(BaseModel):
    qtr: int
    start: float
    end: float
    reason: StopReason
    side: Side | None = None  # who called it, for timeouts


class Break(BaseModel):
    kind: BreakKind
    start: float
    end: float
    side: Side | None = None  # who called it, for timeouts
    inferred: bool = False  # a label the data does not state (TV breaks)


class PlayMoment(BaseModel):
    kind: Literal["play"] = "play"
    at: float
    play: int  # index into Timeline.plays


class SnapMoment(BaseModel):
    """A down about to be snapped: sent SNAP_LEAD before its snap, so its players
    are seen set (build.py). One with no down is a snap the record cannot tell
    as one yet (a free kick, some fumbles and laterals): only its `live` seconds."""

    kind: Literal["snap"] = "snap"
    at: float
    snap: float  # the snap itself
    play: int  # index into Timeline.plays
    down: Down | None  # as the client gets it (fill.py); None: the record cannot tell it
    live: float = 0.0  # seconds the ball was live, by the record


class ClockMoment(BaseModel):
    kind: Literal["clock"] = "clock"
    at: float
    qtr: int
    clock: float
    running: bool


class Downtime(BaseModel):
    """One stretch of down time: a stop, by what it was."""

    key: DowntimeKind
    start: float
    end: float
    qtr: int
    side: Side | None = None  # who called it, for timeouts


class DowntimeMoment(BaseModel):
    kind: Literal["downtime"] = "downtime"
    at: float
    key: DowntimeKind
    side: Side | None = None
    started: bool  # its start, or its end


Moment = Annotated[
    PlayMoment | SnapMoment | ClockMoment | DowntimeMoment, Field(discriminator="kind")
]


class Timeline(BaseModel):
    version: int
    game: GameOut
    roster: list[PlayerOut]
    plays: list[PlayOut]
    moments: list[Moment]
    clock: list[ClockSpan]
    resets: list[ClockReset] = []
    stops: list[Stop]
    breaks: list[Break]
    downtime: list[Downtime] = []
    warnings: list[str]
    end: float  # the last moment
