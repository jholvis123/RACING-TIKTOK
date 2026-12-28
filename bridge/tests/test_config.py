import pytest

from racing_bridge.config import Config, ConfigError

VALID = {"RACING_TIKTOK_USER": "@ana", "RACING_BRIDGE_KEY": "clave-larga"}


def test_defaults_and_hidden_secrets() -> None:
    config = Config.load(VALID, needs_backend=True)
    assert (config.tiktok_user, config.session_id) == ("ana", "principal")
    assert "clave-larga" not in repr(config)


@pytest.mark.parametrize(
    "change",
    [
        {"RACING_TIKTOK_USER": ""},
        {"RACING_BRIDGE_KEY": ""},
        {"RACING_BACKEND_URL": "http://ejemplo.com"},
        {"RACING_BACKEND_URL": "nada"},
    ],
)
def test_rejects_incomplete_or_insecure_configuration(change: dict[str, str]) -> None:
    with pytest.raises(ConfigError):
        Config.load(VALID | change, needs_backend=True)


def test_the_test_mode_needs_no_backend_key() -> None:
    Config.load({"RACING_TIKTOK_USER": "ana"}, needs_backend=False)
