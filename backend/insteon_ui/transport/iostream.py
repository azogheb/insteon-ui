"""Abstract byte pipe to an Insteon modem/hub.

An :class:`IOStream` is the seam between the wire and the protocol code: the
2014+ hub (HTTP), the legacy hub (TCP), and the SimulatedHub all implement it,
so nothing above this line knows how bytes travel.
"""

from __future__ import annotations

import abc


class IOStream(abc.ABC):
    @abc.abstractmethod
    async def open(self) -> None:
        ...

    @abc.abstractmethod
    async def close(self) -> None:
        ...

    @abc.abstractmethod
    async def read(self) -> bytes:
        """Return the next chunk of inbound bytes (waits until some arrive).

        Returns ``b""`` when the stream is closed.
        """

    @abc.abstractmethod
    async def write(self, data: bytes) -> None:
        ...

    @property
    @abc.abstractmethod
    def is_open(self) -> bool:
        ...
