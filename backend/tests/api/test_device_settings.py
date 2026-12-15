"""GET/POST /api/devices/{name}/led-brightness — extended get/set against the sim hub."""

import pytest
from fastapi.testclient import TestClient

from insteon_ui.api.app import create_app
from insteon_ui.config import AppConfig, DeviceConfig, HubConfig
from insteon_ui.protocol.address import InsteonAddress
from insteon_ui.services.manager import InsteonManager
from insteon_ui.transport.simhub import SimDevice, SimulatedHub


@pytest.fixture
def sim():
    s = SimulatedHub("11.11.11")
    s.add_device(SimDevice(InsteonAddress("22.33.44"), led_brightness=0x50))
    s.add_device(SimDevice(InsteonAddress("33.44.55")))
    s.add_device(SimDevice(InsteonAddress("44.55.66"), answers_ext_get=False))
    return s


@pytest.fixture
def mgr(tmp_path, sim):
    config = AppConfig(hub=HubConfig(kind="sim"), modem_address="11.11.11",
                       data_dir=str(tmp_path),
                       devices=[DeviceConfig(name="lamp", address="22.33.44", model="2477D"),
                                DeviceConfig(name="kp", address="33.44.55", model="2487S"),
                                DeviceConfig(name="mute", address="44.55.66", model="2477S"),
                                DeviceConfig(name="modem", address="11.11.11", model="2413U")])
    return InsteonManager(config, stream_factory=lambda: sim)


def test_read_set_read_round_trip(mgr, sim):
    with TestClient(create_app(mgr)) as c:
        r = c.get("/api/devices/lamp/led-brightness").json()
        assert r.pop("raw")[8] == 0x50
        assert r == {"name": "lamp", "supported": True, "level": 0x50, "min": 0x00, "max": 0x7F}
        r = c.post("/api/devices/kp/led-brightness", json={"level": 0x00})
        assert r.status_code == 200 and r.json()["ok"] is True
        assert sim.devices["33.44.55"].led_brightness == 0x00
        assert c.get("/api/devices/kp/led-brightness").json()["level"] == 0x00
        # the other device is untouched
        assert sim.devices["22.33.44"].led_brightness == 0x50


def test_validation_and_unknown_devices(mgr):
    with TestClient(create_app(mgr)) as c:
        assert c.get("/api/devices/nope/led-brightness").status_code == 404
        assert c.post("/api/devices/nope/led-brightness", json={"level": 64}).status_code == 404
        for bad in (-1, 0x80, 255):
            r = c.post("/api/devices/lamp/led-brightness", json={"level": bad})
            assert r.status_code == 422


def test_hub_has_no_leds(mgr):
    with TestClient(create_app(mgr)) as c:
        assert c.get("/api/devices/modem/led-brightness").json()["supported"] is False
        r = c.post("/api/devices/modem/led-brightness", json={"level": 64}).json()
        assert r["ok"] is False and r["detail"]["supported"] is False


async def test_no_answer_is_unknown_not_an_error(mgr):
    await mgr.connect()
    try:
        out = await mgr.get_led_brightness("mute", timeout=0.2)
        assert out["supported"] is True and out["level"] is None
    finally:
        await mgr.disconnect()


async def test_out_of_range_rejected_by_manager(mgr):
    with pytest.raises(ValueError):
        await mgr.set_led_brightness("lamp", 0x80)
