# insteon-ui — todo (see architecture_design.md for detail)

Gate goal: 100% coverage of `protocol/` and `devices/` (CI `--cov-fail-under=100`).

## Phase 0 — scaffolding  ✅ (backend)
- [x] Backend: uv project, pyproject, ruff, pytest + pytest-cov + pytest-asyncio config
- [x] Coverage gate scoped to protocol/ and devices/ (pytest addopts, --cov-fail-under=100)
- [ ] Frontend: Quasar app skeleton (Vite, Pinia, Axios, WS client) — deferred to Phase 7
- [ ] docker/ and docker-compose.yml stubs, README — Phase 8

## Phase 1 — protocol core (ported, 100%)  ✅
- [x] address.py — InsteonAddress parse/format/X10/equality (+ x10.py table)
- [x] datatype.py + field.py — typed offset-checked field access
- [x] definitions.py — msg_definitions.xml ported to Python templates + registry
- [x] message.py — Msg build/encode/decode + predicates
- [x] msg_type.py — flags enum (& 0xe0)
- [x] checksum.py — i1 checksum + i2CS CRC-16 (golden vectors)
- [x] builders.py — create_std_msg / create_ext_msg / create_ext_msg2
- [x] msg_reader.py — streaming decoder (resync, PureNACK, 256-key)
- [x] golden-vector tests; protocol/ at 100%

## Phase 2 — ALDB + device core (ported, 100%)  ✅
- [x] linkdb.py — DB store, LinkRecord, find/match by mask, isSane, save/load
- [x] links.py — pure write-PLANNERS (adder/remover/onlevel/deviceremover/move/lastN/replace)
- [x] parse.py — inbound record parsers (device 0x51, modem 0x57) + getId + end-of-list
- [x] commands.py — peek/poke ALDB write (0x2f) + ALDB query builders
- [x] behavior tests; devices/ core at 100%
- [~] SimulatedHub — moved to Phase 4 (transport/, not gated); async download-then-write
      executor moved to Phase 5 (services/aldb_service.py) per boundary refinement

## Phase 3 — phase-1 devices + modem (ported, 100%)  ✅
- [x] base.py — Device command builders + ALDB planner methods
- [x] light.py / dimmer.py (incl. 2477D) / switch.py (incl. 2477S) — on/off/dim/ramp/status/flags
- [x] keypad.py — 2487S button controller/responder linking planners
- [x] modem.py — 0x6f all-link DB builders, group broadcast, all-linking, bulk planners
- [x] registry.py — model → class + best-effort devcat map
- [x] per-device builder/planner tests; 100%

## Phase 4 — transport + connection (tested via sim/fakes)  ✅
- [x] iostream.py — async IOStream interface
- [x] simhub.py — SimulatedHub in-memory Insteon network (modem + devices + ALDBs)
- [x] hub2014.py — HTTP circular-buffer poller (wrap-around, clear, auth)
- [x] hub_legacy.py — raw TCP
- [x] connection.py (request/collect + read loop) + eventbus.py
- [x] connection+sim round-trip tests (getIMInfo, on/off, ALDB dump, modem 0x6f, walk)
- [~] ioport ACK/NACK retransmit — simplified into request()+retry at the service layer

## Phase 5 — services  ✅
- [x] aldb_service.py — read device/modem ALDB, apply poke/0x6f plans with retries
- [x] scenes.py — Scene model + used/available/suggest group helpers
- [x] control.py — device/scene on/off, level read
- [x] eventlog.py — bounded trail, filter/sort/query (injected clock)
- [x] discovery.py — modem DB walk + getId enrichment
- [x] store.py — YAML backups + scenes; config.py YAML load/save
- [x] manager.py — InsteonManager façade (connect, control, ALDB, link/unlink, discover)
- [x] manager/sim + persistence tests

## Phase 6 — API  ✅
- [x] schemas.py — pydantic DTOs
- [x] routes.py — system/devices/aldb/on-off/links/scenes/discover/events
- [x] ws.py — event-bus stream + control commands
- [x] app.py factory + lifespan; FastAPI TestClient tests (incl. websocket)

## Phase 7 — frontend  ✅ (builds; Vitest green)
- [x] Quasar app (Vite + Pinia + router + WS/REST store)
- [x] Devices table + discovery + live control
- [x] Link graph (Vue Flow): select device → ALDB graph; palette-to-link; edge unlink
- [x] Scenes page, Event-log viewer (sort/filter, live via WS), Settings
- [x] Vitest unit tests for the pure graph builder (src/lib/graph.js)
- [~] Playwright smoke of the link flow — deferred (needs browser + running stack)

## Phase 8 — packaging  ✅
- [x] server.py entrypoint (loads YAML config; sim mode wires SimulatedHub for a demo)
- [x] app serves the built SPA (static mount + client-routing fallback); best-effort connect
- [x] backup/restore: manager + REST (/api/backups, restore-modem) + test
- [x] config.sim.yaml (demo) + config.example.yaml (real-hub template)
- [x] multi-stage Dockerfile (node build → python serve) + docker-compose.yml + .dockerignore
- [x] end-to-end verified locally: sim server serves SPA + API (link/discover/control work)
- [x] README run/deploy docs

## Later phases — remaining device types (each: module + 100% test file)
- [ ] Thermostat 2441TH / 2441V
- [ ] FanLinc, IOLinc 2450, LED bulb 2672
- [ ] Motion / leak / hidden-door sensors, smoke bridge
- [ ] EZRain
