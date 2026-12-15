# Device settings — LED brightness (design)

Status: in progress, shipped with v0.4.0 (branch `feat/v0.4.0-scenes`).

## Goal

From a device's details page, read and change the brightness of its LEDs: the
status bar on SwitchLinc dimmers/relays and the button backlight on KeypadLincs.
Key beep (already supported on the graph page's side panel) moves next to it, so
a device's own settings live in one place.

## Protocol facts the design rests on

- **Set:** extended `0x2E 0x00`, D1 = `0x01`, D2 = `0x07`, D3 = level.
  Already built by `Light.set_led_brightness_msg` (ported from insteon-terminal).
  The developer notes give **`0x11`–`0x7F`** as the range, **but real devices hold
  lower values**. Read from this network on 2026-12-14: Master Bedroom **0**,
  Garage **3**, both keypads **26**, Dining Table **63**. So the app allows the
  whole **0–127** byte; enforcing 17 would misreport those devices and make them
  brighter as soon as the slider is touched.
- **Get:** extended `0x2E 0x00` with D1 = `0x00`, D2 = `0x00` ("extended get",
  `Light.get_ext_status_msg`). The device ACKs (standard `0x50`, cmd1 `0x2E`) and
  then sends an extended `0x51` from its address with cmd1 `0x2E` and
  **D2 = `0x01`** (the response marker). In that reply **D9 is the LED
  brightness** on the 2477D, 2477S and 2487S; this was confirmed on the real
  network from the raw bytes. On SwitchLincs D5/D6 = X10 house/unit (0x20 = none),
  D7 = ramp rate (28) and D8 = on-level. Keypads lay out D3–D8 differently, but D9
  is the same, and D11 looks like the button-LED bitmask (not used). The API
  returns all 14 bytes as `raw` for diagnosis.
- Keypads are lossy on this network (see `beep`), so both get and set are
  retried up to 3 times.
- The existing `_is_ack_of_direct` matcher doesn't check the sender. The new
  matchers check the sender's address *and* cmd1, so a stray ACK from another
  device can't be mistaken for this one's.

## Decisions

| Decision | Why | Rejected |
|---|---|---|
| Settings are **live** (read/written straight away), not part of the offline working copy | They aren't link records. Sync, diff and revert are about ALDBs, and a setting has nothing to merge or annotate | Staging settings in the working copy: a lot of machinery for a single byte |
| **Not** guarded by Read-only (safe mode) | Safe mode protects link databases. Switching lights and key beep aren't guarded either, and a wrong brightness is harmless and reversible | Guarding it: you'd have to turn safe mode off just to dim a keypad |
| UI shows **0–100 %** mapped linearly onto 0–127 | Users think in percent; it's linear and honest for the values actually found on the network | 1–100 % onto 17–127 (the first plan): it misreports devices set below 17, and the first touch would brighten them |
| The value is read when the settings card opens; "unknown" if the device doesn't answer, and the slider still works | Same as key beep on the graph page; one request per page open | A cache of the last-known value: it could silently go stale |
| Sent when the slider is **released** (`@change`), not on every step | One radio command per adjustment instead of dozens | Debounced live updates |
| Only for light-type models (2477D, 2477S, 2487S) | The hub/modem has no LEDs; unknown models fall back to the generic `Device` class | — |

## Files touched

- `backend/insteon_ui/devices/light.py`: `LED_MIN/LED_MAX`, `get_ext_status_msg`
  reused, new `parse_ext_status(msg) -> dict | None` (pure, 100 % covered).
- `backend/insteon_ui/services/manager.py`: `get_led_brightness`,
  `set_led_brightness`.
- `backend/insteon_ui/transport/simhub.py`: `SimDevice.led_brightness`; answers
  the extended get and set.
- `backend/insteon_ui/api/{routes,schemas}.py`:
  `GET/POST /api/devices/{name}/led-brightness`, with `LedBrightnessUpdate`
  (`level` 0–127, otherwise 422).
- Backend tests: `tests/devices/test_light_dimmer.py` and
  `tests/api/test_device_settings.py` (sim round trip, 404/422, unsupported
  model, no-answer → `None`).
- `frontend/src/lib/insteon.js`: `ledToPct` / `pctToLed`.
- `frontend/src/api.js` and `stores/insteon.js`: get/set calls.
- `frontend/src/pages/DeviceDetailPage.vue`: a "Device settings" card with the
  LED brightness slider and the key beep toggle.
- `frontend/e2e/mock.js`, `frontend/e2e/device-settings.spec.js` and
  `frontend/test/insteon.test.js` (the mapping).

## Deploy

Same as every release: rebuild the docker image and `docker compose up -d`.
Blast radius: one new read-only call when a details page opens, and one
extended command per slider release. No link database is touched.

## Verification

1. Unit: the set message is `0x2E 0x00 [01 07 lvl]`. `parse_ext_status` reads D9
   only from a `0x51` reply with cmd1 `0x2E` and D2 = 1; it rejects our own echo,
   other cmd1 values and D2 = 0.
2. API against the sim: GET returns the sim's level; POST changes it, and a
   second GET shows the new value. 404 for an unknown device, 422 outside
   0–127, `supported: false` for the hub, and `level: null` when the device
   doesn't answer.
3. Vitest: 0/64/127 ↔ 0/50/100 %; the real values 0, 3, 26, 63 show as 0, 2,
   20, 50 %; every percent round-trips exactly.
4. Playwright (mock): the card shows the mapped percent; clicking the ends of
   the slider POSTs 0 and then 127; an unknown read shows "unknown" and can still
   be set; key beep toggles; there is no card for the hub.
5. Real network: reads answered on 2 dimmers, 1 relay and 2 keypads (raw bytes
   above). Writing Kitchen Keypad's current value (26) back was ACKed, and a
   re-read gave 26. Still to do (user): move a slider and watch the LED change.
