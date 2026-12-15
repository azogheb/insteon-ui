"""The hub password never leaves the server (SECURITY.md).

Regression (2026-12-15): GET /api/config returned the whole config including the
hub password in plain text, and the Settings page displayed it.
"""

import pytest
from fastapi.testclient import TestClient

from insteon_ui.api.app import create_app
from insteon_ui.config import AppConfig, DeviceConfig, HubConfig
from insteon_ui.protocol.address import InsteonAddress
from insteon_ui.services.manager import InsteonManager
from insteon_ui.transport.simhub import SimDevice, SimulatedHub

SECRET = "s3cr3t-Hub-Pw"


@pytest.fixture
def mgr(tmp_path):
    sim = SimulatedHub("11.11.11")
    sim.add_device(SimDevice(InsteonAddress("22.33.44")))
    cfg = AppConfig(hub=HubConfig(kind="sim", host="10.0.0.9", user="hubuser", password=SECRET),
                    modem_address="11.11.11", data_dir=str(tmp_path),
                    devices=[DeviceConfig(name="lamp", address="22.33.44", model="2477D")])
    m = InsteonManager(cfg, stream_factory=lambda: sim)
    m._stream_factory = lambda: sim  # stay on the sim whatever update_hub does
    return m


def test_config_never_contains_the_password(mgr):
    with TestClient(create_app(mgr)) as c:
        r = c.get("/api/config")
        assert r.status_code == 200
        assert SECRET not in r.text
        hub = r.json()["hub"]
        assert "password" not in hub and hub["password_set"] is True
        assert hub["user"] == "hubuser" and hub["host"] == "10.0.0.9"


def test_saving_without_a_password_keeps_it_and_never_echoes_it(mgr):
    with TestClient(create_app(mgr)) as c:
        for body in ({"poll_ms": 900}, {"poll_ms": 800, "password": ""}, {"password": None}):
            r = c.put("/api/config/hub", json=body)
            assert r.status_code == 200 and SECRET not in r.text
            assert r.json()["detail"]["password_set"] is True
        assert mgr.config.hub.password == SECRET and mgr.config.hub.poll_ms == 800


def test_a_new_password_is_stored_not_returned(mgr):
    with TestClient(create_app(mgr)) as c:
        r = c.put("/api/config/hub", json={"password": "n3w-pw"})
        assert "n3w-pw" not in r.text and r.json()["detail"]["password_set"] is True
        assert mgr.config.hub.password == "n3w-pw"
        assert "n3w-pw" not in c.get("/api/config").text


def test_no_password_reports_unset(mgr):
    mgr.config.hub.password = None
    with TestClient(create_app(mgr)) as c:
        assert c.get("/api/config").json()["hub"]["password_set"] is False
