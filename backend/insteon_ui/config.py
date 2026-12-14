"""Application configuration (YAML-backed, pydantic-validated).

No database: config + inventory live in a YAML file; see :mod:`insteon_ui.services.store`
for backups/scenes persistence.
"""

from __future__ import annotations

from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, Field


class HubConfig(BaseModel):
    kind: Literal["hub2014", "legacy", "sim"] = "hub2014"
    host: str = "insteonhub"
    port: int = 25105
    poll_ms: int = 1000
    user: str | None = None
    password: str | None = None


class DeviceConfig(BaseModel):
    name: str
    address: str
    model: str
    product: str | None = None       # detected model number, e.g. "2477D"
    description: str | None = None    # detected product description


class AppConfig(BaseModel):
    hub: HubConfig = Field(default_factory=HubConfig)
    modem_address: str = "00.00.00"
    devices: list[DeviceConfig] = Field(default_factory=list)
    data_dir: str = "./data"
    log_level: str = "INFO"

    @classmethod
    def from_yaml(cls, path: str | Path) -> AppConfig:
        with open(path) as f:
            data = yaml.safe_load(f) or {}
        return cls.model_validate(data)

    def to_yaml(self, path: str | Path) -> None:
        with open(path, "w") as f:
            yaml.safe_dump(self.model_dump(), f, sort_keys=False)
