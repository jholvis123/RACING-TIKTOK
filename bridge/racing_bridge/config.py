"""Configuración por variables de entorno."""

from collections.abc import Mapping
from dataclasses import dataclass, field
from urllib.parse import urlsplit

_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


class ConfigError(Exception):
    """Falta un dato o no es válido."""


@dataclass(frozen=True, slots=True)
class Config:
    tiktok_user: str
    backend_url: str
    session_id: str
    bridge_key: str = field(repr=False)
    sign_api_key: str | None = field(repr=False)

    @classmethod
    def load(cls, env: Mapping[str, str], *, needs_backend: bool) -> "Config":
        config = cls(
            tiktok_user=env.get("RACING_TIKTOK_USER", "").strip().removeprefix("@"),
            backend_url=env.get("RACING_BACKEND_URL", "").strip() or "http://localhost:5080",
            session_id=env.get("RACING_SESSION", "").strip() or "principal",
            bridge_key=env.get("RACING_BRIDGE_KEY", "").strip(),
            sign_api_key=env.get("RACING_EULER_KEY", "").strip() or None,
        )
        if not config.tiktok_user:
            raise ConfigError("falta RACING_TIKTOK_USER, el usuario de TikTok que transmite")
        if needs_backend:
            config._check_backend()
        return config

    def _check_backend(self) -> None:
        if not self.bridge_key:
            raise ConfigError("falta RACING_BRIDGE_KEY, la misma clave que Racing:BridgeKey")
        url = urlsplit(self.backend_url)
        if url.scheme not in ("http", "https") or not url.hostname:
            raise ConfigError("RACING_BACKEND_URL no es una dirección válida")
        if url.scheme == "http" and url.hostname not in _LOCAL_HOSTS:
            raise ConfigError("RACING_BACKEND_URL debe usar https: la clave viajaría sin cifrar")
