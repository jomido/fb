"""How well the current method fits a set of games. Pure.

Builds each game in memory with placeholder names (nothing is stored) and
tallies failures and warnings by kind, numbers blanked, so the commonest gaps
in the method rise to the top.

It also counts how each real down is drawn (`Downs`): clean (completion met
every fact the record holds), noted (drawn, but completion could not meet a
fact exactly), failed (completion raised: the down is not drawn), or skipped
(a kick, a try, a fumble, a lateral: not drawn yet); and the feats drawn. A game that fails to
build still has its downs counted, planned in the source's order rather than
the order of play, which only moves the chained hash.
"""

import re
from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field

from fb.nfl import build, capture, evidence, transform
from fb.nfl.call import Burst, Tackle, problems
from fb.nfl.models import CatalogGame, Franchise, RosterEntry
from fb.nfl.plan import Planned
from fb.nfl.tendencies import Counts
from fb.nfl.transform import Row


@dataclass
class Downs:
    clean: int = 0
    noted: int = 0
    failed: int = 0
    skipped: Counter[str] = field(default_factory=Counter)  # by reason
    notes: Counter[str] = field(default_factory=Counter)  # by kind, once per down
    errors: Counter[str] = field(default_factory=Counter)  # by kind
    feats: Counter[str] = field(default_factory=Counter)  # drawn feats, by what they are

    @property
    def drawn(self) -> int:
        return self.clean + self.noted

    @property
    def total(self) -> int:
        """Real downs: every snap the method meets, drawn or not."""
        return self.drawn + self.failed + sum(self.skipped.values())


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


DRAW_FAILED = re.compile(r"play (\d+): could not be drawn \((.*)\)$")


def count_downs(
    downs: Downs, rows: Sequence[Row], roster: Sequence[RosterEntry],
    plans: Mapping[int, Planned], warnings: Sequence[str],
) -> None:  # fmt: skip
    """Add one game's downs to `downs`. `plans` and `warnings` are the
    game's planning (build.Built.plans, or plan.plan_game)."""
    by_id = {r.person_id: r for r in roster}
    errors = {int(m[1]): m[2] for w in warnings if (m := DRAW_FAILED.search(w))}
    for row, after in zip(rows, evidence.following(rows), strict=True):
        p = evidence.partial(row, by_id, after)
        if p is None:
            continue
        if isinstance(p, evidence.Skip):
            downs.skipped[kind(p.reason)] += 1
            continue
        planned = plans.get(int(p.id))
        if planned is None:
            downs.failed += 1
            downs.errors[kind(errors.get(int(p.id), "not planned"))] += 1
            continue
        call = planned.done.call
        tacklers = {s for b in call.beats if isinstance(b, Tackle) for s in b.by}
        downs.feats.update(
            f.kind
            if not isinstance(f, Burst)
            else "breakaway"
            if f.by not in tacklers
            else "shoestring"
            if f.shoestring
            else "chase-down"
            for f in call.feats
        )
        found = set(map(kind, planned.done.notes)) | {
            f"cannot be drawn: {kind(x)}" for x in problems(planned.done.call)
        }
        if found:
            downs.noted += 1
            downs.notes.update(found)
        else:
            downs.clean += 1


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
        result, plans, warnings = plan(game, rows, roster, franchises, styles)
        if isinstance(result, build.Built):
            report.built += 1
            report.warnings.update(kind(w) for w in warnings)
        else:
            report.failed.append((game.game_id, result.errors[0]))
            report.failures[kind(result.errors[0])] += 1
        count_downs(report.downs, rows, roster, plans, warnings)
    return report


def plan(
    game: CatalogGame, rows: list[Row], roster: Sequence[RosterEntry],
    franchises: Mapping[str, Franchise], styles: Mapping[str, Counts] | None = None,
) -> tuple[build.Built | build.Failed, dict[int, Planned], list[str]]:  # fmt: skip
    """One game built in memory with placeholder names, and its downs completed: the
    build, the planned downs by play id, and the warnings. `rows` are the source's
    (capture.source_rows). A game that fails to build still has its downs planned, in
    the source's order rather than the order of play, which only moves the chained hash."""
    game = game.model_copy(update={"ref": game.ref or "audit"})
    result = build.build(
        game, rows, franchises, None, lambda _: ("A Player", "A. Player"), roster, styles
    )
    if isinstance(result, build.Built):
        return result, dict(result.plans), list(result.timeline.warnings)
    warnings: list[str] = []
    in_source = [transform.play(r, 0) for r in rows]
    plans = build.plan_downs(game, rows, in_source, roster, styles or {}, warnings)
    return result, plans, warnings
