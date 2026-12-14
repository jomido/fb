"""nflverse via nflreadpy: the only module that touches the network.

Real names exist here only in memory, to build the `banned` set that keeps
fictional names from ever equalling a real one. Nothing from here is stored
except through transform.py, which drops names.
"""

from typing import Any

import nflreadpy as nfl
import polars as pl
from nflreadpy.config import update_config

Row = dict[str, Any]

# Persist downloads under the user cache dir: a season's play-by-play is ~30 MB.
update_config(cache_mode="filesystem", verbose=False)


def schedules() -> list[Row]:
    return nfl.load_schedules().to_dicts()


def season_pbp(season: int) -> list[Row]:
    return nfl.load_pbp([season]).to_dicts()


def game_pbp(season: int, game_id: str) -> list[Row]:
    pbp = nfl.load_pbp([season])
    return pbp.filter(pl.col("game_id") == game_id).to_dicts()


PARTICIPATION_FROM = 2016
FTN_FROM = 2022


def season_participation(season: int) -> list[Row]:
    """Who was on the field and the charted look, per play (2016+; names
    included here, dropped by capture)."""
    return nfl.load_participation([season]).to_dicts() if season >= PARTICIPATION_FROM else []


def season_ftn(season: int) -> list[Row]:
    """FTN charting per play (2022+; CC-BY-SA, credited in help and the README)."""
    return nfl.load_ftn_charting([season]).to_dicts() if season >= FTN_FROM else []


def season_rows(season: int) -> list[Row]:
    """A whole season's play-by-play with participation and FTN joined (capture.join)."""
    from fb.nfl import capture

    return capture.join(season_pbp(season), season_participation(season), season_ftn(season))


def real_teams() -> dict[str, list[tuple[str, str, str]]]:
    """Each franchise's real (city, nickname, code), every era (in memory only)."""
    from fb.nfl.franchises import FRANCHISES, franchise_of

    out: dict[str, list[tuple[str, str, str]]] = {k: [] for k in FRANCHISES}
    for t in nfl.load_teams().select("team_abbr", "team_name", "team_nick").iter_rows():
        code, name, nick = t
        try:
            key = franchise_of(code)
        except ValueError:
            continue
        city = name.removesuffix(nick).strip() if name and nick else name or ""
        out[key].append((city, nick or "", code))
    return out


def roster(season: int) -> list[Row]:
    """Weekly rosters where nflverse has them (exact for trades), else the season roster."""
    keep = ["season", "week", "team", "position", "gsis_id", "status", "height", "weight"]
    try:
        frame = nfl.load_rosters_weekly([season])
    except Exception:
        frame = nfl.load_rosters([season]).with_columns(pl.lit(None).alias("week"))
    return frame.select([c for c in keep if c in frame.columns]).to_dicts()


def real_names(schedule_rows: list[Row] | None = None) -> frozenset[str]:
    """Every real player's (and, given schedules, coach's and referee's) name, casefolded."""
    players = nfl.load_players()
    out: set[str] = set()
    for col in ("display_name", "football_name"):
        if col in players.columns:
            out |= {n.casefold() for n in players[col].drop_nulls().to_list()}
    if {"first_name", "last_name"} <= set(players.columns):
        for first, last in players.select("first_name", "last_name").iter_rows():
            if first and last:
                out.add(f"{first} {last}".casefold())
    for row in schedule_rows or []:
        for key in ("home_coach", "away_coach", "referee"):
            if row.get(key):
                out.add(str(row[key]).casefold())
    return frozenset(out)
