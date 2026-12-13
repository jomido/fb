"""Franchises: identity follows the club across relocations. Pure data."""

# Era team code -> franchise key (the club's current code).
CODE_TO_FRANCHISE: dict[str, str] = {
    "OAK": "LV",
    "SD": "LAC",
    "STL": "LA",
    "LAR": "LA",
}

FRANCHISES: tuple[str, ...] = (
    "ARI", "ATL", "BAL", "BUF", "CAR", "CHI", "CIN", "CLE", "DAL", "DEN", "DET",
    "GB", "HOU", "IND", "JAX", "KC", "LA", "LAC", "LV", "MIA", "MIN", "NE", "NO",
    "NYG", "NYJ", "PHI", "PIT", "SEA", "SF", "TB", "TEN", "WAS",
)  # fmt: skip


def franchise_of(code: str) -> str:
    """The franchise key for any era's team code. Raises on an unknown code."""
    key = CODE_TO_FRANCHISE.get(code, code)
    if key not in FRANCHISES:
        raise ValueError(f"unknown team code {code!r}")
    return key
