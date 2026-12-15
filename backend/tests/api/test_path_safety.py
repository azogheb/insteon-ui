"""Untrusted paths stay inside their folder (CodeQL py/path-injection, v0.4.3).

Before v0.4.3 the SPA catch-all served any readable file, e.g.
``GET /..%2f..%2fconfig/config.yaml`` returned the hub password, and the backup
restore endpoint joined its filename into a path unchecked.
"""

import pytest
from fastapi.testclient import TestClient

from insteon_ui.api.app import create_app
from insteon_ui.config import AppConfig, DeviceConfig, HubConfig
from insteon_ui.protocol.address import InsteonAddress
from insteon_ui.services.manager import InsteonManager
from insteon_ui.transport.simhub import SimDevice, SimulatedHub

SECRET = "TOP-SECRET-hub-password"


@pytest.fixture
def setup(tmp_path):
    static = tmp_path / "app" / "static"
    (static / "assets").mkdir(parents=True)
    (static / "index.html").write_text("<html>INDEX</html>")
    (static / "favicon.ico").write_text("ICON")
    (static / "assets" / "app.js").write_text("JS")
    (tmp_path / "config").mkdir()
    (tmp_path / "config" / "config.yaml").write_text(f"password: {SECRET}\n")
    data = tmp_path / "data"
    sim = SimulatedHub("11.11.11")
    sim.add_device(SimDevice(InsteonAddress("22.33.44")))
    cfg = AppConfig(hub=HubConfig(kind="sim"), modem_address="11.11.11", data_dir=str(data),
                    devices=[DeviceConfig(name="lamp", address="22.33.44", model="2477D"),
                             DeviceConfig(name="modem", address="11.11.11", model="2413U")])
    mgr = InsteonManager(cfg, stream_factory=lambda: sim)
    return mgr, str(static), tmp_path


TRAVERSALS = [
    "/..%2f..%2fconfig%2fconfig.yaml",
    "/%2e%2e/%2e%2e/config/config.yaml",
    "/%2e%2e%2f%2e%2e%2fconfig%2fconfig.yaml",
    "/assets/..%2f..%2f..%2fconfig%2fconfig.yaml",
    "/static%2f..%2f..%2fconfig%2fconfig.yaml",
]


def test_spa_never_serves_files_outside_its_folder(setup):
    mgr, static, _ = setup
    with TestClient(create_app(mgr, static_dir=static)) as c:
        for url in TRAVERSALS:
            r = c.get(url)
            assert SECRET not in r.text, url
            assert r.status_code in (200, 404), url
            if r.status_code == 200:
                assert "INDEX" in r.text, url  # falls back to the SPA
        # legitimate files and client-side routes still work
        assert c.get("/favicon.ico").text == "ICON"
        assert c.get("/assets/app.js").text == "JS"
        assert "INDEX" in c.get("/scenes").text
        assert "INDEX" in c.get("/").text


async def test_restore_rejects_names_outside_the_backups_folder(setup):
    mgr, _, tmp_path = setup
    mgr.read_only = False
    await mgr.connect()
    try:
        for name in ("../../config/config.yaml", "../data", "/etc/hostname", "nope.yaml"):
            with pytest.raises(FileNotFoundError):
                await mgr.restore_modem(name)
        # a real backup in the folder still restores
        stamp = "20261215T000000"
        made = await mgr.create_backup(stamp)
        assert await mgr.restore_modem(made) >= 0
    finally:
        await mgr.disconnect()


def test_restore_endpoint_answers_404(setup):
    mgr, _, _ = setup
    mgr.read_only = False
    with TestClient(create_app(mgr)) as c:
        r = c.post("/api/backups/..%2f..%2fconfig%2fconfig.yaml/restore-modem")
        assert r.status_code == 404 and SECRET not in r.text
        assert c.post("/api/backups/missing.yaml/restore-modem").status_code == 404
