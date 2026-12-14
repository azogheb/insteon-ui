from insteon_ui.protocol.msg_type import MsgType


def test_from_value_all_buckets():
    assert MsgType.from_value(0x00) is MsgType.DIRECT
    assert MsgType.from_value(0x2F) is MsgType.ACK_OF_DIRECT
    assert MsgType.from_value(0x40) is MsgType.ALL_LINK_CLEANUP
    assert MsgType.from_value(0x60) is MsgType.ALL_LINK_CLEANUP_ACK
    assert MsgType.from_value(0x8F) is MsgType.BROADCAST
    assert MsgType.from_value(0xA0) is MsgType.NACK_OF_DIRECT
    assert MsgType.from_value(0xCF) is MsgType.ALL_LINK_BROADCAST
    assert MsgType.from_value(0xE0) is MsgType.ALL_LINK_CLEANUP_NACK


def test_invalid_member_exists():
    assert MsgType.INVALID.value == 0xFF
