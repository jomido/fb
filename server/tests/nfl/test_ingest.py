from datetime import UTC, datetime

import pytest
from sqlalchemy import Engine, text
from sqlmodel import Session, select

from fb.nfl import build, capture, ingest, transform
from fb.nfl.franchises import FRANCHISES
from fb.nfl.models import (
    BuiltGame,
    CatalogGame,
    Franchise,
    GameSource,
    Person,
    RosterEntry,
    Stadium,
    TeamStyle,
)
from tests.nfl.fixtures import (
    GAME,
    REAL_NAMES,
    ftn_rows,
    participation_rows,
    pbp_rows,
    roster_rows,
    schedule_row,
)

NOW = datetime(2026, 12, 13, tzinfo=UTC)


def dump(engine: Engine) -> str:
    """Every value in every table, as one string."""
    with engine.connect() as c:
        tables = [
            r[0] for r in c.execute(text("select name from sqlite_master where type='table'"))
        ]
        return "\n".join(
            str(row) for t in tables for row in c.execute(text(f'select * from "{t}"'))
        )


def test_catalog_refresh_creates_identities_and_keeps_selection(engine: Engine) -> None:
    with Session(engine) as s:
        assert ingest.refresh_catalog(s, [schedule_row()]) == 1
        assert len(s.exec(select(Franchise)).all()) == 32
        assert {p.kind for p in s.exec(select(Person))} == {"coach", "referee"}
        assert s.get(Stadium, "LON00") is not None
        game = s.get(CatalogGame, GAME)
        assert game is not None
        game.selected = True
        s.add(game)
        s.commit()
        ingest.refresh_catalog(s, [schedule_row(home_score=22)])
        again = s.get(CatalogGame, GAME)
        assert again is not None and again.selected and again.home_score == 22


def test_import_game_captures_builds_and_selects(engine: Engine) -> None:
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row()])
        result = ingest.import_game(s, GAME, pbp_rows(), roster_rows(), NOW)
        assert isinstance(result, BuiltGame) and result.version == build.VERSION
        game = s.get(CatalogGame, GAME)
        assert game is not None and game.selected and game.ref
        source = s.get(GameSource, GAME)
        assert source is not None and len(source.rows) == len(pbp_rows())
        assert result.source_digest == source.digest
        players = {p.id for p in s.exec(select(Person).where(Person.kind == "player"))}
        # Participants plus this week's dressed roster for the two teams;
        # not week 6, not GB, not the cut player.
        assert players == {f"00-000000{n}" for n in range(1, 8)}
        roster = s.exec(select(RosterEntry)).all()
        assert {(r.franchise, r.person_id) for r in roster} == {
            ("LV", "00-0000001"), ("LV", "00-0000003"), ("LV", "00-0000004"),
            ("CHI", "00-0000002"),
        }  # fmt: skip
        lv = [r.number for r in roster if r.franchise == "LV"]
        rbs = [r.number for r in roster if r.position == "RB"]
        assert len(set(lv)) == len(lv) and all(20 <= n < 50 for n in rbs)


def test_a_failed_build_stores_nothing_and_keeps_the_last_good_one(engine: Engine) -> None:
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row()])
        good = ingest.import_game(s, GAME, pbp_rows(), roster_rows(), NOW)
        assert isinstance(good, BuiltGame)
        ingest.refresh_catalog(s, [schedule_row(home_score=13)])
        failed = ingest.build_game(s, GAME, NOW)
        assert isinstance(failed, build.Failed)
        assert failed.errors == ["the plays end 10-15, the result was 13-15"]
        assert [b.id for b in s.exec(select(BuiltGame))] == [good.id]


def test_an_unselected_game_that_fails_stays_unselected(engine: Engine) -> None:
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row(home_score=13)])
        assert isinstance(ingest.import_game(s, GAME, pbp_rows(), roster_rows(), NOW), build.Failed)
        game = s.get(CatalogGame, GAME)
        assert game is not None and not game.selected
        assert s.get(GameSource, GAME) is not None  # captured: a later method may build it


