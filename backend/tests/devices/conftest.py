import pytest

from insteon_ui.devices.linkdb import DB, LinkRecord
from insteon_ui.protocol.address import InsteonAddress


def rec(offset, addr, typ, group, data):
    return LinkRecord(offset, InsteonAddress(addr), typ, group, list(data))


@pytest.fixture
def sane_db():
    """A 3-record contiguous ALDB: controller + responder + stop record."""
    db = DB()
    db.add_record(rec(0x0FFF, "11.22.33", 0xE2, 1, [3, 28, 1]))   # valid controller
    db.add_record(rec(0x0FF7, "44.55.66", 0xA2, 1, [255, 28, 1]))  # valid responder
    db.add_record(rec(0x0FEF, "00.00.00", 0x00, 0, [0, 0, 0]))     # stop record
    return db
