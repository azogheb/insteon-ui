"""Scene names: GET/PUT /api/scene-names (v0.4.0)."""

import pytest
import yaml
from fastapi.testclient import TestClient

from insteon_ui.api.app import create_app
from insteon_ui.config import AppConfig, DeviceConfig, HubConfig
from insteon_ui.services.manager import InsteonManager
from insteon_ui.transport.simhub import SimulatedHub


def make(tmp_path):
    config = AppConfig(hub=HubConfig(kind="sim"), modem_address="11.11.11",
                       data_dir=str(tmp_path),
                       devices=[DeviceConfig(name="modem", address="11.11.11", model="2413U")])
    sim = SimulatedHub("11.11.11")
    return InsteonManager(config, stream_factory=lambda: sim)


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(make(tmp_path))) as c:
        c.tmp = tmp_path
        yield c


def test_set_get_and_persist(client):
    assert client.get("/api/scene-names").json() == {}
    r = client.put("/api/scene-names/3c.46.a3|04", json={"name": " Kitchen cooking "})
    assert r.json()["ok"]  # address upper-cased, group normalised
    assert client.get("/api/scene-names").json() == {"3C.46.A3|4": "Kitchen cooking"}
    on_disk = yaml.safe_load((client.tmp / "scene_names.yaml").read_text())
    assert on_disk == {"3C.46.A3|4": "Kitchen cooking"}
    # a fresh manager on the same data dir loads the names back
    assert make(client.tmp).scene_names == {"3C.46.A3|4": "Kitchen cooking"}


def test_empty_name_clears(client):
    client.put("/api/scene-names/4C.07.49|20", json={"name": "movie"})
    assert client.put("/api/scene-names/4C.07.49|20", json={"name": "  "}).json()["ok"]
    assert client.get("/api/scene-names").json() == {}
    # clearing an unknown key is fine
    assert client.put("/api/scene-names/4C.07.49|21", json={"name": ""}).status_code == 200


@pytest.mark.parametrize("key", ["nope", "3C.46.A3", "3C.46.A3|256", "ZZ.46.A3|1", "3C.46.A3|-1"])
def test_bad_keys_rejected(client, key):
    assert client.put(f"/api/scene-names/{key}", json={"name": "x"}).status_code == 422


def test_name_too_long(client):
    assert client.put("/api/scene-names/3C.46.A3|4", json={"name": "x" * 81}).status_code == 422
