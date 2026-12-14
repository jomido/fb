"""nflverse rows (plain dicts) to fb rows. Pure: no I/O, and no name survives the trip.

Only fields listed here are read, so a new nflverse column can never leak in.
Names are read in exactly one place, `person_key`, which turns a coach's or
referee's name (they have no nflverse id) into an opaque key.
"""

import hashlib
import math
from datetime import datetime
from typing import Any

from fb.nfl.franchises import franchise_of
from fb.nfl.models import CatalogGame, Play, PlayParticipant

Row = dict[str, Any]

ROLE_SUFFIX = "_player_id"
# Roles that only repeat another (fantasy_player_id copies the rusher or receiver).
DERIVED_ROLES = frozenset({"fantasy"})


def person_key(kind: str, name: str) -> str:
    """A stable opaque id for someone nflverse identifies only by name."""
    digest = hashlib.sha256(f"{kind}:{name.strip().casefold()}".encode()).hexdigest()
    return f"{kind}:{digest[:16]}"


def _missing(v: Any) -> bool:
    return v is None or v == "" or (isinstance(v, float) and math.isnan(v))


def _int(v: Any) -> int | None:
    return None if _missing(v) else int(v)


def _float(v: Any) -> float | None:
    return None if _missing(v) else float(v)


def _str(v: Any) -> str | None:
    return None if _missing(v) else str(v)


def _bool(v: Any) -> bool:
    return not _missing(v) and bool(v)


def _team(v: Any) -> str | None:
    return None if _missing(v) else franchise_of(str(v))


def clock_seconds(mmss: Any) -> int | None:
    """'14:56' -> 896."""
    if _missing(mmss):
        return None
    minutes, _, seconds = str(mmss).partition(":")
    return int(minutes) * 60 + int(seconds or 0)


def wallclock(v: Any) -> datetime | None:
    """nflverse time_of_day ('2025-09-07T17:03:24.483Z') -> aware datetime."""
    if _missing(v):
        return None
    return datetime.fromisoformat(str(v).replace("Z", "+00:00"))


def catalog_game(row: Row) -> CatalogGame:
    def coach(side: str) -> str | None:
        name = _str(row.get(f"{side}_coach"))
        return person_key("coach", name) if name else None

    referee = _str(row.get("referee"))
    return CatalogGame(
        game_id=row["game_id"],
        season=int(row["season"]),
        week=int(row["week"]),
        game_type=row["game_type"],
        gameday=row["gameday"],
        gametime=_str(row.get("gametime")),
        home=franchise_of(row["home_team"]),
        away=franchise_of(row["away_team"]),
        home_code=row["home_team"],
        away_code=row["away_team"],
        home_score=_int(row.get("home_score")),
        away_score=_int(row.get("away_score")),
        overtime=_bool(row.get("overtime")),
        spread_line=_float(row.get("spread_line")),
        total_line=_float(row.get("total_line")),
        div_game=_bool(row.get("div_game")),
        roof=_str(row.get("roof")),
        surface=_str(row.get("surface")),
        temp=_int(row.get("temp")),
        wind=_int(row.get("wind")),
        stadium_id=_str(row.get("stadium_id")),
        home_coach=coach("home"),
        away_coach=coach("away"),
        referee=person_key("ref", referee) if referee else None,
    )


MAX_PLAY = 60.0  # longer than this, end_clock_time is a glitch


def live_time(p: Play) -> float | None:
    """Seconds the ball was live, snap to whistle, when nflverse times both
    (end_clock_time) and the time is believable."""
    if p.wallclock and p.end_wallclock:
        live = (p.end_wallclock - p.wallclock).total_seconds()
        if 0 < live <= MAX_PLAY:
            return live
    return None


