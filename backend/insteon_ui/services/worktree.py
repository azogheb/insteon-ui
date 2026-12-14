"""Offline working copy of the whole network's links.

We model each device's ALDB as a set of *logical links* (address, group,
controller?, data) rather than raw offset records. Editing happens on this
working copy (instant, no hardware); a diff against the last-read *baseline*
drives what gets written back to the devices.
"""

from __future__ import annotations

from dataclasses import dataclass

from ..devices.linkdb import DB


@dataclass
class LogicalLink:
    addr: str
    group: int
    controller: bool
    data: list[int]

    def key(self) -> tuple[str, int, bool]:
        return (self.addr.upper(), self.group, self.controller)

    def to_dict(self) -> dict:
        return {"addr": self.addr, "group": self.group,
                "controller": self.controller, "data": list(self.data)}

    @classmethod
    def from_dict(cls, d: dict) -> LogicalLink:
        return cls(d["addr"], int(d["group"]), bool(d["controller"]), list(d["data"]))


def links_from_db(db: DB) -> list[LogicalLink]:
    """Extract the active logical links from a downloaded ALDB."""
    return [LogicalLink(str(r.addr), r.group, r.is_controller(), list(r.data))
            for r in db.get_active_records_as_array()]


def to_records(links: list[LogicalLink]) -> list[dict]:
    """Render logical links as record dicts the graph/UI understands."""
    out = []
    for link in links:
        out.append({
            "offset": 0,
            "addr": link.addr,
            "type": 0xE2 if link.controller else 0xA2,
            "group": link.group,
            "data": link.data,
            "is_controller": link.controller,
            "is_valid": True,
        })
    return out


def diff(working: list[LogicalLink], baseline: list[LogicalLink]) -> list[dict]:
    """Return add/remove/modify ops turning ``baseline`` into ``working``."""
    wmap = {link.key(): link for link in working}
    bmap = {link.key(): link for link in baseline}
    ops: list[dict] = []
    for k, wl in wmap.items():
        bl = bmap.get(k)
        if bl is None:
            ops.append({"action": "add", "link": wl})
        elif wl.data != bl.data:
            ops.append({"action": "modify", "link": wl, "old": bl})
    for k, bl in bmap.items():
        if k not in wmap:
            ops.append({"action": "remove", "link": bl})
    return ops
