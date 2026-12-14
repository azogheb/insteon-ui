"""Insteon (and wrapped X10) device address.

Port of ``us.pfrommer.insteon.msg.InsteonAddress`` (Java). Stored as three
unsigned bytes (high/middle/low) plus an ``x10`` flag. Hashable and comparable
so it can key ALDB record stores.
"""

from __future__ import annotations

from . import x10


class InsteonAddress:
    """A 3-byte Insteon address, e.g. ``"2a.3c.40"``, or a wrapped X10 address."""

    __slots__ = ("high", "middle", "low", "x10")

    def __init__(
        self,
        high: int | str | InsteonAddress | None = None,
        middle: int | None = None,
        low: int | None = None,
    ) -> None:
        if high is None:
            # default constructor -> 00.00.00
            self.high = self.middle = self.low = 0
            self.x10 = False
        elif isinstance(high, InsteonAddress):
            # copy constructor
            self.high, self.middle, self.low, self.x10 = (
                high.high, high.middle, high.low, high.x10,
            )
        elif isinstance(high, str):
            self._init_from_string(high)
        else:
            # three explicit bytes
            if middle is None or low is None:
                raise ValueError("must supply high, middle and low bytes")
            self.high = high & 0xFF
            self.middle = middle & 0xFF
            self.low = low & 0xFF
            self.x10 = False

    def _init_from_string(self, address: str) -> None:
        if x10.is_valid_address(address):
            self.high = 0
            self.middle = 0
            self.low = x10.address_to_byte(address)
            self.x10 = True
            return
        parts = address.split(".")
        if len(parts) != 3:
            raise ValueError(
                f"Address string must have 3 bytes, has: {len(parts)}"
            )
        self.high = int(parts[0], 16) & 0xFF
        self.middle = int(parts[1], 16) & 0xFF
        self.low = int(parts[2], 16) & 0xFF
        self.x10 = False

    # --- X10 helpers -----------------------------------------------------
    def x10_house_code(self) -> int:
        return (self.low & 0xF0) >> 4

    def x10_unit_code(self) -> int:
        return self.low & 0x0F

    def is_x10(self) -> bool:
        return self.x10

    # --- byte (de)serialization ------------------------------------------
    def store_bytes(self, buf: bytearray, offset: int) -> None:
        buf[offset] = self.high
        buf[offset + 1] = self.middle
        buf[offset + 2] = self.low

    @classmethod
    def from_bytes(cls, buf: bytes, offset: int) -> InsteonAddress:
        return cls(buf[offset], buf[offset + 1], buf[offset + 2])

    # --- dunder ----------------------------------------------------------
    def __str__(self) -> str:
        if self.x10:
            house = (self.low & 0xF0) >> 4
            unit = self.low & 0x0F
            return f"{x10.house_to_string(house)}.{x10.unit_to_int(unit)}"
        return f"{self.high:02X}.{self.middle:02X}.{self.low:02X}"

    def __repr__(self) -> str:
        return f"InsteonAddress('{self}')"

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, InsteonAddress):
            return NotImplemented
        return (
            self.high == other.high
            and self.middle == other.middle
            and self.low == other.low
            and self.x10 == other.x10
        )

    def __hash__(self) -> int:
        return hash((self.high, self.middle, self.low, self.x10))

    # --- static helpers --------------------------------------------------
    @staticmethod
    def is_valid(addr: str | None) -> bool:
        """True for a valid X10 or ``AB.CD.EF`` address."""
        if addr is None:
            return False
        if x10.is_valid_address(addr):
            return True
        fields = addr.split(".")
        if len(fields) != 3:
            return False
        try:
            for f in fields:
                int(f, 16)
        except ValueError:
            return False
        return True
