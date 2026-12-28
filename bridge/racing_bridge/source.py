"""Contrato de un proveedor de sucesos. El resto del Bridge no conoce ninguna biblioteca."""

from collections.abc import Callable
from typing import Protocol

from .events import LiveEvent


class EventSource(Protocol):
    async def run(
        self,
        emit: Callable[[LiveEvent], None],
        on_connected: Callable[[], None],
        *,
        resuming: bool,
    ) -> None:
        """Escucha hasta que el LIVE termina o se corta la conexión.

        Con ``resuming`` pide también los sucesos recientes, para cubrir el hueco de un corte.
        """


class SourceError(Exception):
    """Fallo pasajero: conviene reintentar."""

    def __init__(self, message: str, retry_after: float | None = None) -> None:
        super().__init__(message)
        self.retry_after = retry_after


class SourceOffline(SourceError):
    """El LIVE no ha empezado o ya terminó."""


class SourceRejected(SourceError):
    """El proveedor niega el acceso. No se intenta evitar: tras varios rechazos, se abandona."""
