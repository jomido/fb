"""The app factory: routes are closures over the engine, hub and clock it is given.

On start the app resumes unfinished live sessions; on shutdown it saves them.
"""

import asyncio
from collections.abc import AsyncGenerator, Callable, Iterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import Depends, FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.openapi.utils import get_openapi
from pydantic import TypeAdapter, ValidationError
from sqlalchemy import Engine
from sqlmodel import Session

from fb import store
from fb.config import Settings
from fb.db import make_engine
from fb.hub import Hub, broadcast, send
from fb.messages import (
    ClientMessage,
    ErrorMessage,
    Hello,
    Join,
    Leave,
    Ping,
    Pong,
    SaveWritten,
    ServerMessage,
)
from fb.models import Health, SaveIn, SaveOut
from fb.nfl import durable
from fb.nfl import sessions as live_sessions
from fb.nfl.api import nfl_router
from fb.nfl.wire import GameRecord, LibraryIndex, LibraryScores
from fb.saves import to_out, valid_slot

Clock = Callable[[], datetime]

_client = TypeAdapter(ClientMessage)


def utc_now() -> datetime:
    return datetime.now(UTC)


def create_app(
    settings: Settings,
    engine: Engine | None = None,
    now: Clock = utc_now,
    sleep: live_sessions.Sleep = asyncio.sleep,
) -> FastAPI:
    engine = engine or make_engine(settings.database_url)
    hub = Hub()
    live = durable.Live(engine=engine, now=now, sleep=sleep)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncGenerator[None]:
        durable.resume_all(live)
        yield
        await durable.stop_all(live)

    app = FastAPI(title="fb", version="0.0.0", lifespan=lifespan)

    def session() -> Iterator[Session]:
        with Session(engine) as s:
            yield s

    Db = Annotated[Session, Depends(session)]

    def slot_or_404(slot: str) -> str:
        if not valid_slot(slot):
            raise HTTPException(status_code=422, detail="invalid slot")
        return slot

    @app.get("/api/health")
    def health() -> Health:
        return Health(ok=True)

    @app.get("/api/saves")
    def list_saves(db: Db) -> list[SaveOut]:
        return [to_out(s) for s in store.list_saves(db)]

    @app.get("/api/saves/{slot}")
    def get_save(slot: str, db: Db) -> SaveOut:
        row = store.get_save(db, slot_or_404(slot))
        if row is None:
            raise HTTPException(status_code=404, detail="no such save")
        return to_out(row)

    @app.put("/api/saves/{slot}")
    async def put_save(slot: str, body: SaveIn, db: Db) -> SaveOut:
        row = store.put_save(db, slot_or_404(slot), body.payload, now())
        await broadcast(hub, SaveWritten(slot=row.slot, updated_at=row.updated_at))
        return to_out(row)

    @app.websocket("/api/ws")
    async def ws(socket: WebSocket) -> None:
        await socket.accept()
        hub.sockets.add(socket)
        try:
            await send(socket, Hello(server_time=now()))
            while True:
                try:
                    message = _client.validate_json(await socket.receive_text())
                except ValidationError:
                    continue
                match message:
                    case Ping(t=t):
                        await send(socket, Pong(t=t))
                    case Join(session=sid):
                        joined = durable.find(live, sid)
                        if joined is None:
                            await send(socket, ErrorMessage(message="no such session"))
                        else:
                            joined.subscribers.add(socket)
                            await send(socket, live_sessions.joined(joined, durable.clock(live)))
                    case Leave(session=sid):
                        if sid in live.held.by_id:
                            live.held.by_id[sid].subscribers.discard(socket)
        except WebSocketDisconnect:
            pass
        finally:
            hub.sockets.discard(socket)
            live_sessions.leave_all(live.held, socket)

    app.include_router(nfl_router(session, live))
    app.openapi = lambda: openapi_with_messages(app)
    return app


def openapi_with_messages(app: FastAPI) -> dict[str, Any]:
    """FastAPI's document plus the WebSocket message unions, and the lab library's files
    (nfl/library.py), as named schemas."""
    if app.openapi_schema:
        return app.openapi_schema
    doc = get_openapi(title=app.title, version=app.version, routes=app.routes)
    schemas = doc.setdefault("components", {}).setdefault("schemas", {})
    ref = "#/components/schemas/{model}"
    for name, shape in (
        ("ServerMessage", ServerMessage),
        ("ClientMessage", ClientMessage),
        ("GameRecord", GameRecord),
        ("LibraryIndex", LibraryIndex),
        ("LibraryScores", LibraryScores),
    ):
        schema = TypeAdapter(shape).json_schema(ref_template=ref)
        schemas.update(schema.pop("$defs", {}))
        schemas[name] = schema
    app.openapi_schema = doc
    return doc
