"""Light base class (dimmers + switches).

Port of ``python/light.py``. Command methods return the :class:`Msg` to send.
"""

from __future__ import annotations

from ..protocol.message import Msg
from .base import Device


class Light(Device):
    model = "light"

    def on(self, level: int = 0xFF) -> Msg:
        return self._std(0x11, level)

    def off(self) -> Msg:
        return self._std(0x13, 0x00)

    def fast_on(self, level: int = 0xFF) -> Msg:
        return self._std(0x12, level)

    def fast_off(self) -> Msg:
        return self._std(0x14, 0x00)

    def instant_on(self, level: int = 0xFF) -> Msg:
        return self._std(0x21, level)

    def instant_off(self) -> Msg:
        return self._std(0x21, 0x00)

    def set_ramp_rate_on(self, level: int = 0xFF, rate: int = 0x1F) -> Msg:
        cmd2 = (level & 0xF0) | ((rate & 0x1F) >> 1)
        return self._std(0x2E, cmd2)

    def set_ramp_rate_off(self, rate: int = 0x1F) -> Msg:
        return self._std(0x2F, (rate & 0x1F) >> 1)

    def beep(self) -> Msg:
        return self._std(0x30, 0x00)

    #: bit in operating-flags bank 1 that holds "beep on key press"
    KEY_BEEP_BIT = 0x20

    def set_key_beep_msg(self, on: bool) -> Msg:
        """Enable/disable the device's chirp when a button is pressed — the
        "set operating flag" extended command (0x20 0x0A = on, 0x0B = off).
        Ported from insteon-terminal ``setKeyBeepOn/Off``."""
        return self._ext(0x20, 0x0A if on else 0x0B, [0, 0, 0])

    def get_op_flags1_msg(self, sub: int = 0x00) -> Msg:
        """Read operating-flags bank 1 (holds the Key Beep bit, bit 5). Dimmers/
        switches use sub-command 0x00; keypads use 0x01."""
        return self._std(0x1F, sub)

    def get_status_msg(self) -> Msg:
        return self._std(0x19, 0x00)

    def get_ext_status_msg(self) -> Msg:
        return self._ext(0x2E, 0x00, [0, 0, 0])

    #: LED brightness range. The dev notes say 0x11-0x7F, but real devices hold
    #: lower values (0x00, 0x03 seen on this network), so the whole 0-0x7F is allowed.
    LED_MIN = 0x00
    LED_MAX = 0x7F

    def set_led_brightness_msg(self, level: int) -> Msg:
        """Extended set (0x2E, D2=0x07): status-LED / keypad backlight brightness."""
        return self._ext(0x2E, 0x00, [0x01, 0x07, level])

    @staticmethod
    def parse_ext_status(msg: Msg) -> dict | None:
        """Decode an "extended get" reply (0x51, cmd1 0x2E, D2 = 0x01), else None.

        D7 = ramp rate, D8 = on-level, D9 = LED brightness."""
        if (msg.get_command_number() != 0x51 or msg.get_byte("command1") != 0x2E
                or msg.get_byte("userData2") != 0x01):
            return None
        return {"ramp_rate": msg.get_byte("userData7"),
                "on_level": msg.get_byte("userData8"),
                "led_brightness": msg.get_byte("userData9"),
                "raw": [msg.get_byte(f"userData{i}") for i in range(1, 15)]}
