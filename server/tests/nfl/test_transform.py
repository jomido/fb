from datetime import UTC, datetime

from fb.nfl.transform import catalog_game, clock_seconds, game_plays, person_key, wallclock
from tests.nfl.fixtures import pbp_rows, schedule_row


def test_person_key_is_stable_opaque_and_case_blind() -> None:
    key = person_key("coach", "Quincy Coachname")
    assert key == person_key("coach", "  quincy COACHNAME ")
    assert key.startswith("coach:") and "coachname" not in key.casefold()


def test_catalog_game_maps_franchises_and_drops_names() -> None:
    g = catalog_game(schedule_row())
    assert (g.away, g.away_code, g.home) == ("LV", "OAK", "CHI")
    assert g.wind is None and g.temp == 55 and g.overtime is False
    assert g.home_coach == person_key("coach", "Otto Homecoach")
    assert g.referee == person_key("ref", "Ulysses Refname")
    assert "name" not in str(g.model_dump()).casefold()


def test_clock_and_wallclock() -> None:
    assert clock_seconds("14:56") == 896
    assert clock_seconds(None) is None
    assert wallclock("2019-10-06T13:02:38Z") == datetime(2019, 10, 6, 13, 2, 38, tzinfo=UTC)


def test_game_plays_orders_and_extracts_participants() -> None:
    plays, parts = game_plays(list(reversed(pbp_rows())))
    assert [p.play_id for p in plays[:3]] == [1, 21, 41]
    assert [p.seq for p in plays] == list(range(len(plays)))
    run = plays[2]
    assert (run.posteam, run.defteam, run.yards_gained, run.clock) == ("LV", "CHI", 3, 900)
    assert (run.home_timeouts, run.away_timeouts, run.home_score) == (3, 3, 0)
    assert run.end_wallclock is not None and run.wallclock is not None
    assert run.epa is None and run.touchdown is False
    assert {(p.role, p.person_id) for p in parts if p.play_id in (21, 41)} == {
        ("kickoff_returner", "00-0000003"),
        ("rusher", "00-0000001"),
        ("solo_tackle_1", "00-0000002"),
    }


def test_flags_from_the_capture() -> None:
    (p,), _ = game_plays([{"game_id": "g", "play_id": 1, "fb_injury": 1, "fb_resumed": 1}])
    assert (p.injury, p.resumed, p.suspended) == (True, True, False)
