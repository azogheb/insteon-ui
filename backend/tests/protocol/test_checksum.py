from insteon_ui.protocol import checksum


def test_i1_checksum_golden():
    # ALDB poke record (cmd 0x2f) -> checksum 0x50
    data = [0, 2, 0x0F, 0xFF, 8, 0xE2, 1, 0x11, 0x22, 0x33, 3, 0x1C, 1]
    assert checksum.i1_checksum(0x2F, 0x00, data) == 0x50


def test_i1_checksum_zero_case():
    assert checksum.i1_checksum(0, 0, []) == 0
