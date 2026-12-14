"""Switch base + SwitchLinc relay 2477S.

Ports ``python/switch.py`` (an empty passthrough of Light) and
``python/switch2477S.py``.
"""

from __future__ import annotations

from ..protocol.message import Msg
from .light import Light


class Switch(Light):
    model = "switch"


class Switch2477S(Switch):
    """Insteon SwitchLinc relay 2477S."""

    model = "2477S"

    def read_op_flags_msg(self) -> Msg:
        return self._std(0x1F, 0x00)

    def tap_set_msg(self) -> Msg:
        return self._std(0x2F, 0x00)

    def hold_set_msg(self) -> Msg:
        return self._std(0x10, 0x00)
