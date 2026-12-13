"""NFL REST routes: selected games, and live sessions over them.

Game lists carry no results (no spoilers) and no real identifiers. Routes
that start runners are async: tasks belong on the server's event loop, not a
worker thread.
"""

import secrets
from collections.abc import Callable, Iterator
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session

from fb.nfl import durable, reads, sessions
from fb.nfl.wire import GameOut, SessionIn, SessionOut, SessionPatch


def new_session_id() -> str:
    return secrets.token_urlsafe(9)


def nfl_router(
    db: Callable[[], Iterator[Session]],
    live: durable.Live,
    new_id: Callable[[], str] = new_session_id,
) -> APIRouter:
    router = APIRouter(prefix="/api")
    Db = Annotated[Session, Depends(db)]

    def found(sid: str) -> sessions.LiveSession:
        s = durable.find(live, sid)
        if s is None:
            raise HTTPException(status_code=404, detail="no such session")
        return s

    @router.get("/games")
    def games(session: Db) -> list[GameOut]:
        return reads.selected_games(session)

    @router.post("/sessions", status_code=201)
    async def create_session(body: SessionIn) -> SessionOut:
        s = durable.create(live, body.game, body.speed, body.trim, new_id())
        if s is None:
            raise HTTPException(status_code=404, detail="no such game")
        return sessions.session_out(s)

    @router.get("/sessions/{sid}")
    async def get_session(sid: str) -> SessionOut:
        return sessions.session_out(found(sid))

    @router.patch("/sessions/{sid}")
    async def patch_session(sid: str, body: SessionPatch) -> SessionOut:
        s = found(sid)
        await durable.change_speed(live, s, body.speed)
        return sessions.session_out(s)

    return router
