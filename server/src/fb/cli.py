"""The `fb` command. Install once with `vp run cli:install`; it is editable,
so it always runs the checkout's current code.

Every command that touches the database brings it to the latest migration
first, quietly.
"""

import json
from collections.abc import Iterator, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Annotated

import typer
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine
from sqlmodel import Session, col, select

from fb.config import SERVER_DIR, Settings
from fb.db import make_engine
from fb.nfl import build, capture, criteria, ingest, library, reads, teams, tendencies, transform
from fb.nfl.audit import Downs
from fb.nfl.down import PartialDown
from fb.nfl.franchises import FRANCHISES
from fb.nfl.models import BuiltGame, CatalogGame, Franchise, GameSource, RosterEntry
from fb.nfl.wire import GameRecord, LibraryIndex, LibraryScores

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
    """Catalog every game since 1999 from nflverse's schedules (as cached: fb refresh)."""
    from fb.nfl import source

    with Session(database()) as session:
        rows = source.schedules()
        n = ingest.refresh_catalog(session, rows, source.real_names(rows))
    typer.echo(f"catalog: {n} games")
    warn_stale()


@app.command()
def candidates(
    season: Annotated[int | None, typer.Option("--season", "-s", help="Only this season.")] = None,
    limit: Annotated[int, typer.Option("--limit", "-n", help="How many to show.")] = 20,
    check: Annotated[
        bool, typer.Option(help="Build each in memory: can it be selected (plays in full)?")
    ] = True,
) -> None:
    """Rank unselected games worth replaying, each marked whether `fb select` would take it:
    built in memory from its season's source (cached, or downloaded the first time)."""
    with Session(database()) as session:
        query = select(CatalogGame)
        if season:
            query = query.where(CatalogGame.season == season)
        teams = {f.key: f for f in session.exec(select(Franchise))}
        found = criteria.candidates(list(session.exec(query)), limit=limit)
        if not found:
            typer.echo("no candidates: run `fb catalog` first, or try another season")
        marks = selectable([c.game for c in found], teams) if check else {}
        for c in found:
            tags = ", ".join(r.tag for r in c.reasons)
            problems = marks.get(c.game.game_id)
            mark = "" if problems is None else "  not selectable" if problems else "  plays in full"
            typer.echo(f"{c.score:>2}  {c.game.game_id:<16} {label(c.game, teams)}  [{tags}]{mark}")
            for p in (problems or [])[:3]:
                typer.echo(f"      {p}")
            if problems and len(problems) > 3:
                typer.echo(f"      and {len(problems) - 3} more")
    if check:
        warn_stale()


def selectable(games: list[CatalogGame], teams: Mapping[str, Franchise]) -> dict[str, list[str]]:
    """Each game built in memory, as `fb select` would build it: why it could not be
    selected (empty: it plays in full)."""
    from fb.nfl import source

    out: dict[str, list[str]] = {}
    for season in sorted({g.season for g in games}):
        rows = source.season_rows(season)
        by_game: dict[str, list[capture.Row]] = {}
        for r in rows:
            by_game.setdefault(r["game_id"], []).append(r)
        styles = tendencies.measure(capture.clean_row(r) for r in rows)
        roster_rows = source.roster(season)
        for g in (g for g in games if g.season == season):
            raw = by_game.get(g.game_id)
            if not raw:
                out[g.game_id] = ["no plays in the source"]
                continue
            result = ingest.trial_build(g, raw, roster_rows, teams, styles)
            out[g.game_id] = result.errors if isinstance(result, build.Failed) else []
    return out


def report_build(game_id: str, result: BuiltGame | build.Failed) -> None:
    if isinstance(result, build.Failed):
        typer.echo(f"{game_id}: not built (v{build.VERSION}):")
        for e in result.errors:
            typer.echo(f"    {e}")
        return
    warnings: list[str] = result.timeline["warnings"]
    plays = len(result.timeline["plays"])
    ref = result.timeline["game"]["ref"]
    typer.echo(
        f"{game_id}: built v{result.version}, {plays} rows, {len(warnings)} warnings"
        f"  {CLIENT}/?game={ref}"
    )
    for w in warnings:
        typer.echo(f"    {w}")


