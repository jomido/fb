"""nflverse-shaped rows for tests. The names are planted: they must never reach the DB."""

from typing import Any

REAL_NAMES = ("Zedediah Realname", "Quincy Coachname", "Ulysses Refname", "Otto Homecoach")


def schedule_row(**over: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "game_id": "2019_05_OAK_CHI",
        "season": 2019,
        "game_type": "REG",
        "week": 5,
        "gameday": "2019-10-06",
        "gametime": "13:00",
        "away_team": "OAK",
        "away_score": 24,
        "home_team": "CHI",
        "home_score": 21,
        "overtime": 0,
        "spread_line": 5.5,
        "total_line": 40.5,
        "div_game": 0,
        "roof": "outdoors",
        "surface": "grass",
        "temp": 55,
        "wind": float("nan"),
        "stadium_id": "LON00",
        "stadium": "Real Famous Stadium",
        "home_coach": "Otto Homecoach",
        "away_coach": "Quincy Coachname",
        "referee": "Ulysses Refname",
        "home_qb_name": "Zedediah Realname",
        "away_qb_name": "Zedediah Realname",
    }
    return row | over


def pbp_rows(game_id: str = "2019_05_OAK_CHI") -> list[dict[str, Any]]:
    base = {"game_id": game_id, "desc": "(14:56) 6-Z.Realname right tackle for 3 yards"}
    return [
        base | {"play_id": 1.0, "qtr": 1.0, "time": "15:00", "play_type": None},
        base
        | {
            "play_id": 63.0,
            "qtr": 1.0,
            "time": "14:56",
            "time_of_day": "2019-10-06T13:03:24.483Z",
            "down": 1.0,
            "ydstogo": 10.0,
            "yardline_100": 75.0,
            "posteam": "OAK",
            "defteam": "CHI",
            "play_type": "run",
            "yards_gained": 3.0,
            "rusher_player_id": "00-0000001",
            "rusher_player_name": "Z.Realname",
            "fantasy_player_id": "00-0000001",
            "solo_tackle_1_player_id": "00-0000002",
            "passer_player_id": None,
            "touchdown": 0.0,
            "epa": float("nan"),
        },
        base
        | {
            "play_id": 40.0,
            "qtr": 1.0,
            "time": "15:00",
            "time_of_day": "2019-10-06T13:02:38Z",
            "posteam": "OAK",
            "defteam": "CHI",
            "play_type": "kickoff",
            "kickoff_returner_player_id": "00-0000003",
        },
    ]


def roster_rows() -> list[dict[str, Any]]:
    return [
        {"season": 2019, "week": 5, "team": "OAK", "position": "RB", "gsis_id": "00-0000001",
         "full_name": "Zedediah Realname"},
        {"season": 2019, "week": 5, "team": "CHI", "position": "LB", "gsis_id": "00-0000002",
         "full_name": "Zedediah Realname"},
        {"season": 2019, "week": 5, "team": "OAK", "position": "RB", "gsis_id": "00-0000004"},
        {"season": 2019, "week": 6, "team": "OAK", "position": "QB", "gsis_id": "00-0000009"},
        {"season": 2019, "week": 5, "team": "GB", "position": "QB", "gsis_id": "00-0000010"},
    ]  # fmt: skip
