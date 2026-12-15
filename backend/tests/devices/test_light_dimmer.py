from insteon_ui.devices.dimmer import Dimmer2477D


def cmd(msg):
    return msg.get_byte("command1"), msg.get_byte("command2")


def d():
    return Dimmer2477D("d", "aa.bb.cc")


def test_light_commands():
    x = d()
    assert cmd(x.on()) == (0x11, 0xFF)
    assert cmd(x.on(50)) == (0x11, 50)
    assert cmd(x.off()) == (0x13, 0x00)
    assert cmd(x.fast_on()) == (0x12, 0xFF)
    assert cmd(x.fast_off()) == (0x14, 0x00)
    assert cmd(x.instant_on()) == (0x21, 0xFF)
    assert cmd(x.instant_off()) == (0x21, 0x00)
    assert cmd(x.set_ramp_rate_on(0xFF, 0x1F)) == (0x2E, 0xFF)
    assert cmd(x.set_ramp_rate_off(0x1F)) == (0x2F, 0x0F)
    assert cmd(x.beep()) == (0x30, 0x00)
    assert cmd(x.set_key_beep_msg(True)) == (0x20, 0x0A)
    assert cmd(x.set_key_beep_msg(False)) == (0x20, 0x0B)
    assert x.set_key_beep_msg(True).is_extended()
    assert cmd(x.get_op_flags1_msg()) == (0x1F, 0x00)
    assert cmd(x.get_op_flags1_msg(0x01)) == (0x1F, 0x01)
    assert cmd(x.get_status_msg()) == (0x19, 0x00)
    es = x.get_ext_status_msg()
    assert es.get_byte("command1") == 0x2E and es.is_extended()
    lb = x.set_led_brightness_msg(0x40)
    assert [lb.get_byte(f"userData{i}") for i in (1, 2, 3)] == [0x01, 0x07, 0x40]


def test_dimmer_commands():
    x = d()
    assert cmd(x.on_fast()) == (0x12, 0xFF)
    assert cmd(x.off_fast()) == (0x14, 0x00)
    b = x.set_button_on_level_msg(0x80, 3)
    assert [b.get_byte(f"userData{i}") for i in (1, 2, 3)] == [3, 0x06, 0x80]
    r = x.set_button_ramp_rate_msg(0x1F, 4)
    assert [r.get_byte(f"userData{i}") for i in (1, 2, 3)] == [4, 0x05, 0x1F]
    assert cmd(x.incremental_bright()) == (0x15, 0x00)
    assert cmd(x.incremental_dim()) == (0x16, 0x00)
    assert cmd(x.start_manual_change_up()) == (0x17, 0x01)
    assert cmd(x.start_manual_change_down()) == (0x17, 0x00)
    assert cmd(x.stop_manual_change()) == (0x18, 0x00)


def test_dimmer2477d_config():
    x = d()
    assert cmd(x.read_flags1_msg()) == (0x1F, 0x00)
    assert cmd(x.read_flags2_msg()) == (0x1F, 0x05)
    assert cmd(x.read_crc_error_count_msg()) == (0x1F, 0x02)
    assert cmd(x.read_sn_failure_count_msg()) == (0x1F, 0x03)
    assert cmd(x.read_delta_flag_msg()) == (0x1F, 0x01)
    assert cmd(x.get_led_status_msg()) == (0x19, 0x01)
    assert x.getext_msg().is_extended()
    assert cmd(x.set_op_flag_msg("pl_on")) == (0x20, 0x00)
    assert cmd(x.set_op_flag_msg("smart_hops_off")) == (0x20, 0x1D)
    lo = x.set_local_on_level_msg(0x55)
    assert [lo.get_byte(f"userData{i}") for i in (1, 2, 3)] == [0x00, 0x06, 0x55]
    xa = x.set_x10_address_msg(0x06, 0x0A)
    assert [xa.get_byte(f"userData{i}") for i in (1, 2, 3, 4)] == [0x00, 0x04, 0x06, 0x0A]


def test_op_flag_unknown():
    import pytest

    with pytest.raises(KeyError):
        d().set_op_flag_msg("nope")


def _ext_reply(cmd_num_msg="ExtendedMessageReceived", c1=0x2E, d2=0x01):
    from insteon_ui.protocol.definitions import make_message
    m = make_message(cmd_num_msg)
    m.set_byte("messageFlags", 0x1F)
    m.set_byte("command1", c1)
    m.set_byte("userData2", d2)
    m.set_byte("userData7", 0x1C)
    m.set_byte("userData8", 0xFF)
    m.set_byte("userData9", 0x40)
    return m


def test_led_brightness_range_and_ext_status_parse():
    from insteon_ui.devices.light import Light
    assert (Light.LED_MIN, Light.LED_MAX) == (0x00, 0x7F)
    st = Light.parse_ext_status(_ext_reply())
    assert {k: st[k] for k in ("ramp_rate", "on_level", "led_brightness")} == {
        "ramp_rate": 0x1C, "on_level": 0xFF, "led_brightness": 0x40}
    assert st["raw"][1] == 0x01 and st["raw"][8] == 0x40 and len(st["raw"]) == 14
    # not the response marker (D2 = 0 is our own request), wrong cmd1, or not a 0x51
    assert Light.parse_ext_status(_ext_reply(d2=0x00)) is None
    assert Light.parse_ext_status(_ext_reply(c1=0x2F)) is None
    echo = d().get_ext_status_msg()
    echo.set_byte("userData2", 0x01)
    assert Light.parse_ext_status(echo) is None