@app.command("select")
def select_games(
    game_ids: Annotated[list[str], typer.Argument(help="Game ids, as `fb candidates` lists them.")],
) -> None:
    """Approve games: capture their data, build them, and give each a public ref."""
    from fb.nfl import source

    with Session(database()) as session:
        by_season: dict[int, list[str]] = {}
        for game_id in game_ids:
            game = session.get(CatalogGame, game_id)
            if game is None:
                raise SystemExit(f"{game_id} is not in the catalog: run `fb catalog` first")
            by_season.setdefault(game.season, []).append(game_id)
        banned = source.real_names(source.schedules())
        for season, ids in sorted(by_season.items()):
            rows = source.season_rows(season)
            measure_season(session, season, rows)
            roster = source.roster(season)
            for game_id in ids:
                result = ingest.import_game(
                    session, game_id, rows, roster, now=datetime.now(UTC), banned=banned
                )
                report_build(game_id, result)
    warn_stale()


def warn_stale() -> None:
    """Name each nflverse source this command read that is older than a month."""
    from fb.nfl import source

    for name, days in source.stale():
        season = name.rsplit(" ", 1)[-1]
        hint = f"fb refresh {season}" if season.isdigit() else "fb refresh"
        typer.echo(f"note: nflverse {name} is {days} days old: {hint} downloads it again")


@app.command()
def refresh(
    seasons: Annotated[
        list[int] | None,
        typer.Argument(help="Seasons to download again (default: every season downloaded)."),
    ] = None,
) -> None:
    """Download nflverse data again (nothing else does: other commands use what is cached)."""
    from fb.nfl import source

    wanted = seasons or source.seasons_of(source.ledger())
    fetched = source.refresh(wanted)
    typer.echo(f"downloaded {len(fetched)} sources: {', '.join(fetched)}")
    typer.echo("Selected games keep their captured data: fb select them again to use this.")


def measure_season(session: Session, season: int, rows: list[capture.Row]) -> None:
    styles = tendencies.measure(capture.clean_row(r) for r in rows)
    ingest.store_styles(session, season, styles, datetime.now(UTC))
    plays = sum(
        sum(c.values())
        for k, c in styles[tendencies.LEAGUE].items()
        if k.startswith("off.formation|")
    )
    typer.echo(f"{season}: tendencies for {len(styles) - 1} teams ({plays} downs)")


@app.command("lengths")
def measure_lengths(
    seasons: Annotated[
        list[int] | None, typer.Argument(help="Seasons to measure (default: lengths.SEASONS).")
    ] = None,
) -> None:
    """Rewrite lengths.json: how long the ball is live, by the kind of down (from timed
    downs), for a down the record does not time."""
    from fb.nfl import evidence, lengths, source

    def downs() -> Iterator[PartialDown]:
        for season in seasons or lengths.SEASONS:
            rows = [capture.clean_row(r) for r in source.season_rows(season)]
            for row, after in zip(rows, evidence.following(rows), strict=True):
                p = evidence.partial(row, {}, after)
                if p is not None and not isinstance(p, evidence.Skip):
                    yield p

    table = lengths.measure(downs())
    lengths.FILE.write_text(json.dumps(table, indent=1, sort_keys=True) + "\n")
    typer.echo(f"wrote {lengths.FILE.name}: {len(table['by'])} kinds by yards, all {table['all']}s")
    warn_stale()


@app.command("tendencies")
def measure_tendencies(
    seasons: Annotated[list[int] | None, typer.Argument(help="Seasons to measure.")] = None,
    era: Annotated[
        bool, typer.Option("--era", help="Rewrite the fallback league (era.json) instead.")
    ] = False,
) -> None:
    """Measure each team's real tendencies for whole seasons (filling a down picks from them)."""
    from fb.nfl import source

    if era:
        league = {
            s: tendencies.measure(capture.clean_row(r) for r in source.season_rows(s))[
                tendencies.LEAGUE
            ]
            for s in tendencies.ERA_SEASONS
        }
        counts = tendencies.era(*(league[s] for s in tendencies.ERA_SEASONS))
        tendencies.ERA_FILE.write_text(json.dumps(counts, indent=1, sort_keys=True) + "\n")
        typer.echo(f"wrote {tendencies.ERA_FILE.name}: {len(counts)} keys")
        warn_stale()
        return
    if not seasons:
        raise SystemExit("name seasons to measure, or pass --era")
    with Session(database()) as session:
        for season in seasons:
            measure_season(session, season, source.season_rows(season))
    warn_stale()


