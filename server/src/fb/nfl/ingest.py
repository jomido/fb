"""Imperative shell for NFL data: writes sources, builds and fictional identities.

Rows come in as plain dicts (fetched by source.py); names are generated here
for any id seen for the first time, and an existing name (generated or
curated) is never changed. Selecting a game captures its source and builds
it; a game is selected only once it has a build.
"""

import secrets
from collections.abc import Callable, Mapping
from datetime import datetime
from typing import Any

from sqlmodel import Session, col, select

from fb.nfl import build, capture, names, transform
from fb.nfl.franchises import FRANCHISES, franchise_of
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
from fb.nfl.teams import TeamChoice
from fb.nfl.tendencies import Counts

Row = dict[str, Any]


def _person_names(session: Session) -> set[str]:
    return {f"{p.first} {p.last}".casefold() for p in session.exec(select(Person))}


def ensure_franchises(session: Session) -> None:
    existing = {f.key: f for f in session.exec(select(Franchise))}
    taken = {v.casefold() for f in existing.values() for v in (f.city, f.nickname, f.abbr)}
    for key in FRANCHISES:
        if key in existing:
            continue
        city, nickname, abbr = names.team_identity(key, taken)
        taken |= {city.casefold(), nickname.casefold(), abbr.casefold()}
        session.add(Franchise(key=key, city=city, nickname=nickname, abbr=abbr))


def apply_teams(session: Session, choices: Mapping[str, TeamChoice]) -> int:
    """Hand-picked identities onto franchises, marked curated. Returns how many changed."""
    ensure_franchises(session)
    changed = 0
    for f in session.exec(select(Franchise)):
        c = choices.get(f.key)
        if c is None:
            continue
        if (f.city, f.nickname, f.abbr, f.curated) != (c.city, c.nickname, c.abbr, True):
            f.city, f.nickname, f.abbr, f.curated = c.city, c.nickname, c.abbr, True
            session.add(f)
            changed += 1
    session.commit()
    return changed


def ensure_people(
    session: Session, ids: dict[str, str], banned: frozenset[str] = frozenset()
) -> int:
    """Create a fictional Person for each new id (id -> kind). Returns how many were made."""
    known = set(session.exec(select(Person.id).where(col(Person.id).in_(list(ids)))))
    fresh = sorted(i for i in ids if i not in known)
    if not fresh:
        return 0
    taken = _person_names(session)
    for pid in fresh:
        first, last = names.person_name(pid, taken, banned)
        taken.add(f"{first} {last}".casefold())
        session.add(Person(id=pid, kind=ids[pid], first=first, last=last))
    return len(fresh)


def ensure_stadiums(session: Session, stadium_ids: set[str]) -> None:
    existing = {s.id: s.name for s in session.exec(select(Stadium))}
    taken = {n.casefold() for n in existing.values()}
    for sid in sorted(stadium_ids - set(existing)):
        name = names.stadium_name(sid, taken)
        taken.add(name.casefold())
        session.add(Stadium(id=sid, name=name))


def refresh_catalog(session: Session, rows: list[Row], banned: frozenset[str] = frozenset()) -> int:
    """Upsert every schedule row; selection and import state are kept. Returns rows written."""
    ensure_franchises(session)
    games = [transform.catalog_game(r) for r in rows]
    current = {g.game_id: g for g in session.exec(select(CatalogGame))}
    for g in games:
        old = current.get(g.game_id)
        if old is not None:
            g.selected, g.plays_imported_at = old.selected, old.plays_imported_at
        session.merge(g)
    people: dict[str, str] = {}
    for g in games:
        for pid, kind in ((g.home_coach, "coach"), (g.away_coach, "coach"), (g.referee, "referee")):
            if pid:
                people[pid] = kind
    ensure_people(session, people, banned)
    ensure_stadiums(session, {g.stadium_id for g in games if g.stadium_id})
    session.commit()
    return len(games)


