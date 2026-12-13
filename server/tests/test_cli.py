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
    for name in ("catalog", "candidates", "select", "selected", "migrate"):
        assert name in out


def test_selected_migrates_and_explains_an_empty_list(db: Path) -> None:
    result = runner.invoke(app, ["selected"])
    assert result.exit_code == 0, result.output
    assert db.exists()
    assert "no games selected yet" in result.output
