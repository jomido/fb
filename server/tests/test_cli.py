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
    for name in (
        "catalog",
        "candidates",
        "select",
        "selected",
        "build",
        "audit",
        "migrate",
        "refresh",
    ):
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


def test_naming_teams_saves_each_answer_and_apply_renames(
    db: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from fb import cli
    from fb.nfl import source
    from fb.nfl.franchises import FRANCHISES

    monkeypatch.setattr(cli, "TEAMS_FILE", tmp_path / "teams.json")
    real = {k: [(f"Real{k}", f"Nick{k}", k)] for k in FRANCHISES}
    real["LV"] = [("Las Vegas", "Raiders", "LV"), ("Oakland", "Raiders", "OAK")]
    monkeypatch.setattr(source, "real_teams", lambda: real)

    # CHI: a real code is refused, then fixed; LV: Enter keeps every generated value.
    typed = "Thrushford\nThrushes\nOAK\nThrushford\nThrushes\nTHR\n\n\n\n"
    out = runner.invoke(app, ["teams", "name", "CHI", "LV"], input=typed)
    assert out.exit_code == 0, out.output
    assert "real: RealCHI NickCHI" in out.output
    assert "real: Las Vegas Raiders  (was Oakland Raiders)" in out.output
    assert "! 'OAK' is a real team code" in out.output
    saved = (tmp_path / "teams.json").read_text()
    assert '"Thrushes"' in saved and '"LV"' in saved
    assert "Raiders" not in saved and "Real" not in saved

    applied = runner.invoke(app, ["teams", "apply"])
    assert applied.exit_code == 0 and "2 teams renamed" in applied.output
    assert "0 teams renamed" in runner.invoke(app, ["teams", "apply"]).output


@pytest.mark.parametrize("untold", [False, True])
def test_candidates_are_marked_whether_select_would_take_them(
    db: Path, monkeypatch: pytest.MonkeyPatch, untold: bool
) -> None:
    from sqlmodel import Session

    from fb.db import make_engine
    from fb.nfl import ingest, source
    from tests.nfl.fixtures import GAME, pbp_rows, roster_rows, schedule_row

    assert runner.invoke(app, ["migrate"]).exit_code == 0
    engine = make_engine(f"sqlite:///{db}")
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row(overtime=1)])  # a candidate
    engine.dispose()
    monkeypatch.setattr(source, "season_rows", lambda _: pbp_rows(untold=untold))
    monkeypatch.setattr(source, "roster", lambda _: roster_rows())

    out = runner.invoke(app, ["candidates"]).output
    assert GAME in out
    if untold:
        assert "not selectable" in out
        assert "Q1 15:00 (play 21): kick recovered (the record cannot tell it)" in out
    else:
        assert "plays in full" in out and "not selectable" not in out
    unchecked = runner.invoke(app, ["candidates", "--no-check"]).output
    assert GAME in unchecked and "selectable" not in unchecked and "in full" not in unchecked


def test_downs_writes_a_games_downs_as_sent_and_never_into_the_repo(
    db: Path, tmp_path: Path
) -> None:
    import json
    from datetime import UTC, datetime

    from sqlmodel import Session, select

    from fb.config import SERVER_DIR
    from fb.db import make_engine
    from fb.nfl import ingest
    from fb.nfl.models import CatalogGame
    from tests.nfl.fixtures import GAME, pbp_rows, roster_rows, schedule_row

    assert runner.invoke(app, ["migrate"]).exit_code == 0
    engine = make_engine(f"sqlite:///{db}")
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row()])
        ingest.import_game(s, GAME, pbp_rows(), roster_rows(), datetime(2026, 1, 1, tzinfo=UTC))
        ref = s.exec(select(CatalogGame.ref).where(CatalogGame.game_id == GAME)).one()
    engine.dispose()
    assert ref is not None

    out = tmp_path / "downs.json"
    result = runner.invoke(app, ["downs", ref, "-o", str(out)])
    assert result.exit_code == 0, result.output
    doc = json.loads(out.read_text())
    assert doc["game"]["ref"] == ref
    seqs = [d["seq"] for d in doc["downs"]]
    assert seqs == sorted(seqs) and len(seqs) > 20
    assert any(d["down"] and len(d["down"]["players"]) >= 22 for d in doc["downs"])
    assert {p["seq"] for p in doc["plays"]} >= set(seqs) and doc["roster"]
    assert GAME not in out.read_text()  # the real game id never leaves

    inside = runner.invoke(app, ["downs", ref, "-o", str(SERVER_DIR / "downs.json")])
    assert inside.exit_code != 0 and not (SERVER_DIR / "downs.json").exists()
    assert runner.invoke(app, ["downs", "nope", "-o", str(out)]).exit_code != 0


def test_library_builds_what_it_holds_and_writes_records_and_index(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import json
    from datetime import UTC, datetime

    from sqlmodel import Session

    from fb import cli
    from fb.config import SERVER_DIR
    from fb.db import make_engine
    from fb.nfl import ingest
    from tests.nfl.fixtures import GAME, pbp_rows, roster_rows, schedule_row

    root = tmp_path / "library"
    monkeypatch.setenv("FB_LIBRARY", str(root))
    monkeypatch.setattr(cli, "TEAMS_FILE", tmp_path / "teams.json")  # none: names as generated
    assert runner.invoke(app, ["library"]).exit_code == 0  # empty, made and migrated
    engine = make_engine(f"sqlite:///{root / 'library.db'}")
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row()])
        ingest.capture_game(s, GAME, pbp_rows(), roster_rows(), datetime(2026, 1, 1, tzinfo=UTC))
    engine.dispose()
    (root / "games" / "gone.json").write_text("{}")

    result = runner.invoke(app, ["library"])  # builds the captured game, offline
    assert result.exit_code == 0, result.output
    index = json.loads((root / "index.json").read_text())
    [game] = index["games"]
    assert index["downs"] and {d["game"] for d in index["downs"]} == {game["ref"]}
    assert all(d["down"]["players"] == [] for d in index["downs"])
    record = json.loads((root / "games" / f"{game['ref']}.json").read_text())
    assert record["game"] == game and record["plays"] and record["downs"]
    assert not (root / "games" / "gone.json").exists()
    [scored] = json.loads((root / "scores.json").read_text())["games"]
    assert scored["game"] == game and scored["points"][0]["home"] == 0
    assert GAME not in (root / "index.json").read_text() + json.dumps(record)
    assert "1 games" in result.output

    monkeypatch.setenv("FB_LIBRARY", str(SERVER_DIR / "library"))
    assert runner.invoke(app, ["library"]).exit_code != 0
    assert not (SERVER_DIR / "library").exists()
