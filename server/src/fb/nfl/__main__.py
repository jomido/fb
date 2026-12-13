"""NFL data CLI: `vp run server#nfl <command>` (migrates first).

catalog                     refresh every game since 1999 from nflverse
candidates [--season N] [--limit N]
                            rank unselected games worth replaying
select GAME_ID [GAME_ID…]   approve: import plays and select the game
selected                    list selected games with their public refs
"""

import argparse
from datetime import UTC, datetime

from sqlmodel import Session, select

from fb.config import Settings
from fb.db import make_engine
from fb.nfl import criteria, ingest
from fb.nfl.models import CatalogGame, Franchise


def _label(g: CatalogGame, teams: dict[str, Franchise]) -> str:
    def side(key: str, score: int | None) -> str:
        t = teams[key]
        return f"{t.city} {t.nickname} {'' if score is None else score}".strip()

    teams_part = f"{side(g.away, g.away_score)} @ {side(g.home, g.home_score)}"
    return f"{g.season} wk{g.week:<2} {g.game_type:<3} {teams_part}"


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="fb.nfl")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("catalog")
    cand = sub.add_parser("candidates")
    cand.add_argument("--season", type=int)
    cand.add_argument("--limit", type=int, default=20)
    sel = sub.add_parser("select")
    sel.add_argument("game_ids", nargs="+")
    sub.add_parser("selected")
    args = parser.parse_args(argv)

    engine = make_engine(Settings().database_url)
    with Session(engine) as session:
        match args.command:
            case "catalog":
                from fb.nfl import source

                rows = source.schedules()
                n = ingest.refresh_catalog(session, rows, source.real_names(rows))
                print(f"catalog: {n} games")
            case "candidates":
                query = select(CatalogGame)
                if args.season:
                    query = query.where(CatalogGame.season == args.season)
                teams = {f.key: f for f in session.exec(select(Franchise))}
                for c in criteria.candidates(list(session.exec(query)), limit=args.limit):
                    tags = ", ".join(r.tag for r in c.reasons)
                    print(f"{c.score:>2}  {c.game.game_id:<16} {_label(c.game, teams)}  [{tags}]")
            case "select":
                from fb.nfl import source

                banned = source.real_names(source.schedules())
                for game_id in args.game_ids:
                    game = session.get(CatalogGame, game_id)
                    if game is None:
                        raise SystemExit(f"{game_id} is not in the catalog: run `catalog` first")
                    n = ingest.import_game(
                        session,
                        game_id,
                        source.game_pbp(game.season, game_id),
                        source.roster(game.season),
                        now=datetime.now(UTC),
                        banned=banned,
                    )
                    session.refresh(game)
                    print(f"selected {game_id} as {game.ref}: {n} plays  (open /?game={game.ref})")
            case "selected":
                teams = {f.key: f for f in session.exec(select(Franchise))}
                for g in session.exec(
                    select(CatalogGame).where(CatalogGame.selected).order_by(CatalogGame.gameday)
                ):
                    print(f"{g.ref or '-':<12} {g.game_id:<16} {_label(g, teams)}")


if __name__ == "__main__":
    main()
