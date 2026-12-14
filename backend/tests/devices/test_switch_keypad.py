from insteon_ui.devices.keypad import Keypad2487S
from insteon_ui.devices.switch import Switch2477S
from insteon_ui.protocol.address import InsteonAddress


def cmd(msg):
    return msg.get_byte("command1"), msg.get_byte("command2")


def test_switch2477s():
    s = Switch2477S("s", "aa.bb.cc")
    assert cmd(s.read_op_flags_msg()) == (0x1F, 0x00)
    assert cmd(s.tap_set_msg()) == (0x2F, 0x00)
    assert cmd(s.hold_set_msg()) == (0x10, 0x00)
    # inherits Light on/off
    assert cmd(s.on()) == (0x11, 0xFF)


def test_keypad_reads():
    k = Keypad2487S("k", "aa.bb.cc")
    assert k.getext_msg().is_extended()
    assert cmd(k.read_flags1_msg()) == (0x1F, 0x01)
    assert cmd(k.read_flags2_msg()) == (0x1F, 0x05)
    assert cmd(k.read_crc_error_count_msg()) == (0x1F, 0x02)
    assert cmd(k.read_sn_failure_count_msg()) == (0x1F, 0x03)
    assert cmd(k.read_delta_flag_msg()) == (0x1F, 0x01)
    assert cmd(k.get_led_status_msg()) == (0x19, 0x01)


def test_keypad_button_planners():
    k = Keypad2487S("k", "aa.bb.cc")  # empty db
    ctrl = k.plan_add_controller_for_button("11.22.33", 3)
    # append on empty db -> stop record + new record
    assert len(ctrl) == 2
    new = ctrl[1]
    assert new.group == 3 and new.data == [0x03, 28, 3]
    assert new.addr == InsteonAddress("11.22.33") and new.is_controller()
    resp = k.plan_add_responder_for_button("11.22.33", 0xF3, 4)
    assert resp[1].group == 0xF3 and resp[1].data == [0x03, 28, 4]
    assert not resp[1].is_controller()
