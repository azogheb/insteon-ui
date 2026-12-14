import pytest

from insteon_ui.config import AppConfig, DeviceConfig, HubConfig
from insteon_ui.protocol.address import InsteonAddress
from insteon_ui.services.manager import InsteonManager
from insteon_ui.transport.simhub import SimDevice, SimulatedHub


@pytest.fixture
def sim():
    hub = SimulatedHub("11.11.11")
    hub.add_device(SimDevice(InsteonAddress("22.33.44")))  # lamp, empty ALDB
    hub.add_device(SimDevice(InsteonAddress("55.66.77")))  # fan, empty ALDB
    return hub


@pytest.fixture
def config(tmp_path):
    return AppConfig(
        hub=HubConfig(kind="sim"),
        modem_address="11.11.11",
        data_dir=str(tmp_path),
        devices=[
            DeviceConfig(name="lamp", address="22.33.44", model="2477D"),
            DeviceConfig(name="fan", address="55.66.77", model="2477D"),
            DeviceConfig(name="modem", address="11.11.11", model="2413U"),
        ],
    )


@pytest.fixture
async def manager(config, sim):
    counter = {"n": 0}

    def clock():
        counter["n"] += 1
        return float(counter["n"])

    mgr = InsteonManager(config, stream_factory=lambda: sim, clock=clock)
    await mgr.connect()
    yield mgr, sim
    await mgr.disconnect()
