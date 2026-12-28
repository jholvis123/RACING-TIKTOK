"""Envío de sucesos al servidor de carreras."""

import asyncio
import logging
from collections import deque

import httpx

from .events import EventType, LiveEvent

MAX_BATCH = 100
MAX_PENDING = 10_000
SEND_INTERVAL = 0.1
RETRY_DELAYS = (0.5, 1.0, 2.0, 5.0)

log = logging.getLogger(__name__)


class BackendRefused(Exception):
    """El servidor rechaza al Bridge. Hay que corregir la configuración."""


class EventSender:
    """Cola ordenada hacia el servidor. Reenviar es seguro: allí se ignora lo repetido."""

    def __init__(self, client: httpx.AsyncClient, session_id: str) -> None:
        self._client = client
        self._url = f"/api/sessions/{session_id}/events"
        self._pending: deque[LiveEvent] = deque()
        self._dropped = 0
        self._audience_url = f"/api/sessions/{session_id}/audience"
        self._viewers: int | None = None

    def set_viewers(self, viewers: int) -> None:
        """Espectadores actuales. Solo importa el último dato: si no llega, no se reintenta."""
        self._viewers = viewers

    def add(self, event: LiveEvent) -> None:
        # Con el servidor caído mucho tiempo se descarta lo prescindible, nunca un regalo.
        if len(self._pending) >= MAX_PENDING and event.type is not EventType.GIFT:
            self._dropped += 1
            return
        self._pending.append(event)

    async def run(self) -> None:
        while True:
            await self.flush()
            await self._send_viewers()
            await asyncio.sleep(SEND_INTERVAL)

    async def flush(self) -> None:
        """Envía todo lo pendiente; insiste hasta lograrlo."""
        while self._pending:
            batch = [self._pending[i] for i in range(min(MAX_BATCH, len(self._pending)))]
            await self._send(batch)
            for _ in batch:
                self._pending.popleft()
        if self._dropped:
            log.error("Se descartaron %d sucesos con el servidor caído", self._dropped)
            self._dropped = 0

    async def _send_viewers(self) -> None:
        if self._viewers is None:
            return
        body = {"viewers": self._viewers}
        self._viewers = None
        try:
            response = await self._client.put(self._audience_url, json=body)
        except httpx.TransportError as error:
            log.warning("No se envió el número de espectadores: %s", error)
            return
        if response.is_error:
            log.warning("Número de espectadores rechazado: código %d", response.status_code)

    async def _send(self, batch: list[LiveEvent]) -> None:
        attempt = 0
        while True:
            try:
                response = await self._client.post(
                    self._url, json=[event.to_json() for event in batch]
                )
                if response.status_code < 500 and response.status_code != 429:
                    self._check(response, batch)
                    if attempt:
                        log.info("El servidor vuelve a responder")
                    return
                reason = f"código {response.status_code}"
            except httpx.TransportError as error:
                reason = str(error) or type(error).__name__
            delay = RETRY_DELAYS[min(attempt, len(RETRY_DELAYS) - 1)]
            attempt += 1
            if attempt == 1 or attempt % 12 == 0:
                log.warning(
                    "Servidor no disponible (%s); pendientes: %d", reason, len(self._pending)
                )
            await asyncio.sleep(delay)

    @staticmethod
    def _check(response: httpx.Response, batch: list[LiveEvent]) -> None:
        if response.status_code in (401, 403):
            raise BackendRefused("clave del Bridge incorrecta o sin configurar en el servidor")
        if response.status_code == 404:
            raise BackendRefused("la sesión no existe en el servidor")
        if response.is_error:
            log.error("Lote de %d sucesos rechazado: %s", len(batch), response.text[:300])
            return
        for rejected in response.json()["rejected"]:
            log.warning("Suceso %s rechazado: %s", rejected["eventId"], rejected["error"])
