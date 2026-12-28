"""Mantiene viva la conexión con el proveedor, sin insistir más de lo razonable."""

import asyncio
import logging
import random
import time
from collections import deque
from collections.abc import Callable

from .events import EventType, LiveEvent
from .source import EventSource, SourceError, SourceOffline, SourceRejected

OFFLINE_WAIT = 60.0
REJECTED_WAIT = 300.0
MAX_REJECTIONS = 3
FIRST_RETRY = 5.0
MAX_RETRY = 300.0
STABLE_AFTER = 60.0
REMEMBERED_EVENTS = 20_000

log = logging.getLogger(__name__)


class Supervisor:
    def __init__(self, source: EventSource, deliver: Callable[[LiveEvent], None]) -> None:
        self._source = source
        self._deliver = deliver
        self._recent: set[tuple[str, str]] = set()
        self._order: deque[tuple[str, str]] = deque()
        self._connected_at: float | None = None
        self._was_connected = False

    async def run(self) -> None:
        """Termina solo si el proveedor rechaza la conexión varias veces seguidas."""
        failures = rejections = 0
        while True:
            self._connected_at = None
            try:
                await self._source.run(
                    self._receive, self._on_connected, resuming=self._was_connected
                )
                error: SourceError = SourceError("conexión cerrada")
            except SourceError as caught:
                error = caught

            if self._was_stable():
                failures = rejections = 0
            if isinstance(error, SourceOffline):
                failures = rejections = 0
                self._was_connected = False  # El próximo LIVE será otro: no hay hueco que cubrir.
                wait = OFFLINE_WAIT
            elif isinstance(error, SourceRejected):
                rejections += 1
                if rejections >= MAX_REJECTIONS:
                    raise error
                wait = REJECTED_WAIT
            else:
                wait = error.retry_after or _backoff(failures)
                failures += 1
            log.warning("Sin conexión: %s. Nuevo intento en %.0f s", error, wait)
            await asyncio.sleep(wait)

    def _on_connected(self) -> None:
        self._connected_at = time.monotonic()
        self._was_connected = True
        log.info("Conectado al LIVE")

    def _was_stable(self) -> bool:
        return (
            self._connected_at is not None and time.monotonic() - self._connected_at >= STABLE_AFTER
        )

    def _receive(self, event: LiveEvent) -> None:
        if event.type is EventType.LIKE:
            # Llegan a cientos y harían olvidar los regalos. El servidor ya descarta los repetidos.
            self._deliver(event)
            return
        key = (event.provider, event.event_id)
        if key in self._recent:
            return
        self._recent.add(key)
        self._order.append(key)
        if len(self._order) > REMEMBERED_EVENTS:
            self._recent.discard(self._order.popleft())
        self._deliver(event)


def _backoff(failures: int) -> float:
    delay = min(MAX_RETRY, FIRST_RETRY * 2 ** min(failures, 10))
    return delay * random.uniform(0.8, 1.2)  # noqa: S311 - No es criptografía.
