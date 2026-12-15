"""Central loguru configuration + stdlib-logging interception.

loguru is the single sink for the whole app (our modules AND uvicorn / fastapi /
asyncio, which use stdlib ``logging``). Call :func:`configure` once at startup.
The protocol trace in :mod:`insteon_ui.transport.connection` emits at DEBUG, so
run with ``log_level: DEBUG`` to see every byte in/out of the hub.
"""

from __future__ import annotations

import logging
import sys

from loguru import logger

#: The audit trail (docs/hub_access_design.md): hub operations, hub traffic,
#: working-copy edits and write results. Goes to its own persistent file
#: (add_audit_sink) whatever the console log level; bound so the console sink can
#: show it too at DEBUG.
audit = logger.bind(audit=True)

_AUDIT_FORMAT = "{time:YYYY-MM-DD HH:mm:ss.SSS!UTC}Z {level: <5} {message}"

# aligned, colorized, source-located — one line per event, greppable
_FORMAT = (
    "<green>{time:HH:mm:ss.SSS}</green> "
    "<level>{level: <7}</level> "
    "<cyan>{name}:{function}:{line}</cyan> - <level>{message}</level>"
)

_INTERCEPTED = ("uvicorn", "uvicorn.error", "uvicorn.access", "fastapi", "asyncio")

# Third-party loggers that spam at INFO/DEBUG and drown the protocol trace.
# httpx logs every hub poll ("GET /buffstatus.xml 200 OK") once a second — pure
# noise. Pinned to WARNING so the real payload trace (hub2014 + connection) shows.
_NOISY = ("httpx", "httpcore", "h11", "hpack", "urllib3")


class _InterceptHandler(logging.Handler):
    """Forward stdlib ``logging`` records into loguru with correct level/depth."""

    def emit(self, record: logging.LogRecord) -> None:  # pragma: no cover - thin bridge
        try:
            level: str | int = logger.level(record.levelname).name
        except ValueError:
            level = record.levelno
        frame, depth = logging.currentframe(), 2
        while frame and frame.f_code.co_filename == logging.__file__:
            frame = frame.f_back
            depth += 1
        logger.opt(depth=depth, exception=record.exc_info).log(level, record.getMessage())


def add_audit_sink(path: str, rotation: str = "20 MB", retention: int = 10,
                   enqueue: bool = True) -> int:
    """Write the audit trail to ``path`` (rotated, ``retention`` files kept).
    Returns the loguru sink id."""
    return logger.add(path, level="DEBUG", format=_AUDIT_FORMAT,
                      filter=lambda r: r["extra"].get("audit") is True,
                      rotation=rotation, retention=retention, enqueue=enqueue,
                      encoding="utf-8")


def configure(level: str = "INFO") -> None:
    """Point loguru (and the intercepted stdlib loggers) at stderr at ``level``."""
    level = level.upper()
    logger.remove()
    logger.add(sys.stderr, level=level, format=_FORMAT, colorize=True,
               backtrace=True, diagnose=False, enqueue=True)
    logging.basicConfig(handlers=[_InterceptHandler()], level=0, force=True)
    for name in _INTERCEPTED:
        lg = logging.getLogger(name)
        lg.handlers = [_InterceptHandler()]
        lg.propagate = False
    # Pin noisy HTTP libraries above INFO so hub polling ("GET /buffstatus.xml
    # 200 OK" every second) never drowns the protocol trace, even at DEBUG.
    for name in _NOISY:
        logging.getLogger(name).setLevel(logging.WARNING)
