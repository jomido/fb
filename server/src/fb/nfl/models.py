"""NFL tables. Data only. Real identity appears only as IDs; every name here is fictional.

- Franchise, Stadium, Person: fictional identities keyed by real IDs.
  `curated` marks a value someone set by hand: regeneration never touches it.
- CatalogGame: every game since 1999 (schedule and result), for browsing and selection.
- TeamStyle: how each team really played a season (counts by situation), for
  completion to choose what the record leaves open.
- RosterEntry: who played for whom in a season, with a fictional jersey number
  and the real height and weight.
- GameSource: a selected game's nflverse rows, name-free (capture.py), kept so a
  game can be rebuilt offline whenever the method changes.
- BuiltGame: the game as fb plays it (build.py): a full timeline of plays, clock,
  breaks and timeouts, stamped with the builder version and source digest.
- SessionRecord: a live session: which build, when it started, at what speed.
- Play, PlayParticipant: not tables. The builder's normalised view of source rows.
"""

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel


class Franchise(SQLModel, table=True):
    key: str = Field(primary_key=True, max_length=4)  # the club's current team code
    city: str
    nickname: str
    abbr: str = Field(max_length=4)
    curated: bool = False


class Stadium(SQLModel, table=True):
    id: str = Field(primary_key=True, max_length=16)  # nflverse stadium_id
    name: str
    curated: bool = False


class Person(SQLModel, table=True):
    # gsis id for players; 'coach:<hash>' / 'ref:<hash>' for people nflverse names only.
    id: str = Field(primary_key=True, max_length=40)
    kind: str = Field(index=True, max_length=8)  # player | coach | referee
    first: str
    last: str
    curated: bool = False


class CatalogGame(SQLModel, table=True):
    game_id: str = Field(primary_key=True, max_length=24)
    season: int = Field(index=True)
    week: int
    game_type: str = Field(max_length=4)  # REG, WC, DIV, CON, SB
    gameday: str = Field(max_length=10)
    gametime: str | None = Field(default=None, max_length=5)
    home: str = Field(index=True, max_length=4)  # franchise keys
    away: str = Field(index=True, max_length=4)
    home_code: str = Field(max_length=4)  # era team codes (a relocation may get its own city)
    away_code: str = Field(max_length=4)
    home_score: int | None = None
    away_score: int | None = None
    overtime: bool = False
    spread_line: float | None = None  # positive: home favoured
    total_line: float | None = None
    div_game: bool = False
    roof: str | None = None
    surface: str | None = None
    temp: int | None = None
    wind: int | None = None
    stadium_id: str | None = Field(default=None, max_length=16)
    home_coach: str | None = Field(default=None, max_length=40)  # Person ids
    away_coach: str | None = Field(default=None, max_length=40)
    referee: str | None = Field(default=None, max_length=40)
    selected: bool = Field(default=False, index=True)
    # Opaque public handle, set on selection.
    # game_id holds real team codes and never leaves the server.
    ref: str | None = Field(default=None, unique=True, index=True, max_length=16)
    plays_imported_at: datetime | None = None


class RosterEntry(SQLModel, table=True):
    season: int = Field(primary_key=True)
    franchise: str = Field(primary_key=True, max_length=4)
    person_id: str = Field(primary_key=True, max_length=40)
    position: str = Field(max_length=4)
    number: int  # fictional, unique within the franchise-season
    height: int | None = None  # inches, from the real roster (the build, the line's strength)
    weight: int | None = None  # pounds


class TeamStyle(SQLModel, table=True):
    """A team's real tendencies in a season, as counts (tendencies.py); the
    league's totals are franchise 'NFL'. Only codes and numbers."""

    season: int = Field(primary_key=True)
    franchise: str = Field(primary_key=True, max_length=4)
    counts: dict[str, dict[str, int]] = Field(sa_column=Column(JSON, nullable=False))
    measured_at: datetime