# Roster statuses of players dressed for a game; the rest (cut, reserve, practice
# squad...) only count when they appear in the game's rows. Weekly lists run past
# 100 a team, more than there are jersey numbers.
DRESSED = frozenset({"ACT", "INA"})


def appearing(rows: list[Row]) -> set[str]:
    """Everyone a game's source rows put on the field or name. Pure."""
    _, parts = transform.game_plays(rows)
    on_field = {
        pid for r in rows for k in capture.ID_LISTS if k in r for pid in str(r[k]).split(";")
    }
    return on_field | {p.person_id for p in parts}


def unsaved_roster(season: int, rows: list[Row]) -> list[RosterEntry]:
    """Roster rows as entries kept in memory only (the audit's): no jersey
    number (0), the first row for each player in a franchise. Pure."""
    out: dict[tuple[str, str], RosterEntry] = {}
    for r in rows:
        key = (franchise_of(r["team"]), r["gsis_id"])
        out.setdefault(key, RosterEntry(
            season=season, franchise=key[0], person_id=key[1],
            position=r.get("position") or "?", number=0,
            height=_measure(r.get("height")), weight=_measure(r.get("weight")),
        ))  # fmt: skip
    return list(out.values())


def trial_build(
    game: CatalogGame,
    pbp_rows: list[Row],
    roster_rows: list[Row],
    franchises: Mapping[str, Franchise],
    styles: Mapping[str, Counts],
) -> build.Built | build.Failed:
    """The game built in memory, as selecting it would build it (`fb candidates`): whether
    it would be selected, and if not, why. `pbp_rows` are its raw rows; nothing is stored,
    and no names are used. Pure."""
    rows = capture.source_rows(pbp_rows, game.game_id)
    roster = unsaved_roster(game.season, game_roster(game, roster_rows, appearing(rows)))
    game = game.model_copy(update={"ref": game.ref or "trial"})
    return build.in_full(build.build(game, rows, franchises, None, lambda _: None, roster, styles))


def game_roster(game: CatalogGame, roster_rows: list[Row], appear: set[str]) -> list[Row]:
    """The rows for this game's two teams (and week, when rows are weekly), for
    players dressed or appearing (`appear`). A row without a status counts. Pure."""
    codes = {game.home_code, game.away_code}
    return [
        r
        for r in roster_rows
        if r.get("team") in codes
        and r.get("gsis_id")
        and (r.get("week") is None or int(r["week"]) == game.week)
        and (r.get("status") in DRESSED or not r.get("status") or r["gsis_id"] in appear)
    ]


def _measure(value: Any) -> int | None:
    return None if value is None or value != value else round(float(value))  # NaN != NaN


def ensure_roster(session: Session, season: int, rows: list[Row]) -> None:
    """A RosterEntry with a fictional number for each (franchise, player) not
    already entered; an existing entry gains a height or weight it lacks."""
    by_team: dict[str, list[Row]] = {}
    for r in rows:
        by_team.setdefault(franchise_of(r["team"]), []).append(r)
    for franchise, team_rows in by_team.items():
        entries = session.exec(
            select(RosterEntry).where(
                RosterEntry.season == season, RosterEntry.franchise == franchise
            )
        ).all()
        have = {e.person_id: e for e in entries}
        taken = {e.number for e in entries}
        for r in sorted(team_rows, key=lambda r: r["gsis_id"]):
            pid = r["gsis_id"]
            height, weight = _measure(r.get("height")), _measure(r.get("weight"))
            entry = have.get(pid)
            if entry is not None:
                if (entry.height is None and height) or (entry.weight is None and weight):
                    entry.height, entry.weight = entry.height or height, entry.weight or weight
                    session.add(entry)
                continue
            position = r.get("position") or "?"
            number = names.jersey_number(pid, position, taken)
            taken.add(number)
            entry = RosterEntry(
                season=season,
                franchise=franchise,
                person_id=pid,
                position=position,
                number=number,
                height=height,
                weight=weight,
            )
            have[pid] = entry
            session.add(entry)


