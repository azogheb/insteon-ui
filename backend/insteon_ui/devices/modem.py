"""Insteon PLM / hub modem (2413U / 2448A7 — identical protocol).

Ports ``python/modem2413U.py``. The modem's all-link database is managed with
``0x6f ManageALLLinkRecord`` messages (NOT the ``0x2f`` peek/poke used for remote
devices). Command methods return the :class:`Msg` to send; ``plan_*`` methods
return an ordered list of :class:`Msg` computed from the modem's downloaded DB.
"""

from __future__ import annotations

from collections.abc import Sequence

from ..protocol.address import InsteonAddress
from ..protocol.definitions import make_message
from ..protocol.message import Msg
from .base import Device
from .linkdb import LinkRecord


class Modem(Device):
    """Insteon PowerLinc Modem / hub PLM."""

    model = "modem"

    # --- ManageALLLinkRecord builders ------------------------------------
    def make_manage_record_msg(self, control_code: int, record_flags: int, group: int,
                               addr: InsteonAddress | str, data: Sequence[int]) -> Msg:
        msg = make_message("ManageALLLinkRecord")
        msg.set_byte("controlCode", control_code)
        msg.set_byte("recordFlags", record_flags)
        msg.set_byte("ALLLinkGroup", group)
        msg.set_address("linkAddress", InsteonAddress(addr))
        msg.set_byte("linkData1", data[0] & 0xFF)
        msg.set_byte("linkData2", data[1] & 0xFF)
        msg.set_byte("linkData3", data[2] & 0xFF)
        return msg

    def add_controller_msg(self, addr: InsteonAddress | str, group: int) -> Msg:
        return self.make_manage_record_msg(0x40, 0xA2, group, addr, [0, 0, group])

    def add_responder_msg(self, addr: InsteonAddress | str, group: int,
                          data: Sequence[int] | None = None) -> Msg:
        return self.make_manage_record_msg(
            0x41, 0xA2, group, addr, data if data is not None else [0, 0, group])

    def add_software_responder_msg(self, addr: InsteonAddress | str) -> Msg:
        return self.make_manage_record_msg(0x41, 0xA2, 0xEF, addr, [0, 0, 0xEF])

    def delete_first_record_msg(self, addr: InsteonAddress | str, group: int) -> Msg:
        return self.make_manage_record_msg(0x80, 0x00, group, addr, [0, 0, 0])

    def modify_first_or_add_msg(self, addr: InsteonAddress | str, group: int,
                                record_flags: int, data: Sequence[int]) -> Msg:
        control = 0x40 if (record_flags & (1 << 6)) else 0x41
        return self.make_manage_record_msg(control, record_flags, group, addr, data)

    def modify_first_controller_or_add_msg(self, addr: InsteonAddress | str,
                                           group: int, data: Sequence[int]) -> Msg:
        return self.make_manage_record_msg(0x40, 0xE2, group, addr, data)

    def modify_first_responder_or_add_msg(self, addr: InsteonAddress | str,
                                          group: int, data: Sequence[int]) -> Msg:
        return self.make_manage_record_msg(0x41, 0xA2, group, addr, data)

    # --- group / scene control (0x61 Send ALL-Link Command) ---------------
    def send_all_link_command_msg(self, group: int, cmd1: int, cmd2: int) -> Msg:
        """Trigger the modem's own all-link ``group`` (the canonical scene path).

        The IM broadcasts ``cmd1``/``cmd2`` to every responder linked to
        ``group``, then runs cleanup. Matches pyinsteon's ``send_all_link_command``.
        """
        msg = make_message("SendALLLinkCommand")
        msg.set_byte("ALLLinkGroup", group)
        msg.set_byte("ALLLinkCommand", cmd1)
        msg.set_byte("BroadcastCommand2", cmd2)
        return msg

    def send_on_msg(self, group: int) -> Msg:
        return self.send_all_link_command_msg(group, 0x11, 0xFF)

    def send_off_msg(self, group: int) -> Msg:
        return self.send_all_link_command_msg(group, 0x13, 0x00)

    # --- all-linking mode -------------------------------------------------
    def start_all_linking_msg(self, link_code: int, group: int) -> Msg:
        msg = make_message("StartALLLinking")
        msg.set_byte("LinkCode", link_code)
        msg.set_byte("ALLLinkGroup", group)
        return msg

    def link_as_controller_msg(self, group: int) -> Msg:
        return self.start_all_linking_msg(0x01, group)

    def link_as_responder_msg(self, group: int) -> Msg:
        return self.start_all_linking_msg(0x00, group)

    def link_as_either_msg(self, group: int) -> Msg:
        return self.start_all_linking_msg(0x03, group)

    def unlink_as_controller_msg(self, group: int) -> Msg:
        return self.start_all_linking_msg(0xFF, group)

    def respond_to_unlink_msg(self, group: int) -> Msg:
        return self.link_as_either_msg(group)

    def cancel_all_linking_msg(self) -> Msg:
        return make_message("CancelALLLinking")

    # --- info / db walk ---------------------------------------------------
    def get_im_info_msg(self) -> Msg:
        return make_message("GetIMInfo")

    def get_im_config_msg(self) -> Msg:
        return make_message("GetIMConfig")

    def get_first_all_link_record_msg(self) -> Msg:
        return make_message("GetFirstALLLinkRecord")

    def get_next_all_link_record_msg(self) -> Msg:
        return make_message("GetNextALLLinkRecord")

    # --- bulk planners (over the downloaded modem DB) ---------------------
    def plan_remove_device(self, addr: InsteonAddress | str) -> list[Msg]:
        """Delete every active modem record for an address."""
        search = LinkRecord(0, InsteonAddress(addr), 0, 0, [0, 0, 0])
        records = self.db.find_active_records(search, True, False, False)
        return [self.delete_first_record_msg(r.addr, r.group) for r in records]

    def plan_nuke(self) -> list[Msg]:
        """Delete every record currently in the modem DB."""
        return [self.delete_first_record_msg(r.addr, r.group)
                for r in self.db.get_records_as_array()]

    def plan_restore(self, loaded) -> list[Msg]:
        """Rebuild the modem DB from a loaded backup DB."""
        return [self.modify_first_or_add_msg(r.addr, r.group, r.type, r.data)
                for r in loaded.get_records_as_array()]
