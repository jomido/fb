"""nflverse rows to the stored source: every name and description removed. Pure.

What is kept: numbers and booleans (they cannot be names), text columns on an
explicit list (codes, enums, times), gsis ids ('*_player_id') and team codes
('*_team'). Everything else is dropped, so a new nflverse text column never
leaks in. Descriptions are read here, in memory, for a few keywords that
fields lack; only the resulting flags are kept.
"""

import hashlib
import json
import math
import re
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
})  # fmt: skip
SAFE_SUFFIXES = ("_player_id", "_team")

# Description keywords kept as flags (the text itself is never stored).
FLAGS = {
    "fb_injury": re.compile(r"\binjur", re.IGNORECASE),
    "fb_suspended": re.compile(r"\bsuspended\b", re.IGNORECASE),
    "fb_resumed": re.compile(r"\bresumed\b", re.IGNORECASE),
}


def _keep(key: str, value: Any) -> bool:
    if value is None or (isinstance(value, float) and math.isnan(value)):
        return False
    if isinstance(value, bool | int | float):
        return True
    return isinstance(value, str) and (key in SAFE_TEXT or key.endswith(SAFE_SUFFIXES))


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
