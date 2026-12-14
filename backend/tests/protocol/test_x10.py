from insteon_ui.protocol import x10


def test_house_to_string():
    assert x10.house_to_string(0x6) == "A"
    assert x10.house_to_string(0xC) == "P"
    assert x10.house_to_string(0x100 | 0x6) == "A"  # masked to 8 bits
    assert x10.house_to_string(0x99) == "X"  # unknown -> X (0x99 not a house code)


def test_unit_to_int():
    assert x10.unit_to_int(0x6) == 1
    assert x10.unit_to_int(0xC) == 16
    assert x10.unit_to_int(0x99) == -1


def test_is_valid_address():
    assert x10.is_valid_address("A.10")
    assert x10.is_valid_address("P.1")
    assert not x10.is_valid_address("Q.1")  # out of A-P
    assert not x10.is_valid_address("A.100")  # >2 digits
    assert not x10.is_valid_address("2a.3c.40")


def test_house_string_to_code():
    assert x10.house_string_to_code("A") == 0x6
    assert x10.house_string_to_code("P") == 0xC
    assert x10.house_string_to_code("Z") == 0xF  # unknown default


def test_unit_string_to_code():
    assert x10.unit_string_to_code("1") == 0x6
    assert x10.unit_string_to_code("16") == 0xC
    assert x10.unit_string_to_code("99") == 0xF  # in range digits but no unit
    assert x10.unit_string_to_code("x") == 0xF  # unparseable


def test_address_to_byte():
    assert x10.address_to_byte("A.1") == ((0x6 << 4) | 0x6)
    assert x10.address_to_byte("P.16") == ((0xC << 4) | 0xC)
