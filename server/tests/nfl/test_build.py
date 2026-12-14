"""The builder: the clock explained from the data, and data that doesn't fit refused."""

from datetime import timedelta
from typing import Any

import pytest

from fb.nfl import build, capture, transform
from fb.nfl.franchises import FRANCHISES
from fb.nfl.models import Franchise, Play
from fb.nfl.timeline import ClockMoment, DowntimeMoment, PlayMoment, Timeline
from tests.nfl.fixtures import GAME, T0, iso, pbp_rows, schedule_row, timeline

Row = dict[str, Any]
TEAMS = {k: Franchise(key=k, city=f"C{k}", nickname=f"N{k}", abbr=k) for k in FRANCHISES}


def attempt(rows: list[Row], **schedule: Any) -> build.Built | build.Failed:
    game = transform.catalog_game(schedule_row(**schedule)).model_copy(update={"ref": "r"})
    return build.build(
        game, capture.source_rows(rows, GAME), TEAMS, None, lambda _: ("A Bee", "A. Bee")
    )


def built(rows: list[Row], **schedule: Any) -> Timeline:
    result = attempt(rows, **schedule)
    assert isinstance(result, build.Built), result
    return result.timeline


def failure(rows: list[Row], **schedule: Any) -> str:
    result = attempt(rows, **schedule)
    assert isinstance(result, build.Failed), "expected the build to fail"
    return result.errors[0]


def row(rows: list[Row], qtr: int, clock: str, nfl: str) -> Row:
    (found,) = [
        r for r in rows if r["qtr"] == qtr and r["time"] == clock and r["play_type_nfl"] == nfl
    ]
    return found


def at(seconds: float) -> str:
    return iso(T0 + timedelta(seconds=seconds))


def test_the_fixture_game_builds_without_warnings() -> None:
    t = timeline()
    assert t.version == build.VERSION and t.warnings == []
    assert len(t.plays) == len(pbp_rows())
    last = t.plays[-1]
    assert (last.kind, last.home_score, last.away_score) == ("end_game", 10, 15)
    assert t.end == 5811.0  # the last kneel at 5780, then 31 clock-seconds run out


def test_a_late_listed_timeout_goes_where_it_happened() -> None:
    kinds = [p.kind for p in timeline().plays[5:9]]
    assert kinds == ["kick_off", "rush", "timeout", "pass"]
    to = timeline().plays[7]
    assert (to.home_timeouts, to.away_timeouts) == (2, 3)


def test_breaks() -> None:
    got = [(b.kind, b.side, round(b.start), round(b.end)) for b in timeline().breaks]
    assert got == [
        ("timeout", "home", 256, 330),
        ("quarter", None, 1244, 1364),
        ("two_minute_warning", None, 2146, 2290),  # the clock ran on to 2:00
        ("halftime", None, 2555, 3335),
        ("quarter", None, 4569, 4689),
        ("two_minute_warning", None, 5476, 5600),  # a play was live at 2:00: its end
        ("timeout", "away", 5606, 5700),
    ]


def test_the_clock_runs_during_plays_and_before_snaps() -> None:
    spans = [(round(s.start), round(s.end), s.clock_from, s.clock_to) for s in timeline().clock]
    assert (40, 80, 900, 860) in spans  # one run, snap to snap
    assert (80, 86, 860, 854) in spans  # the touchdown: only while live
    assert (1182, 1190, 30, 22) in spans  # the punt
    assert (1222, 1244, 22, 0) in spans  # runs out: the quarter ends where the clock does
    assert (5469, 5476, 123, 116) in spans  # live through 2:00, stopped at the whistle
    assert all(s.end > s.start for s in timeline().clock)


def test_stop_reasons() -> None:
    reasons = {s.reason for s in timeline().stops}
    assert reasons == {
        "change_of_possession", "score", "timeout", "incomplete", "quarter_end",
        "two_minute_warning", "foul", "halftime",
    }  # fmt: skip


def test_moments_are_ordered_and_down_time_frames_the_clock() -> None:
    moments = timeline().moments
    assert [m.at for m in moments] == sorted(m.at for m in moments)
    at_256 = [m for m in moments if m.at == 256]
    assert isinstance(at_256[0], ClockMoment) and not at_256[0].running
    assert isinstance(at_256[-1], DowntimeMoment) and at_256[-1].started
    assert (at_256[-1].key, at_256[-1].side) == ("timeout", "home")
    plays = [m.play for m in moments if isinstance(m, PlayMoment)]
    assert plays == list(range(len(timeline().plays)))


