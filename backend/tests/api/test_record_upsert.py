"""PUT /api/aldb/record — record-level offline edits (device insights phase 4)."""

import pytest
from fastapi.testclient import TestClient

from insteon_ui.api.app import create_app
from insteon_ui.config import AppConfig, DeviceConfig, HubConfig
from insteon_ui.protocol.address import InsteonAddress
from insteon_ui.services.manager import InsteonManager
from insteon_ui.services.worktree import LogicalLink
from insteon_ui.transport.simhub import SimDevice, SimulatedHub


@pytest.fixture
def client(tmp_path):
    sim = SimulatedHub("11.11.11")
    sim.add_device(SimDevice(InsteonAddress("22.33.44")))
    config = AppConfig(
        hub=HubConfig(kind="sim"), modem_address="11.11.11", data_dir=str(tmp_path),
        devices=[DeviceConfig(name="lamp", address="22.33.44", model="2477D"),
                 DeviceConfig(name="modem", address="11.11.11", model="2413U")],
    )
    mgr = InsteonManager(config, stream_factory=lambda: sim)
    base = [LogicalLink("11.11.11", 1, False, [255, 28, 1]),
            LogicalLink("11.11.11", 2, True, [0, 0, 2])]
    def copy():
        return [LogicalLink(x.addr, x.group, x.controller, list(x.data)) for x in base]
    mgr.baseline["lamp"] = copy()
    mgr.working["lamp"] = copy()
    with TestClient(create_app(mgr)) as c:
        c.mgr = mgr
        yield c


def put(client, **body):
    payload = {"device": "lamp", "address": "AA.BB.CC", "group": 5, "is_controller": False,
               "data": [128, 26, 1], **body}
    return client.put("/api/aldb/record", json=payload)


def records(client):
    return client.get("/api/aldb/device/lamp").json()


def test_add_record_is_pending_added(client):
    assert put(client).json()["ok"]
    recs = {(r["addr"], r["group"], r["is_controller"]): r for r in records(client)["records"]}
    r = recs[("AA.BB.CC", 5, False)]
    assert r["data"] == [128, 26, 1] and r["status"] == "added"
    assert records(client)["pending"] == 1


def test_lowercase_address_is_normalised(client):
    assert put(client, address="aa.bb.cc").status_code == 200
    assert any(r["addr"] == "AA.BB.CC" for r in records(client)["records"])


def test_update_in_place_and_restore_to_clean(client):
    assert put(client, address="11.11.11", group=1, data=[64, 28, 1]).status_code == 200
    r = next(r for r in records(client)["records"] if r["group"] == 1)
    assert r["data"] == [64, 28, 1] and r["status"] == "modified"
    # putting the baseline data back makes it clean again
    assert put(client, address="11.11.11", group=1, data=[255, 28, 1]).status_code == 200
    assert records(client)["pending"] == 0


def test_move_key_removes_old_and_adds_new(client):
    original = {"address": "11.11.11", "group": 1, "is_controller": False}
    r = put(client, address="11.11.11", group=7, data=[255, 28, 1], original=original)
    assert r.status_code == 200
    out = records(client)
    assert [(r["group"], r["status"]) for r in out["removed"]] == [(1, "removed")]
    assert any(r["group"] == 7 and r["status"] == "added" for r in out["records"])


def test_restore_removed_record(client):
    key = {"device": "lamp", "address": "11.11.11", "group": 2, "is_controller": True}
    client.request("DELETE", "/api/aldb/record", json=key)
    assert len(records(client)["removed"]) == 1
    r = put(client, address="11.11.11", group=2, is_controller=True, data=[0, 0, 2])
    assert r.status_code == 200
    out = records(client)
    assert out["removed"] == [] and out["pending"] == 0


def test_move_onto_existing_key_conflicts(client):
    original = {"address": "11.11.11", "group": 1, "is_controller": False}
    r = put(client, address="11.11.11", group=2, is_controller=True, data=[0, 0, 2],
            original=original)
    assert r.status_code == 409
    assert "already has a controller record" in r.json()["detail"]
    assert records(client)["pending"] == 0  # nothing changed


def test_validation_and_unknown_device(client):
    assert put(client, address="ZZ.11.22").status_code == 422
    assert put(client, address="00.00.00").status_code == 422
    assert put(client, group=256).status_code == 422
    assert put(client, data=[1, 2]).status_code == 422
    assert put(client, data=[1, 2, 300]).status_code == 422
    assert put(client, device="nope").status_code == 404


def test_edits_allowed_in_safe_mode_but_nothing_written(client):
    client.mgr.read_only = True
    assert put(client).status_code == 200
    assert records(client)["pending"] == 1


def test_keypad_buttons_are_separate_records(client):
    # a second button for the same controller + group is added, not merged
    assert put(client, address="11.11.11", group=1, data=[0, 27, 4]).status_code == 200
    recs = [r for r in records(client)["records"] if r["group"] == 1 and not r["is_controller"]]
    assert sorted(r["data"][2] for r in recs) == [1, 4]
    # delete only button 4
    key = {"device": "lamp", "address": "11.11.11", "group": 1, "is_controller": False, "button": 4}
    client.request("DELETE", "/api/aldb/record", json=key)
    recs = [r for r in records(client)["records"] if r["group"] == 1 and not r["is_controller"]]
    assert [r["data"][2] for r in recs] == [1]


def test_move_one_button_only(client):
    put(client, address="11.11.11", group=1, data=[0, 27, 4])
    original = {"address": "11.11.11", "group": 1, "is_controller": False, "button": 4}
    r = put(client, address="11.11.11", group=1, data=[0, 27, 5], original=original)
    assert r.status_code == 200
    recs = [r for r in records(client)["records"] if r["group"] == 1 and not r["is_controller"]]
    assert sorted(r["data"][2] for r in recs) == [1, 5]
    # moving onto a button that already exists conflicts
    original = {"address": "11.11.11", "group": 1, "is_controller": False, "button": 5}
    r = put(client, address="11.11.11", group=1, data=[0, 27, 1], original=original)
    assert r.status_code == 409 and "button 1" in r.json()["detail"]
