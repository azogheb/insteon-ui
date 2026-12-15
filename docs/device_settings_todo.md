# Device settings — todo (see device_settings_design.md for detail)

## Phase 1 — backend
- [x] parse_ext_status + LED range constants on Light
- [x] Manager get/set LED brightness with retries and sender-checked matchers
- [x] Sim hub answers extended get/set
- [x] GET/POST /api/devices/{name}/led-brightness
- [x] Backend tests (unit + API), coverage gate green

## Phase 2 — frontend
- [x] ledToPct / pctToLed + Vitest
- [x] api.js + store calls
- [x] Device settings card (LED brightness + key beep) on the details page
- [x] Playwright spec with mocked endpoints

## Phase 3 — ship
- [x] Full test suites green
- [x] Deploy
- [x] Real-network read on all LED models + same-value write ACKed
- [ ] User: move a slider and watch the LED change
