"""Message builders for ALDB access on remote (non-modem) devices.

Ports the peek/poke ALDB write (``device.makeMsg``) and the ALDB download query
(``dbbuilder.start``) from insteon-terminal. Remote devices use extended ``0x2f``
messages; the modem uses ``0x6f`` instead (see :mod:`insteon_ui.devices.modem`).
"""

from __future__ import annotations

from collections.abc import Sequence

from ..protocol import builders
from ..protocol.address import InsteonAddress
from ..protocol.definitions import make_message
from ..protocol.message import Msg
from .linkdb import LinkRecord


def make_set_record_msg(
    device_addr: InsteonAddress | str,
    offset: int,
    laddr: InsteonAddress | str,
    group: int,
    link_type: int,
    data: Sequence[int],
) -> Msg:
    """Build the extended ``0x2f`` "poke ALDB record" message.

    Layout (userData): 1=don't-care, 2=0x02 (write ALDB), 3/4=offset hi/lo,
    5=0x08 (byte count), 6=link type, 7=group, 8..10=link addr, 11..13=data,
    14=checksum over command1..userData13.
    """
    device_addr = InsteonAddress(device_addr)
    laddr = InsteonAddress(laddr)
    msg = make_message("SendExtendedMessage")
    msg.set_address("toAddress", device_addr)
    msg.set_byte("messageFlags", 0x1F)
    msg.set_byte("command1", 0x2F)
    msg.set_byte("command2", 0x00)
    msg.set_byte("userData1", 0x00)
    msg.set_byte("userData2", 0x02)
    msg.set_byte("userData3", (offset >> 8) & 0xFF)
    msg.set_byte("userData4", offset & 0xFF)
    msg.set_byte("userData5", 8)
    msg.set_byte("userData6", link_type)
    msg.set_byte("userData7", group)
    msg.set_byte("userData8", laddr.high)
    msg.set_byte("userData9", laddr.middle)
    msg.set_byte("userData10", laddr.low)
    msg.set_byte("userData11", data[0])
    msg.set_byte("userData12", data[1])
    msg.set_byte("userData13", data[2])
    checksum = (~sum(msg.get_bytes("command1", 15)) + 1) & 0xFF
    msg.set_byte("userData14", checksum)
    return msg


def make_set_record_msg_for(device_addr: InsteonAddress | str, rec: LinkRecord) -> Msg:
    """Convenience: build a poke message from a planned :class:`LinkRecord`."""
    return make_set_record_msg(device_addr, rec.offset, rec.addr, rec.group,
                               rec.type, rec.data)


def make_aldb_query_msg(device_addr: InsteonAddress | str) -> Msg:
    """Build the extended ``0x2f`` message that requests a full ALDB dump."""
    return builders.create_ext_msg(InsteonAddress(device_addr), 0x2F, 0x00, [])


def make_aldb_read_record_msg(device_addr: InsteonAddress | str, offset: int) -> Msg:
    """Build the extended ``0x2f`` message that reads ONE ALDB record at ``offset``.

    userData2=0x00 (read), userData3/4=offset, userData5=0x01 (a single record).
    Used to repair a partial dump by fetching just the missing records.
    """
    msg = make_message("SendExtendedMessage")
    msg.set_address("toAddress", InsteonAddress(device_addr))
    msg.set_byte("messageFlags", 0x1F)
    msg.set_byte("command1", 0x2F)
    msg.set_byte("command2", 0x00)
    msg.set_byte("userData2", 0x00)
    msg.set_byte("userData3", (offset >> 8) & 0xFF)
    msg.set_byte("userData4", offset & 0xFF)
    msg.set_byte("userData5", 0x01)
    checksum = (~sum(msg.get_bytes("command1", 15)) + 1) & 0xFF
    msg.set_byte("userData14", checksum)
    return msg
