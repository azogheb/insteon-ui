"""KeypadLinc 2487S.

Ports ``python/keypad2487S.py``. Button numbers: 1=load, 3=A, 4=B, 5=C, 6=D.
The button-link helpers are pure planners over the device's downloaded ALDB.
"""

from __future__ import annotations

from ..protocol.address import InsteonAddress
from ..protocol.message import Msg
from . import links
from .linkdb import LinkRecord
from .switch import Switch


class Keypad2487S(Switch):
    """Insteon KeypadLinc 2487S."""

    model = "2487S"

    def getext_msg(self) -> Msg:
        return self._ext(0x2E, 0x00, [])

    def read_flags1_msg(self) -> Msg:
        return self._std(0x1F, 0x01)

    def read_flags2_msg(self) -> Msg:
        return self._std(0x1F, 0x05)

    def read_crc_error_count_msg(self) -> Msg:
        return self._std(0x1F, 0x02)

    def read_sn_failure_count_msg(self) -> Msg:
        return self._std(0x1F, 0x03)

    def read_delta_flag_msg(self) -> Msg:
        return self._std(0x1F, 0x01)

    def get_led_status_msg(self) -> Msg:
        return self._std(0x19, 0x01)

    # --- button linking planners ----------------------------------------
    def plan_add_controller_for_button(
        self, addr: InsteonAddress | str, button: int
    ) -> list[LinkRecord]:
        """Make a button a controller (group == button number)."""
        return links.plan_add_link(self.db, addr, button, [0x03, 28, button], True)

    def plan_add_responder_for_button(
        self, addr: InsteonAddress | str, group: int, button: int
    ) -> list[LinkRecord]:
        """Make a button respond to a broadcast group."""
        return links.plan_add_link(self.db, addr, group, [0x03, 28, button], False)
