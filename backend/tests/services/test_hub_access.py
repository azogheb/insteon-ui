"""Hub access lock (docs/hub_access_design.md)."""

import asyncio

import pytest
from fastapi.testclient import TestClient

from insteon_ui.services import hub_access
from insteon_ui.services.hub_access import HubAccess, HubBusy, hub_op


async def test_reentrant_within_one_task():
    a = HubAccess()
    async with a.hold("outer"):
        async with a.hold("inner", wait=0):  # same task: passes straight through
            assert a.running == "outer"
        assert a.running == "outer" and not a.busy
    assert a.running is None and not a._lock.locked()


async def test_other_tasks_see_it_busy():
    a = HubAccess()
    started, release = asyncio.Event(), asyncio.Event()

    async def long_op():
        async with a.hold("write HUB"):
            started.set()
            await release.wait()

    t = asyncio.create_task(long_op())
    await started.wait()
    assert a.busy
    with pytest.raises(HubBusy, match="write HUB"):  # a poll: no wait
        async with a.hold("status", wait=0):
            pass
    with pytest.raises(HubBusy):                       # an action: short wait
        async with a.hold("on", wait=0.05):
            pass
    order = []

    async def queued():                                # a long op: waits its turn
        async with a.hold("read"):
            order.append("read")
    q = asyncio.create_task(queued())
    await asyncio.sleep(0.05)
    assert order == []
    release.set()
    await asyncio.gather(t, q)
    assert order == ["read"] and not a._lock.locked()


def test_unknown_mode_rejected():
    with pytest.raises(ValueError):
        hub_op("sometimes")


class _Fake:
    def __init__(self):
        self.hub_access = HubAccess()
        self.sent = []

    @hub_op("long")
    async def write(self, name):
        self.sent.append(f"write {name}")
        await asyncio.sleep(0.1)
        self.sent.append(f"done {name}")

    @hub_op("poll", fallback=lambda self, name: {"level": None, "busy": True})
    async def status(self, name):
        self.sent.append(f"status {name}")
        return {"level": 255}

    @hub_op("poll")
    async def bare(self):
        return 1

    @hub_op("action")
    async def on(self, name):
        self.sent.append(f"on {name}")
        return True


async def test_poll_during_a_long_op_sends_nothing(monkeypatch):
    f = _Fake()
    w = asyncio.create_task(f.write("HUB"))
    await asyncio.sleep(0.01)
    assert await f.status("lamp") == {"level": None, "busy": True}
    assert await f.bare() is None
    monkeypatch.setattr(hub_access, "ACTION_WAIT", 0.02)
    with pytest.raises(HubBusy, match="write HUB"):
        await f.on("lamp")
    await w
    assert f.sent == ["write HUB", "done HUB"]  # nothing interleaved
    assert await f.status("lamp") == {"level": 255}
    assert await f.on("lamp") is True


async def test_manager_status_poll_during_hub_write(manager):
    """The race from 2026-12-14: a device-status poll during a hub write. The poll
    must not reach the hub; the write's re-read must be unaffected."""
    from insteon_ui.protocol.address import InsteonAddress
    from insteon_ui.transport.simhub import _ModemRecord
    mgr, sim = manager
    mgr.read_only = False
    sim.modem_records.append(_ModemRecord(InsteonAddress("22.33.44"), 1, 0xA2, [0, 0, 0], False))
    await mgr.read_device("modem")
    mgr.edit_upsert_record("modem", "22.33.44", 1, True, [0, 0, 1])
    write = asyncio.create_task(mgr.write_device("modem"))
    await asyncio.sleep(0)  # let the write take the hub
    assert mgr.hub_access.busy
    assert await mgr.device_level("lamp") is None
    led = await mgr.get_led_brightness("lamp")
    assert led["busy"] is True and led["level"] is None
    assert (await mgr.get_key_beep("lamp"))["on"] is None
    res = await write
    assert res["writes"] == 1 and mgr.device_pending("modem") == 0
    assert not mgr.hub_access.busy
    assert await mgr.device_level("lamp") is not None  # free again: polls work


