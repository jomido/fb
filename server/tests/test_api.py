from fastapi.testclient import TestClient


def test_health(client: TestClient) -> None:
    assert client.get("/api/health").json() == {"ok": True}


def test_missing_save_is_404(client: TestClient) -> None:
    assert client.get("/api/saves/nope").status_code == 404


def test_bad_slot_is_422(client: TestClient) -> None:
    assert client.put("/api/saves/a.b", json={"payload": {}}).status_code == 422


def test_put_then_get_then_overwrite(client: TestClient) -> None:
    first = client.put("/api/saves/one", json={"payload": {"hp": 3}})
    assert first.status_code == 200
    assert first.json()["payload"] == {"hp": 3}

    client.put("/api/saves/one", json={"payload": {"hp": 1}})
    assert client.get("/api/saves/one").json()["payload"] == {"hp": 1}
    assert [s["slot"] for s in client.get("/api/saves").json()] == ["one"]


def test_list_is_sorted(client: TestClient) -> None:
    for slot in ("b", "a", "c"):
        client.put(f"/api/saves/{slot}", json={"payload": {}})
    assert [s["slot"] for s in client.get("/api/saves").json()] == ["a", "b", "c"]
