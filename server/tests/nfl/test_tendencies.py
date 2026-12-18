"""Team tendencies: counts by situation and kind, blended with the league."""

from typing import Any

import pytest

from fb.nfl import evidence
from fb.nfl.tendencies import ERA, LEAGUE, era, kind, measure, shares, situation


def row(**over: Any) -> dict[str, Any]:
    return {
        "posteam": "OAK", "defteam": "CHI", "down": 1.0, "ydstogo": 10.0,
        "yardline_100": 60.0, "play_type": "run", "shotgun": 0.0, "no_huddle": 0.0,
    } | over  # fmt: skip


def test_situations() -> None:
    assert situation(1, 10, 60) == "early"
    assert situation(3, 1, 60) == "short"
    assert situation(1, 10, 2) == "short"  # at the goal line
    assert situation(3, 8, 60) == "long"
    assert situation(2, 8, 60) == "early"


def test_kinds() -> None:
    assert kind(row()) == "run"
    assert kind(row(play_type="pass")) == "pass"
    assert kind(row(qb_scramble=1.0)) == "pass"  # a scramble began as a dropback
    assert kind(row(play_type="qb_kneel", qb_kneel=1.0)) is None
    assert kind(row(play_type="no_play")) is None


def test_both_eras_of_personnel_read_the_same() -> None:
    assert evidence.offense_personnel("1 RB, 1 TE, 3 WR") == "11"
    assert evidence.offense_personnel("1 C, 2 G, 1 QB, 1 RB, 2 T, 1 TE, 3 WR") == "11"
    assert evidence.offense_personnel("6 OL, 2 RB, 0 TE, 2 WR") == "20"
    assert evidence.linemen("6 OL, 2 RB, 0 TE, 2 WR") == 6
    assert evidence.linemen("1 RB, 1 TE, 3 WR") == 5
    assert evidence.linemen("1 C, 2 G, 1 QB, 1 RB, 3 T, 1 TE, 2 WR") == 6
    assert evidence.defense_personnel("4 DL, 2 LB, 5 DB") == "4-2-5"
    assert evidence.defense_personnel("2 CB, 2 DE, 1 DT, 1 FS, 2 ILB, 1 OLB, 1 SS, 1 NT") == "4-3-4"
    assert evidence.offense_personnel(None) is None and evidence.defense_personnel("") is None


def test_the_quarterback_alignment_in_every_era() -> None:
    assert evidence.alignment({"part_offense_formation": "UNDER CENTER"}) == "under center"
    assert evidence.alignment({"part_offense_formation": "PISTOL", "shotgun": 1}) == "pistol"
    assert evidence.alignment({"part_offense_formation": "I_FORM", "shotgun": 0}) == "under center"
    assert evidence.alignment({"part_offense_formation": "EMPTY", "shotgun": 0}) == "shotgun"
    assert evidence.alignment({"ftn_qb_location": "P", "shotgun": 1}) == "pistol"
    assert evidence.alignment({"shotgun": 1}) == "shotgun"
    assert evidence.alignment({}) is None


def test_measure_counts_each_team_and_the_league() -> None:
    rows = [
        row(part_offense_personnel="1 RB, 2 TE, 2 WR", run_location="left", run_gap="tackle",
            part_defense_personnel="4 DL, 3 LB, 4 DB", part_defenders_in_box=8),
        row(part_offense_personnel="1 RB, 1 TE, 3 WR", run_location="middle"),
        row(play_type="pass", down=3.0, ydstogo=9.0, shotgun=1.0, pass_length="deep",
            pass_location="left", part_defense_coverage_type="COVER_3",
            part_defense_man_zone_type="ZONE_COVERAGE", part_number_of_pass_rushers=4,
            part_was_pressure=1.0, ftn_n_blitzers=1, ftn_motion=True, ftn_play_action=True),
        row(posteam="CHI", defteam="OAK", play_type="pass"),
        row(posteam=None),  # no team: not counted
        row(play_type="qb_kneel", qb_kneel=1.0),  # not a run or a pass: not counted
    ]  # fmt: skip
    styles = measure(rows)
    oak, chi, nfl = styles["LV"], styles["CHI"], styles[LEAGUE]  # franchise keys
    assert oak["off.personnel|early|run"] == {"11": 1, "12": 1}
    assert oak["off.run|early|run"] == {"left tackle": 1, "middle": 1}
    assert oak["off.formation|early|run"] == {"under center": 2}
    assert oak["off.formation|long|pass"] == {"shotgun": 1}
    assert oak["off.pass|long|pass"] == {"deep left": 1}
    assert oak["off.concept|long|pass"] == {"play action": 1}
    assert chi["def.personnel|early|run"] == {"4-3-4": 1} and chi["def.box|early|run"] == {"8": 1}
    assert chi["def.coverage|long|pass"] == {"cover 3": 1} and chi["def.man|long|pass"] == {
        "zone": 1
    }
    assert chi["def.rushers|long|pass"] == {"4": 1} and chi["def.blitzers|long|pass"] == {"1": 1}
    assert chi["def.pressure|long|pass"] == {"yes": 1}
    assert not any(".set|" in k for k in oak)  # the set (2016-22 only) is not measured
    assert chi["off.formation|early|pass"] == {"under center": 1}
    assert nfl["off.formation|early|run"] == {"under center": 2}
    assert nfl["off.formation|early|pass"] == {"under center": 1}


def test_shares_pull_a_thin_team_toward_the_league() -> None:
    league = {"k": {"11": 70, "12": 30}}
    assert shares({}, league, "k") == pytest.approx({"11": 0.7, "12": 0.3})
    thin = shares({"k": {"12": 3}}, league, "k", weight=30)
    assert thin["12"] == pytest.approx((3 + 9) / 33)
    heavy = shares({"k": {"12": 3000}}, league, "k", weight=30)
    assert heavy["12"] > 0.99
    assert shares({}, {}, "nothing") == {}


def test_a_season_without_a_source_falls_back_to_the_era() -> None:
    key = "def.coverage|early|pass"
    assert key in ERA, "era.json is missing or stale: run `fb tendencies --era`"
    fallback = shares({}, {}, key)
    assert fallback and abs(sum(fallback.values()) - 1) < 1e-9


def test_era_takes_ftn_features_from_the_ftn_season() -> None:
    old = {"def.coverage|early|pass": {"cover 3": 5}, "def.blitzers|long|pass": {"0": 1}}
    new = {"def.coverage|early|pass": {"cover 1": 9}, "def.blitzers|long|pass": {"2": 4}}
    assert era(old, new) == {
        "def.blitzers|long|pass": {"2": 4},
        "def.coverage|early|pass": {"cover 3": 5},
    }
