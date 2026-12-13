"""NFL REST routes: selected games, and live sessions over them.

Game lists carry no results (no spoilers) and no real identifiers.
"""

import secrets
from collections.abc import Callable, Iterator
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session

from fb.nfl import reads, sessions
from fb.nfl.wire import GameOut, SessionIn, SessionOut, SessionPatch


def new_session_id() -> str:
    return secrets.token_urlsafe(9)


def nfl_router(
    db: Callable[[], Iterator[Session]],
    live: sessions.Sessions,
    clock: sessions.Clock,
    sleep: sessions.Sleep,
    new_id: Callable[[], str] = new_session_id,
) -> APIRouter:
    router = APIRouter(prefix="/api")
    Db = Annotated[Session, Depends(db)]

    def found(sid: str) -> sessions.LiveSession:
        s = live.by_id.get(sid)
        if s is None:
            raise HTTPException(status_code=404, detail="no such session")
        return s

    @router.get("/games")
    def games(session: Db) -> list[GameOut]:
        return reads.selected_games(session)

    # async: the runner task must start on the server's event loop, not a worker thread.
    @router.post("/sessions", status_code=201)
    async def create_session(body: SessionIn, session: Db) -> SessionOut:
        view = reads.game_view(session, body.game)
        if view is None:
            raise HTTPException(status_code=404, detail="no such game")
        s = sessions.new_session(new_id(), view, body.speed, body.trim, clock())
        sessions.start(live, s, clock, sleep)
        return sessions.session_out(s)

    @router.get("/sessions/{sid}")
    def get_session(sid: str) -> SessionOut:
        return sessions.session_out(found(sid))

    @router.patch("/sessions/{sid}")
    async def patch_session(sid: str, body: SessionPatch) -> SessionOut:
        s = found(sid)
        await sessions.change_speed(s, body.speed, clock())
        return sessions.session_out(s)

    return router
