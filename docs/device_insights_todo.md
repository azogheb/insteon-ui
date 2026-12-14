# Device insights — todo (see device_insights_design.md for detail)

Milestone: **v0.3.0** (base `v0.2.0`, branch `feat/v0.3.0-device-insights`)

## Phase 1 — shared logic
- [x] links.js: rows with partner lookup and reciprocity
- [x] links.js: summary counts and attention flags
- [x] links.js: filters and CSV
- [x] Unit tests

## Phase 2 — device details page
- [x] Route /devices/:name
- [x] Header with badges
- [x] Summary tiles that filter
- [x] Links table with all columns
- [x] Filters: search, direction, one-sided, hide hub
- [x] Partners strip
- [x] CSV export
- [x] Open-in-graph and partner navigation
- [x] Details button in graph properties pane

## Phase 3 — device cards
- [x] Insights strip on cards
- [x] Details / Graph actions
- [x] Product icons
- [x] Search and needs-attention toolbar
- [x] Load all working copies on mount
- [x] Load devices before working copies (fresh-load fix)
- [x] Approximate off-list ramp values

## Phase 4 — record editing
- [x] Backend PUT /aldb/record with move and conflict rules
- [x] Backend tests for the endpoint
- [x] API and store actions
- [x] Record dialog with raw bytes and helpers
- [x] Add / edit / delete / fix / restore actions
- [x] Partner options on add, edit, delete
- [x] Sync and revert on the details page
- [x] Sim-backend Playwright project
- [x] Acceptance tests E1–E7
- [x] Fix duplicate-key status bug in annotate
- [x] Duplicate badge and E8 regression test

## Verification
- [x] Acceptance tests D1–D7 green
- [x] Full regression (A1–A16) green
- [x] Rebuild container for user review
- [x] User review

## Release
- [x] Bump versions to 0.3.0
- [x] Tag v0.3.0
