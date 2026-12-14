import pytest

from insteon_ui.protocol.address import InsteonAddress
from insteon_ui.protocol.datatype import DataType
from insteon_ui.protocol.field import Field, FieldException


def test_byte_roundtrip():
    f = Field("x", DataType.BYTE, 2)
    buf = bytearray(4)
    f.set_byte(buf, 0x1FF)  # masked
    assert buf[2] == 0xFF
    assert f.get_byte(buf) == 0xFF


def test_int_roundtrip():
    f = Field("i", DataType.INT, 0)
    buf = bytearray(4)
    f.set_int(buf, 0x11223344)
    assert list(buf) == [0x11, 0x22, 0x33, 0x44]
    assert f.get_int(buf) == 0x11223344


def test_address_roundtrip():
    f = Field("a", DataType.ADDRESS, 1)
    buf = bytearray(5)
    f.set_address(buf, InsteonAddress("aa.bb.cc"))
    assert list(buf[1:4]) == [0xAA, 0xBB, 0xCC]
    assert f.get_address(buf) == InsteonAddress("aa.bb.cc")


def test_check_space():
    f = Field("x", DataType.BYTE, 10)
    with pytest.raises(FieldException):
        f.get_byte(bytearray(4))


def test_check_type_mismatch():
    f = Field("x", DataType.BYTE, 0)
    with pytest.raises(FieldException):
        f.get_int(bytearray(4))
    with pytest.raises(FieldException):
        f.set_address(bytearray(4), InsteonAddress())


def test_equality_and_hash_and_repr():
    a = Field("x", DataType.BYTE, 0)
    b = Field("x", DataType.INT, 0)  # equal: name + offset match
    c = Field("y", DataType.BYTE, 0)
    assert a == b
    assert a != c
    assert (a == "x") is False
    assert hash(a) == hash(Field("x", DataType.BYTE, 0))
    assert "Field(name='x'" in repr(a)
