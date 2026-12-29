"""Sucesos construidos con los mensajes reales de TikTokLive y decodificados por la biblioteca."""

import asyncio
import typing
from datetime import UTC, datetime
from typing import Any

import httpx
import pytest
from TikTokLive import TikTokLiveClient
from TikTokLive.client.errors import (
    SignatureRateLimitError,
    UserOfflineError,
    WebcastBlockedError,
)
from TikTokLive.events import (
    CommentEvent,
    FollowEvent,
    GiftEvent,
    JoinEvent,
    LikeEvent,
    RoomUserSeqEvent,
)
from TikTokLive.proto import ProtoMessageFetchResult, ProtoMessageFetchResultBaseProtoMessage
from TikTokLiveProto.v3.webcast.model.message.common import Text

from racing_bridge import tiktok_source
from racing_bridge.events import EventType, Gift, LiveEvent
from racing_bridge.source import SourceError, SourceOffline, SourceRejected

SECONDS = 1_790_000_000


def build_message(event_class: type[Any], values: dict[str, Any]) -> bytes:
    """Serializa el mensaje base, tal como lo envía TikTok."""
    message_class = next(c for c in event_class.__mro__ if c.__name__.startswith("Webcast"))
    hints = message_class._type_hints()

    def nested(name: str, content: dict[str, Any]) -> Any:
        nested_class = next(a for a in typing.get_args(hints[name]) if a is not type(None))
        return nested_class(**content)

    values = {
        "common": {"msg_id": 900, "create_time": SECONDS * 1000},
        "user": {"id": 77, "nickname": "Ana", "display_id": "ana"},
        **values,
    }
    return bytes(
        message_class(**{k: nested(k, v) if isinstance(v, dict) else v for k, v in values.items()})
    )


def build(event_class: type[Any], **values: Any) -> Any:
    return event_class().parse(build_message(event_class, values))


ROSE = {"id": 5655, "name": "Rose", "diamond_count": 1, "type": 1}


def test_gift_in_a_streak_keeps_the_running_total() -> None:
    event = build(GiftEvent, gift_id=5655, gift=ROSE, group_id=4242, repeat_count=3)
    assert tiktok_source.normalize_gift(event) == LiveEvent(
        event_id="900",
        provider="tiktok",
        type=EventType.GIFT,
        user_id="77",
        username="Ana",
        timestamp=datetime.fromtimestamp(SECONDS, UTC),
        gift=Gift("5655", "Rose", 1, 3, "4242"),
    )


def test_single_gift_has_no_streak() -> None:
    lion = {"id": 6, "name": "Lion", "diamond_count": 29999, "type": 2}
    event = tiktok_source.normalize_gift(build(GiftEvent, gift_id=6, gift=lion, group_id=1))
    assert event and event.gift == Gift("6", "Lion", 29999, 1, None)


def test_streak_without_id_counts_only_its_final_notice() -> None:
    assert tiktok_source.normalize_gift(build(GiftEvent, gift=ROSE, repeat_count=2)) is None
    final = tiktok_source.normalize_gift(build(GiftEvent, gift=ROSE, repeat_count=5, repeat_end=1))
    assert final and final.gift and (final.gift.count, final.gift.streak_id) == (5, None)


def test_likes_carry_their_own_count_not_the_room_total() -> None:
    event = tiktok_source.normalize_like(build(LikeEvent, count=15, total=9000))
    assert event and (event.type, event.likes) == (EventType.LIKE, 15)
    assert event.to_json()["likes"] == 15
    assert tiktok_source.normalize_like(build(LikeEvent, count=0, total=9000)) is None


