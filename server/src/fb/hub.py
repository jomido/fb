"""Connected sockets, as data, and the functions that act on them."""

from dataclasses import dataclass, field

from fastapi import WebSocket
from pydantic import TypeAdapter

from fb.messages import ServerMessage

_server = TypeAdapter(ServerMessage)


@dataclass
class Hub:
    sockets: set[WebSocket] = field(default_factory=set)


def encode(message: ServerMessage) -> str:
    return _server.dump_json(message).decode()


async def send(ws: WebSocket, message: ServerMessage) -> None:
    await ws.send_text(encode(message))


async def broadcast(hub: Hub, message: ServerMessage) -> None:
    text = encode(message)
    for ws in list(hub.sockets):
        try:
            await ws.send_text(text)
        except Exception:
            hub.sockets.discard(ws)
