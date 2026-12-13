"""The committed openapi.json (the frontend's source of types) matches the app."""

from pathlib import Path

from fb.openapi import render

COMMITTED = Path(__file__).resolve().parent.parent / "openapi.json"


def test_openapi_is_current() -> None:
    assert COMMITTED.exists(), "missing server/openapi.json: run `vp run gen:api` from the root"
    assert COMMITTED.read_text() == render(), (
        "stale openapi.json: run `vp run gen:api` from the root"
    )


def test_ws_messages_are_in_the_document() -> None:
    import json

    schemas = json.loads(render())["components"]["schemas"]
    assert {"ServerMessage", "ClientMessage", "Hello", "SaveWritten", "Pong", "Ping"} <= set(
        schemas
    )
