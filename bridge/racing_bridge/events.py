"""Suceso normalizado, igual para cualquier proveedor. Equivale a LiveEventRequest en el backend."""

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum


class EventType(StrEnum):
    JOIN = "JOIN"
    LEAVE = "LEAVE"
    FOLLOW = "FOLLOW"
    GIFT = "GIFT"
    COMMENT = "COMMENT"
    LIKE = "LIKE"


@dataclass(frozen=True, slots=True)
class Gift:
    id: str
    name: str
    diamonds: int
    count: int
    """Unidades. En una racha, el total acumulado hasta este aviso."""
    streak_id: str | None = None


@dataclass(frozen=True, slots=True)
class LiveEvent:
    event_id: str
    provider: str
    type: EventType
    user_id: str
    username: str
    timestamp: datetime
    gift: Gift | None = None
    likes: int = 0
    """Likes de este aviso, no el total de la persona."""
    comment: str | None = None
    """El backend busca en él una orden del juego y se lo pasa a Luna; no lo guarda ni lo muestra."""

    def to_json(self) -> dict[str, object]:
        body: dict[str, object] = {
            "eventId": self.event_id,
            "provider": self.provider,
            "type": self.type.value,
            "userId": self.user_id,
            "username": self.username,
            "timestamp": self.timestamp.isoformat(),
        }
        if self.gift:
            body["gift"] = {
                "id": self.gift.id,
                "name": self.gift.name,
                "diamonds": self.gift.diamonds,
                "count": self.gift.count,
                "streakId": self.gift.streak_id,
            }
        if self.likes:
            body["likes"] = self.likes
        if self.comment:
            body["comment"] = self.comment
        return body
