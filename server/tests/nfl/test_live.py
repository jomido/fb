"""The client-facing view: fictional names, opaque refs, no real identifiers."""

from datetime import UTC, datetime

from sqlalchemy import Engine
from sqlmodel import Session

from fb.nfl import ingest, reads
from fb.nfl.live import yardline_text
from tests.nfl.fixtures import GAME, pbp_rows, roster_rows, schedule_row

NOW = datetime(2026, 12, 13, tzinfo=UTC)


def selected(engine: Engine) -> None:
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row()])
        ingest.import_game(s, GAME, pbp_rows(), roster_rows(), NOW, make_ref=lambda: "ref123")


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
    for leak in (GAME, '"LV"', '"CHI"', '"OAK"', "score"):
        assert leak not in dumped, leak


def test_the_current_build(engine: Engine) -> None:
    selected(engine)
    with Session(engine) as s:
        found = reads.current_build(s, "ref123")
        assert reads.current_build(s, "nope") is None
    assert found is not None
    _, t = found
    run = t.plays[2]
    assert run.possession == "away" and run.yards == 3 and run.kind == "rush"
    assert run.text.endswith("for 3 yards.")
    assert {p.role for p in run.players} == {"rusher", "solo_tackle_1"}
    assert all(p.ref.startswith("p") for p in t.roster)
    rb = next(
        p for p in t.roster if p.position == "RB" and p.side == "away" and p.number is not None
    )
    assert rb.short == f"{rb.name[0]}. {rb.name.split(' ', 1)[1]}"


def test_the_build_carries_no_real_identifiers(engine: Engine) -> None:
    selected(engine)
    with Session(engine) as s:
        found = reads.current_build(s, "ref123")
    assert found is not None
    wire = found[1].model_dump_json()
    for leak in ("00-000", GAME, '"LV"', '"CHI"', '"OAK"', "Realname", "right tackle"):
        assert leak not in wire, leak
