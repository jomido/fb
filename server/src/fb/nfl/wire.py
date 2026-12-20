"""What clients see of NFL games. Data only.

Nothing here identifies a real game, team or player: games go by an opaque
`ref`, teams by side ('home' / 'away') with fictional names, players by a
per-game ref (p1, p2...) with fictional names and numbers.
"""

from typing import Literal

from pydantic import BaseModel

from fb.nfl.down import Down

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


class DownOut(BaseModel):
    """A down as it is snapped, for the field to draw: sent `lead` session
    seconds before the snap (or, on a join mid-down, negative: since it). Its
    `down` holds the outcome, so it goes out only once the down is under way;
    the play's text and result still land at the whistle. With no `down`, the
    record cannot tell it as one yet: only its `live` seconds."""

    seq: int  # the PlayOut this down becomes
    qtr: int | None
    offense: Side | None  # who has the ball: on a kickoff, the kicking team (down.py)
    down: Down | None
    lead: float
    live: float  # seconds the ball was live, by the record


class GameRecord(BaseModel):
    """A whole game as a client sees it by the end: every play, and every down
    as it is snapped. Written by `fb downs` and `fb library` (library.py) for
    the choreographer's sweeps and the lab, never served by the API."""

    game: GameOut
    roster: list[PlayerOut]
    plays: list[PlayOut]
    downs: list[DownOut]


class DownEntry(BaseModel):
    """One down the record can tell, as the lab's library indexes it to search:
    its game and play, the situation at the snap, and the `Down` without its
    men (`players` empty; the game's record has them)."""

    game: str  # the game's ref
    seq: int
    qtr: int | None
    clock: int | None  # seconds left in the quarter, at the snap
    offense: Side | None  # as DownOut.offense
    margin: int | None  # the offense's score less the defense's, at the snap
    kind: str  # PlayOut.kind
    text: str
    yards: int | None
    down: Down


class LibraryIndex(BaseModel):
    """The lab's library at a glance: its games, and every down they hold to search."""

    games: list[GameOut]
    downs: list[DownEntry]


class ScorePoint(BaseModel):
    """The score as it stood at a moment of a game, and when: its start, just after
    each play that changed it, and its end."""

    qtr: int
    clock: int  # seconds left in the quarter
    home: int
    away: int


class GameScores(BaseModel):
    """How a game's score went, for the lab's Scores page: level at the start, each
    change, and the final score at the end."""

    game: GameOut
    points: list[ScorePoint]


class LibraryScores(BaseModel):
    """Every game of the lab's library, by how its score went (library.scores)."""

    games: list[GameScores]


class SessionIn(BaseModel):
    game: str  # a GameOut.ref
    speed: float = 1.0
    trim: bool = True  # down time shortened (pacing.shorten); False plays it in full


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
