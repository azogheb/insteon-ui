"""read_status survives a restart (an i2CS device that refuses the hub's ALDB read
must stay "incomplete", not come back as a complete empty database)."""

from insteon_ui.config import AppConfig, DeviceConfig, HubConfig
from insteon_ui.services.manager import InsteonManager
from insteon_ui.transport.simhub import SimulatedHub


def make(tmp_path):
    config = AppConfig(hub=HubConfig(kind="sim"), modem_address="11.11.11",
                       data_dir=str(tmp_path),
                       devices=[DeviceConfig(name="lamp", address="22.33.44", model="2477D")])
    sim = SimulatedHub("11.11.11")
    return InsteonManager(config, stream_factory=lambda: sim)


def test_incomplete_read_persists_across_restart(tmp_path):
    mgr = make(tmp_path)
    mgr.working["lamp"] = []
    mgr.baseline["lamp"] = []
    mgr.read_status["lamp"] = False
    mgr._save_worktree()
    again = make(tmp_path)
    assert again.working_records("lamp")["complete"] is False


def test_unknown_devices_default_to_complete(tmp_path):
    mgr = make(tmp_path)
    mgr.working["lamp"] = []
    assert mgr.working_records("lamp")["complete"] is True
