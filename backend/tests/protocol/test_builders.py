from insteon_ui.protocol import builders
from insteon_ui.protocol.address import InsteonAddress
from insteon_ui.protocol.definitions import make_message


def test_create_std_msg_direct():
    m = builders.create_std_msg(InsteonAddress("11.22.33"), 0x0F, 0x11, 0xFF, -1)
    assert m.get_address("toAddress") == InsteonAddress("11.22.33")
    assert m.get_byte("messageFlags") == 0x0F
    assert m.get_byte("command1") == 0x11
    assert m.get_byte("command2") == 0xFF


def test_create_std_msg_group_broadcast():
    m = builders.create_std_msg(InsteonAddress("11.22.33"), 0x0F, 0x11, 0xFF, 0x05)
    # group != -1 rewrites address to 00.00.group and ORs 0xc0 into flags
    assert m.get_address("toAddress") == InsteonAddress(0, 0, 0x05)
    assert m.get_byte("messageFlags") == (0x0F | 0xC0)


def test_msg_data_roundtrip():
    msg = make_message("SendExtendedMessage")
    data = list(range(1, 15))
    builders.set_msg_data(msg, data)
    assert builders.get_msg_data(msg) == data


def test_populate_pads_data():
    msg = make_message("SendExtendedMessage")
    builders.populate_msg(msg, InsteonAddress("aa.bb.cc"), 0x2F, 0x00, [1, 2, 3])
    assert msg.get_byte("command1") == 0x2F
    assert builders.get_msg_data(msg)[:3] == [1, 2, 3]
    assert builders.get_msg_data(msg)[3:] == [0] * 11


def test_create_ext_msg_checksum():
    data = [0, 2, 0x0F, 0xFF, 8, 0xE2, 1, 0x11, 0x22, 0x33, 3, 0x1C, 1]
    m = builders.create_ext_msg(InsteonAddress("aa.bb.cc"), 0x2F, 0x00, data)
    assert m.get_byte("messageFlags") == 0x1F
    assert m.get_byte("userData14") == 0x50
