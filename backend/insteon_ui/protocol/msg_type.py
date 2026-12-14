"""Insteon message type, derived from the top 3 bits of ``messageFlags``.

Port of ``us.pfrommer.insteon.msg.MsgType`` (Java). ``from_value`` masks the
flags byte with ``0xe0`` before lookup, so every possible masked value resolves
to a defined type; ``INVALID`` exists as a sentinel but is never produced.
"""

from __future__ import annotations

from enum import Enum


class MsgType(Enum):
    BROADCAST = 0x80
    DIRECT = 0x00
    ACK_OF_DIRECT = 0x20
    NACK_OF_DIRECT = 0xA0
    ALL_LINK_BROADCAST = 0xC0
    ALL_LINK_CLEANUP = 0x40
    ALL_LINK_CLEANUP_ACK = 0x60
    ALL_LINK_CLEANUP_NACK = 0xE0
    INVALID = 0xFF

    @classmethod
    def from_value(cls, flags: int) -> MsgType:
        # (flags & 0xe0) always yields one of the eight non-INVALID buckets, so
        # this lookup is total: every byte value resolves.
        return _BY_MASK[flags & 0xE0]


# Masked-value -> member, for the eight real (non-INVALID) message types.
_BY_MASK: dict[int, MsgType] = {
    m.value: m for m in MsgType if m is not MsgType.INVALID
}
