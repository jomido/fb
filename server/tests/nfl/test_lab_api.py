"""The lab's dev-only routes: off by default, and completion on demand when on."""

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine

from fb.app import create_app
from fb.config import Settings
from fb.nfl.call import PlayCall, problems
from fb.nfl.contract import partials


@pytest.fixture
def lab(engine: Engine) -> Iterator[TestClient]:
    with TestClient(create_app(Settings(database_url="sqlite://", dev=True), engine)) as c:
        yield c


def test_the_lab_routes_are_off_unless_dev(client: TestClient) -> None:
    assert client.get("/api/lab/partials").status_code == 404
    body = {"partial": partials()[0].model_dump(mode="json")}
    assert client.post("/api/lab/complete", json=body).status_code == 404


def test_the_lab_gets_the_contracts_partials_and_completes_them(lab: TestClient) -> None:
    got = lab.get("/api/lab/partials").json()
    assert [p["id"] for p in got] == [p.id for p in partials()]
    one = got[0]
    a = lab.post("/api/lab/complete", json={"partial": one, "seed": "1"}).json()
    b = lab.post("/api/lab/complete", json={"partial": one, "seed": "1"}).json()
    assert a == b and problems(PlayCall.model_validate(a["call"])) == []
    assert a["length"] > 0 and set(a["people"].values()) <= {p["person"] for p in one["players"]}
