"""Model <-> device-class registry and (best-effort) devcat mapping.

insteon-terminal has the operator declare the device class manually. We keep a
model->class registry and a small device-category map so discovery can pick a
sensible class from a getId reply; the map is intentionally minimal for the
phase-1 device set and is extended as more device types are ported.
"""

from __future__ import annotations

from ..protocol.address import InsteonAddress
from .base import Device
from .dimmer import Dimmer2477D
from .keypad import Keypad2487S
from .modem import Modem
from .switch import Switch2477S

#: model string -> device class
MODELS: dict[str, type[Device]] = {
    "2477D": Dimmer2477D,
    "2477S": Switch2477S,
    "2487S": Keypad2487S,
    "2413U": Modem,
    "2448A7": Modem,
}

#: Insteon device-category -> default model (best-effort).
#: 0x01 = dimmable lighting, 0x02 = switched lighting, 0x03 = network bridge/PLM.
_DEVCAT_DEFAULT: dict[int, str] = {
    0x01: "2477D",
    0x02: "2477S",
    0x03: "2413U",
}


def device_for_model(model: str, name: str, addr: InsteonAddress | str) -> Device:
    """Instantiate the device class for a model string.

    Unknown/unsupported models fall back to a generic :class:`Device`, so any
    detected device still gets an object (ALDB read/link work; no control panel).
    """
    cls = MODELS.get(model, Device)
    return cls(name, addr)


def model_for_devcat(dev_cat: int) -> str | None:
    """Best-effort default model for an Insteon device category (or ``None``)."""
    return _DEVCAT_DEFAULT.get(dev_cat)
