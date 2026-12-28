from collections.abc import Callable

import pytest
from conftest import make_event

from racing_bridge import supervisor
from racing_bridge.events import LiveEvent
from racing_bridge.source import SourceError, SourceOffline, SourceRejected
from racing_bridge.supervisor import Supervisor


class ScriptedSource:
    """Cada paso es lo que ocurre en una conexión; al agotarse, el proveedor rechaza."""

    def __init__(self, *steps: list[str] | SourceError) -> None:
        self.steps = list(steps)
        self.resuming: list[bool] = []

    async def run(
        self,
        emit: Callable[[LiveEvent], None],
        on_connected: Callable[[], None],
        *,
        resuming: bool,
    ) -> None:
        self.resuming.append(resuming)
        step = self.steps.pop(0) if self.steps else SourceRejected("fin")
        if isinstance(step, SourceError):
            raise step
        on_connected()
        for event_id in step:
            emit(make_event(event_id))


@pytest.fixture
def waits(monkeypatch: pytest.MonkeyPatch) -> list[float]:
    recorded: list[float] = []

    async def sleep(seconds: float) -> None:
        recorded.append(seconds)

    monkeypatch.setattr(supervisor.asyncio, "sleep", sleep)
    monkeypatch.setattr(supervisor.random, "uniform", lambda _low, _high: 1.0)
    return recorded


async def play(source: ScriptedSource) -> list[str]:
    received: list[str] = []
    with pytest.raises(SourceRejected):
        await Supervisor(source, lambda event: received.append(event.event_id)).run()
    return received


async def test_reconnects_asks_for_the_gap_and_ignores_repeats(waits: list[float]) -> None:
    source = ScriptedSource(["1", "2"], ["2", "3"])
    assert await play(source) == ["1", "2", "3"]
    assert source.resuming[:3] == [False, True, True]


async def test_waits_longer_after_each_failure(waits: list[float]) -> None:
    await play(ScriptedSource(*[SourceError("corte") for _ in range(8)]))
    assert waits[:8] == [5, 10, 20, 40, 80, 160, 300, 300]


async def test_respects_the_wait_the_provider_asks_for(waits: list[float]) -> None:
    await play(ScriptedSource(SourceError("límite", retry_after=700)))
    assert waits[0] == 700


async def test_offline_is_not_a_failure(waits: list[float]) -> None:
    source = ScriptedSource(["1"], SourceOffline("fin"), SourceOffline("fin"), ["2"])
    assert await play(source) == ["1", "2"]
    assert source.resuming[2:4] == [False, False]
    assert waits[1:3] == [60, 60]


async def test_gives_up_after_three_rejections(waits: list[float]) -> None:
    source = ScriptedSource()
    await play(source)
    assert len(source.resuming) == 3
    assert waits == [300, 300]
