# Protocol correctness fixes — design

Follow-up to the adversarial protocol review against pyinsteon. Two changes:
delete a dead/misleading CRC path, and wire up the one verified-but-unused IM
command (`0x61 Send ALL-Link Command`) as the modem's group/scene trigger.

## Background — the CRC finding was a false alarm

The review flagged that extended `0x2f` ALDB read/write always use the i1
two's-complement checksum (byte in `userData14`) and never the i2CS CRC-16
(bytes in `userData13/14`), concluding i2CS devices would NAK ALDB writes.

**That conclusion was wrong.** pyinsteon (`protocol/command_to_msg.py`) uses the
i1 checksum (`UserData.set_checksum`, result in d14) for **both** `_read_aldb`
and `_write_aldb`, on **every** engine version — the `crc` flag on
`_create_direct_message` defaults to `False` and is set `True` only by the
**thermostat** extended `0x2e` get/set handlers. The reason is structural: the
`0x2f` ALDB-write record puts link-data byte 3 in **d13**, so a 2-byte CRC in
d13/d14 would clobber real data. i2CS hardware accepts the i1-checksummed `0x2f`
write in the field.

Therefore the current i1-checksum ALDB path is **correct**, and there is no
engine-version work to do. The CRC code is simply dead.

## Decision 1 — delete the dead CRC path

`checksum.crc16`, `builders.calc_crc`, `builders.create_ext_msg2`, and
`base.Device._ext2` have **zero callers**. Their only legitimate use is thermostat
extended `0x2e` commands, which this codebase does not implement.

- **Chosen:** delete all four + their tests. The `checksum.py` module docstring
  (which wrongly claimed CRC is "required for ALDB writes") is corrected to
  describe only the i1 checksum.
- **Rejected — keep `crc16` for future thermostats:** YAGNI. It is speculative
  now (no thermostat code), and pyinsteon's `UserData.set_crc` is a precise
  re-add reference when thermostat `0x2e` support lands (CRC-16 over
  cmd1,cmd2,d1..d12 → d13=hi, d14=lo). Keeping a tested-but-unused primitive is
  exactly the dead weight this cleanup removes, and it was the misleading framing
  that produced the false i2CS finding.

Files: `protocol/checksum.py`, `protocol/builders.py`, `devices/base.py`,
`tests/protocol/test_checksum.py`, `tests/protocol/test_builders.py`,
`tests/devices/test_base.py`.

## Decision 2 — wire up `0x61` as the modem group/scene trigger

`SendALLLinkCommand` (`0x61`) was defined but unused. Its wire length is
**verified correct** against pyinsteon: `group(1) + cmd1(1) + cmd2(1)` → 5-byte
send / 6-byte reply (`FLD_SEND_ALL_LINK_CMD` in pyinsteon
`message_definitions.py`).

Today `Modem.send_on_msg/send_off_msg` trigger a group by sending a raw `0x62`
**all-link broadcast to `00.00.<group>`**. pyinsteon triggers a group with
`0x61` (`send_all_link_command(group, cmd1, cmd2)`) — the canonical modem
group-control command. The `0x62`-broadcast form is a divergence that may not
relay as a group command on real hardware.

- **Chosen:** add `Modem.send_all_link_command_msg(group, cmd1, cmd2)` building
  `SendALLLinkCommand`; route `send_on_msg` → `(group, 0x11, 0xFF)` and
  `send_off_msg` → `(group, 0x13, 0x00)` through it. Update `control.scene_on/off`
  to match the `0x61` reply (`ACK/NACK == 0x06`). Add a `0x61` handler to
  `simhub` that echoes group/command and ACKs.
- **Rejected — delete `0x61` instead:** it is the correct command for a feature
  the app already exposes (scenes), so wiring it up fixes a latent behavioural
  bug rather than just removing an unused table row.
- **Sim scope:** the current `0x62`-broadcast path acks without mutating device
  state (broadcasts are skipped at `simhub.py:183`), so the `0x61` handler
  likewise just acks — no group-fan-out simulation added (YAGNI).

Files: `devices/modem.py`, `services/control.py`, `transport/simhub.py`,
`tests/devices/test_modem.py`, `tests/services/test_manager_sim.py`.

## Left as-is (deliberately)

Other unused IM `TO_MODEM` definitions (`0x66` SetHostDeviceCategory, `0x67`
ResetIM, `0x68` SetAckMessageByte, `0x77` Beep) are **verified real** pyinsteon
message IDs and form a coherent decode table. Pruning them is unrequested scope
and removes legitimate decode capability; kept.

## Verification

1. `pytest` in `backend/` is green with 100% coverage on `protocol/` + `devices/`.
2. No remaining references to `crc16`/`calc_crc`/`create_ext_msg2`/`_ext2`
   (`grep` clean).
3. `Modem.send_on_msg(5)` / `send_off_msg(5)` build `0x61` messages with
   `ALLLinkGroup==5`, `ALLLinkCommand==0x11/0x13`.
4. `scene_on(5)` / `scene_off(5)` succeed against the sim (0x61 reply, ACK 0x06).
