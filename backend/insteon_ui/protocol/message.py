"""The Insteon ``Msg`` object and its definition.

Port of ``us.pfrommer.insteon.msg.Msg`` + ``MsgDefinition`` (Java). A message is
a raw byte array plus a definition (named, typed, offset-addressed fields). All
protocol semantics (standard/extended, ACK/NACK, broadcast, ...) are predicates
over the ``messageFlags`` byte.
"""

from __future__ import annotations

from enum import Enum

from .address import InsteonAddress
from .field import Field, FieldException
from .msg_type import MsgType


class Direction(Enum):
    TO_MODEM = "TO_MODEM"
    FROM_MODEM = "FROM_MODEM"


class MsgDefinition:
    """Named collection of :class:`Field` objects for one message type."""

    __slots__ = ("name", "fields")

    def __init__(self, name: str, fields: dict[str, Field] | None = None) -> None:
        self.name = name
        self.fields: dict[str, Field] = dict(fields) if fields else {}

    def get_field(self, name: str) -> Field:
        try:
            return self.fields[name]
        except KeyError:
            raise FieldException(f"no field {name}") from None

    def contains_field(self, name: str) -> bool:
        return name in self.fields

    def add_field(self, f: Field) -> None:
        if f.name is not None:
            self.fields[f.name] = f

    def copy(self) -> MsgDefinition:
        # Fields are effectively immutable, so sharing them is safe.
        return MsgDefinition(self.name, self.fields)


class Msg:
    def __init__(
        self,
        header_length: int,
        data: bytes | bytearray,
        direction: Direction,
        definition: MsgDefinition,
    ) -> None:
        self.header_length = header_length
        self.data = bytearray(data)
        self.direction = direction
        self.definition = definition
        self.quiet_time = 0

    def copy(self) -> Msg:
        return Msg(
            self.header_length,
            bytes(self.data),
            self.direction,
            self.definition.copy(),
        )

    # --- simple accessors ------------------------------------------------
    @property
    def length(self) -> int:
        return len(self.data)

    @property
    def name(self) -> str:
        return self.definition.name

    def get_command_number(self) -> int:
        return self.data[1] if len(self.data) >= 2 else -1

    # --- field access ----------------------------------------------------
    def set_byte(self, key: str, value: int) -> None:
        self.definition.get_field(key).set_byte(self.data, value)

    def get_byte(self, key: str) -> int:
        return self.definition.get_field(key).get_byte(self.data)

    def set_int(self, key: str, value: int) -> None:
        self.definition.get_field(key).set_int(self.data, value)

    def set_address(self, key: str, adr: InsteonAddress) -> None:
        self.definition.get_field(key).set_address(self.data, adr)

    def get_address(self, key: str) -> InsteonAddress:
        return self.definition.get_field(key).get_address(self.data)

    def get_addr(self, name: str) -> InsteonAddress | None:
        """Like :meth:`get_address` but returns ``None`` on error."""
        try:
            return self.definition.get_field(name).get_address(self.data)
        except FieldException:
            return None

    def get_bytes(self, key: str, num_bytes: int) -> list[int]:
        """Return ``num_bytes`` starting at the offset of field ``key``."""
        offset = self.definition.get_field(key).offset
        if offset < 0 or offset + num_bytes > len(self.data):
            raise FieldException("data index out of bounds!")
        return list(self.data[offset : offset + num_bytes])

    # --- predicates ------------------------------------------------------
    def is_pure_nack(self) -> bool:
        return len(self.data) == 2 and self.data[1] == 0x15

    def is_extended(self) -> bool:
        if len(self.data) < 2:
            return False
        if not self.definition.contains_field("messageFlags"):
            return False
        try:
            return (self.get_byte("messageFlags") & 0x10) == 0x10
        except FieldException:  # pragma: no cover - defensive, mirrors Java
            return False

    def is_unsolicited(self) -> bool:
        # No ACK/NACK field -> out-of-band (unsolicited); else it answers a send.
        return not self.definition.contains_field("ACK/NACK")

    def is_echo(self) -> bool:
        return self.is_pure_nack() or not self.is_unsolicited()

    def is_of_type(self, mt: MsgType) -> bool:
        try:
            return MsgType.from_value(self.get_byte("messageFlags")) is mt
        except FieldException:
            return False

    def is_broadcast(self) -> bool:
        return self.is_of_type(MsgType.ALL_LINK_BROADCAST) or self.is_of_type(
            MsgType.BROADCAST
        )

    def is_cleanup(self) -> bool:
        return self.is_of_type(MsgType.ALL_LINK_CLEANUP)

    def is_all_link(self) -> bool:
        return self.is_of_type(MsgType.ALL_LINK_BROADCAST) or self.is_of_type(
            MsgType.ALL_LINK_CLEANUP
        )

    def is_ack_of_direct(self) -> bool:
        return self.is_of_type(MsgType.ACK_OF_DIRECT)

    def is_nack_of_direct(self) -> bool:
        return self.is_of_type(MsgType.NACK_OF_DIRECT)

    def is_x10(self) -> bool:
        try:
            cmd = self.get_byte("Cmd") & 0xFF
        except FieldException:
            return False
        return cmd in (0x63, 0x52)

    def get_hops_left(self) -> int:
        return (self.get_byte("messageFlags") & 0x0C) >> 2

    # --- rendering -------------------------------------------------------
    def to_hex_string(self) -> str:
        return " ".join(f"{b:02X}" for b in self.data)

    def __str__(self) -> str:
        prefix = "OUT:" if self.direction is Direction.TO_MODEM else "IN:"
        parts = []
        for f in sorted(self.definition.fields.values(), key=lambda x: x.offset):
            if f.type.name == "ADDRESS":
                parts.append(f"{f.name}:{f.get_address(self.data)}")
            else:
                parts.append(f"{f.name}:{f.get_byte(self.data):02X}")
        return prefix + self.name + "|" + "|".join(parts)

    def __repr__(self) -> str:
        return f"<Msg {self.name} {self.to_hex_string()}>"
