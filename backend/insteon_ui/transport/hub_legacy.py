"""Legacy (pre-2014) Insteon hub transport: transparent raw TCP.

Bytes flow straight over the socket exactly like a serial PLM — no HTTP, poll, or
hex buffer. Port of ``LegacyHubStream``.
"""

from __future__ import annotations

import asyncio

from .iostream import IOStream


class LegacyHubStream(IOStream):
    def __init__(self, host: str, port: int = 9761) -> None:
        self._host = host
        self._port = port
        self._reader: asyncio.StreamReader | None = None
        self._writer: asyncio.StreamWriter | None = None
        self._open = False

    @property
    def is_open(self) -> bool:
        return self._open

    async def open(self) -> None:
        self._reader, self._writer = await asyncio.open_connection(self._host, self._port)
        self._open = True

    async def close(self) -> None:
        self._open = False
        if self._writer is not None:
            self._writer.close()
            try:
                await self._writer.wait_closed()
            except (OSError, asyncio.CancelledError):  # pragma: no cover
                pass

    async def read(self) -> bytes:
        if self._reader is None:
            return b""
        return await self._reader.read(1024)

    async def write(self, data: bytes) -> None:
        assert self._writer is not None
        self._writer.write(data)
        await self._writer.drain()
