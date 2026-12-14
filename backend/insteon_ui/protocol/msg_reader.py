"""Streaming byte-to-message decoder.

Port of ``us.pfrommer.insteon.msg.MsgReader`` (Java). Feed bytes with
:meth:`add_data`, then call :meth:`process_data` repeatedly until it returns
``None``. The command byte usually fixes the length, but standard vs extended
messages sharing a command (``0x62``) require peeking at the flags byte, so the
header must be complete before the length is known. Bad data drains to the next
``0x02`` and raises :class:`DecodeError` (mirrors the reference IOException).
"""

from __future__ import annotations

from . import definitions
from .message import Direction, Msg

MAX_MSG_LEN = 4096


class DecodeError(Exception):
    """Raised when the byte stream cannot be resynchronized to a message."""


class MsgReader:
    def __init__(self, direction: Direction = Direction.FROM_MODEM) -> None:
        self._buf = bytearray()
        self._direction = direction

    def add_data(self, data: bytes | bytearray) -> None:
        room = MAX_MSG_LEN - len(self._buf)
        if len(data) > room:
            data = data[:room]
        self._buf.extend(data)

    def add_byte(self, b: int) -> None:
        if len(self._buf) < MAX_MSG_LEN:
            self._buf.append(b & 0xFF)

    def process_data(self) -> Msg | None:
        buf = self._buf
        end = len(buf)
        # 1) pure NACK
        if end > 0 and buf[0] == 0x15:
            self._remove(1)
            return definitions.make_message("PureNACK")
        # 2) resync: must start with 0x02
        if end > 0 and buf[0] != 0x02:
            self._bail("incoming message does not start with 0x02")
        # 3) determine length once the header is complete
        msg_len = -1
        is_ext = False
        if end > 1:
            if self._direction is Direction.FROM_MODEM:
                header_length = definitions.get_reply_header_length(buf[1])
            else:
                header_length = definitions.get_send_header_length(buf[1])
            is_ext = definitions.is_extended(buf, end, header_length)
            cmd = buf[1]  # capture BEFORE _remove shifts the buffer
            if header_length < 0:
                self._remove(1)  # drop leading 0x02 so draining works
                self._bail(f"got unknown command code {cmd:#04x}")
            elif header_length >= 2:
                if end >= header_length:
                    if self._direction is Direction.FROM_MODEM:
                        msg_len = definitions.get_reply_message_length(buf[1], is_ext)
                    else:
                        msg_len = definitions.get_send_message_length(buf[1], is_ext)
                    if msg_len < 0:
                        self._remove(1)
                        self._bail(f"unknown command code/ext flag: {cmd:#04x}")
            else:  # pragma: no cover - header length is only ever -1, 2, 6 or 9
                msg_len = -1
        # 4) build the message if we have all its bytes
        msg = None
        if msg_len > 0 and end >= msg_len:
            if self._direction is Direction.FROM_MODEM:
                msg = definitions.create_reply_message(buf, msg_len, is_ext)
            else:
                msg = definitions.create_send_message(buf, msg_len, is_ext)
            self._remove(msg_len)
        return msg

    # --- internals -------------------------------------------------------
    def _bail(self, txt: str) -> None:
        self._drain()
        raise DecodeError(txt)

    def _drain(self) -> None:
        while len(self._buf) > 0 and self._buf[0] != 0x02:
            self._remove(1)

    def _remove(self, n: int) -> None:
        if n > len(self._buf):
            n = len(self._buf)
        del self._buf[:n]
