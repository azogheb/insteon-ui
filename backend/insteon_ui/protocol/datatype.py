"""Field data types and their byte sizes.

Port of ``us.pfrommer.insteon.msg.DataType`` (Java).
"""

from __future__ import annotations

from enum import Enum


class DataType(Enum):
    """An Insteon message field type, with its size in bytes."""

    BYTE = 1
    INT = 4
    FLOAT = 4
    ADDRESS = 3
    INVALID = -1

    @property
    def size(self) -> int:
        return self.value

    @classmethod
    def from_string(cls, name: str) -> DataType:
        """Map an XML/definition tag name (``byte``/``int``/``float``/``address``)."""
        mapping = {
            "byte": cls.BYTE,
            "int": cls.INT,
            "float": cls.FLOAT,
            "address": cls.ADDRESS,
        }
        try:
            return mapping[name]
        except KeyError:
            raise ValueError(f"unknown data type: {name}") from None
