from insteon_ui.devices import commands
from insteon_ui.devices.linkdb import LinkRecord
from insteon_ui.protocol.address import InsteonAddress


def test_make_set_record_msg_layout_and_checksum():
    m = commands.make_set_record_msg("aa.bb.cc", 0x0FFF, "11.22.33", 1, 0xE2, [3, 28, 1])
    assert m.get_address("toAddress") == InsteonAddress("aa.bb.cc")
    assert m.get_byte("command1") == 0x2F
    assert m.get_byte("userData2") == 0x02   # write ALDB
    assert m.get_byte("userData3") == 0x0F   # offset high
    assert m.get_byte("userData4") == 0xFF   # offset low
    assert m.get_byte("userData5") == 8      # byte count
    assert m.get_byte("userData6") == 0xE2   # link type
    assert m.get_byte("userData7") == 1      # group
    assert [m.get_byte(f"userData{i}") for i in (8, 9, 10)] == [0x11, 0x22, 0x33]
    assert [m.get_byte(f"userData{i}") for i in (11, 12, 13)] == [3, 28, 1]
    expected = (~sum(m.get_bytes("command1", 15)) + 1) & 0xFF
    assert m.get_byte("userData14") == expected


def test_make_set_record_msg_for():
    r = LinkRecord(0x0FF7, InsteonAddress("11.22.33"), 0xA2, 3, [255, 28, 1])
    m = commands.make_set_record_msg_for("aa.bb.cc", r)
    assert m.get_byte("userData6") == 0xA2
    assert m.get_byte("userData7") == 3
    assert m.get_byte("userData4") == 0xF7


def test_make_aldb_query_msg():
    m = commands.make_aldb_query_msg("aa.bb.cc")
    assert m.get_byte("command1") == 0x2F
    assert m.get_byte("command2") == 0x00
    assert m.is_extended()


def test_make_aldb_read_record_msg():
    m = commands.make_aldb_read_record_msg("aa.bb.cc", 0x0FF7)
    assert m.get_byte("command1") == 0x2F and m.get_byte("userData2") == 0x00
    assert m.get_byte("userData3") == 0x0F and m.get_byte("userData4") == 0xF7
    assert m.get_byte("userData5") == 0x01
    expected = (~sum(m.get_bytes("command1", 15)) + 1) & 0xFF
    assert m.get_byte("userData14") == expected
