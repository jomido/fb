"""The lab's dev-only routes: off by default, and completion on demand when on."""

import json
from collections.abc import Iterator
from pathlib import Path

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
    assert client.get("/api/lab/sample/g0-1").status_code == 404


def test_the_lab_gets_the_contracts_partials_and_completes_them(lab: TestClient) -> None:
    got = lab.get("/api/lab/partials").json()
    assert [p["id"] for p in got] == [p.id for p in partials()]
    one = got[0]
    a = lab.post("/api/lab/complete", json={"partial": one, "seed": "1"}).json()
    b = lab.post("/api/lab/complete", json={"partial": one, "seed": "1"}).json()
    assert a == b and problems(PlayCall.model_validate(a["call"])) == []
    assert a["length"] > 0 and set(a["people"].values()) <= {p["person"] for p in one["players"]}


def test_the_lab_draws_a_samples_down_as_the_sample_has_it(engine: Engine, tmp_path: Path) -> None:
    one = partials()[0].model_dump(mode="json")
    unset = Settings(database_url="sqlite://", dev=True, lab_sample=None)
    with TestClient(create_app(unset, engine)) as c:
        done = c.post("/api/lab/complete", json={"partial": one}).json()
        assert c.get("/api/lab/sample/g0-1").status_code == 404  # no sample set
    call = {**done["call"], "id": "g3:1234"}
    sample = tmp_path / "s.jsonl"
    sample.write_text(json.dumps({"call": call, "length": done["length"], "notes": ["a"]}) + "\n")
    settings = Settings(database_url="sqlite://", dev=True, lab_sample=sample)
    with TestClient(create_app(settings, engine)) as c:
        for down in ("g3:1234", "g3-1234"):
            got = c.get(f"/api/lab/sample/{down}").json()
            assert got["call"] == call and got["notes"] == ["a"] and got["people"] == {}
        assert c.get("/api/lab/sample/g3-9").status_code == 404