def test_a_game_with_a_down_not_drawn_is_not_selected(engine: Engine) -> None:
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row()])
        refused = ingest.import_game(s, GAME, pbp_rows(untold=True), roster_rows(), NOW)
        assert isinstance(refused, build.Failed)
        assert refused.errors == [
            "Q1 15:00 (play 21): kick recovered (the record cannot tell it)",
            "Q3 15:00 (play 401): kick recovered (the record cannot tell it)",
        ]
        game = s.get(CatalogGame, GAME)
        assert game is not None and not game.selected
        assert s.exec(select(BuiltGame)).all() == []
        # Drawn in full by a later method, the same game is selected.
        assert isinstance(ingest.import_game(s, GAME, pbp_rows(), roster_rows(), NOW), BuiltGame)


def test_a_trial_build_says_whether_select_would_take_the_game() -> None:
    game = transform.catalog_game(schedule_row())
    teams = {k: Franchise(key=k, city="C", nickname="N", abbr=k) for k in FRANCHISES}
    full = ingest.trial_build(game, pbp_rows(), roster_rows(), teams, {})
    assert isinstance(full, build.Built) and not full.untold
    short = ingest.trial_build(game, pbp_rows(untold=True), roster_rows(), teams, {})
    assert isinstance(short, build.Failed) and len(short.errors) == 2


def test_reimport_keeps_names(engine: Engine) -> None:
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row()])
        ingest.import_game(s, GAME, pbp_rows(), roster_rows(), NOW)
        before = {p.id: (p.first, p.last) for p in s.exec(select(Person))}
        ingest.import_game(s, GAME, pbp_rows(), roster_rows(), NOW)
        assert {p.id: (p.first, p.last) for p in s.exec(select(Person))} == before
        assert len(s.exec(select(BuiltGame)).all()) == 2


def test_roster_keeps_height_and_weight_and_fills_a_gap(engine: Engine) -> None:
    rows = roster_rows()
    rows[0] = rows[0] | {"weight": None}
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row()])
        ingest.import_game(s, GAME, pbp_rows(), rows, NOW)
        entry = s.exec(select(RosterEntry).where(RosterEntry.person_id == "00-0000001")).one()
        assert (entry.height, entry.weight) == (71, None)
        number = entry.number
        ingest.import_game(s, GAME, pbp_rows(), roster_rows(), NOW)
        s.refresh(entry)
        assert (entry.height, entry.weight, entry.number) == (71, 215, number)
        other = s.exec(select(RosterEntry).where(RosterEntry.person_id == "00-0000004")).one()
        assert (other.height, other.weight) == (None, None)


def test_a_season_of_styles_replaces_the_last(engine: Engine) -> None:
    with Session(engine) as s:
        ingest.store_styles(s, 2019, {"CHI": {"k": {"a": 1}}, "NFL": {"k": {"a": 2}}}, NOW)
        ingest.store_styles(s, 2019, {"CHI": {"k": {"b": 3}}}, NOW)
        ingest.store_styles(s, 2020, {"CHI": {"k": {"c": 4}}}, NOW)
        rows = {(t.season, t.franchise): t.counts for t in s.exec(select(TeamStyle))}
    assert rows == {(2019, "CHI"): {"k": {"b": 3}}, (2020, "CHI"): {"k": {"c": 4}}}


def test_banned_names_are_never_generated(engine: Engine) -> None:
    from fb.nfl.names import person_name

    first = " ".join(person_name("00-0000001", set())).casefold()
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row()])
        ingest.import_game(s, GAME, pbp_rows(), roster_rows(), NOW, frozenset({first}))
        p = s.get(Person, "00-0000001")
        assert p is not None and f"{p.first} {p.last}".casefold() != first


def test_no_real_name_or_play_text_reaches_the_database(engine: Engine) -> None:
    rows = capture.join(pbp_rows(), participation_rows(), ftn_rows())
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row()])
        ingest.import_game(s, GAME, rows, roster_rows(), NOW)
        # Everyone on the field gets a fictional identity, even off the roster.
        assert s.get(Person, "00-0000011") is not None
    everything = dump(engine).casefold()
    for name in (*REAL_NAMES, "Realname", "Real Famous Stadium", "right tackle", "28;4"):
        assert name.casefold() not in everything, name


def test_import_needs_a_catalog_game(engine: Engine) -> None:
    with Session(engine) as s, pytest.raises(LookupError, match="not in the catalog"):
        ingest.import_game(s, "nope", pbp_rows("nope"), [], NOW)
