import pytest

from insteon_ui.protocol.datatype import DataType


def test_sizes():
    assert DataType.BYTE.size == 1
    assert DataType.INT.size == 4
    assert DataType.FLOAT.size == 4
    assert DataType.ADDRESS.size == 3
    assert DataType.INVALID.size == -1


def test_from_string_valid():
    assert DataType.from_string("byte") is DataType.BYTE
    assert DataType.from_string("int") is DataType.INT
    assert DataType.from_string("float") is DataType.FLOAT
    assert DataType.from_string("address") is DataType.ADDRESS


def test_from_string_invalid():
    with pytest.raises(ValueError):
        DataType.from_string("nope")
