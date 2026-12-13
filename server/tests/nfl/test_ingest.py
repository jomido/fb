from datetime import UTC, datetime

import pytest
from sqlalchemy import Engine, text
from sqlmodel import Session, select

from fb.nfl import ingest
from fb.nfl.models import (
    CatalogGame,
    Franchise,
    Person,
    Play,
    PlayParticipant,
    RosterEntry,
    Stadium,
)
from tests.nfl.fixtures import REAL_NAMES, pbp_rows, roster_rows, schedule_row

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
        game = s.get(CatalogGame, "2019_05_OAK_CHI")
        assert game is not None
        game.selected = True
        s.add(game)
        s.commit()
        ingest.refresh_catalog(s, [schedule_row(home_score=22)])
        again = s.get(CatalogGame, "2019_05_OAK_CHI")
        assert again is not None and again.selected and again.home_score == 22


def test_import_game(engine: Engine) -> None:
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row()])
        assert ingest.import_game(s, "2019_05_OAK_CHI", pbp_rows(), roster_rows(), NOW) == 3
        game = s.get(CatalogGame, "2019_05_OAK_CHI")
        assert game is not None and game.selected and game.plays_imported_at is not None
        assert len(s.exec(select(Play)).all()) == 3
        assert len(s.exec(select(PlayParticipant)).all()) == 3
        players = {p.id for p in s.exec(select(Person).where(Person.kind == "player"))}
        # Participants plus this week's roster for the two teams; not week 6, not GB.
        assert players == {"00-0000001", "00-0000002", "00-0000003", "00-0000004"}
        roster = s.exec(select(RosterEntry)).all()
        assert {(r.franchise, r.person_id) for r in roster} == {
            ("LV", "00-0000001"), ("LV", "00-0000004"), ("CHI", "00-0000002"),
        }  # fmt: skip
        lv = [r.number for r in roster if r.franchise == "LV"]
        assert len(set(lv)) == len(lv) and all(20 <= n < 50 for n in lv)


def test_reimport_replaces_plays_and_keeps_names(engine: Engine) -> None:
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row()])
        ingest.import_game(s, "2019_05_OAK_CHI", pbp_rows(), roster_rows(), NOW)
        before = {p.id: (p.first, p.last) for p in s.exec(select(Person))}
        ingest.import_game(s, "2019_05_OAK_CHI", pbp_rows(), roster_rows(), NOW)
        assert len(s.exec(select(Play)).all()) == 3
        assert {p.id: (p.first, p.last) for p in s.exec(select(Person))} == before


def test_banned_names_are_never_generated(engine: Engine) -> None:
    from fb.nfl.names import person_name

    first = " ".join(person_name("00-0000001", set())).casefold()
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row()])
        ingest.import_game(s, "2019_05_OAK_CHI", pbp_rows(), roster_rows(), NOW, frozenset({first}))
        p = s.get(Person, "00-0000001")
        assert p is not None and f"{p.first} {p.last}".casefold() != first


def test_no_real_name_or_play_text_reaches_the_database(engine: Engine) -> None:
    with Session(engine) as s:
        ingest.refresh_catalog(s, [schedule_row()])
        ingest.import_game(s, "2019_05_OAK_CHI", pbp_rows(), roster_rows(), NOW)
    everything = dump(engine).casefold()
    for name in (*REAL_NAMES, "Realname", "Real Famous Stadium", "right tackle"):
        assert name.casefold() not in everything, name


def test_import_needs_a_catalog_game(engine: Engine) -> None:
    with Session(engine) as s, pytest.raises(LookupError, match="not in the catalog"):
        ingest.import_game(s, "nope", pbp_rows("nope"), [], NOW)
