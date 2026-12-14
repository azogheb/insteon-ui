"""Extended-message integrity math.

Ported from ``python/message.py`` of insteon-terminal. This logic lives only in
the Jython layer of the reference, NOT the Java layer -- the Java ``Msg`` treats
the 14 user-data bytes as opaque.

The i1 two's-complement checksum (byte in ``userData14``) is what every device
expects for extended ``0x2f`` ALDB read/write, regardless of engine version --
confirmed against pyinsteon, which uses it for i1/i2/i2CS alike. The i2CS CRC-16
is NOT used for ALDB (its 2-byte result would clobber link-data byte 3 in
``userData13``); pyinsteon reserves it for thermostat ``0x2e`` commands, which
this codebase does not yet implement. Re-add it via pyinsteon's
``UserData.set_crc`` when thermostat support lands.
"""

from __future__ import annotations

from collections.abc import Sequence


def i1_checksum(cmd1: int, cmd2: int, data: Sequence[int]) -> int:
    """i1 extended checksum: ``(~(cmd1 + cmd2 + sum(data)) + 1) & 0xFF``."""
    return (~(cmd1 + cmd2 + sum(data)) + 1) & 0xFF
