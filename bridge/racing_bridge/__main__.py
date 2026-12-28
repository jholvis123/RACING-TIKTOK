"""Arranque: ``python -m racing_bridge``. Con ``--prueba`` muestra los sucesos sin enviarlos."""

import argparse
import asyncio
import logging
import os
import sys
from urllib.parse import quote

import httpx
from dotenv import load_dotenv

from .backend import BackendRefused, EventSender
from .config import Config, ConfigError
from .events import LiveEvent
from .source import SourceRejected
from .supervisor import Supervisor
from .tiktok_source import TikTokSource

SHUTDOWN_SECONDS = 5

log = logging.getLogger("racing_bridge")


def show(event: LiveEvent) -> None:
    gift = event.gift
    detail = f" {gift.name} x{gift.count} (id {gift.id}, {gift.diamonds} diamantes)" if gift else ""
    if event.likes:
        detail = f" x{event.likes}"
    log.info("%s %s%s", event.type, event.username, detail)


def show_viewers(viewers: int) -> None:
    log.info("Espectadores en el LIVE: %d", viewers)


async def run_test(config: Config) -> None:
    source = TikTokSource(config.tiktok_user, config.sign_api_key, show_viewers)
    await Supervisor(source, show).run()


async def run(config: Config) -> None:
    headers = {"Authorization": f"Bearer {config.bridge_key}"}
    async with httpx.AsyncClient(
        base_url=config.backend_url, headers=headers, timeout=10
    ) as client:
        sender = EventSender(client, quote(config.session_id, safe=""))
        source = TikTokSource(config.tiktok_user, config.sign_api_key, sender.set_viewers)
        try:
            async with asyncio.TaskGroup() as tasks:
                tasks.create_task(sender.run())
                tasks.create_task(Supervisor(source, sender.add).run())
        finally:
            await flush(sender)


async def flush(sender: EventSender) -> None:
    try:
        async with asyncio.timeout(SHUTDOWN_SECONDS):
            await sender.flush()
    except (TimeoutError, BackendRefused):
        log.error("Quedaron sucesos sin enviar")


def main() -> int:
    parser = argparse.ArgumentParser(prog="racing_bridge", description=__doc__)
    parser.add_argument(
        "--prueba", action="store_true", help="muestra los sucesos sin enviarlos al servidor"
    )
    test_mode = parser.parse_args().prueba
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    load_dotenv()
    try:
        config = Config.load(os.environ, needs_backend=not test_mode)
        asyncio.run(run_test(config) if test_mode else run(config))
    except ConfigError as error:
        log.error("Configuración: %s", error)
        return 2
    except KeyboardInterrupt:
        log.info("Bridge detenido")
        return 0
    except (SourceRejected, ExceptionGroup) as error:
        reasons = error.exceptions if isinstance(error, ExceptionGroup) else (error,)
        if not all(isinstance(reason, SourceRejected | BackendRefused) for reason in reasons):
            raise
        for reason in reasons:
            log.error("Bridge detenido: %s", reason)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
