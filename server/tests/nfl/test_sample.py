"""The sweep's sample: the same games for the same seed, and nothing in it that names
a real game or person."""

import json
from pathlib import Path

from typer.testing import CliRunner

from fb.cli import app
from fb.config import SERVER_DIR
from fb.nfl import audit, capture, ingest, sample, transform
from tests.nfl.fixtures import GAME, pbp_rows, roster_rows, schedule_row
from tests.nfl.test_audit import TEAMS


def test_pick_is_seeded_and_takes_all_when_there_are_few() -> None:
    ids = [f"g{i}" for i in range(50)]
    assert sample.pick(ids, 5, 7) == sample.pick(reversed(ids), 5, 7)
    assert sample.pick(ids, 5, 7) != sample.pick(ids, 5, 8)
    assert sorted(sample.pick(ids[:3], 5, 7)) == ids[:3]


def test_lines_are_drawn_downs_with_no_real_names_or_ids() -> None:
    rows = pbp_rows()
    game = transform.catalog_game(schedule_row())
    clean = capture.source_rows(rows, GAME)
    mine = ingest.game_roster(game, roster_rows(), ingest.appearing(clean))
    roster = ingest.unsaved_roster(2019, mine)
    _, plans, _ = audit.plan(game, clean, roster, TEAMS)
    lines = sample.lines(3, plans)
    assert len(lines) == len(plans) > 0
    text = sample.joined([lines])
    for real in [GAME, "OAK", "CHI", *(r.person_id for r in roster)]:
        assert real not in text
    first = json.loads(lines[0])
    assert first["call"]["id"].startswith("g3:")
    assert first["length"] > 0


def test_the_command_refuses_to_write_into_the_repo() -> None:
    out = SERVER_DIR / "sample.jsonl"
    result = CliRunner().invoke(app, ["sample", "--season", "2019", "--out", str(out)])
    assert result.exit_code != 0
    assert "inside the repo" in result.output
    assert not Path(out).exists()