@app.command("build")
def build_games(
    game_ids: Annotated[
        list[str] | None, typer.Argument(help="Games to rebuild (default: --all).")
    ] = None,
    all_games: Annotated[bool, typer.Option("--all", help="Every captured game.")] = False,
    force: Annotated[bool, typer.Option("--force", help="Rebuild even when up to date.")] = False,
) -> None:
    """Rebuild games from their stored data with the current method (no network)."""
    with Session(database()) as session:
        ids = game_ids or (list(session.exec(select(GameSource.game_id))) if all_games else [])
        if not ids:
            raise SystemExit("name games to rebuild, or pass --all")
        for game_id in ids:
            source = session.get(GameSource, game_id)
            latest = reads.latest_build(session, game_id)
            if (
                not force and source and latest
                and latest.version == build.VERSION and latest.source_digest == source.digest
            ):  # fmt: skip
                typer.echo(f"{game_id}: up to date (v{latest.version})")
                continue
            report_build(game_id, ingest.build_game(session, game_id, datetime.now(UTC)))


@app.command()
def audit(
    season: Annotated[int, typer.Option("--season", "-s", help="The season to check.")],
    show: Annotated[int, typer.Option("--show", "-n", help="Failed games to list.")] = 10,
) -> None:
    """How well the current method fits a whole season, and how cleanly its
    downs complete (in memory; nothing is stored)."""
    from fb.nfl.audit import audit as run_audit

    s = read_season(season)
    games = (game_of(s, gid) for gid in sorted(s.rows_by_game) if gid in s.schedule)
    report = run_audit(games, PLACEHOLDER_TEAMS, s.styles)
    pct = 100 * report.built / max(1, report.total)
    typer.echo(
        f"{season}: {report.built}/{report.total} games fit method v{build.VERSION} ({pct:.0f}%)"
    )
    if report.failures:
        typer.echo("failures:")
        for k, n in report.failures.most_common():
            typer.echo(f"  {n:4d}  {k}")
    if report.warnings:
        typer.echo("warnings:")
        for k, n in report.warnings.most_common(8):
            typer.echo(f"  {n:4d}  {k}")
    for game_id, error in report.failed[:show]:
        typer.echo(f"    {game_id}  {error}")
    for line in downs_report(report.downs):
        typer.echo(line)
    warn_stale()


# Every franchise under a placeholder name, for building games in memory.
PLACEHOLDER_TEAMS = {
    k: Franchise(key=k, city="City", nickname="Team", abbr=k[:3]) for k in FRANCHISES
}


@dataclass
class Season:
    """A season's source, read once: its rows by game, tendencies, rosters and schedule."""

    season: int
    rows_by_game: dict[str, list[transform.Row]]
    styles: dict[str, tendencies.Counts]
    roster_rows: list[transform.Row]
    schedule: dict[str, transform.Row]


def game_of(s: Season, gid: str) -> tuple[CatalogGame, list[transform.Row], list[RosterEntry]]:
    """A game as the audit takes it: the game, its raw rows, its roster."""
    raw = s.rows_by_game[gid]
    game = transform.catalog_game(s.schedule[gid])
    appearing = ingest.appearing(capture.source_rows(raw, gid))
    mine = ingest.game_roster(game, s.roster_rows, appearing)
    return game, raw, ingest.unsaved_roster(s.season, mine)


def read_season(season: int) -> Season:
    from fb.nfl import source

    rows = source.season_rows(season)
    rows_by_game: dict[str, list[transform.Row]] = {}
    for r in rows:
        rows_by_game.setdefault(r["game_id"], []).append(r)
    return Season(
        season,
        rows_by_game,
        tendencies.measure(capture.clean_row(r) for r in rows),
        source.roster(season),
        {r["game_id"]: r for r in source.schedules() if r["season"] == season},
    )


def downs_report(d: Downs) -> list[str]:
    def pct(n: int, of: int) -> str:
        return f"{100 * n / max(1, of):.1f}%"

    out = [f"downs: {d.total} real, {d.made} made ({pct(d.made, d.total)})"]
    for title, counts in (("skipped", d.skipped), ("filled", d.filled)):
        if counts:
            out.append(f"{title}:")
            out += [f"  {n:5d}  {k} ({pct(n, d.made)})" for k, n in counts.most_common(16)]
    return out


teams_app = typer.Typer(help="Name the 32 teams yourself.", no_args_is_help=True)
app.add_typer(teams_app, name="teams")

# Your team names, by franchise key. Holds no real name (the checks refuse one).
TEAMS_FILE = SERVER_DIR / "curated" / "teams.json"


def read_choices() -> teams.Choices:
    return teams.parse(TEAMS_FILE.read_text()) if TEAMS_FILE.exists() else {}


def write_choices(choices: teams.Choices) -> None:
    TEAMS_FILE.parent.mkdir(parents=True, exist_ok=True)
    TEAMS_FILE.write_text(teams.dump(choices))


