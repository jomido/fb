from fastapi.testclient import TestClient

from tests.conftest import NOW


def test_hello_on_connect(client: TestClient) -> None:
    with client.websocket_connect("/api/ws") as ws:
        hello = ws.receive_json()
        assert hello["type"] == "hello"
        assert hello["server_time"].startswith(NOW.isoformat()[:19])


def test_ping_pong_and_bad_messages_ignored(client: TestClient) -> None:
    with client.websocket_connect("/api/ws") as ws:
        ws.receive_json()
        ws.send_text("not json")
        ws.send_json({"type": "ping", "t": 12.5})
        assert ws.receive_json() == {"type": "pong", "t": 12.5}


def test_save_write_is_pushed(client: TestClient) -> None:
    with client.websocket_connect("/api/ws") as ws:
        ws.receive_json()
        client.put("/api/saves/one", json={"payload": {}})
        pushed = ws.receive_json()
        assert pushed["type"] == "save_written"
        assert pushed["slot"] == "one"
