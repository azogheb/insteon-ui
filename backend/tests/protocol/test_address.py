import pytest

from insteon_ui.protocol.address import InsteonAddress


def test_default_constructor():
    a = InsteonAddress()
    assert (a.high, a.middle, a.low) == (0, 0, 0)
    assert not a.is_x10()
    assert str(a) == "00.00.00"


def test_copy_constructor():
    a = InsteonAddress("2a.3c.40")
    b = InsteonAddress(a)
    assert a == b
    assert b is not a


def test_from_string_standard():
    a = InsteonAddress("2a.3c.40")
    assert (a.high, a.middle, a.low) == (0x2A, 0x3C, 0x40)
    assert str(a) == "2A.3C.40"
    assert repr(a) == "InsteonAddress('2A.3C.40')"


def test_from_string_x10():
    a = InsteonAddress("A.10")
    assert a.is_x10()
    assert a.high == 0 and a.middle == 0
    assert a.x10_house_code() == 0x6
    assert a.x10_unit_code() == 0xF  # unit "10" encodes to code 0xF
    assert str(a) == "A.10"  # 0xF decodes back to unit 10


def test_from_string_wrong_parts():
    with pytest.raises(ValueError):
        InsteonAddress("2a.3c")


def test_three_byte_constructor_masks():
    a = InsteonAddress(0x1FF, 0x2AB, -1)
    assert (a.high, a.middle, a.low) == (0xFF, 0xAB, 0xFF)


def test_three_byte_constructor_requires_all():
    with pytest.raises(ValueError):
        InsteonAddress(1, 2, None)
    with pytest.raises(ValueError):
        InsteonAddress(1, None, 3)


def test_store_and_from_bytes():
    a = InsteonAddress("11.22.33")
    buf = bytearray(6)
    a.store_bytes(buf, 2)
    assert list(buf) == [0, 0, 0x11, 0x22, 0x33, 0]
    b = InsteonAddress.from_bytes(buf, 2)
    assert b == a


def test_equality_and_hash():
    a = InsteonAddress("11.22.33")
    b = InsteonAddress("11.22.33")
    c = InsteonAddress("11.22.34")
    assert a == b and hash(a) == hash(b)
    assert a != c
    assert (a == "11.22.33") is False  # non-address -> NotImplemented -> False
    assert len({a, b, c}) == 2


def test_is_valid():
    assert InsteonAddress.is_valid("2a.3c.40")
    assert InsteonAddress.is_valid("A.10")
    assert not InsteonAddress.is_valid(None)
    assert not InsteonAddress.is_valid("2a.3c")
    assert not InsteonAddress.is_valid("zz.3c.40")
