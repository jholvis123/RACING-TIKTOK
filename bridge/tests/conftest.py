from datetime import UTC, datetime

from racing_bridge.events import EventType, Gift, LiveEvent


def make_event(event_id: str, event_type: EventType = EventType.COMMENT) -> LiveEvent:
    gift = Gift("1", "Rosa", 1, 1) if event_type is EventType.GIFT else None
    return LiveEvent(event_id, "tiktok", event_type, "7", "Ana", datetime.now(UTC), gift)
