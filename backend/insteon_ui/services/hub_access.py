"""Exclusive access to the hub for whole operations.

The 2014 hub clears its reply ring on every send, so any command sent while
another operation is collecting replies destroys them (see
docs/hub_access_design.md). This lock makes each operation (an ALDB walk, a
write, a status poll...) exclusive. It is re-entrant per task, so an operation
may call another one.

Modes for :meth:`InsteonManager` methods (via :func:`hub_op`):

- ``long``: waits for its turn (reads, writes, linking, discovery...).
- ``action``: waits up to ``ACTION_WAIT`` seconds, then raises :class:`HubBusy`.
- ``poll``: never waits; returns the method's fallback while the hub is busy.
"""

from __future__ import annotations

import asyncio
import contextlib
import functools
import time
from collections.abc import Callable
from typing import Any

from loguru import logger

from ..logging_setup import audit

ACTION_WAIT = 10.0


class HubBusy(Exception):
    """The hub is running another operation."""

    def __init__(self, running: str | None) -> None:
        self.running = running
        super().__init__(f"hub busy: {running or 'another operation'} is running — "
                         "try again when it finishes")


class HubAccess:
    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self._owner: asyncio.Task | None = None
        self._depth = 0
        #: label of the operation holding the hub, for "busy" messages
        self.running: str | None = None

    @property
    def busy(self) -> bool:
        return self._lock.locked() and self._owner is not asyncio.current_task()

    @contextlib.asynccontextmanager
    async def hold(self, label: str, wait: float | None = None):
        """Hold the hub for ``label``. ``wait``: None = until free, 0 = not at all,
        >0 = seconds; raises :class:`HubBusy` when it can't get the hub in time."""
        task = asyncio.current_task()
        if self._owner is task:  # re-entrant: an operation calling another
            self._depth += 1
            try:
                yield
            finally:
                self._depth -= 1
            return
        try:
            if wait is None:
                await self._lock.acquire()
            elif wait <= 0:
                if self._lock.locked():
                    raise HubBusy(self.running)
                await self._lock.acquire()
            else:
                try:
                    await asyncio.wait_for(self._lock.acquire(), wait)
                except TimeoutError:
                    raise HubBusy(self.running) from None
        except HubBusy:
            audit.info("BUSY {} — {} is running", label, self.running)
            raise
        self._owner, self._depth, self.running = task, 1, label
        audit.info("BEGIN {}", label)
        start = time.monotonic()
        failed = None
        try:
            yield
        except BaseException as e:
            failed = e
            raise
        finally:
            took = time.monotonic() - start
            if failed is None:
                audit.info("END {} ({:.1f}s)", label, took)
            else:
                audit.warning("END {} ({:.1f}s) FAILED {}: {}", label, took,
                              type(failed).__name__, failed)
            self._owner, self._depth, self.running = None, 0, None
            self._lock.release()


def hub_op(mode: str, fallback: Callable[..., Any] | None = None):
    """Decorate an async manager method so it holds ``self.hub_access``.

    ``fallback(self, *args, **kwargs)`` builds a poll's answer while busy."""
    if mode not in ("long", "action", "poll"):
        raise ValueError(f"unknown hub_op mode: {mode}")

    def deco(fn):
        @functools.wraps(fn)
        async def wrapper(self, *args, **kwargs):
            label = fn.__name__ + (f" {args[0]}" if args and isinstance(args[0], str) else "")
            access: HubAccess = self.hub_access
            if mode == "poll":
                try:
                    async with access.hold(label, wait=0):
                        return await fn(self, *args, **kwargs)
                except HubBusy as e:
                    logger.debug("{} skipped: {}", label, e)
                    return fallback(self, *args, **kwargs) if fallback else None
            async with access.hold(label, wait=None if mode == "long" else ACTION_WAIT):
                return await fn(self, *args, **kwargs)
        return wrapper
    return deco
