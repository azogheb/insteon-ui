import pytest

from insteon_ui.protocol import definitions as d
from insteon_ui.protocol.message import Direction


def test_make_message_known_and_unknown():
    assert d.make_message("GetIMInfo").name == "GetIMInfo"
    with pytest.raises(KeyError):
        d.make_message("Nope")


def test_cmd_to_key():
    assert d.cmd_to_key(0x62, False) == 0x62
    assert d.cmd_to_key(0x62, True) == 0x62 + 256


def test_header_lengths():
    assert d.get_reply_header_length(0x50) == 9
    assert d.get_reply_header_length(0x62) == 6
    assert d.get_reply_header_length(0x99) == -1
    assert d.get_send_header_length(0x62) == 6
    assert d.get_send_header_length(0x99) == -1


def test_message_lengths():
    assert d.get_reply_message_length(0x50, False) == 11
    assert d.get_reply_message_length(0x51, True) == 25
    assert d.get_reply_message_length(0x99, False) == -1
    assert d.get_send_message_length(0x62, False) == 8
    assert d.get_send_message_length(0x62, True) == 22
    assert d.get_send_message_length(0x99, True) == -1


def test_is_extended():
    assert not d.is_extended(b"\x02\x50", 2, 2)  # header <= 2
    assert not d.is_extended(b"\x02\x50\xaa", 3, 9)  # len < header
    buf = bytes([0x02, 0x51, 0, 0, 0, 0, 0, 0, 0x10])
    assert d.is_extended(buf, 9, 9)
    buf2 = bytes([0x02, 0x50, 0, 0, 0, 0, 0, 0, 0x00])
    assert not d.is_extended(buf2, 9, 9)


def test_create_reply_message():
    assert d.create_reply_message(None, 0, False) is None
    assert d.create_reply_message(b"\x02", 1, False) is None
    # unknown command
    assert d.create_reply_message(b"\x02\x99" + bytes(9), 11, False) is None
    # length mismatch
    assert d.create_reply_message(b"\x02\x50" + bytes(20), 22, False) is None
    # good standard
    buf = bytes([0x02, 0x50] + [0] * 9)
    m = d.create_reply_message(buf, 11, False)
    assert m is not None and m.name == "StandardMessageReceived"
    assert m.direction is Direction.FROM_MODEM
    # good extended (0x62 + 256 key path via ExtendedMessageReceived 0x51)
    ext = bytes([0x02, 0x51, 0, 0, 0, 0, 0, 0, 0x10] + [0] * 16)
    me = d.create_reply_message(ext, 25, True)
    assert me is not None and me.name == "ExtendedMessageReceived"


def test_create_send_message():
    assert d.create_send_message(None, 0, False) is None
    assert d.create_send_message(b"\x02", 1, False) is None
    assert d.create_send_message(b"\x02\x99" + bytes(6), 8, False) is None
    assert d.create_send_message(b"\x02\x62" + bytes(3), 6, False) is None
    std = bytes([0x02, 0x62] + [0] * 6)
    m = d.create_send_message(std, 8, False)
    assert m is not None and m.name == "SendStandardMessage"
    assert m.direction is Direction.TO_MODEM
    ext = bytes([0x02, 0x62, 0, 0, 0, 0x10] + [0] * 16)
    me = d.create_send_message(ext, 22, True)
    assert me is not None and me.name == "SendExtendedMessage"


def test_build_template_length_assertion():
    with pytest.raises(AssertionError):
        d._build_template("Bad", Direction.TO_MODEM, 2, 99,
                          [("b", None, 0x02), ("b", "Cmd", 0x60)])