class Play(SQLModel):
    """One source row, normalised for the builder. Not stored."""

    game_id: str
    play_id: int
    seq: int  # order within the game
    drive: int | None = None
    qtr: int | None = None
    clock: int | None = None  # seconds left in the quarter
    wallclock: datetime | None = None  # the snap, in real time
    end_wallclock: datetime | None = None  # the whistle, in real time
    down: int | None = None
    ydstogo: int | None = None
    yardline_100: int | None = None  # yards from the opponent's goal line
    posteam: str | None = None  # franchise keys
    defteam: str | None = None
    play_type: str | None = None
    play_type_nfl: str | None = None
    yards_gained: int | None = None
    pass_length: str | None = None
    pass_location: str | None = None
    air_yards: int | None = None
    yards_after_catch: int | None = None
    run_location: str | None = None
    run_gap: str | None = None
    complete_pass: bool = False
    interception: bool = False
    sack: bool = False
    fumble: bool = False
    fumble_lost: bool = False
    touchdown: bool = False
    safety: bool = False
    first_down: bool = False
    penalty: bool = False
    penalty_team: str | None = None
    penalty_type: str | None = None
    penalty_yards: int | None = None
    field_goal_result: str | None = None
    extra_point_result: str | None = None
    two_point_conv_result: str | None = None
    kick_distance: int | None = None
    return_yards: int | None = None
    touchback: bool = False
    timeout: bool = False
    timeout_team: str | None = None
    home_timeouts: int | None = None  # remaining, after this row
    away_timeouts: int | None = None
    out_of_bounds: bool = False
    incomplete_pass: bool = False
    fourth_down_failed: bool = False
    replay: bool = False  # a review or challenge
    injury: bool = False  # the description mentions one (keyword flag, captured)
    suspended: bool = False  # a weather suspension starts (keyword flag)
    resumed: bool = False
    qb_kneel: bool = False
    qb_spike: bool = False
    qb_scramble: bool = False
    shotgun: bool = False
    no_huddle: bool = False
    home_score: int | None = None  # after the play
    away_score: int | None = None
    home_wp: float | None = None
    epa: float | None = None


class PlayParticipant(SQLModel):
    """Who took part in a row, by role (nflverse '<role>_player_id'). Not stored."""

    play_id: int
    role: str  # e.g. passer, rusher, solo_tackle_1
    person_id: str


class GameSource(SQLModel, table=True):
    """A game's nflverse rows with every name and description removed (capture.py)."""

    game_id: str = Field(primary_key=True, foreign_key="cataloggame.game_id", max_length=24)
    captured_at: datetime
    digest: str = Field(max_length=64)  # sha256 of the rows, to spot upstream revisions
    rows: list[dict[str, Any]] = Field(sa_column=Column(JSON, nullable=False))


class BuiltGame(SQLModel, table=True):
    """A game as fb plays it. Never changed once made: a rebuild adds a row, and
    sessions keep the build they started with."""

    id: int | None = Field(default=None, primary_key=True)
    game_id: str = Field(index=True, foreign_key="cataloggame.game_id", max_length=24)
    version: int  # build.VERSION that made it
    source_digest: str = Field(max_length=64)
    built_at: datetime
    timeline: dict[str, Any] = Field(sa_column=Column(JSON, nullable=False))  # timeline.Timeline


class SessionRecord(SQLModel, table=True):
    """A live session. Where it is depends only on real time: position in game
    seconds = (now - origin) * speed. Changing speed moves origin so the
    position holds. Nothing else is saved as it plays."""

    id: str = Field(primary_key=True, max_length=16)
    built_id: int = Field(foreign_key="builtgame.id", index=True)
    speed: float
    trim: bool
    origin: datetime  # when game-second 0 happened, at the current speed
    ends_at: datetime = Field(index=True)  # when the last moment happens, at the current speed
    created_at: datetime
