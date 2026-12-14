"""nflverse via nflreadpy: the only module that touches the network.

Real names exist here only in memory, to build the `banned` set that keeps
fictional names from ever equalling a real one. Nothing from here is stored
except through transform.py, which drops names.

**Downloads are kept until asked for again.** nflreadpy's file cache (the
user cache dir; a season's play-by-play is ~30 MB) never expires here: a
command reads what it has, and only `fb refresh` downloads again
(`refreshing`). A ledger beside the cache (`fb-sources.json`) records when
each source (`pbp 2019`, `schedules`...) was last downloaded; `stale` names
those read in this run that are older than STALE_DAYS, for a warning.
"""

import json
import time
from collections.abc import Callable, Generator, Mapping
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import nflreadpy as nfl
import polars as pl
from nflreadpy.config import get_config, update_config

Row = dict[str, Any]

STALE_DAYS = 30
DAY = 86400.0
# A cache that never expires on its own (a century, in seconds).
NEVER = int(100 * 365 * DAY)

update_config(cache_mode="filesystem", verbose=False, cache_duration=NEVER)

LEDGER = "fb-sources.json"
_read: set[str] = set()  # sources read in this run


def _ledger_path() -> Path:
    return get_config().cache_dir / LEDGER


def ledger() -> dict[str, float]:
    """When each source was last downloaded (epoch seconds)."""
    path = _ledger_path()
    return json.loads(path.read_text()) if path.exists() else {}


def _cached_mtimes() -> list[float]:
    d = get_config().cache_dir
    return [f.stat().st_mtime for f in d.glob("*.parquet")] if d.exists() else []


def _fetch(name: str, load: Callable[[], pl.DataFrame]) -> pl.DataFrame:
    """Load a source, noting in the ledger when it was really downloaded: a read
    that wrote a cache file. One cached before the ledger existed is dated by the
    oldest cache file, so it errs toward a warning."""
    start = time.time()
    frame = load()
    _read.add(name)
    seen = ledger()
    mtimes = _cached_mtimes()
    if any(m >= start for m in mtimes):
        seen[name] = time.time()
    elif name not in seen:
        seen[name] = min(mtimes, default=time.time())
    else:
        return frame
    path = _ledger_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(seen, indent=1, sort_keys=True) + "\n")
    return frame


def stale_of(
    seen: Mapping[str, float], names: set[str], now: float, days: int = STALE_DAYS
) -> list[tuple[str, int]]:
    """The sources among `names` last downloaded more than `days` ago, with their
    age in whole days, oldest first. Pure."""
    aged = [(n, int((now - seen[n]) // DAY)) for n in names if n in seen]
    return sorted(((n, d) for n, d in aged if d > days), key=lambda x: (-x[1], x[0]))


def stale() -> list[tuple[str, int]]:
    """The sources read in this run that are older than STALE_DAYS."""
    return stale_of(ledger(), _read, time.time())


@contextmanager
def refreshing() -> Generator[None]:
    """Inside, every load downloads again (and re-caches) whatever it reads."""
    update_config(cache_duration=0)
    try:
        yield
    finally:
        update_config(cache_duration=NEVER)


def seasons_of(seen: Mapping[str, float]) -> list[int]:
    """The seasons a ledger has any source for (`pbp 2019` -> 2019). Pure."""
    return sorted({int(n.rsplit(" ", 1)[1]) for n in seen if n.rsplit(" ", 1)[-1].isdigit()})


def refresh(seasons: list[int]) -> list[str]:
    """Download again everything a command reads: schedules, teams, players and,
    for each season, play-by-play, participation, FTN and rosters. Returns the
    sources fetched."""
    before = set(_read)
    _read.clear()
    with refreshing():
        schedules()
        real_teams()
        real_names()
        for season in seasons:
            season_rows(season)
            roster(season)
    fetched = sorted(_read)
    _read.update(before)
    return fetched


def schedules() -> list[Row]:
    return _fetch("schedules", nfl.load_schedules).to_dicts()


def _pbp(season: int) -> pl.DataFrame:
    return _fetch(f"pbp {season}", lambda: nfl.load_pbp([season]))


def season_pbp(season: int) -> list[Row]:
    return _pbp(season).to_dicts()


def game_pbp(season: int, game_id: str) -> list[Row]:
    return _pbp(season).filter(pl.col("game_id") == game_id).to_dicts()


PARTICIPATION_FROM = 2016
FTN_FROM = 2022


def season_participation(season: int) -> list[Row]:
    """Who was on the field and the charted look, per play (2016+; names
    included here, dropped by capture)."""
    if season < PARTICIPATION_FROM:
        return []
    return _fetch(f"participation {season}", lambda: nfl.load_participation([season])).to_dicts()


def season_ftn(season: int) -> list[Row]:
    """FTN charting per play (2022+; CC-BY-SA, credited in help and the README)."""
    if season < FTN_FROM:
        return []
    return _fetch(f"ftn {season}", lambda: nfl.load_ftn_charting([season])).to_dicts()


def season_rows(season: int) -> list[Row]:
    """A whole season's play-by-play with participation and FTN joined (capture.join)."""
    from fb.nfl import capture

    return capture.join(season_pbp(season), season_participation(season), season_ftn(season))


def real_teams() -> dict[str, list[tuple[str, str, str]]]:
    """Each franchise's real (city, nickname, code), every era (in memory only)."""
    from fb.nfl.franchises import FRANCHISES, franchise_of

    out: dict[str, list[tuple[str, str, str]]] = {k: [] for k in FRANCHISES}
    teams = _fetch("teams", nfl.load_teams)
    for t in teams.select("team_abbr", "team_name", "team_nick").iter_rows():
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
    name = f"roster {season}"
    try:
        frame = _fetch(name, lambda: nfl.load_rosters_weekly([season]))
    except Exception:
        frame = _fetch(name, lambda: nfl.load_rosters([season])).with_columns(
            pl.lit(None).alias("week")
        )
    return frame.select([c for c in keep if c in frame.columns]).to_dicts()


def real_names(schedule_rows: list[Row] | None = None) -> frozenset[str]:
    """Every real player's (and, given schedules, coach's and referee's) name, casefolded."""
    players = _fetch("players", nfl.load_players)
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
