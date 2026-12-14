from insteon_ui.config import AppConfig
from insteon_ui.devices.linkdb import DB, LinkRecord
from insteon_ui.protocol.address import InsteonAddress
from insteon_ui.protocol.definitions import make_message
from insteon_ui.services import scenes, store
from insteon_ui.services.eventlog import EventLog


def _db():
    db = DB()
    db.add_record(LinkRecord(0x0FFF, InsteonAddress("11.22.33"), 0xE2, 1, [3, 28, 1]))
    db.add_record(LinkRecord(0x0FF7, InsteonAddress("44.55.66"), 0xA2, 1, [255, 28, 1]))
    return db


def test_config_yaml_roundtrip(tmp_path):
    p = tmp_path / "config.yaml"
    cfg = AppConfig.model_validate({
        "hub": {"kind": "sim"},
        "modem_address": "11.11.11",
        "devices": [{"name": "lamp", "address": "22.33.44", "model": "2477D"}],
    })
    cfg.to_yaml(p)
    loaded = AppConfig.from_yaml(p)
    assert loaded.hub.kind == "sim"
    assert loaded.devices[0].name == "lamp"


def test_backup_roundtrip(tmp_path):
    p = tmp_path / "backup.yaml"
    store.save_backup(p, {"lamp": _db()})
    loaded = store.load_backup(p)
    assert loaded["lamp"].get_number_of_records() == 2
    assert loaded["lamp"].get_records_as_array()[0].addr == InsteonAddress("11.22.33")


def test_scenes_roundtrip_and_groups(tmp_path):
    p = tmp_path / "scenes.yaml"
    sc = [scenes.Scene(name="movie", group=5,
                       members=[scenes.SceneMember(device="lamp", role="responder")])]
    store.save_scenes(p, sc)
    loaded = store.load_scenes(p)
    assert loaded[0].name == "movie" and loaded[0].group == 5

    dbs = {"lamp": _db()}
    assert scenes.used_groups(dbs) == {1}
    assert scenes.group_available(dbs, 2)
    assert not scenes.group_available(dbs, 1)
    assert scenes.suggest_free_group(dbs) == 2


def test_eventlog_query():
    log = EventLog(clock=lambda: 1.0)
    out = make_message("SendStandardMessage")
    out.set_address("toAddress", InsteonAddress("11.22.33"))
    log.record(out)
    inc = make_message("StandardMessageReceived")
    inc.set_address("fromAddress", InsteonAddress("11.22.33"))
    log.record(inc)
    assert len(log) == 2
    assert len(log.query(direction="OUT")) == 1
    assert len(log.query(direction="IN")) == 1
    assert len(log.query(address="11.22.33")) == 2
    assert len(log.query(name="SendStandardMessage", limit=1)) == 1