def test_busy_maps_to_409(tmp_path):
    from insteon_ui.api.app import create_app
    from insteon_ui.config import AppConfig, DeviceConfig, HubConfig
    from insteon_ui.protocol.address import InsteonAddress
    from insteon_ui.services.manager import InsteonManager
    from insteon_ui.transport.simhub import SimDevice, SimulatedHub
    sim = SimulatedHub("11.11.11")
    sim.add_device(SimDevice(InsteonAddress("22.33.44")))
    cfg = AppConfig(hub=HubConfig(kind="sim"), modem_address="11.11.11", data_dir=str(tmp_path),
                    devices=[DeviceConfig(name="lamp", address="22.33.44", model="2477D")])
    mgr = InsteonManager(cfg, stream_factory=lambda: sim)

    async def busy(*a, **k):
        raise HubBusy("write HUB")
    mgr.device_on = busy
    with TestClient(create_app(mgr)) as c:
        r = c.post("/api/devices/lamp/on", json={"level": 255})
        assert r.status_code == 409 and "write HUB" in r.json()["detail"]


async def test_audit_log_records_ops_traffic_edits_and_writes(manager, tmp_path):
    """docs/hub_access_design.md, audit log: one persistent file holds what the
    2026-12-14 investigation lacked."""
    from loguru import logger

    from insteon_ui.logging_setup import add_audit_sink, audit
    from insteon_ui.protocol.address import InsteonAddress
    from insteon_ui.transport.simhub import _ModemRecord
    path = tmp_path / "logs" / "hub-audit.log"
    sink = add_audit_sink(str(path), enqueue=False)
    try:
        logger.info("not an audit line")
        mgr, sim = manager
        mgr.read_only = False
        sim.modem_records.append(
            _ModemRecord(InsteonAddress("22.33.44"), 1, 0xA2, [0, 0, 0], False))
        await mgr.read_device("modem")
        mgr.edit_upsert_record("modem", "22.33.44", 1, True, [0, 0, 1])
        mgr.edit_remove_record("modem", "22.33.44", 1, False)
        mgr.edit_level("lamp", "11.11.11", 1, 128, 28, 1)
        mgr.edit_link("lamp", "fan", 3)
        mgr.edit_remove_device("fan", "22.33.44")
        mgr.revert_device("fan")
        mgr.revert_all()
        mgr.edit_upsert_record("modem", "22.33.44", 1, True, [0, 0, 1])
        await mgr.write_device("modem")
        mgr.edit_link("lamp", "fan", 4)
        await mgr.write_all()
        with pytest.raises(ValueError):
            await mgr.set_led_brightness("lamp", 999)  # a failing op is audited too
        audit.info("marker")
    finally:
        logger.remove(sink)
    text = path.read_text()
    for needle in ("BEGIN read_device modem", "END read_device modem",
                   "TX GetFirstALLLinkRecord", "RX ALLLinkRecordResponse", "RX bytes 02 ",
                   "EDIT upsert modem: ctrl 22.33.44 g1 data=[0, 0, 1]",
                   "EDIT remove modem: resp 22.33.44 g1", "EDIT level lamp",
                   "EDIT link lamp -> fan g3",
                   "EDIT remove-device fan", "EDIT revert fan", "EDIT revert-all",
                   "BEGIN write_device modem", "TX ManageALLLinkRecord",
                   "WRITE modem: 1/1 applied, 0 still pending", "WRITE lamp:",
                   "FAILED ValueError", "marker"):
        assert needle in text, needle
    assert "not an audit line" not in text
    import re
    assert re.match(r"\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3}Z ", text)  # UTC stamp


async def test_busy_is_audited(tmp_path):
    from loguru import logger

    from insteon_ui.logging_setup import add_audit_sink
    path = tmp_path / "a.log"
    sink = add_audit_sink(str(path), enqueue=False)
    try:
        a = HubAccess()
        started, release = asyncio.Event(), asyncio.Event()

        async def long_op():
            async with a.hold("write HUB"):
                started.set()
                await release.wait()
        t = asyncio.create_task(long_op())
        await started.wait()
        with pytest.raises(HubBusy):
            async with a.hold("device_level lamp", wait=0):
                pass
        release.set()
        await t
    finally:
        logger.remove(sink)
    assert "BUSY device_level lamp — write HUB is running" in path.read_text()
