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
- [ ] Real hub: rewrite Kitchen Counter g2 alone, check the controller flag sticks
