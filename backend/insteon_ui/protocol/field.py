"""A typed, offset-addressed field within a message byte array.

Port of ``us.pfrommer.insteon.msg.Field`` (Java). A field holds name, type and
offset but *no value*; it reads/writes its slice of a message ``bytearray`` with
the same bounds+type checks the reference enforces.
"""

from __future__ import annotations

from .address import InsteonAddress
from .datatype import DataType


class FieldException(Exception):
    """Raised on out-of-bounds or type-mismatched field access."""


class Field:
    __slots__ = ("name", "type", "offset")

    def __init__(self, name: str | None, dtype: DataType, offset: int) -> None:
        self.name = name
        self.type = dtype
        self.offset = offset

    def _check(self, array_len: int, t: DataType) -> None:
        if self.offset + self.type.size > array_len:
            raise FieldException("field write beyond end of msg")
        if self.type is not t:
            raise FieldException("field write type mismatch!")

    # --- byte ------------------------------------------------------------
    def set_byte(self, array: bytearray, b: int) -> None:
        self._check(len(array), DataType.BYTE)
        array[self.offset] = b & 0xFF

    def get_byte(self, array: bytearray) -> int:
        self._check(len(array), DataType.BYTE)
        return array[self.offset]

    # --- int (big-endian, unsigned; no INT fields exist in real messages) --
    def set_int(self, array: bytearray, i: int) -> None:
        self._check(len(array), DataType.INT)
        array[self.offset] = (i >> 24) & 0xFF
        array[self.offset + 1] = (i >> 16) & 0xFF
        array[self.offset + 2] = (i >> 8) & 0xFF
        array[self.offset + 3] = i & 0xFF

    def get_int(self, array: bytearray) -> int:
        self._check(len(array), DataType.INT)
        o = self.offset
        return (
            (array[o] << 24)
            | (array[o + 1] << 16)
            | (array[o + 2] << 8)
            | array[o + 3]
        )

    # --- address ---------------------------------------------------------
    def set_address(self, array: bytearray, adr: InsteonAddress) -> None:
        self._check(len(array), DataType.ADDRESS)
        adr.store_bytes(array, self.offset)

    def get_address(self, array: bytearray) -> InsteonAddress:
        self._check(len(array), DataType.ADDRESS)
        return InsteonAddress.from_bytes(array, self.offset)

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, Field):
            return NotImplemented
        return self.name == other.name and self.offset == other.offset

    def __hash__(self) -> int:
        return hash((self.name, self.offset))

    def __repr__(self) -> str:
        return f"Field(name={self.name!r}, type={self.type.name}, offset={self.offset})"
