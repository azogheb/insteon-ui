"""Reading a device's whole link list: where it ends, lost records and long lists."""

import pytest

from insteon_ui.devices.base import Device
from insteon_ui.devices.linkdb import LinkRecord
from insteon_ui.protocol.address import InsteonAddress
from insteon_ui.services import aldb_service
from insteon_ui.transport.connection import HubConnection
from insteon_ui.transport.simhub import SimDevice, SimulatedHub

KEYPAD, HUB = InsteonAddress("22.33.44"), InsteonAddress("11.11.11")
LINK, END = 0xA2, 0x00


def slot(i):
    return 0xFFF - 8 * i


def rec(i, link_type=LINK, group=1):
    return (slot(i), link_type, group, HUB, [0xFF, 0x1F, 0x01])


def whole_list(n):
    """n records: links, and an end mark in the last slot."""
    return [rec(i) for i in range(n - 1)] + [rec(n - 1, END)]


class Hub(SimulatedHub):
    """Counts the requests. ``answers`` holds what single reads of a slot get, one
    after the other, before the simulated device answers; None is no answer."""

    def __init__(self, device, single_reads=True, answers=None):
        super().__init__()
        self.add_device(device)
        self.single_reads, self.answers = single_reads, answers or {}
        self.dumps = self.singles = 0

    def _device_ext(self, dev, msg, c1):
        if msg.get_byte("userData5") != 1:
            self.dumps += 1
            return super()._device_ext(dev, msg, c1)
        self.singles += 1
        planned = self.answers.get(msg.get_byte("userData3") << 8 | msg.get_byte("userData4"))
        if planned:
            if (answer := planned.pop(0)) is not None:
                self._emit_aldb_record(dev, answer)
        elif self.single_reads:
            super()._device_ext(dev, msg, c1)


async def read(hub, seed=(), budget=0.4, silence=0.05, **kw):
    """The slots read, as {number: type}, and whether that is the whole list."""
    conn = HubConnection(hub)
    await conn.start()
    try:
        db, complete = await aldb_service.read_device_db_streaming(
            conn, Device("keypad", KEYPAD), budget=budget, silence=silence,
            seed={r[0]: LinkRecord(r[0], r[3], *r[1:3], r[4]) for r in seed}, **kw)
    finally:
        await conn.stop()
    return {(0xFFF - r.offset) // 8: r.type for r in db.get_records_as_array()}, complete


def device(records, **kw):
    return SimDevice(KEYPAD, records=records, **kw)


def types(records):
    return {(0xFFF - r[0]) // 8: r[1] for r in records}


# --- where the list ends -------------------------------------------------

@pytest.mark.parametrize("sends_checksum", [True, False])
async def test_a_stray_record_below_the_end_mark_is_left_out(sends_checksum):
    """It kept the device incomplete on every later read."""
    hub = Hub(device([*whole_list(2), rec(14)], sends_checksum=sends_checksum))
    assert await read(hub) == ({0: LINK, 1: END}, True)
    assert hub.dumps == 1 and hub.singles == 1


async def test_a_saved_list_with_a_stray_record_is_repaired_without_a_new_dump():
    hub = Hub(device(whole_list(2)))
    assert await read(hub, seed=[*whole_list(2), rec(14)]) == ({0: LINK, 1: END}, True)
    assert hub.dumps == 0


async def test_links_below_a_wrong_end_mark_are_kept():
    dev = device(whole_list(4))
    dev.dump_order = lambda: [rec(0), rec(1, END), *whole_list(4)[2:]]
    assert await read(Hub(dev)) == (types(whole_list(4)), True)


async def test_a_wrong_end_mark_does_not_end_a_slow_dump():
    """The records below it haven't arrived yet when it does."""
    dev = device(whole_list(6), record_delay=0.02)
    dev.dump_order = lambda: [rec(0), rec(1, END), *whole_list(6)[2:]]
    hub = Hub(dev)
    assert await read(hub) == (types(whole_list(6)), True)
    assert hub.dumps == 1


async def test_one_wrong_answer_does_not_replace_a_right_end_mark():
    hub = Hub(device(whole_list(2)), answers={slot(1): [rec(1)]})
    assert await read(hub) == ({0: LINK, 1: END}, True)
    assert hub.singles == 2


async def test_the_end_mark_is_believed_if_single_records_are_not_answered():
    hub = Hub(device(whole_list(3)), single_reads=False)
    assert await read(hub) == (types(whole_list(3)), True)
    assert hub.dumps == 1 and hub.singles == 3  # one question, with its retries


async def test_nothing_is_left_out_if_an_end_mark_in_doubt_is_not_confirmed():
    records = [rec(0), rec(1, END), rec(2), rec(3, END)]
    got, complete = await read(Hub(device(records), single_reads=False))
    assert got == types(records) and not complete


# --- lost records --------------------------------------------------------

async def test_records_that_every_dump_loses_are_asked_for_alone():
    hub = Hub(device(whole_list(8), lost_in_dump={slot(2), slot(5), slot(7)}))
    assert await read(hub) == (types(whole_list(8)), True)
    assert hub.dumps == 1


async def test_a_nearly_whole_saved_list_is_continued_without_a_dump():
    hub = Hub(device(whole_list(8)))
    assert await read(hub, seed=whole_list(8)[:5]) == (types(whole_list(8)), True)
    assert hub.dumps == 0


async def test_a_list_with_much_missing_is_not_asked_for_record_by_record():
    hub = Hub(device(whole_list(100)))
    assert await read(hub, seed=whole_list(100)[:3]) == (types(whole_list(100)), True)
    assert hub.dumps == 1 and hub.singles <= 21


async def test_what_the_device_sends_now_replaces_a_saved_record():
    """The device was reset and linked again after its list was saved incomplete."""
    hub = Hub(device([rec(0, group=7), rec(1, END)]))
    assert await read(hub, seed=[rec(i) for i in range(5)]) == ({0: LINK, 1: END}, True)


# --- slow and silent devices ---------------------------------------------

async def test_a_read_goes_on_while_new_records_arrive():
    hub = Hub(device(whole_list(30), record_delay=0.02))  # 0.6 s
    assert await read(hub, budget=0.2, silence=0.1) == (types(whole_list(30)), True)
    assert hub.dumps == 1


async def test_a_dump_of_known_records_is_not_cut_short():
    """The first dump loses a record near its end. The second one needs longer than the
    budget to get there, and sends only known records until then."""
    dev = device(whole_list(30), record_delay=0.02)
    dumps = iter([[r for r in whole_list(30) if r[0] != slot(25)]])
    dev.dump_order = lambda: next(dumps, whole_list(30))
    hub = Hub(dev, single_reads=False)
    assert await read(hub, budget=0.3, silence=0.1) == (types(whole_list(30)), True)
    assert hub.dumps == 2


async def test_a_read_stops_at_the_limit():
    hub = Hub(device(whole_list(100), record_delay=0.02))
    got, complete = await read(hub, budget=0.2, silence=0.1, limit=0.3)
    assert 5 < len(got) < 25 and not complete


async def test_a_silent_device_is_asked_less_and_less_often():
    """After many requests for its list, a real keypad only sent bare ACKs."""
    dev = device(whole_list(2))
    dev.dump_order = lambda: []
    hub = Hub(dev)
    assert await read(hub, budget=0.6, silence=0.02) == ({}, False)
    assert 3 <= hub.dumps <= 6  # every 0.02 s would be 30
