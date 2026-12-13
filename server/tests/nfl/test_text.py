from typing import Any

import pytest

from fb.nfl.models import Play
from fb.nfl.text import describe, pass_phrase, run_phrase, yards

TEAMS = {"LV": "Drovers", "CHI": "Thrushes"}


def play(**over: Any) -> Play:
    return Play(game_id="g", play_id=1, seq=1, posteam="LV", defteam="CHI", qtr=1, **over)


@pytest.mark.parametrize(
    ("n", "text"),
    [
        (0, "no gain"),
        (None, "no gain"),
        (1, "1 yard"),
        (7, "7 yards"),
        (-1, "a loss of 1 yard"),
        (-6, "a loss of 6 yards"),
    ],
)
def test_yards(n: int | None, text: str) -> None:
    assert yards(n) == text


def test_phrases() -> None:
    assert run_phrase("middle", None) == "up the middle"
    assert run_phrase("left", "end") == "around left end"
    assert run_phrase("right", None) == "to the right"
    assert run_phrase(None, None) == ""
    assert pass_phrase("deep", "left") == "deep to the left"
    assert pass_phrase("short", "middle") == "short over the middle"
    assert pass_phrase(None, None) == ""


CASES: list[tuple[dict[str, Any], dict[str, str], str]] = [
    (
        {
            "play_type": "run",
            "run_location": "right",
            "run_gap": "tackle",
            "yards_gained": 8,
            "first_down": True,
        },
        {"rusher": "H. Pebblehurst"},
        "H. Pebblehurst runs off right tackle for 8 yards. First down.",
    ),
    (
        {"play_type": "run", "qb_scramble": True, "yards_gained": 5},
        {"rusher": "L. Barleyford"},
        "L. Barleyford scrambles for 5 yards.",
    ),
    (
        {
            "play_type": "pass",
            "complete_pass": True,
            "pass_length": "short",
            "pass_location": "left",
            "yards_gained": 11,
        },
        {"passer": "L. Barleyford", "receiver": "B. Hazelworth"},
        "L. Barleyford hits B. Hazelworth short to the left for 11 yards.",
    ),
    (
        {"play_type": "pass", "pass_length": "deep", "pass_location": "right"},
        {"passer": "L. Barleyford", "receiver": "B. Hazelworth"},
        "L. Barleyford's pass deep to the right for B. Hazelworth falls incomplete.",
    ),
    (
        {"play_type": "pass", "sack": True, "yards_gained": -7},
        {"passer": "L. Barleyford", "sack": "C. Pikegarth"},
        "L. Barleyford is sacked by C. Pikegarth for a loss of 7 yards.",
    ),
    (
        {"play_type": "pass", "interception": True, "return_yards": 12, "pass_length": "deep"},
        {"passer": "L. Barleyford", "interception": "R. Orchardton"},
        "L. Barleyford throws deep and is intercepted by R. Orchardton! Returned 12 yards.",
    ),
    (
        {"play_type": "pass", "complete_pass": True, "yards_gained": 25, "touchdown": True},
        {"passer": "L. Barleyford", "receiver": "B. Hazelworth"},
        "L. Barleyford hits B. Hazelworth for 25 yards. Touchdown, Drovers!",
    ),
    (
        {"play_type": "pass", "interception": True, "touchdown": True},
        {"passer": "L. Barleyford", "interception": "R. Orchardton"},
        "L. Barleyford is intercepted by R. Orchardton! Touchdown, Thrushes!",
    ),
    (
        {"play_type": "run", "yards_gained": 2, "fumble": True, "fumble_lost": True},
        {"rusher": "H. Pebblehurst", "fumble_recovery_1": "D. Thatchford"},
        "H. Pebblehurst runs for 2 yards. Fumble! Recovered by D. Thatchford for the Thrushes.",
    ),
    (
        {"play_type": "kickoff", "kick_distance": 65, "touchback": True},
        {"kicker": "R. Yarrowgate"},
        "R. Yarrowgate kicks off 65 yards. Touchback.",
    ),
    (
        {"play_type": "kickoff", "kick_distance": 63, "return_yards": 24},
        {"kicker": "R. Yarrowgate", "kickoff_returner": "C. Lindenmore"},
        "R. Yarrowgate kicks off 63 yards. C. Lindenmore brings it back 24 yards.",
    ),
    (
        {"play_type": "punt", "kick_distance": 48, "return_yards": 6},
        {"punter": "B. Gillwood", "punt_returner": "C. Lindenmore"},
        "B. Gillwood punts 48 yards. C. Lindenmore returns it 6 yards.",
    ),
    (
        {"play_type": "field_goal", "kick_distance": 47, "field_goal_result": "made"},
        {"kicker": "R. Yarrowgate"},
        "R. Yarrowgate's 47-yard field goal attempt is good.",
    ),
    (
        {"play_type": "extra_point", "extra_point_result": "blocked"},
        {"kicker": "R. Yarrowgate"},
        "R. Yarrowgate's extra point is blocked.",
    ),
    (
        {"play_type": "pass", "two_point_conv_result": "success"},
        {"passer": "L. Barleyford", "receiver": "B. Hazelworth"},
        "Two-point try: L. Barleyford to B. Hazelworth, and it is good.",
    ),
    (
        {"play_type": "run", "two_point_conv_result": "failure"},
        {"rusher": "H. Pebblehurst"},
        "Two-point try: H. Pebblehurst, and it fails.",
    ),
    (
        {"play_type": "qb_spike", "qb_spike": True},
        {"passer": "L. Barleyford"},
        "L. Barleyford spikes it to stop the clock.",
    ),
    (
        {"play_type": "qb_kneel", "qb_kneel": True},
        {"rusher": "L. Barleyford"},
        "L. Barleyford takes a knee.",
    ),
    (
        {
            "play_type": "no_play",
            "play_type_nfl": "TIMEOUT",
            "timeout": True,
            "timeout_team": "CHI",
        },
        {},
        "Timeout, Thrushes.",
    ),
    (
        {
            "play_type": "no_play",
            "play_type_nfl": "PENALTY",
            "penalty": True,
            "penalty_team": "LV",
            "penalty_type": "False Start",
            "penalty_yards": 5,
        },
        {"penalty": "W. Mossley"},
        "Flag on the Drovers (W. Mossley): False Start, 5 yards. No play.",
    ),
    ({"play_type_nfl": "END_QUARTER", "qtr": 2}, {}, "That's the end of the first half."),
    ({"play_type_nfl": "END_QUARTER", "qtr": 3}, {}, "End of the third quarter."),
    ({"play_type_nfl": "END_GAME"}, {}, "That's the game."),
    ({"play_type_nfl": "GAME_START"}, {}, "We're under way."),
    ({"play_type": "run", "yards_gained": 3}, {}, "The ball carrier runs for 3 yards."),
]


@pytest.mark.parametrize(("fields", "who", "text"), CASES)
def test_describe(fields: dict[str, Any], who: dict[str, str], text: str) -> None:
    fields = dict(fields)
    qtr = fields.pop("qtr", 1)
    p = play(**fields)
    p.qtr = qtr
    assert describe(p, who, TEAMS) == text
