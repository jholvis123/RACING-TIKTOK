"""Bridge contra un servidor de carreras real. Requiere RACING_TEST_URL y RACING_TEST_KEY.

El servidor debe estar en desarrollo y sin clave de pantalla, y su sesión «principal», sin uso.
"""

import asyncio
import json
import os
import uuid
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from dataclasses import replace
from datetime import UTC, datetime

import httpx
import pytest
from websockets.asyncio.client import connect

from racing_bridge.backend import BackendRefused, EventSender
from racing_bridge.events import EventType, Gift, LiveEvent
from racing_bridge.source import SourceError, SourceRejected
from racing_bridge.supervisor import Supervisor

URL = os.environ.get("RACING_TEST_URL", "")
KEY = os.environ.get("RACING_TEST_KEY", "")
pytestmark = pytest.mark.skipif(
    not (URL and KEY), reason="faltan RACING_TEST_URL y RACING_TEST_KEY"
)


class RepeatingSource:
    """Racha de 3 rosas interrumpida por un corte: al volver, el proveedor repite lo reciente."""

    def __init__(self, user_id: str) -> None:
        self._events = [
            LiveEvent(
                event_id=f"{user_id}-{count}",
                provider="tiktok",
                type=EventType.GIFT,
                user_id=user_id,
                username="Ana 🌹",
                timestamp=datetime.now(UTC),
                gift=Gift("5655", "Rose", 1, count, f"racha-{user_id}"),
            )
            for count in (1, 2, 3)
        ]
        self._connections = 0

    async def run(
        self,
        emit: Callable[[LiveEvent], None],
        on_connected: Callable[[], None],
        *,
        resuming: bool,
    ) -> None:
        self._connections += 1
        on_connected()
        if self._connections == 1:
            emit(self._events[0])
            emit(self._events[1])
            raise SourceError("corte", retry_after=0.05)
        assert resuming
        for event in self._events:
            emit(event)
        await asyncio.sleep(0.5)
        raise SourceRejected("fin de la prueba")


async def test_a_streak_with_a_cut_counts_each_gift_once(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("racing_bridge.supervisor.MAX_REJECTIONS", 1)
    user_id = uuid.uuid4().hex
    headers = {"Authorization": f"Bearer {KEY}"}
    async with httpx.AsyncClient(base_url=URL, headers=headers) as client:
        async with asyncio.timeout(10), watch_units(user_id) as units:
            sender = EventSender(client, "principal")
            sending = asyncio.create_task(sender.run())
            with pytest.raises(SourceRejected):
                await Supervisor(RepeatingSource(user_id), sender.add).run()
            sending.cancel()
            # Un segundo Bridge, sin memoria de lo enviado, tampoco puede duplicarlo.
            again = EventSender(client, "principal")
            for event in RepeatingSource(user_id)._events:
                again.add(event)
            await again.flush()
            await asyncio.sleep(0.5)
        # Cada aviso trae el acumulado: uno repetido aparecería dos veces.
        assert units == [1, 2, 3]


@asynccontextmanager
async def watch_units(user_id: str) -> AsyncIterator[list[int]]:
    """Acumulado de cada aviso de regalo que el motor aplica a esa persona."""
    end = "\x1e"
    units: list[int] = []

    async def read() -> None:
        async for data in socket:
            for message in filter(None, str(data).split(end)):
                notice = json.loads(message)
                if notice.get("target") == "PlayerBoosted":
                    boosted = notice["arguments"][0]
                    if user_id in boosted["playerId"]:
                        units.append(boosted["count"])

    async with connect(URL.replace("http", "ws", 1) + "/hubs/racing", proxy=None) as socket:
        await socket.send(json.dumps({"protocol": "json", "version": 1}) + end)
        await socket.recv()
        call = {"type": 1, "invocationId": "1", "target": "WatchEvents", "arguments": ["principal"]}
        await socket.send(json.dumps(call) + end)
        reading = asyncio.create_task(read())
        await asyncio.sleep(0.2)
        yield units
        reading.cancel()


async def test_the_engine_accepts_likes() -> None:
    like = replace(
        RepeatingSource(uuid.uuid4().hex)._events[0], type=EventType.LIKE, gift=None, likes=15
    )
    async with httpx.AsyncClient(
        base_url=URL, headers={"Authorization": f"Bearer {KEY}"}
    ) as client:
        for expected in ("ACCEPTED", "DUPLICATE"):
            answer = await client.post("/api/sessions/principal/events", json=[like.to_json()])
            assert answer.json() == {"outcomes": {expected: 1}, "rejected": []}


async def test_a_wrong_key_is_refused() -> None:
    async with httpx.AsyncClient(
        base_url=URL, headers={"Authorization": "Bearer incorrecta"}
    ) as client:
        sender = EventSender(client, "principal")
        sender.add(RepeatingSource("x")._events[0])
        with pytest.raises(BackendRefused):
            await sender.flush()
