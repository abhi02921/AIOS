import pytest

from aios_runtime.config import Settings
from aios_runtime.lease import RunLeaseManager
from tests.fakes.redis import FakeRedis


@pytest.mark.asyncio
async def test_lease_acquire_renew_release(settings: Settings) -> None:
    redis = FakeRedis()
    manager = RunLeaseManager(redis, settings)  # type: ignore[arg-type]
    first = await manager.acquire("run-1", "worker-a")
    assert first is not None
    second = await manager.acquire("run-1", "worker-b")
    assert second is None
    assert await manager.renew(first)
    await manager.release(first)
    third = await manager.acquire("run-1", "worker-b")
    assert third is not None


@pytest.mark.asyncio
async def test_lease_release_ownership(settings: Settings) -> None:
    redis = FakeRedis()
    manager = RunLeaseManager(redis, settings)  # type: ignore[arg-type]
    handle = await manager.acquire("run-2", "worker-a")
    assert handle is not None
    forged = handle.__class__(run_id=handle.run_id, worker_id="worker-b", token=handle.token)
    await manager.release(forged)
    assert await redis.get(settings.redis_lease_prefix + "run-2") is not None
