"""YAML persistence: ALDB backups + scenes (no database).

Backups are whole-system snapshots (every device + modem ALDB) written as YAML,
suitable for restore. Scenes are a separate YAML document.
"""

from __future__ import annotations

from pathlib import Path

import yaml

from ..devices.linkdb import DB, LinkRecord
from ..protocol.address import InsteonAddress
from .scenes import Scene


def record_to_dict(rec: LinkRecord) -> dict:
    return {
        "offset": rec.offset,
        "addr": str(rec.addr),
        "type": rec.type,
        "group": rec.group,
        "data": list(rec.data),
    }


def dict_to_record(d: dict) -> LinkRecord:
    return LinkRecord(d["offset"], InsteonAddress(d["addr"]), d["type"],
                      d["group"], list(d["data"]))


def db_to_list(db: DB) -> list[dict]:
    return [record_to_dict(r) for r in db.get_records_as_array()]


def list_to_db(records: list[dict]) -> DB:
    db = DB()
    for d in records:
        db.add_record(dict_to_record(d))
    return db


def save_backup(path: str | Path, dbs: dict[str, DB]) -> None:
    payload = {name: db_to_list(db) for name, db in dbs.items()}
    with open(path, "w") as f:
        yaml.safe_dump(payload, f, sort_keys=False)


def load_backup(path: str | Path) -> dict[str, DB]:
    with open(path) as f:
        payload = yaml.safe_load(f) or {}
    return {name: list_to_db(records) for name, records in payload.items()}


def save_scenes(path: str | Path, scenes: list[Scene]) -> None:
    with open(path, "w") as f:
        yaml.safe_dump([s.model_dump() for s in scenes], f, sort_keys=False)


def load_scenes(path: str | Path) -> list[Scene]:
    with open(path) as f:
        data = yaml.safe_load(f) or []
    return [Scene.model_validate(s) for s in data]
