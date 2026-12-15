"""Async hub connection: read loop + request/response correlation.

Wraps an :class:`IOStream`. A background task decodes inbound frames and hands
each :class:`Msg` to registered listeners; :meth:`request` and :meth:`collect`
build request/response and streaming primitives on top of that. The reference's
threaded Querier maps onto these coroutines.
"""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import Callable

from loguru import logger

from ..logging_setup import audit
from ..protocol.datatype import DataType
from ..protocol.field import Field
from ..protocol.message import Direction, Msg
from ..protocol.msg_reader import DecodeError, MsgReader
from ..protocol.msg_type import MsgType
from .iostream import IOStream

Listener = Callable[[Msg], None]


def _describe(msg: Msg) -> str:
    """Full one-line decode of a message for the debug trace: name, length,
    flag decode (type/std-ext/hops), ACK/NACK, every named field, and raw hex."""
    parts = [f"{msg.name} len={msg.length}"]
    if msg.definition.contains_field("messageFlags"):
        try:
            mt = MsgType.from_value(msg.get_byte("messageFlags")).name
            kind = "ext" if msg.is_extended() else "std"
            parts.append(f"[{mt} {kind} hops={msg.get_hops_left()}]")
        except Exception:  # pragma: no cover - defensive, never break logging
            pass
    if msg.definition.contains_field("ACK/NACK"):
        an = msg.get_byte("ACK/NACK")
        parts.append({0x06: "ACK", 0x15: "NACK"}.get(an, f"ack={an:#04x}"))

    def _val(f: Field) -> str:
        if f.type is DataType.ADDRESS:
            return str(f.get_address(msg.data))
        return f"{f.get_byte(msg.data):02X}"

    fields = " ".join(
        f"{f.name}={_val(f)}"
        for f in sorted(msg.definition.fields.values(), key=lambda x: x.offset)
    )
    return f"{' '.join(parts)} | {fields} | {msg.to_hex_string()}"


class HubConnection:
    def __init__(self, stream: IOStream) -> None:
        self.stream = stream
        self._reader = MsgReader(Direction.FROM_MODEM)
        self._listeners: list[Listener] = []
        self._task: asyncio.Task | None = None
        self._running = False
        #: optional hook invoked with every outbound message (e.g. event log)
        self.on_send: Listener | None = None

    def add_listener(self, cb: Listener) -> None:
        self._listeners.append(cb)

    def remove_listener(self, cb: Listener) -> None:
        with contextlib.suppress(ValueError):
            self._listeners.remove(cb)

    async def start(self) -> None:
        await self.stream.open()
        self._running = True
        self._task = asyncio.create_task(self._read_loop())

    async def stop(self) -> None:
        self._running = False
        await self.stream.close()
        if self._task is not None:
            with contextlib.suppress(asyncio.CancelledError):
                await self._task
            self._task = None

    async def _read_loop(self) -> None:
        while self._running:
            data = await self.stream.read()
            if not data:
                break
            logger.opt(lazy=True).debug("RX bytes: {b}", b=lambda d=data: d.hex(" "))
            audit.debug("RX bytes {}", data.hex(" "))
            self._reader.add_data(data)
            while True:
                try:
                    msg = self._reader.process_data()
                except DecodeError as e:
                    logger.opt(lazy=True).debug(
                        "RX decode error (resyncing): {e}", e=lambda err=e: str(err))
                    audit.warning("RX decode error (resyncing): {}", e)
                    continue
                if msg is None:
                    break
                logger.opt(lazy=True).debug("RX {m}", m=lambda mm=msg: _describe(mm))
                audit.info("RX {}", _describe(msg))
                self._dispatch(msg)

    def _dispatch(self, msg: Msg) -> None:
        for cb in list(self._listeners):
            cb(msg)

    async def send(self, msg: Msg) -> None:
        logger.opt(lazy=True).debug("TX {m}", m=lambda: _describe(msg))
        audit.info("TX {}", _describe(msg))
        if self.on_send is not None:
            self.on_send(msg)
        await self.stream.write(bytes(msg.data))

    async def request(
        self, msg: Msg, match: Callable[[Msg], bool], timeout: float = 5.0
    ) -> Msg | None:
        loop = asyncio.get_event_loop()
        fut: asyncio.Future = loop.create_future()

        def listener(m: Msg) -> None:
            if not fut.done() and match(m):
                fut.set_result(m)

        self.add_listener(listener)
        try:
            await self.send(msg)
            return await asyncio.wait_for(fut, timeout)
        except TimeoutError:
            return None
        finally:
            self.remove_listener(listener)

    async def collect(
        self,
        msg: Msg,
        match: Callable[[Msg], bool],
        is_last: Callable[[Msg], bool],
        timeout: float = 10.0,
    ) -> list[Msg]:
        """Send ``msg`` and collect matching replies until ``is_last`` or timeout."""
        loop = asyncio.get_event_loop()
        collected: list[Msg] = []
        done: asyncio.Future = loop.create_future()

        def listener(m: Msg) -> None:
            if match(m):
                collected.append(m)
                if is_last(m) and not done.done():
                    done.set_result(True)

        self.add_listener(listener)
        try:
            await self.send(msg)
            with contextlib.suppress(TimeoutError, asyncio.TimeoutError):
                await asyncio.wait_for(done, timeout)
        finally:
            self.remove_listener(listener)
        return collected
