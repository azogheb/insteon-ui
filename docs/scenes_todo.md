# Scenes — todo (see scenes_design.md for detail)

Milestone: **v0.4.0** (base `v0.3.0`, branch `feat/v0.4.0-scenes`)

## Phase 1 — backend
- [x] Scene-names endpoints and persistence
- [x] Backend tests

## Phase 2 — scene logic
- [x] deriveScenes: members, states, health, kind, trigger
- [x] Hub mirrors and free hub group
- [x] Planners: edit, delete, fix member, mirror
- [x] Unit tests

## Phase 3 — names everywhere
- [x] Store: scene names load/set
- [x] Graph, link table, record dialog use sceneNames
- [x] Existing tests updated

## Phase 4 — scenes page
- [x] Scene cards with members, health, trigger, names
- [x] Filters: search, health, show system links
- [x] Scene dialog: new and edit
- [x] Delete scene, fix member, make runnable
- [x] Run on/off for hub scenes and mirrors
- [x] Unsynced banner with Sync all / Revert all

## Phase 5 — device cards
- [x] Keypad A–D rows show scene, run via mirror or disabled

## Phase 6 — hub link sanity
- [x] hub.js: hearing/control states and fix planners
- [x] Unit tests
- [x] Scene health excludes hub; hub-can't-hear chip
- [x] Device summary: device-to-device one-sided, hub issues, attention
- [x] Hub check page with per-device fix
- [x] Link-everything button with device selection
- [x] Cards and details: hub chip
- [x] Acceptance H1–H4, D-tests updated
- [x] Re-read China Cabinet (authorized, backed up)
- [x] Hub check treats incomplete reads as unknown
- [x] Persist read_status across restarts
- [x] Remote link endpoint (hub linking + 0x09)
- [x] China Cabinet re-linked remotely and re-read
- [x] Link remotely button on Hub check, H5

## Phase 7 — button LEDs
- [x] Derive LED members (data3 = A–D)
- [x] Card shows LED members as LED, not level
- [x] Dialog: responds-with Load / button LED, LED on/off toggle
- [x] Dialog: add button LED shortcut
- [x] Mirror includes the controller keypad's button
- [x] Light-its-button-too action for existing mirrors
- [x] Unit tests
- [x] Responder identity includes data3: working copy, diff, annotate
- [x] Device planners match data3 for responders
- [x] Record API optional button on delete and original key
- [x] Frontend: button in deletes/moves, duplicate key, scene members per record
- [x] Scene editor: same keypad with different responds-with
- [x] Acceptance S13–S15

## Verification
- [x] Acceptance S1–S4 (mocked)
- [x] Acceptance S5–S11 (sim backend)
- [x] Sim-backend specs run sequentially (shared backend)
- [x] Full regression green
- [x] Rebuild container for user review
- [x] User review

## Release
- [x] Bump versions to 0.4.0
- [x] Tag v0.4.0
