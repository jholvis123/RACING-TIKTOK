import json
from collections.abc import Callable

import httpx
import pytest
from conftest import make_event

from racing_bridge import backend
from racing_bridge.backend import BackendRefused, EventSender
from racing_bridge.events import EventType

OK = {"outcomes": {}, "rejected": []}


@pytest.fixture(autouse=True)
def no_waiting(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(backend, "RETRY_DELAYS", (0.0,))


def sender(handler: Callable[[httpx.Request], httpx.Response]) -> EventSender:
    client = httpx.AsyncClient(transport=httpx.MockTransport(handler), base_url="http://prueba")
    return EventSender(client, "principal")


async def test_sends_in_order_and_in_batches() -> None:
    batches: list[list[str]] = []

    def handle(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/api/sessions/principal/events"
        batches.append([event["eventId"] for event in json.loads(request.content)])
        return httpx.Response(200, json=OK)

    queue = sender(handle)
    for number in range(150):
        queue.add(make_event(str(number)))
    await queue.flush()
    assert [len(batch) for batch in batches] == [100, 50]
    assert [event_id for batch in batches for event_id in batch] == [
        str(number) for number in range(150)
    ]


async def test_sends_only_the_latest_viewer_count_and_survives_a_failure() -> None:
    received: list[tuple[str, str, object]] = []

    def handle(request: httpx.Request) -> httpx.Response:
        received.append((request.method, request.url.path, json.loads(request.content)))
        if len(received) == 1:
            raise httpx.ConnectError("apagado")
        return httpx.Response(204)

    queue = sender(handle)
    queue.set_viewers(5)
    await queue._send_viewers()
    queue.set_viewers(6)
    queue.set_viewers(7)
    await queue._send_viewers()
    await queue._send_viewers()
    path = "/api/sessions/principal/audience"
    assert received == [("PUT", path, {"viewers": 5}), ("PUT", path, {"viewers": 7})]


async def test_retries_the_same_batch_until_the_server_returns() -> None:
    bodies: list[bytes] = []

    def handle(request: httpx.Request) -> httpx.Response:
        bodies.append(request.content)
        if len(bodies) == 1:
            raise httpx.ConnectError("apagado")
        return httpx.Response(503) if len(bodies) == 2 else httpx.Response(200, json=OK)

    queue = sender(handle)
    queue.add(make_event("1"))
    await queue.flush()
    assert len(bodies) == 3 and len(set(bodies)) == 1


@pytest.mark.parametrize("status", [401, 403, 404])
async def test_stops_when_the_server_refuses_the_bridge(status: int) -> None:
    queue = sender(lambda _: httpx.Response(status))
    queue.add(make_event("1"))
    with pytest.raises(BackendRefused):
        await queue.flush()


async def test_an_invalid_batch_does_not_block_the_next() -> None:
    answers = iter([httpx.Response(400, text="mal"), httpx.Response(200, json=OK)])
    queue = sender(lambda _: next(answers))
    for number in range(101):
        queue.add(make_event(str(number)))
    await queue.flush()
    assert next(answers, None) is None


def test_when_full_keeps_gifts_and_drops_the_rest(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(backend, "MAX_PENDING", 2)
    queue = sender(lambda _: httpx.Response(200, json=OK))
    for number in range(4):
        queue.add(make_event(str(number)))
    queue.add(make_event("regalo", EventType.GIFT))
    assert [event.event_id for event in queue._pending] == ["0", "1", "regalo"]