@teams_app.command("name")
def name_teams(
    keys: Annotated[
        list[str] | None, typer.Argument(help="Franchises to name, e.g. CHI LV (default: all).")
    ] = None,
    redo: Annotated[bool, typer.Option("--redo", help="Revisit teams already named.")] = False,
) -> None:
    """Pick each team's city, nickname and abbreviation. Enter keeps what is shown;
    every answer is saved at once, so you can stop (Ctrl-C) and come back."""
    from fb.nfl import source
    from fb.nfl.franchises import FRANCHISES

    wanted = [k.upper() for k in keys] if keys else list(FRANCHISES)
    unknown = [k for k in wanted if k not in FRANCHISES]
    if unknown:
        raise SystemExit(f"unknown franchise {', '.join(unknown)}: one of {' '.join(FRANCHISES)}")
    with Session(database()) as session:
        ingest.ensure_franchises(session)
        session.commit()
        current = {
            f.key: teams.TeamChoice(city=f.city, nickname=f.nickname, abbr=f.abbr)
            for f in session.exec(select(Franchise))
        }
    choices = read_choices()
    real = source.real_teams()
    warn_stale()
    banned = teams.banned_words(t for eras in real.values() for t in eras)
    todo = [k for k in wanted if keys or redo or k not in choices]
    if not todo:
        typer.echo(f"every team is named ({TEAMS_FILE}); pass --redo or team keys to change one")
        return
    typer.echo(f"Saving to {TEAMS_FILE}. Enter keeps the value in [brackets]; Ctrl-C stops.\n")
    for n, key in enumerate(todo, 1):
        eras = real[key]
        was = "".join(f"  (was {c} {k})" for c, k, _ in eras[1:])
        now = choices.get(key) or current[key]
        typer.echo(
            f"{key}  {n}/{len(todo)}   real: {eras[0][0]} {eras[0][1]}{was}" if eras else key
        )
        while True:
            pick = teams.clean(
                teams.TeamChoice(
                    city=typer.prompt("  city", default=now.city),
                    nickname=typer.prompt("  nickname", default=now.nickname),
                    abbr=typer.prompt("  abbreviation", default=now.abbr),
                )
            )
            others = {**current, **choices}
            wrong = teams.problems(key, pick, others, banned)
            if not wrong:
                break
            for w in wrong:
                typer.echo(f"  ! {w}")
            now = pick
        choices[key] = pick
        write_choices(choices)
        typer.echo(f"  saved: {pick.city} {pick.nickname} ({pick.abbr})\n")
    typer.echo(f"{len(choices)}/{len(FRANCHISES)} teams named. Next: fb teams apply")


@teams_app.command("apply")
def apply_teams() -> None:
    """Put your team names into the database, then rebuild every game with them."""
    choices = read_choices()
    if not choices:
        raise SystemExit(f"no team names yet ({TEAMS_FILE}): run `fb teams name` first")
    with Session(database()) as session:
        changed = ingest.apply_teams(session, choices)
        typer.echo(f"{changed} teams renamed ({len(choices)} named in {TEAMS_FILE.name})")
        if not changed:
            return
        for game_id in session.exec(select(GameSource.game_id)).all():
            report_build(game_id, ingest.build_game(session, game_id, datetime.now(UTC)))
    typer.echo("Sessions already running keep the old names; new ones use these.")


@app.command("downs")
def dump_downs(
    ref: str,
    out: Annotated[Path, typer.Option("--out", "-o", help="a JSON file outside the repo")],
) -> None:
    """Write a built game as the client gets it (its plays and every down, refs only), for
    the choreographer's sweeps and for finding a down: never into the repo."""
    target = out.expanduser().resolve()
    if target.is_relative_to(SERVER_DIR.parent):
        raise typer.BadParameter("write it outside the repo", param_hint="--out")
    with Session(database()) as session:
        built = reads.current_build(session, ref)
    if built is None:
        raise typer.BadParameter(f"no current build of {ref} (fb selected; fb build --all)")
    record = library.game_record(built[1])
    target.write_text(record.model_dump_json() + "\n")
    told = sum(d.down is not None for d in record.downs)
    typer.echo(f"{ref}: {len(record.downs)} downs, {told} the record can tell, to {target}")


