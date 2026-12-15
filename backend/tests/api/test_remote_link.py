"""POST /api/devices/{name}/remote-link — hub linking mode + extended 0x09."""

import pytest
from fastapi.testclient import TestClient

from insteon_ui.api.app import create_app
from insteon_ui.config import AppConfig, DeviceConfig, HubConfig
from insteon_ui.protocol.address import InsteonAddress
from insteon_ui.services.manager import InsteonManager
from insteon_ui.transport.simhub import SimDevice, SimulatedHub


@pytest.fixture
def mgr(tmp_path):
    sim = SimulatedHub("11.11.11")
    sim.add_device(SimDevice(InsteonAddress("22.33.44")))
    config = AppConfig(hub=HubConfig(kind="sim"), modem_address="11.11.11",
                       data_dir=str(tmp_path),
                       devices=[DeviceConfig(name="lamp", address="22.33.44", model="2477D"),
                                DeviceConfig(name="modem", address="11.11.11", model="2413U")])
    return InsteonManager(config, stream_factory=lambda: sim)


def test_guarded_by_safe_mode(mgr):
    with TestClient(create_app(mgr)) as c:
        mgr.read_only = True
        r = c.post("/api/devices/lamp/remote-link", json={"group": 1})
        assert r.status_code == 423
        assert c.post("/api/devices/nope/remote-link", json={}).status_code == 404
        assert c.post("/api/devices/lamp/remote-link", json={"group": 300}).status_code == 422


async def test_reports_reply_and_leaves_linking_mode(mgr):
    await mgr.connect()
    try:
        out = await mgr.remote_link("lamp", 1, reply_timeout=0.3, link_timeout=0.3)
        assert set(out) >= {"name", "group", "hub_linking", "reply", "nak_code", "linked"}
        assert out["linked"] is False
        assert out["reply"] in (None, "none", "ack", "nak")
    finally:
        await mgr.disconnect()
