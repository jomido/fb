"""The coverage table: shells, the outcome a record comes to, and fills weighed by fit."""

import random
from collections import Counter
from typing import Any

from fb.nfl import calls
from fb.nfl.call import BeatKind, PartialBeat, PartialCall, Spot


def partial(*beats: PartialBeat) -> PartialCall:
    return PartialCall(id="101", down=2, distance=7, yardline=35, beats=list(beats))


def beat(kind: BeatKind, x: float | None = None, **over: Any) -> PartialBeat:
    return PartialBeat(kind=kind, at=Spot(x=x) if x is not None else None, **over)


def test_every_shell_has_as_many_high_as_it_says_and_a_label_nobody_knows_is_cover_3() -> None:
    for label, c in calls.COVERAGES.items():
        assert len({d.role for d in c.deep}) == len(c.deep), label
        assert c.high <= len(c.deep) or c.high == 0, label
    assert calls.shell("combo") == calls.COVERAGES["cover 6"]
    assert calls.shell("nonsense") == calls.COVERAGES["cover 3"]


def test_the_record_comes_to_one_outcome() -> None:
    assert calls.outcome(partial(beat("sack"), beat("tackle", -7))) == "sack"
    assert calls.outcome(partial(beat("throw"), beat("interception"))) == "pick"
    assert calls.outcome(partial(beat("throw"), beat("incomplete"))) == "incomplete"
    caught = (beat("throw", 18), beat("catch"))
    assert calls.outcome(partial(*caught, beat("tackle", 22))) == "deep catch"
    assert calls.outcome(partial(*caught, beat("touchdown", 40))) == "long score"
    assert (
        calls.outcome(partial(beat("throw", 4), beat("catch"), beat("tackle", 9))) == "short catch"
    )
    assert calls.outcome(partial(beat("handoff"), beat("tackle", 0))) == "stuffed"
    assert calls.outcome(partial(beat("handoff"), beat("tackle", 5))) == "run"
    assert calls.outcome(partial(beat("handoff"), beat("tackle", 15))) == "long run"


def test_a_fill_keeps_the_habit_but_leans_toward_what_fits_the_outcome() -> None:
    habit = {"cover 0": 0.5, "cover 4": 0.5}
    rng = random.Random(3)
    scores = Counter(calls.choose(rng, habit, "long score") for _ in range(2000))
    shorts = Counter(calls.choose(rng, habit, "short catch") for _ in range(2000))
    assert scores["cover 0"] > 2 * scores["cover 4"]
    assert shorts["cover 4"] > shorts["cover 0"]
    assert calls.choose(rng, {}, "run") is None


def test_a_charted_label_with_no_shell_counts_as_its_alias() -> None:
    rng = random.Random(3)
    got = Counter(calls.choose(rng, {"combo": 0.9, "cover 3": 0.1}, "other") for _ in range(500))
    assert got["cover 6"] > got["cover 3"] and set(got) == {"cover 6", "cover 3"}


def test_rushers_stay_inside_the_coverage_range() -> None:
    assert calls.rushers("cover 0", 4) == 6
    assert calls.rushers("prevent", 5) == 4
    assert calls.rushers("cover 3", 5) == 5


def test_a_pattern_holds_the_targets_charted_route_where_he_lines_up() -> None:
    rng = random.Random(1)
    for _ in range(20):
        assert calls.route_of(calls.pattern(rng, "SHALLOW CROSS/DRAG", 1, 4.0), True, 1) == (
            "SHALLOW CROSS/DRAG"
        )
        deep = calls.pattern(rng, None, 0, 30.0)
        assert calls.PATTERNS[deep].deep
    # A man past the end of a side's list runs its last route.
    assert calls.route_of("verticals", False, 5) == "GO"


def test_a_route_breaks_toward_his_sideline_or_away_from_it() -> None:
    assert calls.shape("QUICK OUT", 1) == [(5.0, 0.0), (4.5, 5.0)]
    assert calls.shape("QUICK OUT", -1) == [(5.0, 0.0), (4.5, -5.0)]
    assert calls.shape("IN/DIG", -1)[-1][1] > 0  # on the left, in is to the right


def test_the_targets_route_runs_its_stem_then_breaks_to_the_catch() -> None:
    assert calls.target_path("IN/DIG", (12.0, 8.0)) == [(12.5, 0.0)]  # up, then across
    assert calls.target_path("SLANT", (6.0, 5.0)) == [(1.5, 0.0)]  # a step, then in
    assert calls.target_path("HITCH/CURL", (6.0, 0.0)) == [(7.5, 0.0)]  # past it, back
    assert calls.target_path("SCREEN", (-3.0, 2.0)) == []
    assert calls.target_path(None, (10.0, 4.0)) == [(6.0, 0.0)]


def test_a_run_concept_suits_its_hole_its_situation_and_its_outcome() -> None:
    rng = random.Random(5)
    ends = Counter(calls.run(rng, "end", "early", "run") for _ in range(300))
    assert set(ends) <= {"outside zone"}  # nothing else goes to the edge
    longs = Counter(calls.run(rng, "guard", "long", "long run") for _ in range(2000))
    shorts = Counter(calls.run(rng, "guard", "short", "stuffed") for _ in range(2000))
    assert longs["draw"] > 4 * shorts["draw"]  # a draw on third and long, not at the goal line
    assert shorts["power"] > longs["power"]


def test_the_calls_make_their_events_likely_the_larger_chance_where_two_name_one() -> None:
    pa = calls.likely("play action", "cover 1", True, 4)
    assert pa["linebackerBites"] == 0.5 and "jam" in pa and "hurriedThrow" not in pa
    blitz = calls.likely("dropback", "cover 0", True, 6)
    assert blitz["hurriedThrow"] > 0 and "nobodyDeep" in blitz
    run = calls.likely("counter", "cover 3", False, 4)
    assert set(run) == {"pancake", "pullerMisses", "linebackerBites"}  # no coverage on a run
