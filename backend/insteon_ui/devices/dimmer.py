"""Dimmer base + SwitchLinc Dimmer 2477D.

Ports ``python/dimmer.py`` and ``python/dimmer2477D.py``. The 2477D's ~30
one-line operating-flag setters (all ``ext 0x20/<code>``) are collapsed into the
:data:`Dimmer2477D.OP_FLAGS` table + :meth:`set_op_flag_msg`, so any flag is
settable by name without 30 near-duplicate methods.
"""

from __future__ import annotations

from ..protocol.message import Msg
from .light import Light


class Dimmer(Light):
    model = "dimmer"

    def on_fast(self, level: int = 0xFF) -> Msg:
        return self._std(0x12, level)

    def off_fast(self) -> Msg:
        return self._std(0x14, 0x00)

    def set_button_on_level_msg(self, level: int = 0xFF, button: int = 0x01) -> Msg:
        return self._ext(0x2E, 0x00, [button, 0x06, level])

    def set_button_ramp_rate_msg(self, rate: int = 0x1F, button: int = 0x01) -> Msg:
        return self._ext(0x2E, 0x00, [button, 0x05, rate])

    def incremental_bright(self) -> Msg:
        return self._std(0x15, 0x00)

    def incremental_dim(self) -> Msg:
        return self._std(0x16, 0x00)

    def start_manual_change_up(self) -> Msg:
        return self._std(0x17, 0x01)

    def start_manual_change_down(self) -> Msg:
        return self._std(0x17, 0x00)

    def stop_manual_change(self) -> Msg:
        return self._std(0x18, 0x00)


class Dimmer2477D(Dimmer):
    """Insteon SwitchLinc Dimmer 2477D."""

    model = "2477D"

    #: operating-flag name -> command2 code for the ext 0x20 set-flag family
    OP_FLAGS: dict[str, int] = {
        "pl_on": 0x00, "pl_off": 0x01,
        "led_on": 0x02, "led_off": 0x03,
        "resume_dim_on": 0x04, "resume_dim_off": 0x05,
        "led_bl_off": 0x08, "led_bl_on": 0x09,
        "key_beep_on": 0x0A, "key_beep_off": 0x0B,
        "rf_off": 0x0C, "rf_on": 0x0D,
        "insteon_pl_off": 0x0E, "insteon_pl_on": 0x0F,
        "tend_on": 0x10, "tend_off": 0x11,
        "x10_on": 0x12, "x10_off": 0x13,
        "blink_on_error_off": 0x14, "blink_on_error_on": 0x15,
        "cleanup_report_off": 0x16, "cleanup_report_on": 0x17,
        "detach_load_off": 0x1A, "detach_load_on": 0x1B,
        "smart_hops_on": 0x1C, "smart_hops_off": 0x1D,
    }

    def set_op_flag_msg(self, flag: str) -> Msg:
        """Build the ``ext 0x20/<code>`` message for a named operating flag."""
        try:
            code = self.OP_FLAGS[flag]
        except KeyError:
            raise KeyError(f"unknown op flag: {flag}") from None
        return self._ext(0x20, code, [0x00, 0x00, 0x00])

    def getext_msg(self) -> Msg:
        return self._ext(0x2E, 0x00, [])

    def read_flags1_msg(self) -> Msg:
        return self._std(0x1F, 0x00)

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

    def set_local_on_level_msg(self, level: int) -> Msg:
        return self._ext(0x2E, 0x00, [0x00, 0x06, level])

    def set_x10_address_msg(self, house_code: int, unit_code: int) -> Msg:
        return self._ext(0x2E, 0x00, [0x00, 0x04, house_code, unit_code])
