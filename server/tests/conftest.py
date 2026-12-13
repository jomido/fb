from collections.abc import Iterator
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlmodel import SQLModel

import fb.nfl.models  # noqa: F401  (registers the NFL tables)
from fb.app import create_app
from fb.config import Settings
from fb.db import make_engine

NOW = datetime(2026, 1, 2, 3, 4, 5, tzinfo=UTC)


@pytest.fixture
def engine() -> Iterator[Engine]:
    eng = make_engine("sqlite://")
    SQLModel.metadata.create_all(eng)
    yield eng
    eng.dispose()


@pytest.fixture
def client(engine: Engine) -> Iterator[TestClient]:
    app = create_app(Settings(database_url="sqlite://"), engine=engine, now=lambda: NOW)
    with TestClient(app) as c:
        yield c
