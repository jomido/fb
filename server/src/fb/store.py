"""Imperative shell for saves: the only module here that touches a Session."""

from datetime import datetime
from typing import Any

from sqlmodel import Session, select

from fb.models import Save
from fb.saves import written


def get_save(session: Session, slot: str) -> Save | None:
    return session.exec(select(Save).where(Save.slot == slot)).first()


def list_saves(session: Session) -> list[Save]:
    return list(session.exec(select(Save).order_by(Save.slot)))


def put_save(session: Session, slot: str, payload: dict[str, Any], now: datetime) -> Save:
    row = session.merge(written(get_save(session, slot), slot, payload, now))
    session.commit()
    session.refresh(row)
    return row
