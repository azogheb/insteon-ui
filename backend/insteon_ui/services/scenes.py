"""Scene model + group helpers.

A scene is an all-link group shared by a controller and one or more responders.
Group numbers used as scene triggers must be unique across the network, so these
helpers surface which groups are already in use.
"""

from __future__ import annotations

from pydantic import BaseModel, Field

from ..devices.linkdb import DB


class SceneMember(BaseModel):
    device: str  # device name
    role: str    # "controller" | "responder"
    data: list[int] = Field(default_factory=lambda: [0xFF, 0x1F, 0x01])


class Scene(BaseModel):
    name: str
    group: int
    members: list[SceneMember] = Field(default_factory=list)
    #: optional keypad device whose button triggers this scene (None = modem-only)
    keypad: str | None = None
    #: keypad button that triggers it — 1=Load, 3=A, 4=B, 5=C, 6=D
    button: int = 3


def used_groups(dbs: dict[str, DB]) -> set[int]:
    """All group numbers currently referenced by any active record."""
    groups: set[int] = set()
    for db in dbs.values():
        for rec in db.get_active_records_as_array():
            groups.add(rec.group)
    return groups


def suggest_free_group(dbs: dict[str, DB], lo: int = 1, hi: int = 0xFE) -> int | None:
    """Return the lowest unused group in ``[lo, hi]`` (or ``None`` if all taken)."""
    taken = used_groups(dbs)
    for g in range(lo, hi + 1):
        if g not in taken:
            return g
    return None  # pragma: no cover - range never fully exhausted in practice


def group_available(dbs: dict[str, DB], group: int) -> bool:
    return group not in used_groups(dbs)
