"""The client-facing view: fictional names, opaque refs, no real identifiers."""

from datetime import UTC, datetime

from sqlalchemy import Engine
from sqlmodel import Session

from fb.nfl import ingest, reads
from fb.nfl.live import running_scores, yardline_text
from tests.nfl.fixtures import pbp_rows, roster_rows, schedule_row

NOW = datetime(2026, 12, 13, tzinfo=UTC)


def selected(engine: Engine) -> None:
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row()])
        ingest.import_game(
            s, "2019_05_OAK_CHI", pbp_rows(), roster_rows(), NOW, make_ref=lambda: "ref123"
        )


def test_yardline_text() -> None:
    abbrs = {"LV": "DRV", "CHI": "THR"}
    assert yardline_text(75, "LV", "CHI", abbrs) == "DRV 25"
    assert yardline_text(30, "LV", "CHI", abbrs) == "THR 30"
    assert yardline_text(50, "LV", "CHI", abbrs) == "midfield"
    assert yardline_text(None, "LV", "CHI", abbrs) is None


def test_selected_games_hide_results_and_ids(engine: Engine) -> None:
    selected(engine)
    with Session(engine) as s:
        (game,) = reads.selected_games(s)
    assert game.ref == "ref123" and game.stage == "regular"
    dumped = game.model_dump_json()
    for leak in ("2019_05_OAK_CHI", '"LV"', '"CHI"', '"OAK"', "home_score", "24"):
        assert leak not in dumped, leak


def test_game_view(engine: Engine) -> None:
    selected(engine)
    with Session(engine) as s:
        view = reads.game_view(s, "ref123")
        assert reads.game_view(s, "nope") is None
    assert view is not None
    assert [p.seq for p in view.plays] == [0, 1, 2]
    run = view.plays[2]
    assert run.possession == "away" and run.yards == 3 and run.kind == "run"
    assert run.text.endswith("for 3 yards.")
    assert {p.role for p in run.players} == {"rusher", "solo_tackle_1"}
    refs = {p.ref for p in view.roster}
    assert all(r.startswith("p") for r in refs)
    rb = next(
        p for p in view.roster if p.position == "RB" and p.side == "away" and p.number is not None
    )
    assert rb.short == f"{rb.name[0]}. {rb.name.split(' ', 1)[1]}"


def test_view_carries_no_real_identifiers(engine: Engine) -> None:
    selected(engine)
    with Session(engine) as s:
        view = reads.game_view(s, "ref123")
    assert view is not None
    wire = view.game.model_dump_json() + "".join(
        p.model_dump_json() for p in view.roster + view.plays
    )
    for leak in ("00-000", "2019_05_OAK_CHI", '"LV"', '"CHI"', "Realname", "right tackle"):
        assert leak not in wire, leak


def test_running_scores_never_go_down() -> None:
    home, away = running_scores([(0, 0), (6, 0), (0, 0), (None, None), (8, 3), (6, 3)])
    assert home == [0, 6, 6, None, 8, 8]
    assert away == [0, 0, 0, None, 3, 3]
