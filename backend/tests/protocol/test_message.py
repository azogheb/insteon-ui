import pytest

from insteon_ui.protocol.address import InsteonAddress
from insteon_ui.protocol.datatype import DataType
from insteon_ui.protocol.definitions import make_message
from insteon_ui.protocol.field import Field, FieldException
from insteon_ui.protocol.message import Direction, Msg, MsgDefinition


def test_definition_get_missing():
    d = MsgDefinition("x")
    with pytest.raises(FieldException):
        d.get_field("nope")


def test_definition_add_named_and_unnamed():
    d = MsgDefinition("x")
    d.add_field(Field("a", DataType.BYTE, 0))
    d.add_field(Field(None, DataType.BYTE, 1))  # unnamed -> skipped
    assert d.contains_field("a")
    assert list(d.fields.keys()) == ["a"]


def test_definition_copy():
    d = MsgDefinition("x", {"a": Field("a", DataType.BYTE, 0)})
    c = d.copy()
    assert c.name == "x" and c.contains_field("a")


def test_copy_and_basic_accessors():
    m = make_message("SendStandardMessage")
    c = m.copy()
    assert c.data == m.data and c is not m
    assert c.length == 8
    assert c.name == "SendStandardMessage"
    assert c.get_command_number() == 0x62


def test_get_command_number_short():
    m = Msg(2, b"\x02", Direction.FROM_MODEM, MsgDefinition("x"))
    assert m.get_command_number() == -1


def test_byte_and_address_access():
    m = make_message("SendStandardMessage")
    m.set_byte("command1", 0x11)
    assert m.get_byte("command1") == 0x11
    m.set_address("toAddress", InsteonAddress("aa.bb.cc"))
    assert m.get_address("toAddress") == InsteonAddress("aa.bb.cc")


def test_set_int_via_field():
    d = MsgDefinition("x", {"i": Field("i", DataType.INT, 0)})
    m = Msg(0, bytes(4), Direction.TO_MODEM, d)
    m.set_int("i", 0x01020304)
    assert list(m.data) == [1, 2, 3, 4]


def test_get_addr_ok_and_error():
    m = make_message("SendStandardMessage")
    m.set_address("toAddress", InsteonAddress("11.22.33"))
    assert m.get_addr("toAddress") == InsteonAddress("11.22.33")
    assert m.get_addr("command1") is None  # byte field -> None
    assert m.get_addr("missing") is None


def test_get_bytes_ok_and_oob():
    m = make_message("SendExtendedMessage")
    assert m.get_bytes("command1", 2) == [0, 0]
    with pytest.raises(FieldException):
        m.get_bytes("userData14", 5)


def test_is_pure_nack():
    assert make_message("PureNACK").is_pure_nack()
    assert not make_message("SendStandardMessage").is_pure_nack()


def test_is_extended():
    assert make_message("SendExtendedMessage").is_extended()
    assert not make_message("SendStandardMessage").is_extended()
    assert not make_message("PureNACK").is_extended()  # no messageFlags field
    # length < 2
    m = Msg(0, b"\x02", Direction.TO_MODEM, MsgDefinition("x"))
    assert not m.is_extended()


def test_unsolicited_and_echo():
    recv = make_message("StandardMessageReceived")  # no ACK/NACK
    assert recv.is_unsolicited()
    assert not recv.is_echo()
    reply = make_message("SendStandardMessageReply")  # has ACK/NACK
    assert not reply.is_unsolicited()
    assert reply.is_echo()
    assert make_message("PureNACK").is_echo()


def test_type_predicates():
    m = make_message("StandardMessageReceived")
    m.set_byte("messageFlags", 0xCF)
    assert m.is_broadcast() and m.is_all_link()
    m.set_byte("messageFlags", 0x40)
    assert m.is_cleanup() and m.is_all_link()
    m.set_byte("messageFlags", 0x20)
    assert m.is_ack_of_direct()
    m.set_byte("messageFlags", 0xA0)
    assert m.is_nack_of_direct()
    m.set_byte("messageFlags", 0x80)
    assert m.is_broadcast() and not m.is_all_link()
    # no messageFlags field -> all False
    assert not make_message("PureNACK").is_broadcast()


def test_is_x10():
    assert make_message("SendX10Message").is_x10()  # Cmd 0x63
    assert make_message("X10Received").is_x10()  # Cmd 0x52
    assert not make_message("SendStandardMessage").is_x10()  # Cmd 0x62
    assert not make_message("PureNACK").is_x10()  # no Cmd field


def test_get_hops_left():
    m = make_message("StandardMessageReceived")
    m.set_byte("messageFlags", 0x0C)  # bits 2-3 set -> 3
    assert m.get_hops_left() == 3


def test_rendering():
    m = make_message("StandardMessageReceived")
    m.set_address("fromAddress", InsteonAddress("11.22.33"))
    s = str(m)
    assert s.startswith("IN:StandardMessageReceived")
    assert "fromAddress:11.22.33" in s
    assert "Cmd:50" in s
    assert m.to_hex_string().startswith("02 50")
    assert "StandardMessageReceived" in repr(m)
    out = make_message("SendStandardMessage")
    assert str(out).startswith("OUT:")