def store_styles(
    session: Session, season: int, styles: Mapping[str, dict[str, dict[str, int]]], now: datetime
) -> None:
    """Replace a season's tendencies (tendencies.measure) with these."""
    for old in session.exec(select(TeamStyle).where(TeamStyle.season == season)):
        session.delete(old)
    session.flush()
    session.add_all(
        TeamStyle(season=season, franchise=team, counts=dict(counts), measured_at=now)
        for team, counts in styles.items()
    )
    session.commit()


def capture_game(
    session: Session,
    game_id: str,
    pbp_rows: list[Row],
    roster_rows: list[Row],
    now: datetime,
    banned: frozenset[str] = frozenset(),
) -> GameSource:
    """Store a game's name-free source, and create everyone in it."""
    game = session.get(CatalogGame, game_id)
    if game is None:
        raise LookupError(f"{game_id} is not in the catalog: run the catalog refresh first")
    rows = capture.source_rows(pbp_rows, game_id)
    if not rows:
        raise LookupError(f"no plays for {game_id}")
    appear = appearing(rows)
    roster = game_roster(game, roster_rows, appear)
    ensure_people(
        session,
        dict.fromkeys(appear, "player") | {r["gsis_id"]: "player" for r in roster},
        banned,
    )
    ensure_roster(session, game.season, roster)
    source = session.get(GameSource, game_id) or GameSource(
        game_id=game_id, captured_at=now, digest="", rows=[]
    )
    source.rows, source.digest, source.captured_at = rows, capture.digest(rows), now
    session.add(source)
    game.plays_imported_at = now
    session.add(game)
    session.commit()
    return source


def build_game(
    session: Session,
    game_id: str,
    now: datetime,
    make_ref: Callable[[], str] = lambda: secrets.token_hex(6),
) -> BuiltGame | build.Failed:
    """Build a captured game with the current method. A success is stored and
    selects the game; a failure changes nothing (an earlier build stays). A
    build with a down it can't draw is a failure: a game is played in full."""
    game = session.get(CatalogGame, game_id)
    source = session.get(GameSource, game_id)
    if game is None or source is None:
        raise LookupError(f"{game_id} has no captured source: select it first")
    game.ref = game.ref or make_ref()
    franchises = {f.key: f for f in session.exec(select(Franchise))}
    stadium = session.get(Stadium, game.stadium_id) if game.stadium_id else None
    _, parts = transform.game_plays(source.rows)
    roster = session.exec(
        select(RosterEntry).where(
            RosterEntry.season == game.season,
            col(RosterEntry.franchise).in_([game.home, game.away]),
        )
    ).all()
    ids = {p.person_id for p in parts} | {r.person_id for r in roster}
    people = {p.id: p for p in session.exec(select(Person).where(col(Person.id).in_(list(ids))))}

    def name_of(pid: str) -> tuple[str, str] | None:
        p = people.get(pid)
        return (f"{p.first} {p.last}", f"{p.first[0]}. {p.last}") if p else None

    styles = {
        t.franchise: t.counts
        for t in session.exec(select(TeamStyle).where(TeamStyle.season == game.season))
    }
    result = build.build(game, source.rows, franchises, stadium, name_of, roster, styles)
    result = build.in_full(result)
    if isinstance(result, build.Failed):
        session.rollback()
        return result
    row = BuiltGame(
        game_id=game_id,
        version=build.VERSION,
        source_digest=source.digest,
        built_at=now,
        timeline=result.timeline.model_dump(mode="json"),
    )
    game.selected = True
    session.add_all([row, game])
    session.commit()
    session.refresh(row)
    return row


def import_game(
    session: Session,
    game_id: str,
    pbp_rows: list[Row],
    roster_rows: list[Row],
    now: datetime,
    banned: frozenset[str] = frozenset(),
    make_ref: Callable[[], str] = lambda: secrets.token_hex(6),
) -> BuiltGame | build.Failed:
    """Select a game: capture its source, then build it."""
    capture_game(session, game_id, pbp_rows, roster_rows, now, banned)
    return build_game(session, game_id, now, make_ref)
