"""Bounded, queryable event trail of every message in/out.

Subscribes to the hub connection and records a decoded, timestamped ring of
entries the UI can sort/filter. Timestamps are injected (the caller supplies a
clock) so the log is deterministic in tests.
"""

from __future__ import annotations

import time
from collections import deque
from collections.abc import Callable
from dataclasses import asdict, dataclass

from ..protocol.message import Direction, Msg


@dataclass
class EventLogEntry:
    seq: int
    ts: float
    direction: str  # "IN" | "OUT"
    name: str
    cmd: int
    from_addr: str | None
    to_addr: str | None
    summary: str
    hex: str

    def as_dict(self) -> dict:
        return asdict(self)


class EventLog:
    def __init__(self, maxlen: int = 5000, clock: Callable[[], float] | None = None) -> None:
        self._entries: deque[EventLogEntry] = deque(maxlen=maxlen)
        self._seq = 0
        self._clock = clock or time.time  # epoch seconds; tests inject a fixed clock
        self.on_entry: Callable[[EventLogEntry], None] | None = None

    def record(self, msg: Msg) -> EventLogEntry:
        direction = "OUT" if msg.direction is Direction.TO_MODEM else "IN"
        entry = EventLogEntry(
            seq=self._seq,
            ts=self._clock(),
            direction=direction,
            name=msg.name,
            cmd=msg.get_command_number(),
            from_addr=str(a) if (a := msg.get_addr("fromAddress")) else None,
            to_addr=str(a) if (a := msg.get_addr("toAddress")) else None,
            summary=str(msg),
            hex=msg.to_hex_string(),
        )
        self._seq += 1
        self._entries.append(entry)
        if self.on_entry is not None:
            self.on_entry(entry)
        return entry

    def query(self, *, direction: str | None = None, name: str | None = None,
              address: str | None = None, limit: int | None = None) -> list[EventLogEntry]:
        items = list(self._entries)
        if direction is not None:
            items = [e for e in items if e.direction == direction]
        if name is not None:
            items = [e for e in items if e.name == name]
        if address is not None:
            items = [e for e in items if address in (e.from_addr, e.to_addr)]
        items.reverse()  # newest first
        if limit is not None:
            items = items[:limit]
        return items

    def __len__(self) -> int:
        return len(self._entries)
