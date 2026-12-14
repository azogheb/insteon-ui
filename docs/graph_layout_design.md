# Link-graph visuals — design (see graph_layout_todo.md for progress)

## Milestone
**v0.2.0 — link-graph visual overhaul.** The checkpoint before this work is tagged
`v0.1.0` (commit `2c0cf35`). Work happens on branch `feat/v0.2.0-graph-visuals`. The repo
has no remote, so the milestone lives here and in `graph_layout_todo.md` rather than in
a GitHub/GitLab milestone. `v0.2.0` is tagged — and `frontend/package.json` /
`backend/pyproject.toml` bumped to `0.2.0` — only after the user has reviewed every phase.

## Goal
Make the link graph readable at a glance on the real house (13 devices, keypads with
5 button rows, a hub linked to everything). Reduce edge crossings and overlap, make
link direction obvious without reading labels, and cut visual noise.

## Current implementation (as of v0.1.0)
- `src/lib/graph.js` — `buildDeviceNodes`: selected device fixed at (40, 220); every
  other visible device stacked in a column at x=560, `y = 40 + i*160`, in ALDB order.
- `src/components/DeviceNode.vue` — target handles on the LEFT, source handles on the
  RIGHT, one row per keypad button (Load=1, A=3, B=4, C=5, D=6). Title 34px, rows 28px,
  so a keypad node is ~204px tall.
- `buildLinkEdges`: default bezier edges, all `animated: true`, indigo = controller,
  teal = responder, text label `CTRL g3` / `RESP g1`, ids `e${i}` (index-based).
- `LinkGraphPage.vue` — visible devices = selected + linked + staged; the whole flow is
  remounted (`graphKey`) when the node/edge set changes.

