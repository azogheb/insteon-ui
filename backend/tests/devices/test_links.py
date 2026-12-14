from insteon_ui.devices import links
from insteon_ui.devices.linkdb import DB
from insteon_ui.protocol.address import InsteonAddress

from .conftest import rec


def test_add_link_already_linked(sane_db):
    assert links.plan_add_link(sane_db, "11.22.33", 1, [0, 0, 1], True) == []


def test_add_link_reuse_same_addr_group():
    db = DB()
    db.add_record(rec(0x0FFF, "11.22.33", 0x22, 1, [0, 0, 0]))  # inactive, same addr+group
    ops = links.plan_add_link(db, "11.22.33", 1, [3, 28, 1], True)
    assert len(ops) == 1 and ops[0].offset == 0x0FFF and ops[0].type == 0xE2


def test_add_link_reuse_same_addr_other_group():
    db = DB()
    db.add_record(rec(0x0FFF, "11.22.33", 0x22, 1, [0, 0, 0]))  # inactive, group 1
    ops = links.plan_add_link(db, "11.22.33", 2, [3, 28, 1], True)  # want group 2
    assert len(ops) == 1 and ops[0].offset == 0x0FFF and ops[0].group == 2


def test_add_link_reuse_any_free():
    db = DB()
    db.add_record(rec(0x0FFF, "99.99.99", 0x22, 5, [0, 0, 0]))  # inactive, other addr
    ops = links.plan_add_link(db, "11.22.33", 1, [3, 28, 1], True)
    assert len(ops) == 1 and ops[0].addr == InsteonAddress("11.22.33")


def test_add_link_append_when_full(sane_db):
    ops = links.plan_add_link(sane_db, "77.88.99", 2, [255, 28, 1], False)
    assert len(ops) == 2
    assert ops[0].addr == InsteonAddress("00.00.00") and ops[0].offset == 0x0FE7
    assert ops[1].addr == InsteonAddress("77.88.99") and ops[1].offset == 0x0FEF
    assert ops[1].type == 0xA2  # responder


def test_remove_link_found_and_missing(sane_db):
    ops = links.plan_remove_link(sane_db, "11.22.33", 1, True)
    assert len(ops) == 1 and ops[0].type == 0x22  # deactivated
    assert links.plan_remove_link(sane_db, "de.ad.00", 1, True) == []


def test_modify_onlevel_found_and_missing(sane_db):
    ops = links.plan_modify_onlevel(sane_db, "44.55.66", 1, 100, 20, 1)
    assert len(ops) == 1 and ops[0].data == [100, 20, 1] and ops[0].offset == 0x0FF7
    assert links.plan_modify_onlevel(sane_db, "de.ad.00", 1, 1, 1, 1) == []


def test_remove_device(sane_db):
    ops = links.plan_remove_device(sane_db, "11.22.33")
    assert len(ops) == 1 and ops[0].type == 0xE2 & 0x3F
    assert links.plan_remove_device(sane_db, "de.ad.00") == []


def test_remove_last_record(sane_db):
    ops = links.plan_remove_last_record(sane_db)
    assert len(ops) == 1 and ops[0].offset == 0x0FF7
    assert links.plan_remove_last_record(DB()) == []


def test_remove_last_records_and_nuke(sane_db):
    assert len(links.plan_remove_last_records(sane_db, 1)) == 1
    assert len(links.plan_remove_last_records(sane_db, -1)) == 2  # nuke
    assert links.plan_remove_last_records(DB()) == []


def test_move_record(sane_db):
    ops = links.plan_move_record(sane_db, 0x0FFF, 0x0FF7)
    assert len(ops) == 1
    assert ops[0].offset == 0x0FF7 and ops[0].addr == InsteonAddress("11.22.33")
    assert links.plan_move_record(sane_db, 0x1234, 0x0FF7) == []


def test_replace_device(sane_db):
    ops = links.plan_replace_device(sane_db, "11.22.33", "aa.bb.cc")
    assert len(ops) == 1 and ops[0].addr == InsteonAddress("aa.bb.cc")
    assert links.plan_replace_device(sane_db, "de.ad.00", "aa.bb.cc") == []
