"""Imperative shell: load what clients and sessions need from the DB."""

from pydantic import ValidationError
from sqlmodel import Session, col, select

from fb.nfl.live import game_out
from fb.nfl.models import BuiltGame, CatalogGame, Franchise, Stadium
from fb.nfl.timeline import Timeline
from fb.nfl.wire import GameOut


def franchises(session: Session) -> dict[str, Franchise]:
    return {f.key: f for f in session.exec(select(Franchise))}


def latest_build(session: Session, game_id: str) -> BuiltGame | None:
    return session.exec(
        select(BuiltGame).where(BuiltGame.game_id == game_id).order_by(col(BuiltGame.id).desc())
    ).first()


def selected_games(session: Session) -> list[GameOut]:
    """Selected games that have a build, newest first."""
    teams = franchises(session)
    stadiums = {s.id: s for s in session.exec(select(Stadium))}
    built = set(session.exec(select(BuiltGame.game_id)))
    games = session.exec(
        select(CatalogGame)
        .where(CatalogGame.selected, col(CatalogGame.ref).is_not(None))
        .order_by(col(CatalogGame.season).desc(), col(CatalogGame.week).desc())
    )
    return [
        game_out(g, teams, stadiums.get(g.stadium_id or "")) for g in games if g.game_id in built
    ]


def current_build(session: Session, ref: str) -> tuple[int, Timeline] | None:
    """The newest build of the selected game with this public ref."""
    game = session.exec(select(CatalogGame).where(CatalogGame.ref == ref)).first()
    if game is None or not game.selected:
        return None
    row = latest_build(session, game.game_id)
    if row is None or row.id is None:
        return None
    timeline = readable(row)
    return (row.id, timeline) if timeline else None


def build_by_id(session: Session, built_id: int) -> Timeline | None:
    row = session.get(BuiltGame, built_id)
    return readable(row) if row else None


def readable(row: BuiltGame) -> Timeline | None:
    """A build's timeline, or None when it was built in a shape this code no
    longer reads (an older VERSION: `fb build --all` makes it current)."""
    try:
        return Timeline.model_validate(row.timeline)
    except ValidationError:
        return None
