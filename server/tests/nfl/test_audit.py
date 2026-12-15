"""The audit: every real down counted once, as clean, noted, failed or skipped."""

from typing import Any

from fb.nfl import audit, build, capture, evidence, ingest, transform
from fb.nfl.franchises import FRANCHISES
from fb.nfl.models import Franchise
from tests.nfl.fixtures import GAME, pbp_rows, roster_rows, schedule_row

TEAMS = {k: Franchise(key=k, city="C", nickname="N", abbr=k[:3]) for k in FRANCHISES}


def run(rows: list[dict[str, Any]], **schedule: Any) -> audit.Report:
    game = transform.catalog_game(schedule_row(**schedule))
    mine = ingest.game_roster(
        game, roster_rows(), ingest.appearing(capture.source_rows(rows, GAME))
    )
    return audit.audit([(game, rows, ingest.unsaved_roster(2019, mine))], TEAMS)


def real_downs(rows: list[dict[str, Any]]) -> list[object]:
    clean = capture.source_rows(rows, GAME)
    return [p for r in clean if (p := evidence.partial(r, {})) is not None]


def test_every_real_down_of_a_built_game_is_counted_once() -> None:
    rows = pbp_rows(undrawn=True)
    report = run(rows)
    assert report.built == 1
    d = report.downs
    assert d.total == len(real_downs(rows)) > 0
    assert d.skipped["kick recovered"] > 0
    assert d.drawn > 0 and d.failed == 0


def test_a_game_that_fails_to_build_still_has_its_downs_counted() -> None:
    rows = pbp_rows()
    report = run(rows, home_score=99)  # the final score no longer fits
    assert report.built == 0 and report.failed
    assert report.downs.total == len(real_downs(rows))


def test_a_down_completion_could_not_draw_is_failed_with_its_reason() -> None:
    rows = capture.source_rows(pbp_rows(), GAME)
    plans = build.plan_downs(
        transform.catalog_game(schedule_row()), rows,
        [transform.play(r, 0) for r in rows], [], {}, [],
    )  # fmt: skip
    lost = next(iter(plans))
    del plans[lost]
    downs = audit.Downs()
    warning = f"play {lost}: could not be drawn (ValueError: no 11 on offense)"
    audit.count_downs(downs, rows, [], plans, [warning])
    assert downs.failed == 1
    assert downs.errors == {"ValueError: no N on offense": 1}
    assert downs.total == len(real_downs(pbp_rows()))


def test_unsaved_roster_keeps_one_entry_a_player_with_his_measures() -> None:
    rows = roster_rows()
    entries = ingest.unsaved_roster(2019, [rows[0], rows[0]])
    assert len(entries) == 1
    assert (entries[0].franchise, entries[0].height, entries[0].weight) == ("LV", 71, 215)
