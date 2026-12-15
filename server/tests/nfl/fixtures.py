"""nflverse-shaped rows for tests. The names are planted: they must never reach the DB.

`pbp_rows` is one whole synthetic game that fits the build method: four
quarters, a halftime, a late-listed timeout in Q1 and Q4, a pre-snap foul, the
two-minute warning reached both ways (Q2: the clock ran on to 2:00; Q4: a play
was live at 2:00), and a final score of home 10, away 15.
"""

from datetime import UTC, datetime, timedelta
from typing import Any

from fb.nfl import build, capture, transform
from fb.nfl.franchises import FRANCHISES
from fb.nfl.models import Franchise
from fb.nfl.timeline import Timeline

REAL_NAMES = ("Zedediah Realname", "Quincy Coachname", "Ulysses Refname", "Otto Homecoach")
GAME = "2019_05_OAK_CHI"
T0 = datetime(2019, 10, 6, 17, 2, 38, 250000, tzinfo=UTC)
PLANTED = "(14:56) 6-Z.Realname right tackle for 3 yards"

# (qtr, clock, at, live seconds, play_type_nfl, play_type, fields).
# Score and timeouts are what they are after the row; fields may set them.
_SCRIPT: list[tuple[int, str, float | None, float | None, str, str | None, dict[str, Any]]] = [
    (1, "15:00", None, None, "GAME_START", None, {}),
    # Kicks the kicking team gets back: onside kicks, drawn (pbp_rows(undrawn=True): deep
    # kicks, not drawn yet).
    (1, "15:00", 0, 6, "KICK_OFF", "kickoff", {"pos": "OAK", "kick_distance": 50,
        "own_kickoff_recovery": 1, "kickoff_returner_player_id": "00-0000003"}),
    (1, "15:00", 40, 5, "RUSH", "run", {"pos": "OAK", "down": 1, "ydstogo": 10,
        "yardline_100": 75, "yards_gained": 3, "rusher_player_id": "00-0000001",
        "rusher_player_name": "Z.Realname", "fantasy_player_id": "00-0000001",
        "solo_tackle_1_player_id": "00-0000002", "passer_player_id": None, "epa": float("nan")}),
    (1, "14:20", 80, 6, "PASS", "pass", {"pos": "OAK", "yards_gained": 72, "touchdown": 1,
        "complete_pass": 1, "passer_player_id": "00-0000005",
        "receiver_player_id": "00-0000001", "score": (0, 6)}),
    (1, "14:14", 150, 3, "XP_KICK", "extra_point", {"pos": "OAK",
        "extra_point_result": "good", "kicker_player_id": "00-0000006", "score": (0, 7)}),
    (1, "14:14", 200, 6, "KICK_OFF", "kickoff", {"pos": "CHI", "touchback": 1}),
    (1, "14:14", 240, 5, "RUSH", "run", {"pos": "CHI", "yards_gained": 4}),
    # The timeout below happened before this pass; nflverse lists it after.
    (1, "14:00", 330, 6, "PASS", "pass", {"pos": "CHI", "incomplete_pass": 1, "to": (2, 3)}),
    (1, "14:00", 256, None, "TIMEOUT", None, {"timeout": 1, "timeout_team": "CHI"}),
    (1, "14:00", 370, 5, "RUSH", "run", {"pos": "CHI", "yards_gained": 2}),
    (1, "0:30", 1182, 8, "PUNT", "punt", {"pos": "CHI"}),
    (1, "0:22", 1222, 5, "RUSH", "run", {"pos": "OAK", "yards_gained": 1}),
    (1, "0:00", None, None, "END_QUARTER", None, {}),
    (2, "15:00", 1364, 5, "RUSH", "run", {"pos": "CHI", "yards_gained": 6}),
    (2, "2:10", 2136, 5, "PASS", "pass", {"pos": "CHI", "complete_pass": 1, "yards_gained": 9}),
    (2, "2:00", 2290, None, "PENALTY", "no_play", {"pos": "CHI", "penalty": 1,
        "penalty_team": "CHI", "penalty_type": "False Start", "penalty_yards": 5}),
    (2, "2:00", 2330, 5, "FIELD_GOAL", "field_goal", {"pos": "CHI",
        "field_goal_result": "made", "kicker_player_id": "00-0000007", "score": (3, 7)}),
    (2, "1:55", 2400, 6, "KICK_OFF", "kickoff", {"pos": "OAK", "touchback": 1}),
    (2, "1:55", 2440, 4, "RUSH", "qb_kneel", {"pos": "OAK", "qb_kneel": 1}),
    (2, "0:00", None, None, "END_QUARTER", None, {}),
    (3, "15:00", 3335, 6, "KICK_OFF", "kickoff", {"pos": "CHI", "kick_distance": 50,
        "own_kickoff_recovery": 1, "to": (3, 3)}),
    (3, "15:00", 3375, 8, "PASS", "pass", {"pos": "CHI", "touchdown": 1, "complete_pass": 1,
        "yards_gained": 75, "score": (9, 7)}),
    (3, "14:52", 3445, 3, "XP_KICK", "extra_point", {"pos": "CHI",
        "extra_point_result": "good", "score": (10, 7)}),
    (3, "14:52", 3495, 6, "KICK_OFF", "kickoff", {"pos": "OAK", "touchback": 1}),
    (3, "14:52", 3535, 5, "RUSH", "run", {"pos": "OAK", "yards_gained": 5}),
    (3, "0:20", 4409, 5, "PASS", "pass", {"pos": "OAK", "touchdown": 1, "complete_pass": 1,
        "yards_gained": 20, "score": (10, 13)}),
    (3, "0:15", 4470, 3, "PAT2", "pass", {"pos": "OAK", "two_point_conv_result": "success",
        "score": (10, 15)}),
    (3, "0:15", 4520, 6, "KICK_OFF", "kickoff", {"pos": "CHI", "return_yards": 20}),
    (3, "0:09", 4560, 5, "RUSH", "run", {"pos": "CHI", "yards_gained": 2}),
    (3, "0:00", None, None, "END_QUARTER", None, {}),
    (4, "15:00", 4689, 5, "RUSH", "run", {"pos": "CHI", "yards_gained": 3}),
    (4, "2:03", 5469, 7, "PASS", "pass", {"pos": "CHI", "complete_pass": 1, "yards_gained": 8}),
    (4, "1:56", 5600, 5, "SACK", "pass", {"pos": "CHI", "sack": 1, "yards_gained": -7}),
    # The timeout below happened before this run; nflverse lists it after.
    (4, "1:51", 5700, 5, "RUSH", "run", {"pos": "CHI", "yards_gained": 1, "to": (3, 2)}),
    (4, "1:51", 5606, None, "TIMEOUT", None, {"timeout": 1, "timeout_team": "OAK"}),
    (4, "1:11", 5740, 3, "RUSH", "qb_kneel", {"pos": "OAK", "qb_kneel": 1}),
    (4, "0:31", 5780, 3, "RUSH", "qb_kneel", {"pos": "OAK", "qb_kneel": 1}),
    (4, "0:00", None, None, "END_GAME", None, {}),
]  # fmt: skip

