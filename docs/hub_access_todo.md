# Hub access lock — todo (see hub_access_design.md for detail)

## Phase 1 — lock
- [x] HubAccess (re-entrant per task) + HubBusy
- [x] Decorate manager hub methods: long / action / poll
- [x] HubBusy → 409
- [x] Unit + sim tests

## Phase 2 — ship
- [x] Full suites green
- [x] Deploy
- [x] Real hub: status polls during a hub read return unknown, no interleaved sends
- [x] Real hub: single-change writes land cleanly with the lock (owner, 2026-12-15)

## Phase 3 — audit log
- [x] Persistent audit sink under data/logs
- [x] Audit hub ops, TX/RX, working-copy edits, write results
- [x] Test + deploy, confirm the file fills on the real hub
