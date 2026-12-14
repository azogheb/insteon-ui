import pytest

from insteon_ui.protocol.message import Direction
from insteon_ui.protocol.msg_reader import MAX_MSG_LEN, DecodeError, MsgReader


def _std_recv():
    return bytes([0x02, 0x50, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x0F, 0x11, 0xFF])


def test_empty_returns_none():
    assert MsgReader().process_data() is None


def test_pure_nack():
    r = MsgReader()
    r.add_byte(0x15)
    m = r.process_data()
    assert m is not None and m.is_pure_nack()
    assert r.process_data() is None


def test_resync_bail():
    r = MsgReader()
    r.add_data(b"\x03\x04")
    with pytest.raises(DecodeError):
        r.process_data()
    # buffer drained (no 0x02) -> empty
    assert r.process_data() is None


def test_unknown_command():
    r = MsgReader()
    r.add_data(b"\x02\x99\x00")
    with pytest.raises(DecodeError) as exc:
        r.process_data()
    # the error must name the actual command byte, not the byte after it
    assert "0x99" in str(exc.value)


def test_hub_5c_failure_report_decodes():
    # live capture from a 2245 hub: its synthesized "device didn't answer"
    # report — 0x50 layout under ID 0x5C, flags mimic ACK (hops exhausted)
    r = MsgReader()
    r.add_data(bytes.fromhex("025c2105194c0749232f00"))
    m = r.process_data()
    assert m is not None and m.name == "MessageFailureReport"
    assert m.get_command_number() == 0x5C
    assert str(m.get_address("fromAddress")) == "21.05.19"
    assert m.get_byte("command1") == 0x2F  # the command that went unanswered


def test_incomplete_header_returns_none():
    r = MsgReader()
    r.add_data(b"\x02\x50")  # header needs 9 bytes
    assert r.process_data() is None


def test_bad_ext_flag_combo():
    # 0x50 with extended flag set -> key 0x50+256 has no template
    r = MsgReader()
    r.add_data(bytes([0x02, 0x50, 0, 0, 0, 0, 0, 0, 0x10]))
    with pytest.raises(DecodeError):
        r.process_data()


def test_full_standard_message():
    r = MsgReader()
    r.add_data(_std_recv())
    m = r.process_data()
    assert m is not None and m.name == "StandardMessageReceived"
    assert r.process_data() is None


def test_full_extended_message():
    r = MsgReader()
    buf = bytes([0x02, 0x51, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x10]
                + list(range(16)))
    r.add_data(buf)
    m = r.process_data()
    assert m is not None and m.name == "ExtendedMessageReceived"


def test_two_messages_back_to_back():
    r = MsgReader()
    r.add_data(_std_recv() + _std_recv())
    assert r.process_data().name == "StandardMessageReceived"
    assert r.process_data().name == "StandardMessageReceived"
    assert r.process_data() is None


def test_to_modem_direction():
    r = MsgReader(Direction.TO_MODEM)
    r.add_data(bytes([0x02, 0x62, 0x11, 0x22, 0x33, 0x0F, 0x11, 0xFF]))
    m = r.process_data()
    assert m is not None and m.name == "SendStandardMessage"


def test_add_data_truncates_at_max():
    r = MsgReader()
    r.add_data(b"\x02" * (MAX_MSG_LEN + 10))
    r.add_byte(0x02)  # buffer full -> no-op
    # drain the (invalid, since 0x02 0x02..) buffer count indirectly:
    assert len(r._buf) == MAX_MSG_LEN


def test_remove_clamps():
    r = MsgReader()
    r.add_data(b"\x02\x50")
    r._remove(50)
    assert len(r._buf) == 0
