"""What clients see of NFL games. Data only.

Nothing here identifies a real game, team or player: games go by an opaque
`ref`, teams by side ('home' / 'away') with fictional names, players by a
per-game ref (p1, p2...) with fictional names and numbers.
"""

from typing import Literal

from pydantic import BaseModel

from fb.nfl.call import PartialCall, PlayCall

Side = Literal["home", "away"]
Stage = Literal["regular", "playoff", "championship"]


class TeamOut(BaseModel):
    city: str
    nickname: str
    abbr: str


class GameOut(BaseModel):
    """A selected game, without its result."""

    ref: str
    season: int
    week: int
    stage: Stage
    home: TeamOut
    away: TeamOut
    stadium: str | None = None


class PlayerOut(BaseModel):
    ref: str
    side: Side | None
    name: str
    short: str
    number: int | None = None
    position: str | None = None


class PlayerRole(BaseModel):
    ref: str
    role: str


class PlayOut(BaseModel):
    seq: int
    qtr: int | None
    clock: int | None  # seconds left in the quarter
    down: int | None
    distance: int | None
    yardline: str | None  # e.g. 'DRV 25', 'midfield'
    possession: Side | None
    kind: str  # nflverse play_type_nfl, lower case
    text: str
    yards: int | None
    scoring: bool
    home_score: int | None
    away_score: int | None
    home_wp: float | None
    home_timeouts: int | None = None  # remaining, after this play
    away_timeouts: int | None = None
    players: list[PlayerRole]
    call: PlayCall | None = None  # the down as drawn (plan.py); None for kicks and the rest


class SessionIn(BaseModel):
    game: str  # a GameOut.ref
    speed: float = 1.0
    trim: bool = False


class SessionPatch(BaseModel):
    speed: float


class SessionOut(BaseModel):
    id: str
    game: GameOut
    speed: float
    trim: bool
    plays_total: int
    emitted: int
    ended: bool


class LabCompleteIn(BaseModel):
    """Dev only (lab_api.py): a partial call to complete, and the seed."""

    partial: PartialCall
    seed: str = "lab"


class LabCompleted(BaseModel):
    call: PlayCall
    length: float  # seconds from the snap to the whistle
    notes: list[str]  # facts the drawing could not meet exactly
    people: dict[str, str]  # slot -> the partial's person, for those it names
