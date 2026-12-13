"""How well the current method fits a set of games. Pure.

Builds each game in memory with placeholder names (nothing is stored) and
tallies failures and warnings by kind, numbers blanked, so the commonest gaps
in the method rise to the top.
"""

import re
from collections import Counter
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field

from fb.nfl import build, capture
from fb.nfl.models import CatalogGame, Franchise
from fb.nfl.transform import Row


@dataclass
class Report:
    built: int = 0
    failed: list[tuple[str, str]] = field(default_factory=list)  # (game_id, first error)
    failures: Counter[str] = field(default_factory=Counter)
    warnings: Counter[str] = field(default_factory=Counter)

    @property
    def total(self) -> int:
        return self.built + len(self.failed)


def kind(message: str) -> str:
    """A message with its numbers blanked, so like failures count together."""
    return re.sub(r"\d+(\.\d+)?", "N", message)


def audit(
    games: Iterable[tuple[CatalogGame, list[Row]]], franchises: Mapping[str, Franchise]
) -> Report:
    report = Report()
    for game, rows in games:
        game = game.model_copy(update={"ref": game.ref or "audit"})
        result = build.build(
            game,
            capture.source_rows(rows, game.game_id),
            franchises,
            None,
            lambda _: ("A Player", "A. Player"),
        )
        if isinstance(result, build.Built):
            report.built += 1
            report.warnings.update(kind(w) for w in result.timeline.warnings)
        else:
            report.failed.append((game.game_id, result.errors[0]))
            report.failures[kind(result.errors[0])] += 1
    return report