def test_a_timestamp_that_does_not_fit_is_placed_by_the_clock() -> None:
    rows = pbp_rows()
    row(rows, 1, "14:00", "RUSH")["time_of_day"] = at(-7200)  # two hours early
    t = built(rows)
    assert t.warnings[0] == "Q1 14:00 (play 181): its real time does not fit; placed by the clock"
    assert t.end == 5811.0  # nothing else moved


def test_a_weather_suspension_is_a_break() -> None:
    rows = pbp_rows()
    i = rows.index(row(rows, 3, "0:15", "KICK_OFF"))
    rows[i:i] = [
        {"game_id": GAME, "play_id": 531.0, "qtr": 3.0, "play_type_nfl": "COMMENT",
         "time_of_day": at(4475), "desc": "Game suspended: lightning"},
        {"game_id": GAME, "play_id": 532.0, "qtr": 3.0, "play_type_nfl": "COMMENT",
         "time_of_day": at(4500), "desc": "Play resumed"},
    ]  # fmt: skip
    for n, r in enumerate(rows):
        r["play_id"] = float(n + 1)  # nflverse order (play_id) is the order listed
    got = [(b.kind, round(b.start), round(b.end)) for b in built(rows).breaks]
    assert ("suspension", 4475, 4500) in got


def test_an_uncharged_timeout_is_a_warning() -> None:
    rows = pbp_rows()
    for r in rows:
        if r["qtr"] == 1:
            r["home_timeouts_remaining"] = 3.0
    assert "Q1 14:00 (play 161): a timeout by home was not charged" in built(rows).warnings


def test_facts_that_do_not_fit_fail_the_build() -> None:
    rows = pbp_rows()
    row(rows, 1, "14:00", "RUSH")["time"] = "14:30"  # sorts before plays it followed
    assert "timeouts changed without a timeout" in failure(rows)

    rows = pbp_rows()
    row(rows, 3, "15:00", "PASS")["total_away_score"] = 0.0
    assert "the score went down" in failure(rows)

    assert failure(pbp_rows(), home_score=13) == "the plays end 10-15, the result was 13-15"

    rows = pbp_rows()
    row(rows, 1, "14:00", "RUSH")["play_type_nfl"] = "MYSTERY"
    assert "unknown row type 'MYSTERY'" in failure(rows)

    rows = pbp_rows()
    row(rows, 2, "1:55", "RUSH")["away_timeouts_remaining"] = 1.0
    assert "timeouts changed without a timeout" in failure(rows)

    rows = pbp_rows()
    rows.remove(row(rows, 1, "0:00", "END_QUARTER"))
    assert "quarter 1 does not end at 0:00" in failure(rows)


def test_the_clock_cannot_beat_real_time() -> None:
    a = build.Placed(Play(game_id=GAME, play_id=1, seq=0, qtr=1, clock=840), "snap", 0, 5)
    b = build.Placed(Play(game_id=GAME, play_id=2, seq=1, qtr=1, clock=600), "snap", 40, 5)
    with pytest.raises(build.BuildError, match=r"the clock ran 240s in 40\.0s of real time"):
        build.gap(a, b, warn=False)


def test_each_stop_is_one_period_of_down_time_named_for_what_it_was() -> None:
    t = timeline()
    assert [(d.start, d.end) for d in t.downtime] == [(s.start, s.end) for s in t.stops]
    keys = [(d.key, d.side) for d in t.downtime]
    assert ("timeout", "home") in keys and ("timeout", "away") in keys
    assert {k for k, _ in keys} >= {
        "change-of-possession", "score", "incomplete-pass", "penalty", "end-of-quarter",
        "two-minute-warning", "halftime",
    }  # fmt: skip


def test_a_stated_break_names_its_stop_and_a_guessed_tv_break_only_an_unknown_one() -> None:
    from fb.nfl.timeline import Break, Stop

    stops = [
        Stop(qtr=1, start=0, end=100, reason="score"),
        Stop(qtr=1, start=200, end=300, reason="unknown"),
        Stop(qtr=1, start=400, end=450, reason="timeout", side="away"),
        Stop(qtr=2, start=500, end=600, reason="foul"),
    ]
    breaks = [
        Break(kind="tv", start=0, end=100, inferred=True),
        Break(kind="tv", start=200, end=300, inferred=True),
        Break(kind="timeout", start=400, end=450, side="away"),
        Break(kind="review", start=520, end=580),
    ]
    got = [(d.key, d.side) for d in build.downtime_of(stops, breaks)]
    assert got == [("score", None), ("tv-break", None), ("timeout", "away"), ("review", None)]


