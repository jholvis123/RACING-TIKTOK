"""Proveedor basado en TikTokLive. Es el único módulo que conoce esa biblioteca.

TikTokLive no es oficial. Se usa sin sesión iniciada, sin proxies y sin resolver verificaciones.
"""

import logging
import time
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

import httpx
from TikTokLive import TikTokLiveClient
from TikTokLive.client.errors import (
    AgeRestrictedError,
    SignatureRateLimitError,
    TikTokLiveError,
    UserNotFoundError,
    UserOfflineError,
    WebcastBlockedError,
)
from TikTokLive.events import (
    CommentEvent,
    ConnectEvent,
    FollowEvent,
    GiftEvent,
    JoinEvent,
    LikeEvent,
)

from .events import EventType, Gift, LiveEvent
from .source import SourceError, SourceOffline, SourceRejected

PROVIDER = "tiktok"
_STREAKABLE_GIFT = 1
_MEMBER_JOINED = 1
_MILLISECONDS_FROM = 10**11
_MAX_RATE_LIMIT_WAIT = 3600.0
_MAX_LIKES = 10_000

log = logging.getLogger(__name__)


class TikTokSource:
    def __init__(self, username: str, sign_api_key: str | None = None) -> None:
        self._username = username
        self._sign_api_key = sign_api_key

    async def run(
        self,
        emit: Callable[[LiveEvent], None],
        on_connected: Callable[[], None],
        *,
        resuming: bool,
    ) -> None:
        client = TikTokLiveClient(unique_id=self._username)
        _verify_signer_certificate(client, self._sign_api_key)
        _listen(client, emit, on_connected)
        try:
            await (await client.start(process_connect_events=resuming))
        except Exception as error:
            raise _translate(error) from error
        finally:
            await client.disconnect()
            await client.web.close()


def _verify_signer_certificate(client: TikTokLiveClient, api_key: str | None) -> None:
    """TikTokLive 7.0.1 no verifica el certificado del servidor de firmas; aquí sí se verifica."""
    sdk = client.web.signer.sdk_client
    headers = {"User-Agent": "TikTokLive.py"}
    if api_key:
        headers["X-Api-Key"] = api_key
    sdk.set_async_httpx_client(
        httpx.AsyncClient(base_url="https://api.eulerstream.com", headers=headers, timeout=20)
    )


def _listen(
    client: TikTokLiveClient,
    emit: Callable[[LiveEvent], None],
    on_connected: Callable[[], None],
) -> None:
    normalizers: dict[type[Any], Callable[[Any], LiveEvent | None]] = {
        JoinEvent: normalize_join,
        FollowEvent: lambda event: _normalize(event, EventType.FOLLOW),
        CommentEvent: lambda event: _normalize(event, EventType.COMMENT),
        GiftEvent: normalize_gift,
        LikeEvent: normalize_like,
    }
    for event_class, normalize in normalizers.items():
        client.add_listener(event_class, _handler(normalize, emit))

    async def connected(_: ConnectEvent) -> None:
        on_connected()

    client.add_listener(ConnectEvent, connected)


def _handler(
    normalize: Callable[[Any], LiveEvent | None], emit: Callable[[LiveEvent], None]
) -> Any:
    async def handle(event: Any) -> None:
        # Un suceso con un formato inesperado no debe cortar los demás.
        try:
            normalized = normalize(event)
        except Exception:
            log.exception("No se pudo interpretar un suceso %s", type(event).__name__)
            return
        if normalized:
            emit(normalized)

    return handle


def normalize_join(event: JoinEvent) -> LiveEvent | None:
    # El mismo mensaje comunica también suscripciones.
    return _normalize(event, EventType.JOIN) if event.action == _MEMBER_JOINED else None


def normalize_like(event: LikeEvent) -> LiveEvent | None:
    if event.count <= 0:
        return None
    return _normalize(event, EventType.LIKE, likes=min(event.count, _MAX_LIKES))


def normalize_gift(event: GiftEvent) -> LiveEvent | None:
    gift = event.gift
    if gift is None:
        log.warning("Regalo %s descartado: llegó sin datos", event.gift_id)
        return None
    streak_id: str | None = None
    if gift.type == _STREAKABLE_GIFT:
        if event.group_id:
            streak_id = str(event.group_id)
        elif not event.repeat_end:
            return None  # Sin identificador de racha solo cuenta el aviso final, que trae el total.
    return _normalize(
        event,
        EventType.GIFT,
        Gift(
            id=str(event.gift_id or gift.id),
            name=gift.name or f"Regalo {event.gift_id}",
            diamonds=gift.diamond_count,
            count=max(1, event.repeat_count),
            streak_id=streak_id,
        ),
    )


def _normalize(
    event: Any, event_type: EventType, gift: Gift | None = None, likes: int = 0
) -> LiveEvent | None:
    user, common = event.user, event.common
    if not user or not user.id or not common or not common.msg_id:
        # Sin identificadores no se puede atribuir ni saber si está repetido.
        log.warning("Suceso %s descartado: faltan identificadores", event_type)
        return None
    return LiveEvent(
        event_id=str(common.msg_id),
        provider=PROVIDER,
        type=event_type,
        user_id=str(user.id),
        username=user.nickname.strip() or user.display_id or f"Espectador {user.id}",
        timestamp=_to_datetime(common.create_time),
        gift=gift,
        likes=likes,
    )


def _to_datetime(value: int) -> datetime:
    if value <= 0:
        return datetime.now(UTC)
    seconds = value / 1000 if value >= _MILLISECONDS_FROM else value
    return datetime.fromtimestamp(seconds, UTC)


def _translate(error: Exception) -> SourceError:
    match error:
        case UserOfflineError():
            return SourceOffline("el LIVE no está en directo")
        case WebcastBlockedError() | AgeRestrictedError() | UserNotFoundError():
            return SourceRejected(f"TikTok no permite la conexión: {error}")
        case SignatureRateLimitError():
            return SourceError(
                "límite de conexiones del servidor de firmas alcanzado", _seconds_to_reset(error)
            )
        case TikTokLiveError() | httpx.HTTPError() | OSError():
            return SourceError(str(error) or type(error).__name__)
        case _:
            log.error("Error inesperado de TikTokLive", exc_info=error)
            return SourceError(f"error inesperado: {type(error).__name__}")


def _seconds_to_reset(error: SignatureRateLimitError) -> float:
    header = error.response.headers.get("RateLimit-Reset", "") if error.response else ""
    wait = float(header) - time.time() if header.isdigit() else 0
    return min(max(wait, 60.0), _MAX_RATE_LIMIT_WAIT)
