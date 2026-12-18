"""How well the current method fits a set of games. Pure.

Builds each game in memory with placeholder names (nothing is stored) and
tallies failures and warnings by kind, numbers blanked, so the commonest gaps
in the method rise to the top.

It also counts the real downs (`Downs`): made (a Down the client gets), or
skipped (a free kick, some fumbles and laterals: what the record cannot tell
yet); and how often each field of a made down had to be filled (fill.py). A
game that fails to build still has its downs counted, made in the source's
order rather than the order of play, which only moves the chained hash.
"""

import re
from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field

from fb.nfl import build, capture, evidence, transform
from fb.nfl.down import Down
from fb.nfl.models import CatalogGame, Franchise, RosterEntry
from fb.nfl.tendencies import Counts
from fb.nfl.transform import Row


@dataclass
class Downs:
    made: int = 0
    skipped: Counter[str] = field(default_factory=Counter)  # by reason
    filled: Counter[str] = field(default_factory=Counter)  # by field, once per down

    @property
    def total(self) -> int:
        """Real downs: every snap the method meets, made or not."""
        return self.made + sum(self.skipped.values())


@dataclass
class Report:
    built: int = 0
    failed: list[tuple[str, str]] = field(default_factory=list)  # (game_id, first error)
    failures: Counter[str] = field(default_factory=Counter)
    warnings: Counter[str] = field(default_factory=Counter)
    downs: Downs = field(default_factory=Downs)

    @property
    def total(self) -> int:
        return self.built + len(self.failed)


def kind(message: str) -> str:
    """A message with its numbers blanked, so like failures count together."""
    return re.sub(r"\d+(\.\d+)?", "N", message)


def count_downs(
    downs: Downs, rows: Sequence[Row], roster: Sequence[RosterEntry], made: Mapping[int, Down]
) -> None:
    """Add one game's downs to `downs`. `made` is the game's downs by play id
    (build.Built.downs, or build.make_downs)."""
    by_id = {r.person_id: r for r in roster}
    for row, after in zip(rows, evidence.following(rows), strict=True):
        p = evidence.partial(row, by_id, after)
        if p is None:
            continue
        if isinstance(p, evidence.Skip):
            downs.skipped[kind(p.reason)] += 1
            continue
        d = made.get(int(p.id))
        if d is not None:
            downs.made += 1
            downs.filled.update(set(map(kind, d.filled)))


def audit(
    games: Iterable[tuple[CatalogGame, list[Row], Sequence[RosterEntry]]],
    franchises: Mapping[str, Franchise],
    styles: Mapping[str, Counts] | None = None,
) -> Report:
    """`games` are (game, its raw rows, its roster); `styles` the season's
    tendencies by franchise key (tendencies.measure), else the era's."""
    report = Report()
    for game, raw, roster in games:
        rows = capture.source_rows(raw, game.game_id)
        result, made, warnings = plan(game, rows, roster, franchises, styles)
        if isinstance(result, build.Built):
            report.built += 1
            report.warnings.update(kind(w) for w in warnings)
        else:
            report.failed.append((game.game_id, result.errors[0]))
            report.failures[kind(result.errors[0])] += 1
        count_downs(report.downs, rows, roster, made)
    return report


def plan(
    game: CatalogGame, rows: list[Row], roster: Sequence[RosterEntry],
    franchises: Mapping[str, Franchise], styles: Mapping[str, Counts] | None = None,
) -> tuple[build.Built | build.Failed, dict[int, Down], list[str]]:  # fmt: skip
    """One game built in memory with placeholder names, and its downs made: the build,
    the downs by play id, and the warnings. `rows` are the source's
    (capture.source_rows). A game that fails to build still has its downs made, in the
    source's order rather than the order of play, which only moves the chained hash."""
    game = game.model_copy(update={"ref": game.ref or "audit"})
    result = build.build(
        game, rows, franchises, None, lambda _: ("A Player", "A. Player"), roster, styles
    )
    if isinstance(result, build.Built):
        return result, dict(result.downs), list(result.timeline.warnings)
    in_source = [transform.play(r, i) for i, r in enumerate(rows)]
    _, refs = build.players(game, [], roster, lambda _: ("A Player", "A. Player"))
    made = build.make_downs(game, rows, in_source, roster, styles or {}, refs)
    return result, made, list(result.warnings)
