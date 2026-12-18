"""Each team's real tendencies for a season, as counts. Pure.

Filling a down (fill.py) takes what an older source leaves open (personnel,
the QB's alignment, the box, the coverage...) from how this team really
played that season. It keeps counts (`Counts`), not rates, so a thin sample can be
blended with the league's (`shares`).

A count is keyed `unit.feature|situation|kind`: unit `off` or `def` (the
team on offense or on defense), situation `short`, `long` or `early`
(`situation`), and kind `pass` (a dropback: passes, sacks, scrambles) or
`run`. The outcome is known when completion runs, so it asks for the look
given the kind, e.g. `off.personnel|long|pass`. Values are short codes:
personnel '11' (backs, tight ends) or '4-2-5' (linemen, linebackers, backs),
formation 'shotgun', coverage 'cover 3', counts '4', 'yes'/'no'.

Sources by season: play-by-play for formation (shotgun or not), tempo, run
gaps and pass depth and side (depth from 2006); participation (2016+) for
personnel, box, rushers and pressure, and coverage (2018+); FTN (2022+) for
play action, screens, RPOs, motion and blitzers. Where a
season lacks a source, the league's share falls back to `ERA`, measured
over the whole league in 2018 (and, for FTN features, 2022).
"""

import json
from collections import Counter
from collections.abc import Iterable, Mapping
from pathlib import Path
from typing import Any, Literal

from fb.nfl import evidence
from fb.nfl.franchises import franchise_of

Row = dict[str, Any]
Counts = dict[str, dict[str, int]]  # key -> value -> plays
LEAGUE = "NFL"  # the key the league's totals go under, beside the franchises
Kind = Literal["pass", "run"]


def situation(down: Any, distance: Any, yardline_100: Any) -> str:
    """`short` (two yards or less, or at the goal line), `long` (third or
    fourth and five or more), else `early`."""
    d, togo, yl = (int(v) if v is not None else None for v in (down, distance, yardline_100))
    if (togo is not None and togo <= 2) or (yl is not None and yl <= 3):
        return "short"
    if d is not None and d >= 3 and togo is not None and togo >= 5:
        return "long"
    return "early"


def kind(row: Row) -> Kind | None:
    """A dropback or a run; None for anything else (kneels, spikes, wiped plays)."""
    if row.get("qb_kneel") or row.get("qb_spike"):
        return None
    if row.get("play_type") == "pass" or row.get("qb_scramble"):
        return "pass"
    return "run" if row.get("play_type") == "run" else None


def offense_features(row: Row, k: Kind) -> dict[str, str]:
    out: dict[str, str] = {}
    text = row.get("part_offense_personnel")
    if personnel := evidence.offense_personnel(text):
        out["personnel"] = personnel
    if (n := evidence.linemen(text)) is not None:
        out["linemen"] = str(n)
    if formation := evidence.alignment(row):
        out["formation"] = formation
    if row.get("no_huddle") is not None:
        out["tempo"] = "no huddle" if row["no_huddle"] else "huddle"
    if "ftn_motion" in row:
        out["motion"] = "yes" if row["ftn_motion"] else "no"
        flags = (
            ("ftn_rpo", "rpo"),
            ("ftn_screen_pass", "screen"),
            ("ftn_play_action", "play action"),
        )
        out["concept"] = next((c for key, c in flags if row.get(key)), "plain")
    if k == "run" and row.get("run_location"):
        loc, gap = row["run_location"], row.get("run_gap")
        out["run"] = f"{loc} {gap}" if gap and loc != "middle" else str(loc)
    if k == "pass" and row.get("pass_length") and row.get("pass_location"):
        out["pass"] = f"{row['pass_length']} {row['pass_location']}"
    return out


def defense_features(row: Row, k: Kind) -> dict[str, str]:
    out: dict[str, str] = {}
    if personnel := evidence.defense_personnel(row.get("part_defense_personnel")):
        out["personnel"] = personnel
        out["dbs"] = personnel.rsplit("-", 1)[1]
    if row.get("part_defenders_in_box") is not None:
        out["box"] = str(int(row["part_defenders_in_box"]))
    if row.get("ftn_n_blitzers") is not None:
        out["blitzers"] = str(int(row["ftn_n_blitzers"]))
    if k == "pass":
        if row.get("part_number_of_pass_rushers") is not None:
            out["rushers"] = str(int(row["part_number_of_pass_rushers"]))
        coverage = row.get("part_defense_coverage_type")
        if coverage:
            out["coverage"] = str(coverage).lower().replace("_", " ")
        man = {"MAN_COVERAGE": "man", "ZONE_COVERAGE": "zone"}.get(
            str(row.get("part_defense_man_zone_type"))
        )
        if man:
            out["man"] = man
        if row.get("part_was_pressure") is not None:
            out["pressure"] = "yes" if row["part_was_pressure"] else "no"
    return out


def measure(rows: Iterable[Row]) -> dict[str, Counts]:
    """Every team's counts for the rows given (a season, cleaned), and the
    league's under `LEAGUE`. Rows with no team or kind are not counted."""
    tallies: dict[str, dict[str, Counter[str]]] = {}

    def add(team: str, unit: str, features: Mapping[str, str], where: str, k: str) -> None:
        for who in (team, LEAGUE):
            mine = tallies.setdefault(who, {})
            for feature, value in features.items():
                mine.setdefault(f"{unit}.{feature}|{where}|{k}", Counter())[value] += 1

    for row in rows:
        k = kind(row)
        if k is None or not row.get("posteam") or not row.get("defteam"):
            continue
        where = situation(row.get("down"), row.get("ydstogo"), row.get("yardline_100"))
        add(franchise_of(row["posteam"]), "off", offense_features(row, k), where, k)
        add(franchise_of(row["defteam"]), "def", defense_features(row, k), where, k)
    return {
        team: {key: dict(sorted(c.items())) for key, c in sorted(t.items())}
        for team, t in sorted(tallies.items())
    }


def shares(team: Counts, league: Counts, key: str, weight: float = 30.0) -> dict[str, float]:
    """The team's mix for `key`, pulled toward the league's by `weight` plays
    (a team with few plays looks like the league); the league's own mix comes
    from `ERA` when the season has none. Empty when nobody knows."""
    prior = _norm(league.get(key) or ERA.get(key) or {})
    mine = team.get(key) or {}
    n = sum(mine.values())
    if not prior and not n:
        return {}
    pull = weight if prior else 0.0
    values = set(prior) | set(mine)
    raw = {v: mine.get(v, 0) + pull * prior.get(v, 0.0) for v in values}
    return _norm(raw)


def _norm(counts: Mapping[str, float]) -> dict[str, float]:
    total = sum(counts.values())
    return {v: c / total for v, c in sorted(counts.items())} if total else {}


FTN_FEATURES = ("off.motion", "off.concept", "def.blitzers")
ERA_SEASONS = (2018, 2022)  # participation with coverage; FTN
ERA_FILE = Path(__file__).with_name("era.json")


def era(participation_league: Counts, ftn_league: Counts) -> Counts:
    """The fallback league: every count from a participation season, with the
    FTN features from an FTN season (`fb tendencies --era` writes it)."""
    out = {k: v for k, v in participation_league.items() if not k.startswith(FTN_FEATURES)}
    out |= {k: v for k, v in ftn_league.items() if k.startswith(FTN_FEATURES)}
    return dict(sorted(out.items()))


# The league in 2018 (participation with coverage) and 2022 (FTN), for seasons without them.
ERA: Counts = json.loads(ERA_FILE.read_text()) if ERA_FILE.exists() else {}