async def test_the_audience_notice_gives_the_count_and_who_is_already_there(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    now = 1000.0
    monkeypatch.setattr("racing_bridge.tiktok_source.time.monotonic", lambda: now)
    message = RoomUserSeqEvent.__mro__[2]
    contributor = typing.get_args(message._type_hints()["ranks"])[0]
    user = next(
        a for a in typing.get_args(contributor._type_hints()["user"]) if a is not type(None)
    )
    common = next(a for a in typing.get_args(message._type_hints()["common"]) if a)
    people = [contributor(user=user(id=i, nickname=f"Fan {i}"), rank=i) for i in (1, 2)]
    raw = message(common=common(msg_id=900), ranks=people, seats=people[:1], total=153)
    event = RoomUserSeqEvent().parse(bytes(raw))

    events: list[LiveEvent] = []
    viewers: list[int] = []
    reader = tiktok_source.AudienceReader(events.append, viewers.append)
    await reader.handle(event)
    await reader.handle(event)
    assert viewers == [153, 153]
    assert [(e.type, e.user_id, e.username, e.event_id) for e in events] == [
        (EventType.JOIN, "1", "Fan 1", "900-1"),
        (EventType.JOIN, "2", "Fan 2", "900-2"),
    ]
    now += tiktok_source._PRESENCE_INTERVAL + 1
    await reader.handle(event)
    assert len(events) == 4  # Siguen ahí: se renueva su actividad.


def test_join_ignores_subscriptions() -> None:
    joined = tiktok_source.normalize_join(build(JoinEvent, action=1))
    assert joined and joined.type is EventType.JOIN
    assert tiktok_source.normalize_join(build(JoinEvent, action=3)) is None


@pytest.mark.parametrize("missing", [{"common": {"create_time": 1}}, {"user": {"nickname": "Ana"}}])
def test_events_without_ids_are_discarded(missing: dict[str, Any]) -> None:
    assert tiktok_source._normalize(build(CommentEvent, **missing), EventType.COMMENT) is None


def test_username_falls_back_and_time_accepts_seconds() -> None:
    event = build(
        FollowEvent,
        user={"id": 5, "nickname": " ", "display_id": "luis"},
        common={"msg_id": 1, "create_time": SECONDS},
    )
    normalized = tiktok_source._normalize(event, EventType.FOLLOW)
    assert normalized and normalized.username == "luis"
    assert normalized.timestamp == datetime.fromtimestamp(SECONDS, UTC)


def test_comment_text_travels_trimmed_and_capped() -> None:
    event = tiktok_source.normalize_comment(build(CommentEvent, content="  ¡TURBO! "))
    assert event and event.to_json()["comment"] == "¡TURBO!"
    event = tiktok_source.normalize_comment(build(CommentEvent, content="a" * 2000))
    assert event and event.comment and len(event.comment) == 500


def test_a_comment_without_text_still_counts() -> None:
    event = tiktok_source.normalize_comment(build(CommentEvent, content="  "))
    assert event and event.type == EventType.COMMENT and "comment" not in event.to_json()


def test_signer_certificate_is_verified_and_receives_the_key() -> None:
    client = TikTokLiveClient(unique_id="ana")
    tiktok_source._verify_signer_certificate(client, "clave")
    http = client.web.signer.sdk_client.get_async_httpx_client()
    assert http.headers["X-Api-Key"] == "clave"
    context = http._transport._pool._ssl_context  # type: ignore[attr-defined]
    assert context.check_hostname and context.verify_mode.name == "CERT_REQUIRED"


def test_errors_are_translated() -> None:
    limited = httpx.Response(429, headers={"RateLimit-Remaining": "0", "RateLimit-Reset": "0"})
    rate_limit = SignatureRateLimitError(None, "espera %s", response=limited)
    assert isinstance(tiktok_source._translate(UserOfflineError()), SourceOffline)
    assert isinstance(tiktok_source._translate(WebcastBlockedError()), SourceRejected)
    assert tiktok_source._translate(rate_limit).retry_after == 60
    assert type(tiktok_source._translate(ValueError("raro"))) is SourceError


async def test_the_library_delivers_every_event_and_is_always_closed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Pasa por el bucle de mensajes real de TikTokLive; solo se sustituye la red."""
    follow = {"msg_id": 3, "display_text": Text(key="pm_main_follow_message_viewer_2")}
    messages = [
        ("WebcastGiftMessage", build_message(GiftEvent, {"gift": ROSE, "group_id": 1})),
        ("WebcastChatMessage", b"\xff\xff"),  # Mensaje ilegible.
        ("WebcastChatMessage", build_message(CommentEvent, {})),
        ("WebcastMemberMessage", build_message(JoinEvent, {"action": 1})),
        ("WebcastSocialMessage", build_message(FollowEvent, {"common": follow})),
    ]
    closed: list[bool] = []

    async def connect(**_: Any) -> Any:
        yield ProtoMessageFetchResult(
            is_first=True,
            messages=[
                ProtoMessageFetchResultBaseProtoMessage(method=method, payload=payload)
                for method, payload in messages
            ],
        )
        await asyncio.sleep(0.01)
        raise WebcastBlockedError("bloqueado")

    async def start(self: TikTokLiveClient, **options: Any) -> asyncio.Task[None]:
        assert options == {"process_connect_events": True}
        self._room_id = 1
        self._ws.connect = connect
        return asyncio.create_task(self._ws_client_loop(None, True, True))

    async def disconnect(self: TikTokLiveClient, close_client: bool = False) -> None:
        closed.append(True)

    monkeypatch.setattr(TikTokLiveClient, "start", start)
    monkeypatch.setattr(TikTokLiveClient, "disconnect", disconnect)
    received: list[LiveEvent] = []
    connections: list[bool] = []
    with pytest.raises(SourceRejected):
        await tiktok_source.TikTokSource("ana").run(
            received.append, lambda: connections.append(True), resuming=True
        )
    assert [event.type for event in received] == [
        EventType.GIFT,
        EventType.COMMENT,
        EventType.JOIN,
        EventType.FOLLOW,
    ]
    assert connections == [True] and closed == [True]
