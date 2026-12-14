"""Live device / scene control."""

from __future__ import annotations

from ..devices.light import Light
from ..devices.modem import Modem
from ..protocol.message import Msg
from ..transport.connection import HubConnection


def _ack_of_direct(m: Msg) -> bool:
    # 0x50 only: the hub's 0x5C failure report mimics ACK flags but means
    # the device did NOT answer.
    return m.get_command_number() == 0x50 and m.is_ack_of_direct()


async def turn_on(conn: HubConnection, device: Light, level: int = 0xFF,
                  timeout: float = 3.0, retries: int = 3) -> bool:
    # Retry: lossy/distant devices (keypads) drop a single unacked command.
    for _ in range(retries):
        if await conn.request(device.on(level), _ack_of_direct, timeout) is not None:
            return True
    return False


async def turn_off(conn: HubConnection, device: Light, timeout: float = 3.0,
                   retries: int = 3) -> bool:
    for _ in range(retries):
        if await conn.request(device.off(), _ack_of_direct, timeout) is not None:
            return True
    return False


async def get_level(conn: HubConnection, device: Light, timeout: float = 3.0,
                    retries: int = 3) -> int | None:
    def match(m):
        return (m.get_command_number() == 0x50 and m.is_ack_of_direct()
                and m.get_addr("fromAddress") == device.address)

    for _ in range(retries):
        reply = await conn.request(device.get_status_msg(), match, timeout)
        if reply is not None:
            return reply.get_byte("command2")
    return None


def _all_link_ack(m: Msg) -> bool:
    return m.get_command_number() == 0x61 and m.get_byte("ACK/NACK") == 0x06


async def scene_on(conn: HubConnection, modem: Modem, group: int,
                   timeout: float = 5.0) -> bool:
    reply = await conn.request(modem.send_on_msg(group), _all_link_ack, timeout)
    return reply is not None


async def scene_off(conn: HubConnection, modem: Modem, group: int,
                    timeout: float = 5.0) -> bool:
    reply = await conn.request(modem.send_off_msg(group), _all_link_ack, timeout)
    return reply is not None
