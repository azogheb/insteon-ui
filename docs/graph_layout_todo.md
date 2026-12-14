# Link-graph visuals — todo (see graph_layout_design.md for detail)

Milestone: **v0.2.0** (checkpoint `v0.1.0`, branch `feat/v0.2.0-graph-visuals`)

## Phase 0 — checkpoint & setup
- [x] Commit v0.1.0 checkpoint and tag it
- [x] Branch feat/v0.2.0-graph-visuals
- [x] Capture real-house fixture for acceptance tests
- [x] Add Playwright harness (config, API mocks, npm script)

## Phase 1 — clarity basics (#1, #2, #6, #7)
- [x] #1 Custom link edge with offset bezier path
- [x] #1 Per-pair bundle offsets, ctrl/resp on opposite sides
- [x] #1 Arrowheads in edge colour
- [x] #2 Record filter All / Controllers / Responders
- [x] #2 Canvas toggle with counts, remembered per browser
- [x] #6 Stable edge ids
- [x] #6 Animate only hovered / selected / focused-node edges
- [x] #7 Rank column by keypad handle row
- [x] #7 Height-aware stacking, centred selected node
- [x] Unit tests for all new pure functions
- [x] Acceptance tests A1–A6 green
- [x] Rebuild container for user review
- [x] User review of phase 1

## Phase 2 — structure (#3, #4, #5)
- [x] #3 Three facing columns with side assignment
- [x] #3 Centre-facing handles, loose connection mode
- [x] #3 Gap-bounded curves with vertical offsets
- [x] #3 Steepness-scaled offsets
- [x] #3 Fixed node width, column geometry
- [x] #4 Merge identical-handle links into ×N edges
- [x] #4 Record picker in properties pane
- [x] #5 Dim hub edges unless hub is selected
- [x] #5 Hub links toggle, remembered per browser

## Phase 3 — polish (#8–#11)
- [x] #8 Edge and node hover highlighting
- [x] #9 Short idle labels, full active labels, scene names
- [x] #9 Label placement at the less-shared end
- [x] #9 Greedy label collision avoidance
- [x] #10 Backend annotate + removed records
- [x] #10 Backend tests
- [x] #10 Pending and removed edge styling
- [x] #11 No-hub-link badge
- [x] #11 Product icons
- [x] #11 Legend

## Phase 2–3 verification
- [x] Unit tests for new pure functions
- [x] Acceptance tests A1–A14 green
- [x] Rebuild container for user review
- [x] User review of phases 2–3

## Phase 4 — review fixes
- [x] Facing side per link from live node positions
- [x] Rank from records (break edge/node cycle)
- [x] Dots on both sides of every node
- [x] Hide unused dots, show on node hover
- [x] Idle labels only for ×N, pending, scenes
- [x] Unit tests updated
- [x] Acceptance A12 revised, A15, A16
- [x] Rebuild container for user review
- [x] User review of phase 4

## Release
- [x] Bump versions to 0.2.0
- [x] Tag v0.2.0
