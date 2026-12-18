"""Real partial downs, one of each shape: `contract.json`, a fixture, and the web's copy.

`contract.json` holds real partial downs, one of each shape the record has (every beat
sequence in each participation era, and every case that once broke the drawing), with
people renamed `p1..` and play ids replaced by a name that starts with the season when
there is one.

`python -m fb.nfl.contract <path>` writes them filled (`fill.py`), as the client gets
them, to `web/src/plays/downs.json`: the choreographer's fixture (`vp run gen:downs`).
"""

import json
import re
import sys
from pathlib import Path

from pydantic import TypeAdapter

from fb.config import SERVER_DIR
from fb.nfl.down import Down, PartialDown
from fb.nfl.fill import Builds, Styles, fill
from fb.nfl.tendencies import ERA

PARTIALS = Path(__file__).with_name("contract.json")
WEB = SERVER_DIR.parent / "web" / "src" / "plays" / "downs.json"

# Heights (inches) and weights (pounds) for the men the record does not name: about the
# league's medians by group, so the fixture needs no roster.
BUILDS: Builds = {
    "": (74, 240), "QB": (75, 220), "RB": (70, 215), "WR": (72, 200), "TE": (77, 250),
    "OL": (77, 312), "DL": (75, 290), "LB": (74, 240), "DB": (72, 198),
}  # fmt: skip


def partials() -> list[PartialDown]:
    return TypeAdapter(list[PartialDown]).validate_json(PARTIALS.read_text())


def season_of(p: PartialDown) -> int:
    """The season its name starts with; else 2023 with all 22 men, else 2010."""
    year = re.match(r"\d{4}", p.id)
    return int(year[0]) if year else 2023 if len(p.players) >= 22 else 2010


def downs() -> list[tuple[str, Down]]:
    """Each partial by name, filled as a game would fill it (its seq is its place, from 1)."""
    refs = {m.person: m.person for p in partials() for m in p.players if m.person}
    return [
        (p.id, fill(p, seq=i, season=season_of(p), styles=Styles(league=ERA), seed="fixture",
                    refs=refs, builds=BUILDS))
        for i, p in enumerate(partials(), start=1)
    ]  # fmt: skip


def render() -> str:
    """A down to a line, as `{name, down}`."""
    lines = [
        json.dumps({"name": name, "down": d.model_dump(mode="json")}, sort_keys=True,
                   separators=(",", ":"))
        for name, d in downs()
    ]  # fmt: skip
    return "[\n" + ",\n".join(lines) + "\n]\n"


if __name__ == "__main__":
    Path(sys.argv[1]).write_text(render())