def test_a_timeout_after_an_in_bounds_play_owns_the_stop() -> None:
    # The clock ran 14s from the snap at 240; the timeout row is stamped 26s later.
    rows = pbp_rows()
    row(rows, 1, "14:00", "TIMEOUT")["time_of_day"] = at(280)
    t = built(rows)
    assert t.warnings == []
    assert ("timeout", "home", 254, 330) in [
        (b.kind, b.side, round(b.start), round(b.end)) for b in t.breaks
    ]
    assert [s.reason for s in t.stops if 240 < s.start < 330] == ["timeout"]


def test_a_clock_run_out_during_the_last_play_is_not_a_mystery() -> None:
    rows = pbp_rows()
    last = row(rows, 4, "0:31", "RUSH")
    last["time"], last["time_of_day"] = "0:02", at(5809)
    last["end_clock_time"] = at(5815)  # the play outlives the clock by 4s
    t = built(rows)
    assert t.warnings == []
    assert (t.stops[-1].reason, round(t.stops[-1].start)) == ("quarter_end", 5811)


def test_rows_listed_out_of_order_go_where_their_clock_puts_them() -> None:
    # nflverse appends late entries: here a Q1 play and an untimed Q2 timeout, after the end.
    rows = pbp_rows()
    moved = row(rows, 1, "14:00", "RUSH")
    rows.remove(moved)
    late_timeout = {
        "game_id": GAME, "qtr": 2.0, "time": "1:55", "play_type_nfl": "TIMEOUT",
        "timeout_team": "OAK", "home_timeouts_remaining": 2.0, "away_timeouts_remaining": 2.0,
    }  # fmt: skip
    rows += [moved, late_timeout]
    for n, r in enumerate(rows):
        r["play_id"] = float(n + 1)
    for r in rows:  # the counts after it, from the kickoff at 1:55 on
        if r["qtr"] == 2 and r["time"] in ("1:55", "0:00"):
            r["away_timeouts_remaining"] = 2.0
    t = built(rows)
    kinds = [(p.qtr, p.clock, p.kind) for p in t.plays]
    assert kinds.index((1, 840, "rush")) == kinds.index((1, 840, "pass")) + 1
    assert kinds.index((2, 115, "timeout")) == kinds.index((2, 115, "kick_off")) - 1


def test_data_errors_that_are_plain_become_warnings() -> None:
    rows = pbp_rows()
    # A foul row with a stale score: no play, no points, so it is not a fact.
    row(rows, 2, "2:00", "PENALTY")["total_away_score"] = 0.0
    # A timeout entered twice at the same instant.
    twice = dict(row(rows, 1, "14:00", "TIMEOUT"), play_id=162.0, timeout_team="OAK")
    rows.insert(rows.index(row(rows, 1, "14:00", "TIMEOUT")) + 1, twice)
    t = built(rows)
    assert t.warnings == ["Q1 14:00 (play 162): a second timeout at the same instant; dropped"]


def test_a_clock_reset_jumps_the_clock_back() -> None:
    # After the incomplete pass at 14:00 the clock wrongly ran 10s before the
    # next snap; the officials put it back to 14:00 before the run at 370.
    rows = pbp_rows()
    run = row(rows, 1, "14:00", "RUSH")
    wrong = {
        "game_id": GAME, "qtr": 1.0, "time": "13:50", "play_type_nfl": "PASS", "play_type": "pass",
        "incomplete_pass": 1.0, "time_of_day": at(360), "end_clock_time": at(364),
        "home_timeouts_remaining": 2.0, "away_timeouts_remaining": 3.0,
    }  # fmt: skip
    rows.insert(rows.index(run), wrong)
    for n, r in enumerate(rows):
        r["play_id"] = float(n + 1)
    t = built(rows)
    assert [(x.qtr, x.at, x.clock_from, x.clock_to) for x in t.resets] == [(1, 370, 830, 840)]
    assert t.warnings == ["Q1 14:00 (play 11): the clock was reset from 13:50"]
    at_370 = [m for m in t.moments if m.at == 370 and isinstance(m, ClockMoment)]
    assert [(m.clock, m.running) for m in at_370] == [(840, False), (840, True)]


def test_a_mistyped_clock_is_not_a_reset() -> None:
    rows = pbp_rows()
    row(rows, 1, "14:00", "RUSH")["time"] = "14:30"  # a reading the quarter never showed
    assert isinstance(attempt(rows), build.Failed)