FINAL = (10, 15)  # (home, away)


def iso(t: datetime) -> str:
    return t.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def pbp_rows(game_id: str = GAME, undrawn: bool = False) -> list[dict[str, Any]]:
    """The game's rows; `undrawn`: its two kicks the kicking team gets back are deep kicks,
    downs the method does not draw yet (a game with them can't be selected)."""
    score, timeouts = (0, 0), (3, 3)
    rows: list[dict[str, Any]] = []
    for i, (qtr, clock, at, live, nfl, kind, fields) in enumerate(_SCRIPT):
        f = dict(fields)
        score = f.pop("score", score)
        timeouts = f.pop("to", timeouts)
        pos = f.pop("pos", None)
        row: dict[str, Any] = {
            "game_id": game_id,
            "play_id": float(i * 20 + 1),
            "qtr": float(qtr),
            "time": clock,
            "play_type_nfl": nfl,
            "play_type": kind,
            "desc": PLANTED,
            "home_team": "CHI",
            "away_team": "OAK",
            "total_home_score": float(score[0]),
            "total_away_score": float(score[1]),
            "home_timeouts_remaining": float(timeouts[0]),
            "away_timeouts_remaining": float(timeouts[1]),
        }
        if at is not None:
            row["time_of_day"] = iso(T0 + timedelta(seconds=at))
            if live is not None:
                row["end_clock_time"] = iso(T0 + timedelta(seconds=at + live))
        if pos is not None:
            row |= {"posteam": pos, "defteam": "CHI" if pos == "OAK" else "OAK"}
        if f.get("own_kickoff_recovery") and not undrawn:
            f["kick_distance"] = 12  # an onside kick
        rows.append(row | f)
    return rows


