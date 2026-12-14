"""X10 house/unit code utilities.

Port of ``us.pfrommer.insteon.msg.X10`` (Java). InsteonAddress parsing checks
for an X10 address (``"H.U"`` form, e.g. ``A.10``) before falling back to the
standard ``AB.CD.EF`` form, so this table is load-bearing for address parsing.
"""

from __future__ import annotations

import re

# 4-bit X10 code -> house letter, and -> unit number (from X10.java).
_HOUSE_CODE_TO_STRING: dict[int, str] = {
    0x6: "A", 0xE: "B", 0x2: "C", 0xA: "D", 0x1: "E", 0x9: "F", 0x5: "G",
    0xD: "H", 0x7: "I", 0xF: "J", 0x3: "K", 0xB: "L", 0x0: "M", 0x8: "N",
    0x4: "O", 0xC: "P",
}
_UNIT_CODE_TO_INT: dict[int, int] = {
    0x6: 1, 0xE: 2, 0x2: 3, 0xA: 4, 0x1: 5, 0x9: 6, 0x5: 7, 0xD: 8,
    0x7: 9, 0xF: 10, 0x3: 11, 0xB: 12, 0x0: 13, 0x8: 14, 0x4: 15, 0xC: 16,
}
_STRING_TO_HOUSE_CODE: dict[str, int] = {v: k for k, v in _HOUSE_CODE_TO_STRING.items()}
_INT_TO_UNIT_CODE: dict[int, int] = {v: k for k, v in _UNIT_CODE_TO_INT.items()}

_ADDRESS_RE = re.compile(r"^[A-P]\.\d{1,2}$")


def house_to_string(code: int) -> str:
    """4-bit house code -> letter A-P (``"X"`` if unknown)."""
    return _HOUSE_CODE_TO_STRING.get(code & 0xFF, "X")


def unit_to_int(code: int) -> int:
    """4-bit unit code -> number 1-16 (``-1`` if unknown)."""
    return _UNIT_CODE_TO_INT.get(code & 0xFF, -1)


def is_valid_address(s: str) -> bool:
    """True if ``s`` is a valid X10 address of the form ``H.U`` (e.g. ``A.10``)."""
    return bool(_ADDRESS_RE.match(s))


def house_string_to_code(s: str) -> int:
    """House letter -> 4-bit code (``0xf`` if unknown, matching the Java default)."""
    return _STRING_TO_HOUSE_CODE.get(s, 0xF)


def unit_string_to_code(s: str) -> int:
    """Unit number string -> 4-bit code (``0xf`` if out of range/unparseable)."""
    try:
        return _INT_TO_UNIT_CODE.get(int(s), 0xF)
    except ValueError:
        return 0xF


def address_to_byte(addr: str) -> int:
    """Encode clear-text X10 address ``"A.10"`` into a single house|unit byte."""
    house, unit = addr.split(".")
    return ((house_string_to_code(house) << 4) | unit_string_to_code(unit)) & 0xFF
