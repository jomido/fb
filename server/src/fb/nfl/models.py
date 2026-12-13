"""NFL tables. Data only. Real identity appears only as IDs; every name here is fictional.

- Franchise, Stadium, Person: fictional identities keyed by real IDs.
  `curated` marks a value someone set by hand: regeneration never touches it.
- CatalogGame: every game since 1999 (schedule and result), for browsing and selection.
- RosterEntry: who played for whom in a season, with a fictional jersey number.
- Play, PlayParticipant: a selected game's plays, imported on demand. No play text.
- SessionRecord: a live session's durable state; the server resumes unfinished ones.
"""

from datetime import datetime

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


class Play(SQLModel, table=True):
    game_id: str = Field(primary_key=True, max_length=24)
    play_id: int = Field(primary_key=True)
    seq: int  # order within the game
    drive: int | None = None
    qtr: int | None = None
    clock: int | None = None  # seconds left in the quarter
    wallclock: datetime | None = None  # when it really happened (pacing)
    down: int | None = None
    ydstogo: int | None = None
    yardline_100: int | None = None  # yards from the opponent's goal line
    posteam: str | None = Field(default=None, max_length=4)  # franchise keys
    defteam: str | None = Field(default=None, max_length=4)
    play_type: str | None = Field(default=None, max_length=16)
    play_type_nfl: str | None = Field(default=None, max_length=32)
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
    penalty_team: str | None = Field(default=None, max_length=4)
    penalty_type: str | None = None
    penalty_yards: int | None = None
    field_goal_result: str | None = None
    extra_point_result: str | None = None
    two_point_conv_result: str | None = None
    kick_distance: int | None = None
    return_yards: int | None = None
    touchback: bool = False
    timeout: bool = False
    timeout_team: str | None = Field(default=None, max_length=4)
    qb_kneel: bool = False
    qb_spike: bool = False
    qb_scramble: bool = False
    shotgun: bool = False
    no_huddle: bool = False
    home_score: int | None = None  # after the play
    away_score: int | None = None
    home_wp: float | None = None
    epa: float | None = None


class PlayParticipant(SQLModel, table=True):
    game_id: str = Field(primary_key=True, max_length=24)
    play_id: int = Field(primary_key=True)
    role: str = Field(primary_key=True, max_length=32)  # nflverse '<role>_player_id', e.g. passer
    person_id: str = Field(index=True, max_length=40)


class SessionRecord(SQLModel, table=True):
    """A live session as the server last saved it. On start the server resumes
    every unfinished one from `position`; downtime is not played through."""

    id: str = Field(primary_key=True, max_length=16)
    game_ref: str = Field(index=True, max_length=16)
    speed: float
    trim: bool
    position: float  # game seconds reached
    emitted: int
    ended: bool = Field(default=False, index=True)
    created_at: datetime
    updated_at: datetime
