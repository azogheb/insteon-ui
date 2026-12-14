"""Message construction helpers.

Port of the builders in ``python/message.py`` of insteon-terminal. These are the
functions device code uses to assemble outbound commands, including the i1
two's-complement checksum on extended messages.
"""

from __future__ import annotations

from collections.abc import Sequence

from . import checksum
from .address import InsteonAddress
from .definitions import make_message
from .message import Msg


def _pad14(data: Sequence[int]) -> list[int]:
    d = list(data)
    d.extend([0x00] * (14 - len(d)))
    return d


def set_msg_data(msg: Msg, data: Sequence[int]) -> None:
    for i in range(14):
        msg.set_byte(f"userData{i + 1}", data[i] & 0xFF)


def get_msg_data(msg: Msg) -> list[int]:
    return [msg.get_byte(f"userData{i + 1}") for i in range(14)]


def populate_msg(
    msg: Msg, adr: InsteonAddress, cmd1: int, cmd2: int, data: Sequence[int]
) -> None:
    data = _pad14(data)
    msg.set_address("toAddress", adr)
    msg.set_byte("command1", cmd1)
    msg.set_byte("command2", cmd2)
    set_msg_data(msg, data)


def create_std_msg(
    adr: InsteonAddress, flags: int, cmd1: int, cmd2: int, group: int
) -> Msg:
    """Build a ``SendStandardMessage``.

    When ``group != -1`` the message is turned into an all-link broadcast:
    ``flags |= 0xc0`` and the address is rewritten to ``00.00.<group>``.
    """
    msg = make_message("SendStandardMessage")
    if group != -1:
        flags |= 0xC0
        adr = InsteonAddress(0x00, 0x00, group & 0xFF)
    msg.set_address("toAddress", adr)
    msg.set_byte("messageFlags", flags)
    msg.set_byte("command1", cmd1)
    msg.set_byte("command2", cmd2)
    return msg


def create_ext_msg(
    adr: InsteonAddress, cmd1: int, cmd2: int, data: Sequence[int], flags: int = 0x1F
) -> Msg:
    """Build a ``SendExtendedMessage`` with an i1 two's-complement checksum."""
    msg = make_message("SendExtendedMessage")
    data = _pad14(data)
    populate_msg(msg, adr, cmd1, cmd2, data)
    msg.set_byte("messageFlags", flags | 0x10)
    msg.set_byte("userData14", checksum.i1_checksum(cmd1, cmd2, data))
    return msg

