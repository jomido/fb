"""Imperative shell: load what live.py needs from the DB."""

from sqlmodel import Session, col, select

from fb.nfl.live import GameView, build_view, game_out
from fb.nfl.models import (
    CatalogGame,
    Franchise,
    Person,
    Play,
    PlayParticipant,
    RosterEntry,
    Stadium,
)
from fb.nfl.wire import GameOut


def _franchises(session: Session) -> dict[str, Franchise]:
    return {f.key: f for f in session.exec(select(Franchise))}


def selected_games(session: Session) -> list[GameOut]:
    franchises = _franchises(session)
    stadiums = {s.id: s for s in session.exec(select(Stadium))}
    games = session.exec(
        select(CatalogGame)
        .where(
            CatalogGame.selected,
            col(CatalogGame.ref).is_not(None),
            col(CatalogGame.plays_imported_at).is_not(None),
        )
        .order_by(col(CatalogGame.season).desc(), col(CatalogGame.week).desc())
    )
    return [game_out(g, franchises, stadiums.get(g.stadium_id or "")) for g in games]


def game_view(session: Session, ref: str) -> GameView | None:
    game = session.exec(select(CatalogGame).where(CatalogGame.ref == ref)).first()
    if game is None or game.plays_imported_at is None:
        return None
    plays = session.exec(select(Play).where(Play.game_id == game.game_id)).all()
    parts = session.exec(
        select(PlayParticipant).where(PlayParticipant.game_id == game.game_id)
    ).all()
    roster = session.exec(
        select(RosterEntry).where(
            RosterEntry.season == game.season,
            col(RosterEntry.franchise).in_([game.home, game.away]),
        )
    ).all()
    ids = {p.person_id for p in parts} | {r.person_id for r in roster}
    people = {p.id: p for p in session.exec(select(Person).where(col(Person.id).in_(list(ids))))}
    stadium = session.get(Stadium, game.stadium_id) if game.stadium_id else None
    return build_view(game, plays, parts, people, roster, _franchises(session), stadium)
