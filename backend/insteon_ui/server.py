"""Runnable server entrypoint.

Loads ``$INSTEON_UI_CONFIG`` (default ``config.yaml``), builds the manager and
FastAPI app, and optionally serves the built Quasar SPA from ``$INSTEON_UI_STATIC``.

When ``hub.kind: sim`` the server wires an in-memory :class:`SimulatedHub`
pre-populated from the configured devices — a fully clickable demo with no
hardware. For a real hub set ``kind: hub2014`` (or ``legacy``) in the config.
"""

from __future__ import annotations

import os

from loguru import logger

from . import logging_setup
from .api.app import create_app
from .config import AppConfig
from .services.manager import InsteonManager


def build_manager(config: AppConfig, config_path: str | None = None) -> InsteonManager:
    mgr = InsteonManager(config, config_path=config_path)
    if config.hub.kind == "sim":
        mgr._stream_factory = mgr.build_sim_factory()
    return mgr


def build_app():
    path = os.environ.get("INSTEON_UI_CONFIG", "config.yaml")
    exists = os.path.exists(path)
    config = AppConfig.from_yaml(path) if exists else AppConfig()
    # env var wins over the config file so DEBUG can be flipped from
    # docker-compose.yml without editing the mounted config.
    level = os.environ.get("INSTEON_UI_LOG_LEVEL", config.log_level)
    logging_setup.configure(level)
    audit_path = os.path.join(config.data_dir, "logs", "hub-audit.log")
    logging_setup.add_audit_sink(audit_path)
    if exists:
        logger.info("loaded config from {}", path)
    else:
        logger.warning("no config at {}, using defaults", path)
    logger.info("hub.kind={} log_level={} audit={}", config.hub.kind, level, audit_path)
    logging_setup.audit.info("START insteon-ui hub.kind={}", config.hub.kind)
    return create_app(build_manager(config, config_path=path),
                      static_dir=os.environ.get("INSTEON_UI_STATIC"))


app = build_app()


def main() -> None:
    import uvicorn

    # log_config=None: don't let uvicorn reset logging — our loguru intercept
    # handlers (set in logging_setup.configure) own uvicorn's loggers.
    uvicorn.run(app, host=os.environ.get("INSTEON_UI_HOST", "0.0.0.0"),
                port=int(os.environ.get("INSTEON_UI_PORT", "8000")),
                log_config=None)


if __name__ == "__main__":
    main()
