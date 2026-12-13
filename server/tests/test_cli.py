"""The fb command, against a throwaway file database (no network)."""

from pathlib import Path

import pytest
from typer.testing import CliRunner

from fb.cli import app

runner = CliRunner()


@pytest.fixture
def db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    path = tmp_path / "cli.db"
    monkeypatch.setenv("FB_DATABASE_URL", f"sqlite:///{path}")
    return path


def test_help_lists_commands() -> None:
    out = runner.invoke(app, ["help"]).output
    for name in ("catalog", "candidates", "select", "selected", "build", "audit", "migrate"):
        assert name in out


def test_selected_migrates_and_explains_an_empty_list(db: Path) -> None:
    result = runner.invoke(app, ["selected"])
    assert result.exit_code == 0, result.output
    assert db.exists()
    assert "no games selected yet" in result.output


def test_build_and_selected_from_stored_data(db: Path) -> None:
    from datetime import UTC, datetime

    from sqlmodel import Session

    from fb.db import make_engine
    from fb.nfl import build, ingest
    from tests.nfl.fixtures import GAME, pbp_rows, roster_rows, schedule_row

    assert runner.invoke(app, ["migrate"]).exit_code == 0
    engine = make_engine(f"sqlite:///{db}")
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row()])
        ingest.import_game(s, GAME, pbp_rows(), roster_rows(), datetime(2026, 1, 1, tzinfo=UTC))
    engine.dispose()

    v = build.VERSION
    assert f"up to date (v{v})" in runner.invoke(app, ["build", "--all"]).output
    rebuilt = runner.invoke(app, ["build", GAME, "--force"])
    assert rebuilt.exit_code == 0 and f"{GAME}: built v{v}" in rebuilt.output
    assert f"[v{v}]" in runner.invoke(app, ["selected"]).output
    assert runner.invoke(app, ["build"]).exit_code != 0  # names or --all