def play(row: Row, seq: int) -> Play:
    return Play(
        game_id=row["game_id"],
        play_id=int(row["play_id"]),
        seq=seq,
        drive=_int(row.get("drive")),
        qtr=_int(row.get("qtr")),
        clock=clock_seconds(row.get("time")),
        wallclock=wallclock(row.get("time_of_day")),
        end_wallclock=wallclock(row.get("end_clock_time")),
        down=_int(row.get("down")),
        ydstogo=_int(row.get("ydstogo")),
        yardline_100=_int(row.get("yardline_100")),
        posteam=_team(row.get("posteam")),
        defteam=_team(row.get("defteam")),
        play_type=_str(row.get("play_type")),
        play_type_nfl=_str(row.get("play_type_nfl")),
        yards_gained=_int(row.get("yards_gained")),
        pass_length=_str(row.get("pass_length")),
        pass_location=_str(row.get("pass_location")),
        air_yards=_int(row.get("air_yards")),
        yards_after_catch=_int(row.get("yards_after_catch")),
        run_location=_str(row.get("run_location")),
        run_gap=_str(row.get("run_gap")),
        complete_pass=_bool(row.get("complete_pass")),
        interception=_bool(row.get("interception")),
        sack=_bool(row.get("sack")),
        fumble=_bool(row.get("fumble")),
        fumble_lost=_bool(row.get("fumble_lost")),
        touchdown=_bool(row.get("touchdown")),
        safety=_bool(row.get("safety")),
        first_down=_bool(row.get("first_down")),
        penalty=_bool(row.get("penalty")),
        penalty_team=_team(row.get("penalty_team")),
        penalty_type=_str(row.get("penalty_type")),
        penalty_yards=_int(row.get("penalty_yards")),
        field_goal_result=_str(row.get("field_goal_result")),
        extra_point_result=_str(row.get("extra_point_result")),
        two_point_conv_result=_str(row.get("two_point_conv_result")),
        kick_distance=_int(row.get("kick_distance")),
        return_yards=_int(row.get("return_yards")),
        touchback=_bool(row.get("touchback")),
        timeout=_bool(row.get("timeout")),
        timeout_team=_team(row.get("timeout_team")),
        home_timeouts=_int(row.get("home_timeouts_remaining")),
        away_timeouts=_int(row.get("away_timeouts_remaining")),
        out_of_bounds=_bool(row.get("out_of_bounds")),
        incomplete_pass=_bool(row.get("incomplete_pass")),
        fourth_down_failed=_bool(row.get("fourth_down_failed")),
        replay=_bool(row.get("replay_or_challenge")),
        injury=_bool(row.get("fb_injury")),
        suspended=_bool(row.get("fb_suspended")),
        resumed=_bool(row.get("fb_resumed")),
        qb_kneel=_bool(row.get("qb_kneel")),
        qb_spike=_bool(row.get("qb_spike")),
        qb_scramble=_bool(row.get("qb_scramble")),
        shotgun=_bool(row.get("shotgun")),
        no_huddle=_bool(row.get("no_huddle")),
        home_score=_int(row.get("total_home_score")),
        away_score=_int(row.get("total_away_score")),
        home_wp=_float(row.get("home_wp")),
        epa=_float(row.get("epa")),
    )


def participants(row: Row) -> list[PlayParticipant]:
    """Every '<role>_player_id' column with an id, as (role, person)."""
    return [
        PlayParticipant(
            play_id=int(row["play_id"]),
            role=key.removesuffix(ROLE_SUFFIX),
            person_id=str(value),
        )
        for key, value in row.items()
        if key.endswith(ROLE_SUFFIX)
        and not _missing(value)
        and key.removesuffix(ROLE_SUFFIX) not in DERIVED_ROLES
    ]


def game_plays(rows: list[Row]) -> tuple[list[Play], list[PlayParticipant]]:
    """A game's rows, in nflverse order, as plays and their participants."""
    ordered = sorted(rows, key=lambda r: float(r["play_id"]))
    return (
        [play(r, seq) for seq, r in enumerate(ordered)],
        [p for r in ordered for p in participants(r)],
    )
