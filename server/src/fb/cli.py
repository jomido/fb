"""The `fb` command. Install once with `vp run cli:install`; it is editable,
so it always runs the checkout's current code.

Every command that touches the database brings it to the latest migration
first, quietly.
"""

from datetime import UTC, datetime
from typing import Annotated

import typer
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine
from sqlmodel import Session, select

from fb.config import SERVER_DIR, Settings
from fb.db import make_engine
from fb.nfl import criteria, ingest
from fb.nfl.models import CatalogGame, Franchise

app = typer.Typer(
    help="fb: NFL games replayed under fictional names.",
    no_args_is_help=True,
    add_completion=True,
)


def migrate_to_head(url: str) -> None:
    ini = SERVER_DIR / "alembic.ini"
    if not ini.exists():
        raise SystemExit(f"{ini} not found: install fb with `uv tool install --editable`")
    cfg = Config(str(ini), attributes={"configure_logger": False})
    cfg.set_main_option("sqlalchemy.url", url)
    command.upgrade(cfg, "head")


def database() -> Engine:
    url = Settings().database_url
    migrate_to_head(url)
    return make_engine(url)


# Where `vp run dev` serves the client.
CLIENT = "http://localhost:5173"


def label(g: CatalogGame, teams: dict[str, Franchise]) -> str:
    def side(key: str, score: int | None) -> str:
        t = teams[key]
        return f"{t.city} {t.nickname} {'' if score is None else score}".strip()

    teams_part = f"{side(g.away, g.away_score)} @ {side(g.home, g.home_score)}"
    return f"{g.season} wk{g.week:<2} {g.game_type:<3} {teams_part}"


@app.command("help")
def show_help(ctx: typer.Context) -> None:
    """Show this help."""
    typer.echo((ctx.parent or ctx).get_help())


@app.command()
def migrate() -> None:
    """Bring the database to the latest migration (every command does this anyway)."""
    database()
    typer.echo(f"migrated {Settings().database_url}")


@app.command()
def catalog() -> None:
    """Refresh every game since 1999 from nflverse (~4 s, 2 MB)."""
    from fb.nfl import source

    with Session(database()) as session:
        rows = source.schedules()
        n = ingest.refresh_catalog(session, rows, source.real_names(rows))
    typer.echo(f"catalog: {n} games")


@app.command()
def candidates(
    season: Annotated[int | None, typer.Option("--season", "-s", help="Only this season.")] = None,
    limit: Annotated[int, typer.Option("--limit", "-n", help="How many to show.")] = 20,
) -> None:
    """Rank unselected games worth replaying."""
    with Session(database()) as session:
        query = select(CatalogGame)
        if season:
            query = query.where(CatalogGame.season == season)
        teams = {f.key: f for f in session.exec(select(Franchise))}
        found = criteria.candidates(list(session.exec(query)), limit=limit)
        if not found:
            typer.echo("no candidates: run `fb catalog` first, or try another season")
        for c in found:
            tags = ", ".join(r.tag for r in c.reasons)
            typer.echo(f"{c.score:>2}  {c.game.game_id:<16} {label(c.game, teams)}  [{tags}]")


@app.command("select")
def select_games(
    game_ids: Annotated[list[str], typer.Argument(help="Game ids, as `fb candidates` lists them.")],
) -> None:
    """Approve games: import their plays and give each a public ref."""
    from fb.nfl import source

    with Session(database()) as session:
        banned = source.real_names(source.schedules())
        for game_id in game_ids:
            game = session.get(CatalogGame, game_id)
            if game is None:
                raise SystemExit(f"{game_id} is not in the catalog: run `fb catalog` first")
            n = ingest.import_game(
                session,
                game_id,
                source.game_pbp(game.season, game_id),
                source.roster(game.season),
                now=datetime.now(UTC),
                banned=banned,
            )
            session.refresh(game)
            typer.echo(f"selected {game_id} as {game.ref}: {n} plays  {CLIENT}/?game={game.ref}")


@app.command()
def selected() -> None:
    """List selected games with their public refs (for /?game=<ref>)."""
    with Session(database()) as session:
        teams = {f.key: f for f in session.exec(select(Franchise))}
        chosen = session.exec(
            select(CatalogGame).where(CatalogGame.selected).order_by(CatalogGame.gameday)
        ).all()
        if not chosen:
            typer.echo(
                "no games selected yet: pick one from `fb candidates`, then `fb select GAME_ID`"
            )
        for g in chosen:
            typer.echo(f"{g.game_id:<16} {label(g, teams)}\n    {CLIENT}/?game={g.ref}")
        if chosen:
            typer.echo(f"\nOr open {CLIENT} and pick one.")


def main() -> None:
    app()
