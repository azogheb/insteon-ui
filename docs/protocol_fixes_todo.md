# Protocol correctness fixes — todo (see protocol_fixes_design.md for detail)

## Phase 1 — delete dead CRC path
- [x] Remove `crc16` from `protocol/checksum.py`; fix module docstring to i1-only
- [x] Remove `calc_crc` + `create_ext_msg2` from `protocol/builders.py`
- [x] Remove `_ext2` from `devices/base.py`
- [x] Remove CRC tests (`test_crc16_*`, `test_create_ext_msg2_crc`, `_ext2` line)

## Phase 2 — wire up 0x61 modem group trigger
- [x] Add `Modem.send_all_link_command_msg`; route `send_on_msg`/`send_off_msg` through it
- [x] Update `control.scene_on`/`scene_off` to match the 0x61 reply
- [x] Add `0x61` handler to `simhub` + register in `_DISPATCH`
- [x] Update `test_modem.py` and `test_manager_sim.py`

## Phase 3 — verify
- [x] `pytest` green (194 passed), 100% coverage; grep clean of removed symbols; ruff clean
