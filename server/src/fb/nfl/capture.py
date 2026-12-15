"""nflverse rows to the stored source: every name and description removed. Pure.

What is kept: numbers and booleans (they cannot be names), text columns on an
explicit list (codes, enums, times), gsis ids ('*_player_id') and team codes
('*_team'). Everything else is dropped, so a new nflverse text column never
leaks in. Descriptions are read here, in memory, for a few keywords that
fields lack; only the resulting flags are kept.

Participation (2016+) and FTN charting (2022+) are joined onto their play
first (`join`), under `part_` and `ftn_`, then cleaned the same way.
Participation's names and real jersey numbers are text off the list, so they
drop; its player lists are kept only when they are nothing but gsis ids
(`part_offense_players`, `part_defense_players`), in the same order as
`part_*_positions`. FTN's `'0'` and `0` mean 'not charted', not none.
"""

import hashlib
import json
import math
import re
from collections.abc import Sequence
from typing import Any

Row = dict[str, Any]

SAFE_TEXT = frozenset({
    "game_id", "old_game_id", "season_type", "game_date", "start_time", "time", "time_of_day",
    "end_clock_time", "yrdln", "side_of_field", "posteam", "defteam", "posteam_type",
    "play_type", "play_type_nfl", "pass_length", "pass_location", "run_location", "run_gap",
    "field_goal_result", "extra_point_result", "two_point_conv_result", "penalty_type",
    "replay_or_challenge_result", "game_half", "drive_start_transition", "drive_end_transition",
    "drive_real_start_time", "drive_game_clock_start", "drive_game_clock_end",
    "drive_time_of_possession", "drive_start_yard_line", "drive_end_yard_line", "end_yard_line",
    "series_result", "fixed_drive_result", "roof", "surface", "stadium_id", "location",
    # participation
    "part_offense_formation", "part_offense_personnel", "part_defense_personnel",
    "part_route", "part_defense_man_zone_type", "part_defense_coverage_type",
    "part_offense_positions", "part_defense_positions",
    # FTN charting
    "ftn_starting_hash", "ftn_qb_location", "ftn_read_thrown",
})  # fmt: skip
SAFE_SUFFIXES = ("_player_id", "_team")
ID_LISTS = frozenset({"part_offense_players", "part_defense_players"})
ID_LIST = re.compile(r"\d\d-\d{7}(;\d\d-\d{7})*")

# Join keys and bookkeeping: not kept from the joined sources.
_PART_SKIP = frozenset({"nflverse_game_id", "old_game_id", "play_id", "players_on_play"})
_FTN_SKIP = frozenset({
    "nflverse_game_id", "nflverse_play_id", "ftn_game_id", "ftn_play_id", "season", "week",
    "date_pulled",
})  # fmt: skip

# Description keywords kept as flags (the text itself is never stored).
FLAGS = {
    "fb_injury": re.compile(r"\binjur", re.IGNORECASE),
    "fb_suspended": re.compile(r"\bsuspended\b", re.IGNORECASE),
    "fb_resumed": re.compile(r"\bresumed\b", re.IGNORECASE),
    # How a kick at the posts missed, from the kicker's side (2023: all but 2 of 181 say).
    "fb_wide_left": re.compile(r"\bwide left\b", re.IGNORECASE),
    "fb_wide_right": re.compile(r"\bwide right\b", re.IGNORECASE),
    "fb_left_upright": re.compile(r"\bleft upright\b", re.IGNORECASE),
    "fb_right_upright": re.compile(r"\bright upright\b", re.IGNORECASE),
    "fb_crossbar": re.compile(r"\bcrossbar\b", re.IGNORECASE),
    "fb_short": re.compile(r"\bno good, short\b", re.IGNORECASE),
    # A kick off the returner's hands, not a fumble on the run.
    "fb_muff": re.compile(r"\bmuff", re.IGNORECASE),
}


def _keep(key: str, value: Any) -> bool:
    if value is None or (isinstance(value, float) and math.isnan(value)):
        return False
    if isinstance(value, bool | int | float):
        return True
    if not isinstance(value, str):
        return False
    if key in ID_LISTS:
        return ID_LIST.fullmatch(value) is not None
    return key in SAFE_TEXT or key.endswith(SAFE_SUFFIXES)


def join(pbp: list[Row], participation: Sequence[Row] = (), ftn: Sequence[Row] = ()) -> list[Row]:
    """Each play-by-play row with its participation and FTN columns added
    (`part_*`, `ftn_*`), matched on game and play. Rows without a match are
    unchanged. Cleaning comes after, in `clean_row`."""

    def key(game: Any, play: Any) -> tuple[str, int] | None:
        return None if game is None or play is None else (str(game), int(float(play)))

    part = {
        k: {f"part_{c}": v for c, v in r.items() if c not in _PART_SKIP}
        for r in participation
        if (k := key(r.get("nflverse_game_id"), r.get("play_id")))
    }
    charted = {
        k: {f"ftn_{c.removeprefix('is_')}": v for c, v in r.items() if c not in _FTN_SKIP}
        for r in ftn
        if (k := key(r.get("nflverse_game_id"), r.get("nflverse_play_id")))
    }
    out = []
    for r in pbp:
        k = key(r.get("game_id"), r.get("play_id"))
        out.append(r | part.get(k, {}) | charted.get(k, {}) if k else r)
    return out


def clean_row(row: Row) -> Row:
    out = {k: v for k, v in row.items() if _keep(k, v)}
    desc = row.get("desc")
    if isinstance(desc, str):
        out |= {flag: 1 for flag, pattern in FLAGS.items() if pattern.search(desc)}
    return out


def source_rows(rows: list[Row], game_id: str) -> list[Row]:
    """A game's rows, cleaned, in nflverse order."""
    mine = [r for r in rows if r.get("game_id") == game_id]
    return [clean_row(r) for r in sorted(mine, key=lambda r: float(r["play_id"]))]


def digest(rows: list[Row]) -> str:
    text = json.dumps(rows, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(text.encode()).hexdigest()
