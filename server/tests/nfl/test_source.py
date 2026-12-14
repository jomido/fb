"""source.py's cache bookkeeping (no network: loaders are stand-ins)."""

from collections.abc import Generator
from pathlib import Path

import polars as pl
import pytest
from nflreadpy.config import get_config, update_config

from fb.nfl import source

DAY = source.DAY


@pytest.fixture
def cache(tmp_path: Path) -> Generator[Path]:
    was = get_config().cache_dir
    update_config(cache_dir=tmp_path)
    source._read.clear()
    yield tmp_path
    update_config(cache_dir=was)
    source._read.clear()


def test_stale_names_only_sources_read_and_older_than_a_month() -> None:
    seen = {"pbp 2019": 0.0, "schedules": 25 * DAY, "teams": 0.0, "roster 2019": 10 * DAY}
    now = 40 * DAY
    got = source.stale_of(seen, {"pbp 2019", "schedules", "roster 2019", "missing"}, now)
    assert got == [("pbp 2019", 40)]
    assert source.stale_of(seen, {"pbp 2019", "roster 2019"}, now) == [("pbp 2019", 40)]
    assert source.stale_of(seen, {"pbp 2019"}, 31 * DAY) == [("pbp 2019", 31)]
    assert source.stale_of(seen, {"pbp 2019"}, 30 * DAY) == []


def test_seasons_come_from_the_ledger() -> None:
    seen = {"pbp 2019": 0.0, "ftn 2023": 0.0, "schedules": 0.0, "players": 0.0}
    assert source.seasons_of(seen) == [2019, 2023]


def test_a_download_is_dated_and_a_cached_read_is_not(cache: Path) -> None:
    def download() -> pl.DataFrame:
        (cache / "a.parquet").write_bytes(b"")
        return pl.DataFrame({"x": [1]})

    source._fetch("pbp 2019", download)
    first = source.ledger()["pbp 2019"]
    source._fetch("pbp 2019", lambda: pl.DataFrame({"x": [1]}))
    assert source.ledger()["pbp 2019"] == first
    assert source._read == {"pbp 2019"}


def test_a_source_cached_before_the_ledger_takes_the_oldest_file_date(cache: Path) -> None:
    import os

    old = cache / "old.parquet"
    old.write_bytes(b"")
    os.utime(old, (1000.0, 1000.0))
    source._fetch("schedules", lambda: pl.DataFrame({"x": [1]}))
    assert source.ledger() == {"schedules": 1000.0}
    assert [n for n, _ in source.stale()] == ["schedules"]
