"""The built game: everything fb needs to play one game, as one document. Data only.

Every `at` is seconds of real broadcast time from the opening kickoff, at
speed 1, untrimmed. The clock is a list of spans when it ran; between spans it
was stopped, and each stop has a reason; a reset jumps it back while stopped.
`moments` is what a session sends, in order: plays (at the whistle), clock
starts, stops and resets, and breaks.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, Field

from fb.nfl.call import PlayCall
from fb.nfl.wire import GameOut, PlayerOut, PlayOut, Side

StopReason = Literal[
    "timeout", "foul", "score", "incomplete", "out_of_bounds", "change_of_possession", "spike",
    "review", "injury", "two_minute_warning", "quarter_end", "halftime", "suspension",
    "clock_reset", "unknown",
]  # fmt: skip
BreakKind = Literal[
    "halftime", "quarter", "timeout", "two_minute_warning", "review", "injury", "suspension", "tv",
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
    are seen set (build.py). One with no call is a down the field cannot draw
    yet (a kick, a fumble...): the field marks its `live` seconds instead."""

    kind: Literal["snap"] = "snap"
    at: float
    snap: float  # the snap itself
    play: int  # index into Timeline.plays
    call: PlayCall | None  # as the client gets it (build.on_the_wire); None: not drawn
    live: float = 0.0  # seconds the ball was live, by the record


class ClockMoment(BaseModel):
    kind: Literal["clock"] = "clock"
    at: float
    qtr: int
    clock: float
    running: bool


class BreakMoment(BaseModel):
    kind: Literal["break"] = "break"
    at: float
    brk: BreakKind
    side: Side | None = None
    started: bool


Moment = Annotated[PlayMoment | SnapMoment | ClockMoment | BreakMoment, Field(discriminator="kind")]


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
    warnings: list[str]
    end: float  # the last moment