## Problems (observed on the real data)
1. **Responder edges wrap around** the graph (device's right/out handle → selected
   node's left/in handle). The main source of crossings.
2. **Parallel edges overlap**: several records between the same handle pair (HUB has 27
   records; most devices have ≥2 records to the hub) draw on exactly the same path.
3. **Column order is ALDB order**, so keypad button edges cross each other.
4. **Column spacing (160px) is less than a keypad node's height (~204px)**, so stacked
   keypads overlap each other.
5. **No arrowheads**: direction is only colour plus label text.
6. **Every edge is animated**: 10–30 moving dashed lines is noisy and costs CPU.

## Option catalogue (milestone v0.2.0)
Numbering matches the proposal the user approved.

| # | Item | Phase |
|---|------|-------|
| 1 | Curved parallel edges + arrowheads | 1 |
| 2 | Direction filter: All / Controllers / Responders | 1 |
| 6 | Animate only selected/hovered edges | 1 |
| 7 | Order the column by keypad button row (+ fix overlap, problem 4) | 1 |
| 3 | Two-sided layout: controllers-of-selected left, controlled right | 2 |
| 4 | Bundle repeated same-pair links into one edge with a `×N` badge | 2 |
| 5 | De-emphasise hub/modem links (thin grey, or a node badge), toggleable | 2 |
| 8 | Hover highlighting: dim everything not connected to the hovered item | 3 |
| 9 | Human labels: button and scene names instead of `CTRL g4` | 3 |
| 10 | Show unsynced changes (added = green dashed, removed = red ghost) | 3 |
| 11 | Extras: "no hub link" badge, product-specific icons, legend | 3 |

Options considered earlier and kept out of the milestone:
- **Merge each ctrl+resp pair into one double-headed edge.** Rejected for now: it changes
  the edit UX (one click would have to choose between two records). #4 removes most of
  the clutter without that cost.
- **Radial layout.** Rejected: Vue Flow handles are fixed to the left/right sides, and
  keypads have per-button rows, so ring nodes would connect at awkward angles unless the
  handles were reworked. Overkill for 13 devices.

## Phase 1 — decisions

### #1 Curved parallel edges + arrowheads
- New custom edge type `link` (`src/components/LinkEdge.vue`) that renders Vue Flow's
  `BaseEdge` with a path computed by a **pure** function `linkPath()` in `graph.js`, so
  the geometry is unit-testable without a DOM.
- `linkPath({sx, sy, tx, ty, offset})` builds a cubic bezier. Control points are pushed
  horizontally out of the handles (`dx = max(|tx - sx| / 2, 60)`, which matches what the
  built-in bezier does for left/right handles), then both control points are shifted
  along the chord's normal by `offset`. It returns `{ path, labelX, labelY }`, with the
  label at the curve's t=0.5 point, so labels of parallel edges separate as well.
- **Bundle offsets.** `assignOffsets(edges)` groups edges by *unordered* node pair. Within
  a group, controllers come first, then responders. Each edge gets
  `offset = (i - (n - 1) / 2) * 28px`. Ctrl and resp edges of the same pair therefore end
  up on opposite sides of the centre line, as the original design asked.
- **Normal sign is canonical per pair.** It is computed from the pair sorted by node id,
  not from the edge's own direction. Otherwise a responder edge (reversed direction)
  would flip its normal and land on the same side as the controller edge it should be
  separated from.
- **Arrowheads.** Each edge sets `markerEnd: { type: MarkerType.ArrowClosed, color }` in
  its own colour. Vue Flow generates one `<marker>` per distinct colour and passes the
  `url(#…)` to the custom edge as the `markerEnd` prop.

### #2 Direction filter
- Pure `filterRecords(records, mode)` with modes `all | ctrl | resp`. The filter is
  applied to **records**, before nodes and edges are built, so devices reachable only
  through hidden edges disappear too. The node set and edge set stay consistent, and the
  existing `graphKey` remount keeps working. Staged palette devices are always shown.
- UI: a `q-btn-toggle` floating at the top-left of the canvas, with live counts
  (`All 9 · Controllers 6 · Responders 3`). The left rail's "N links" also reflects the
  filter (`6 of 9 links`).
- The chosen mode is remembered per browser in `localStorage`
  (`insteon-graph-filter`). It is a per-viewer convenience, so it is wrapped in
  try/catch and falls back to `all`.
- A selected edge that becomes hidden is deselected, so the properties pane never shows
  a link that isn't on the canvas.

### #6 Animation only where it means something
- `buildLinkEdges` no longer sets `animated`. Pure `decorateEdges(edges, {hovered,
  selected, focusNode})` marks an edge as *active* when it is the hovered edge, the
  selected edge, or touches the clicked (non-centre) node. Active edges get
  `animated: true` and stroke width 3. Idle edges are static, stroke width 2, opacity 0.85.
- Hover comes from Vue Flow's `@edge-mouse-enter` / `@edge-mouse-leave`.
- **Edge ids must be stable** for this, because the decorated edge array is replaced on
  every hover. They become
  `${c|r}:${ADDR}:${group}:${data3}#${n}`, where `n` disambiguates identical records.
  Index-based ids (`e${i}`) would also shift when the filter changes.
- **Pending (unsynced) edges are not animated in phase 1.** The fact behind this: the
  API's `RecordOut` has no per-record pending flag, only a per-device `pending` count. It
  is deferred to #10, which needs that flag.

### #7 Column order by handle row + no overlap
- Pure `handleRow(model, handleId)` maps a handle to its row index on the node
  (`in`/`out` → 0, keypad button `g` → 1 + its index in `KEYPAD_BUTTONS`).
- Pure `rankDevices(edges, selected, selectedModel)` returns name → sort key. The key is
  (mean row of the *selected* node's handles that device's edges attach to; responder
  share, so controller-only devices come before mixed ones before responder-only ones;
  name). Devices with no edges (staged) sort last. For a non-keypad selected device
  every row is 0, so the order degrades to controllers-first, then alphabetical: stable
  and predictable.
- `buildDeviceNodes(selected, devices, saved, rank)` stacks the column using real node
  heights (`nodeHeight(model) = 34 + rows * 28`) plus a 40px gap, instead of a fixed
  160px pitch. This fixes problem 4. The selected node is vertically centred on the
  column.
- Positions saved by dragging (`localStorage` `insteon-graph-layout`) still override
  the computed position per node, as today.

## Phase 1 review feedback (2026-12-13)
The user confirmed phase 1 works and looks better. They reported that **lines still
cross over device boxes**, and asked whether a better routing topology exists. Phase 2's
#3 is redesigned below in response. The cause, in phase 1's layout:
- Every edge runs from a right-side output to a left-side input. A responder edge
  (neighbour → selected) therefore leaves the neighbour's right side and must loop back
  across the whole graph to reach the selected node's left side. On the way it crosses
  the column's other nodes.
- Bundle offsets push the control points along the chord's normal. For long, steep
  chords the normal is almost horizontal, so bowed curves swing sideways into node boxes.

## Phase 2 — decisions

### Routing topology: three facing columns (#3, redesigned)
The link graph is always an **ego graph**: the selected device plus its direct
neighbours. No edge ever joins two neighbours. That structure allows a layout where
**no edge can pass behind a node, by construction**:
- **Three columns.** Left: devices that only *control* the selected device (its
  responder records). Middle: the selected device. Right: devices the selected device
  only controls. Devices linked **both ways** go to whichever side is shorter, which
  keeps the graph balanced (ties go right). Staged palette devices go to the bottom of
  the right column.
- **Handles face the centre.** A left-column node has its handles only on its right
  side; a right-column node only on its left side; the selected node has handles on both
  sides. There is one handle per row per side, with ids `l`, `r`, `l-<group>`,
  `r-<group>`. Every edge therefore joins two handles that face each other across an
  empty gap.
- **Direction comes from the arrow, not the handle.** Handles are all `type="source"`,
  and the flow runs in Vue Flow's `connection-mode="loose"`, so an edge may start or
  end at any handle. The fact this rests on: in loose mode Vue Flow resolves an edge's
  `targetHandle` among *both* the source and target handles of the node
  (`getHandle` / edge wrapper in `@vue-flow/core` 1.48). Drag-to-connect keeps its
  meaning: drag *from* the controller *to* the responder. `parseGroup` / `parseButton`
  already read the number after `-`, so `r-4` parses like `out-4` did.
- **Curves stay inside the gap.** `linkPath` now takes the handle sides and pushes each
  control point *out of its handle's side* by `dx = |tx - sx| / 2`. The two control
  points then share the gap's middle x, so the whole curve's x stays between the two
  handles (a cubic bezier lies inside its control polygon's hull). Bundle offsets shift
  the control points **vertically only**, so the separation never moves a curve sideways
  into a node. Mid-curve the line runs along its chord, so a vertical shift `v` only
  gives a perpendicular gap of `v·cos θ`. On steep links (HUB ↔ Bathroom Mirror
  measured 11px for a 28px offset) the shift is therefore scaled by `1/cos θ`, capped at
  3×, which keeps the visible gap roughly constant. Acceptance test A2 caught this.
- **Fixed column geometry.** Node width is fixed at 200px; text longer than that is
  truncated with an ellipsis. Columns sit at x = 0 / 440 / 880, leaving 240px gaps. Each
  side column is ordered by the phase-1 rank (mean row on the selected node), so the
  #7 crossing reduction still applies on both sides. The selected node is centred
  vertically against the taller column.
- **Rejected alternatives:**
  - *ELK (elkjs) layered layout with orthogonal routing.* It handles general graphs, but
    it is ~1.4 MB, asynchronous, and still needs port constraints tuned to stop lines
    crossing nodes. Our ego graph has a fixed shape, so a 40-line deterministic layout
    gives a stronger guarantee.
  - *Radial layout.* Rejected in the original design (keypad rows plus left/right
    handles), and that reasoning still holds.
  - *Orthogonal (step) edges in the gaps.* Clean for a few edges, but 9–27 parallel
    vertical segments in one gap merge visually. Curves with vertical offsets stay
    distinguishable.

### #4 Bundle repeated links
- Edges with the same (source, sourceHandle, target, targetHandle, kind, pending
  status) are merged into **one edge** carrying `data.records` (all its records) and
  `data.count`. The label gets a `×N` suffix.
- The properties pane shows a record picker when `count > 1`. The level/ramp editor and
  "Remove link" act on the chosen record (`selLink` computed in the page), so the edit
  UX is unchanged for single links.
- What remains after bundling is links on different rows, or opposite directions on the
  same row pair. Those still get phase 1's symmetric offsets, keyed by the *unordered
  handle pair* (node + handle at both ends) instead of the node pair.
- Edge ids stay stable: a bundle's id is its first record's id.

### #5 Hub links
- The hub is any device whose model is `2413U` / `2448A7` / `modem`. Edges to or from it
  are drawn thin (1.5px), slate grey, dashed (`4 4`), and their label is shown only when
  active. When the **selected** device *is* the hub, nothing is dimmed: every edge is a
  hub edge, so dimming would carry no information.
- A **Hub links** toggle next to the direction filter hides hub records entirely, so
  the hub node drops out too. It is remembered per browser (`insteon-graph-hub`), like
  the filter.

## Phase 3 — decisions

### #8 Hover highlighting
- Hovering an edge highlights it and its two nodes. Hovering a node highlights the node,
  its edges, and the other end of each of those edges. Everything else fades (edges to
  opacity 0.12, nodes to 0.35).
- Edge fading goes through `decorateEdges` (edges already re-render on hover). **Node
  fading is done with a generated `<style>` rule keyed on `data-id`**, not by changing the
  `nodes` array. Changing that array on hover would make Vue Flow re-sync nodes and
  re-measure their handles, which causes flicker and churn.

### #9 Human labels
- **Idle label (short):** the controller's button name when the controller is a keypad
  (`Load`, `A`–`D`). When the controller is the hub and a scene uses that group, the
  scene's name. Otherwise `g<group>`. Plus `×N` for bundles. Hub edges have no idle label.
- **Active label (hover or selected):** the full sentence, e.g.
  `Hall Keypad A → Kitchen Keypad (B)`. The `(…)` is the responder's button when the
  responder is a keypad.
- Scenes come from the existing `/api/scenes` (scene `group` = modem group).

### #10 Unsynced changes
- **Backend.** `worktree.annotate(working, baseline)` tags each working record with
  `status: added | modified | null` and returns the baseline links missing from the
  working copy as `removed` records. `working_records()` returns `records` with
  `status` plus a new `removed` list. This is additive: existing clients ignore the new
  fields.
- **Frontend.**
  - Added and modified edges are dashed and keep their colour.
  - Removed edges are drawn as a faint red dashed ghost labelled `removed`. Clicking one
    explains that the link is deleted on the next Sync and that *Revert this device*
    restores it. Removed edges are not editable.
  - Pending edges (added, modified or removed) **animate**, which closes the phase-1
    deferral: moving lines now mean "not written to the device yet".
  - Removed ghosts don't count towards the filter counts.

### #11 Extras
- **"No hub link" badge, instead of "unreachable".** The fact this rests on: the
  backend keeps no reachability or last-heard state, and adding it would mean either
  probing devices (radio traffic) or a "last heard" that is empty after every restart.
  What the data *can* say reliably is that a device's own link database (once loaded)
  has no record pointing at the hub. Then the hub can't hear that device's button
  presses, which is exactly China Cabinet's situation after it was unlinked. The page
  loads every device's offline working copy (one cheap `GET` each, no hardware) to
  compute this. The badge is skipped for the hub itself and for devices not loaded yet.
- **Product icons** come from `product` (more specific than the functional `model`):
  - 2477D: lightbulb
  - 2477S: toggle_on
  - 2487S / 2334-232: dialpad
  - 2442-222 micro dimmer: tune
  - 2474D in-line dimmer: cable
  - 2456D3 LampLinc: emoji_objects
  - 2413U: router
- **Legend:** a small collapsible card at the bottom-right of the canvas listing
  "controls this device", "this device controls", hub link, unsynced and removed. It
  **starts collapsed**, because open it covers the lower-right nodes. Its state is
  remembered per browser (`insteon-graph-legend`).

### Label placement (added during phase 2–3 acceptance)
- **Labels sit at the end of the line that fewer links share**, at t = 0.22 or 0.78,
  and in the middle only when both ends are equally shared. With every label at t = 0.5,
  A2 showed labels stacking where many links share one handle: the six Kitchen Keypad
  buttons fanning into the HUB, and the HUB's two-way neighbours. The selected node's
  handles are almost always the busy end, so labels move out towards the neighbours,
  where they are naturally spread apart.
- **Exception:** a link with a non-zero offset (controller and responder on the same
  handle pair) keeps its label in the middle. The offset separates the two lines there
  by design. Near an end, the same shift pushed the label onto the next row's label
  (A2: Kitchen Keypad Load ↔ HUB).
- **Greedy collision avoidance (`placeLabels`).** End-preference rules alone kept moving
  the collision elsewhere: in the HUB view, two-way neighbours' mid-curve labels met
  near the HUB. graph.js knows every node's position and handle row, so it computes
  each handle's flow coordinate (`handlePoint`, the same geometry `DeviceNode` renders).
  It also estimates each label's box: 6.6px per character + 10px wide, 18px tall.
  Then, offset links first (they are the most constrained), each label tries its
  preferred `t` and then the nearest of 11 candidates along its curve. It keeps the
  first spot that overlaps neither a node nor an already-placed label. If nothing fits,
  the preferred spot is kept. Only idle (short) labels are placed this way. The
  full-sentence label shows on hover, when everything else is faded anyway.
- A2 was tightened to what readability needs:
  - Links on the **same handle pair** keep their midpoints at least 12px apart.
  - **No two visible labels overlap by more than 15%** of the smaller label.

## Phase 4 — review fixes (user review of phases 2–3, 2026-12-13)
The user reported that link labels were confusing on Kitchen Keypad, and that links
"pin" to one column of dots instead of snapping to the closest one.

### Handle side follows actual positions (snap to the closest dot)
- **The problem.** In phases 2–3 a link's handle side came from the neighbour's
  *initial column* (`assignSides`). A neighbour dragged across the selected node kept
  its old side, so its links attached to the far dots and cut back across the graph.
  Only the selected node showed two columns of dots, so it was unclear why a link used
  one side or the other.
- **The fix.** For each link, each end uses the side facing the other node, judged by
  the two nodes' horizontal centres (`facingSide`). Positions come from the computed
  layout, overridden by saved positions and **live drag positions**
  (`@node-drag`). Links therefore switch sides as a node is dragged across, not only on
  drop. The initial three-column layout is unchanged. Only the side choice became
  dynamic.
- **Every node now has dots on both sides**, so any neighbour can be placed anywhere.
  **Dots with no link attached are hidden** with a generated CSS rule keyed on
  `data-nodeid` / `data-handleid`. They reappear (faintly) while hovering a node, so
  drag-to-connect still works. This is done in CSS, like the hover fading, so the
  `nodes` array isn't rebuilt.
- **Breaking the dependency cycle.** Edges now need node positions, and node order
  needs a rank. The rank is computed from the records (`rankRecords`: the row on the
  selected node, from group or button number), not from the edges. Row numbers don't
  depend on side.

### Labels only when they add information
- **The problem.** The phase-3 idle label repeated the keypad button name. That name is
  already printed on the node row the link attaches to. Two-way pairs showed two
  labels side by side, and non-keypad controllers produced meaningless `g1` tags
  (`new g1`).
- **Idle labels now appear only for:**
  - `×N` (bundles)
  - `new` / `edited` / `removed` (unsynced)
  - a scene name (hub controller whose group is a scene)
  These combine, e.g. `new ×2`. Plain links have no idle label. The full sentence
  (`Kitchen Sink g1 → Kitchen Keypad (B)`) still shows on hover or when selected, and
  the properties pane shows everything.
- `placeLabels` stays. With far fewer labels it rarely has to move one.

### Acceptance (phase 4)
- **A12 (revised).** Idle labels exist only for bundles, pending links or scenes, and
  never just repeat a button name. Hover still shows the full sentence.
- **A15 Snap to the closest dot.** Dragging a right-column neighbour to the far left
  of the selected node moves its links to the selected node's *left* dots and to the
  neighbour's *right* dots. A7 then still holds for that pair.
- **A16 Unused dots hidden.** Handles with no link are invisible (opacity 0), and used
  ones are visible. Hovering a node shows its unused handles.

## Files touched
- `frontend/src/lib/graph.js` — `linkPath`, `assignOffsets`, `filterRecords`,
  `decorateEdges`, `handleRow`, `nodeHeight`, `rankDevices`; `buildDeviceNodes` /
  `buildLinkEdges` updated.
- `frontend/src/components/LinkEdge.vue` — new custom edge.
- `frontend/src/pages/LinkGraphPage.vue` — filter toggle, hover/selection wiring,
  `edge-types`, rank passed to node builder.
- `frontend/test/graph.test.js` — unit tests for every pure function above.
- `frontend/e2e/*` + `frontend/playwright.config.js` — acceptance tests (below).
- `frontend/package.json` — `@playwright/test@1.63.0` dev dependency, `test:e2e` script.

## Acceptance testing
Two layers:
- **Unit (Vitest)**: the pure geometry, filtering, ranking and decoration functions.
- **Acceptance (Playwright, Chromium)**: drives the real built SPA (`vite preview`) in a
  browser and asserts on the rendered SVG/DOM. All `/api` calls are answered by
  `page.route` from `e2e/fixtures/house.json`, a snapshot of the real house's devices
  and ALDB working copies taken from the running backend on 2026-12-13. The WebSocket is
  left unanswered (the store reconnects quietly). This keeps tests deterministic and
  needs no hub or backend.
- Playwright is pinned to **1.63.0** because its Chromium build (1243) is already in
  `~/.cache/ms-playwright`, so no browser download is needed on this machine.

Acceptance criteria (each is one Playwright test):
- **A1 Arrowheads:** every rendered link edge has a `marker-end` that resolves to an
  existing `<marker>`.
- **A2 Parallel separation:** any two edges between the same node pair have label
  midpoints at least 12px apart (HUB → its many hub records; Kitchen Keypad ↔ Hall
  Keypad ctrl+resp pair).
- **A3 Filter:** the edge count equals the fixture's record count for All, controller
  count for Controllers, responder count for Responders. Devices with no visible edge
  disappear. The choice survives a reload.
- **A4 Animation:** after load no edge is animated. Hovering an edge animates exactly
  that edge. A clicked edge stays animated after the mouse leaves. Clicking the pane
  stops all animation.
- **A5 Ordering + no overlap:** with Kitchen Keypad selected, the column's nodes are in
  non-decreasing order of the keypad row they connect to, and no two node bounding boxes
  intersect.
- **A6 Handle alignment:** every edge path starts and ends within 3px of the centre of
  its source and target handle elements.

Acceptance criteria for phases 2–3 (Playwright, same harness):
- **A7 No line crosses a node:** for every edge, sampled points along the path (every
  4px) never fall inside any node's box other than the edge's own two nodes' handle
  zones, on Kitchen Keypad, Hall Keypad and HUB.
- **A8 Facing columns:** controller-only neighbours are left of the selected node,
  controlled-only neighbours are right of it, and every handle that an edge uses faces
  the selected node.
- **A9 Bundles:** HUB → Bedrooms Hall (3 controller records on the same handles)
  renders as one edge labelled `×3`. Clicking it shows a 3-entry record picker.
- **A10 Hub links:** with Kitchen Keypad selected, hub edges are dashed grey. The Hub
  toggle removes them and the HUB node, and the setting survives a reload.
- **A11 Hover highlight:** hovering a neighbour fades every unrelated node and edge.
  Leaving restores them.
- **A12 Labels:** idle labels are button or scene names (no `CTRL`/`RESP`). Hovering
  shows the full sentence.
- **A13 Pending:** with a fixture that has one added, one modified and one removed
  record, the added and modified edges are dashed and animated, and a red `removed`
  ghost is drawn.
- **A14 Extras:** China Cabinet shows the "no hub link" badge, the micro dimmers use the
  `tune` icon, and the legend is visible.

## Deploy
- **Docker build fix (found while deploying phase 1).** The Dockerfile copied only
  `frontend/package.json` and ran `npm install`, so every build re-resolved dependencies
  from scratch. As of 2026-12-13 that fails with npm's `Cannot read properties of null
  (reading 'edgesOut')` resolver bug, for the v0.1.0 `package.json` as well, so the
  break is not caused by this work. Fixed by copying `package-lock.json` and using
  `npm ci`, which is also the correct practice for reproducible images.
- `npm --prefix frontend test && npm --prefix frontend run test:e2e`, then
  `docker compose up -d --build` in `insteon-ui/`.
- Blast radius: frontend only. No backend, API or data-file change. The app stays in
  its read-only safe mode. Rollback: `git checkout v0.1.0 && docker compose up -d --build`.

## Verification (phases 2–3)
1. Backend pytest green, including the new `annotate` tests. Vitest green. Playwright
   A1–A14 green (A5 and A6 updated for the facing columns).
2. Live app: no line passes behind a device on Kitchen Keypad, Hall Keypad or HUB.
3. HUB view: repeated links show as `×N`. Toggling hub links off on a keypad view
   removes the hub.
4. Hovering a device fades the rest. Labels read as buttons and scenes.
5. Making an offline edit (without syncing) shows a dashed, moving edge. Revert clears it.
6. China Cabinet shows "no hub link".

## Verification (phase 1)
1. Vitest green; Playwright A1–A6 green.
2. Live app, Kitchen Keypad: arrowheads visible; the Hall Keypad ctrl and resp edges bow
   apart.
3. HUB selected: its parallel records fan out instead of stacking on one line.
4. Filter toggle hides and shows edges and nodes; counts match the left rail.
5. Nothing moves until you hover or click an edge or a device.
6. Keypad nodes no longer overlap, and button edges cross less than in v0.1.0.
7. Dragging a node, then reloading, keeps its position; "Reset layout" restores the new
   default ordering.