@app.command("library")
def build_library(
    seasons: Annotated[
        list[int] | None,
        typer.Argument(help="Seasons to add (default: none, only bring what it holds up to date)."),
    ] = None,
) -> None:
    """Build seasons into the lab's library and write its files, for the lab's Downs page.

    The library is a database of its own (not fb.db, so the game picker is unchanged) and
    the files the lab reads, in FB_LIBRARY (default ~/.local/share/fb/library), outside
    the repo. Games built with the current method are kept; run it again after a VERSION
    bump or a change of team names to rebuild what it holds (offline)."""
    from fb.nfl import source

    root = Settings().library.expanduser().resolve()
    if root.is_relative_to(SERVER_DIR.parent):
        raise SystemExit(f"FB_LIBRARY must be outside the repo: {root}")
    root.mkdir(parents=True, exist_ok=True)
    url = f"sqlite:///{root / 'library.db'}"
    migrate_to_head(url)
    with Session(make_engine(url)) as session:
        if seasons:
            rows = source.schedules()
            ingest.refresh_catalog(session, rows, source.real_names(rows))
        renamed = ingest.apply_teams(session, read_choices())
        if renamed:
            typer.echo(f"{renamed} teams renamed: every game is rebuilt")
        held = session.exec(select(GameSource.game_id)).all()
        for game_id in held:
            if renamed or not up_to_date(session, game_id):
                report_build(game_id, ingest.build_game(session, game_id, datetime.now(UTC)))
        for season in seasons or []:
            add_season(session, season)
        games, downs = write_library(session, root)
    typer.echo(f"library: {games} games, {downs} downs, in {root}")
    warn_stale()


def up_to_date(session: Session, game_id: str) -> bool:
    """Built with the current method from the source as captured."""
    source = session.get(GameSource, game_id)
    latest = reads.latest_build(session, game_id)
    return bool(
        source and latest
        and latest.version == build.VERSION and latest.source_digest == source.digest
    )  # fmt: skip


def add_season(session: Session, season: int) -> None:
    """Capture and build every played game of a season the library lacks."""
    from fb.nfl import source

    played = session.exec(
        select(CatalogGame).where(
            CatalogGame.season == season, col(CatalogGame.home_score).is_not(None)
        )
    ).all()
    wanted = [g.game_id for g in played if session.get(GameSource, g.game_id) is None]
    typer.echo(f"{season}: {len(played)} games played, {len(wanted)} to add")
    if not wanted:
        return
    rows = source.season_rows(season)
    measure_season(session, season, rows)
    roster = source.roster(season)
    banned = source.real_names(source.schedules())
    for i, game_id in enumerate(wanted, 1):
        result = ingest.import_game(
            session, game_id, rows, roster, now=datetime.now(UTC), banned=banned
        )
        if isinstance(result, build.Failed):
            report_build(game_id, result)
        elif i % 25 == 0:
            typer.echo(f"  {i} of {len(wanted)}")


def write_library(session: Session, root: Path) -> tuple[int, int]:
    """Write every current game's record to games/REF.json, the index to index.json and
    each game's score as it went to scores.json, removing the records of games no longer
    held. Returns (games, downs)."""
    games_dir = root / "games"
    games_dir.mkdir(exist_ok=True)
    chosen = session.exec(
        select(CatalogGame)
        .where(CatalogGame.selected)
        .order_by(col(CatalogGame.gameday), col(CatalogGame.game_id))
    ).all()
    records: list[GameRecord] = []
    for g in chosen:
        built = reads.current_build(session, g.ref or "")
        if built is not None and built[1].version == build.VERSION:
            records.append(library.game_record(built[1]))
    keep = {f"{r.game.ref}.json" for r in records}
    for old in games_dir.glob("*.json"):
        if old.name not in keep:
            old.unlink()
    for r in records:
        (games_dir / f"{r.game.ref}.json").write_text(r.model_dump_json() + "\n")
    index = LibraryIndex(games=[r.game for r in records], downs=library.index(records))
    (root / "index.json").write_text(index.model_dump_json() + "\n")
    scores = LibraryScores(games=[library.scores(r) for r in records])
    (root / "scores.json").write_text(scores.model_dump_json() + "\n")
    return len(records), len(index.downs)


@app.command()
def selected() -> None:
    """List selected games with their builds and links."""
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
            latest = reads.latest_build(session, g.game_id)
            stale = latest is not None and latest.version < build.VERSION
            status = (
                f"v{latest.version}{' (stale: fb build --all)' if stale else ''}"
                if latest
                else "not built"
            )
            typer.echo(f"{g.game_id:<16} {label(g, teams)}  [{status}]\n    {CLIENT}/?game={g.ref}")
        if chosen:
            typer.echo(f"\nOr open {CLIENT} and pick one.")


def main() -> None:
    app()