def schedule_row(**over: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "game_id": GAME,
        "season": 2019,
        "game_type": "REG",
        "week": 5,
        "gameday": "2019-10-06",
        "gametime": "13:00",
        "away_team": "OAK",
        "away_score": FINAL[1],
        "home_team": "CHI",
        "home_score": FINAL[0],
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


def roster_rows() -> list[dict[str, Any]]:
    return [
        {"season": 2019, "week": 5, "team": "OAK", "position": "RB", "gsis_id": "00-0000001",
         "full_name": "Zedediah Realname", "height": 71.0, "weight": 215},
        {"season": 2019, "week": 5, "team": "CHI", "position": "LB", "gsis_id": "00-0000002",
         "full_name": "Zedediah Realname"},
        {"season": 2019, "week": 5, "team": "OAK", "position": "RB", "gsis_id": "00-0000004",
         "status": "ACT"},
        # Practice squad: on the roster only because he plays (returns the kickoff).
        {"season": 2019, "week": 5, "team": "OAK", "position": "WR", "gsis_id": "00-0000003",
         "status": "DEV"},
        # Cut that week, and not in the game.
        {"season": 2019, "week": 5, "team": "CHI", "position": "CB", "gsis_id": "00-0000012",
         "status": "CUT"},
        {"season": 2019, "week": 6, "team": "OAK", "position": "QB", "gsis_id": "00-0000009"},
        {"season": 2019, "week": 5, "team": "GB", "position": "QB", "gsis_id": "00-0000010"},
    ]  # fmt: skip


def participation_rows(game_id: str = GAME) -> list[dict[str, Any]]:
    """nflverse participation for the first run (play 21), names and real numbers planted."""
    return [{
        "nflverse_game_id": game_id, "old_game_id": "2019100600", "play_id": 21.0,
        "possession_team": "OAK", "offense_formation": "SHOTGUN",
        "offense_personnel": "1 RB, 1 TE, 3 WR", "defense_personnel": "4 DL, 2 LB, 5 DB",
        "defenders_in_box": 6, "number_of_pass_rushers": None,
        "players_on_play": "00-0000001;00-0000002;00-0000011",
        "offense_players": "00-0000001;00-0000011", "defense_players": "00-0000002",
        "n_offense": 2, "n_defense": 1, "time_to_throw": None, "was_pressure": False,
        "route": "", "defense_man_zone_type": "ZONE_COVERAGE",
        "defense_coverage_type": "COVER_3", "offense_positions": "RB;QB",
        "defense_positions": "ILB", "offense_names": "Zedediah Realname;Quincy Coachname",
        "defense_names": "Otto Homecoach", "offense_numbers": "28;4", "defense_numbers": "54",
    }]  # fmt: skip


def ftn_rows(game_id: str = GAME) -> list[dict[str, Any]]:
    """FTN charting for the first run (play 21)."""
    return [{
        "ftn_game_id": 6164, "nflverse_game_id": game_id, "season": 2019, "week": 5,
        "ftn_play_id": 1009771, "nflverse_play_id": 21, "starting_hash": "L",
        "qb_location": "S", "n_offense_backfield": 1, "n_defense_box": 6,
        "is_play_action": False, "is_rpo": True, "n_blitzers": 0, "read_thrown": "0",
        "date_pulled": datetime(2024, 9, 6, tzinfo=UTC),
    }]  # fmt: skip


def timeline(undrawn: bool = False) -> Timeline:
    """The fixture game, built in memory with placeholder names (pbp_rows' `undrawn`)."""
    game = transform.catalog_game(schedule_row()).model_copy(update={"ref": "ref123"})
    teams = {k: Franchise(key=k, city=f"C{k}", nickname=f"N{k}", abbr=k) for k in FRANCHISES}
    result = build.build(
        game,
        capture.source_rows(pbp_rows(undrawn=undrawn), GAME),
        teams,
        None,
        lambda _: ("A Bee", "A. Bee"),
    )
    assert isinstance(result, build.Built), result
    return result.timeline


class Wall:
    """A settable real-time clock for the server: `at` seconds after a fixed instant."""

    START = datetime(2026, 1, 1, tzinfo=UTC)

    def __init__(self, at: float = 0.0) -> None:
        self.at = at

    def __call__(self) -> datetime:
        return self.START + timedelta(seconds=self.at)
