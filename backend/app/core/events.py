import asyncio
import json
from typing import Any, Set


class OrderEventBroadcaster:
    """In-memory Server-Sent Events broadcaster for realtime order updates."""

    def __init__(self) -> None:
        self._subscribers: Set[asyncio.Queue[str]] = set()

    def subscribe(self) -> asyncio.Queue[str]:
        q: asyncio.Queue[str] = asyncio.Queue()
        self._subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue[str]) -> None:
        self._subscribers.discard(q)

    async def publish(self, event_type: str, data: dict[str, Any]) -> None:
        payload = f"event: {event_type}\ndata: {json.dumps(data, default=str)}\n\n"
        for q in list(self._subscribers):
            await q.put(payload)


broadcaster = OrderEventBroadcaster()
