# Link-graph layout — design (see graph_layout_todo.md for progress)

## Goal
Reduce edge crossings/clutter in the link graph, especially when a device pair has
BOTH a controller and a responder link (the common, confusing case).

## Current implementation (src/lib/graph.js + DeviceNode.vue)
- Layout: selected device fixed far-left (x:40); every other device stacked in a
  column on the right (x:560, y = 40 + i*160), in ALDB order.
- Handles: each node has TARGET (input) handles on its LEFT, SOURCE (output) handles
  on its RIGHT — one row per keypad button.
- Edges (all animated, indigo=controller, teal=responder, text label):
  - controller: `selected.right(out) → device.left(in)` — short, clean.
  - responder: `device.right(out) → selected.left(in)` — must wrap around the whole
    graph because the source handle is on the device's far side and the target handle
    is on the selected node's far side.

## Why it's messy
1. **Responder edges wrap around** (right-of-graph → far-left target). This is the #1
   source of crossings.
2. **Parallel ctrl+resp edges overlap** — same endpoints, same path, drawn on top of
   each other; hard to tell apart or click.
3. **Column order is ALDB order**, not crossing-minimising.
4. No arrowheads — direction is only conveyed by colour + a text label.

## Options

### A. Directional two-column layout (fixes the wrap)
Put devices the selected **controls** on the RIGHT (as today) and devices that
**control the selected** (responder records) on the LEFT. Selected in the middle.
- controller: `sel.right → rightDevice.left` ✅ short
- responder: `leftDevice.right → sel.left` ✅ short, NO wrap
- Bidirectional devices (both ctrl+resp) appear on the right and use a second input
  handle added to the selected node's right side, with the resp edge bowed (see B).
- Effort: medium. Biggest structural win; kills the wrap.

### B. Curved parallel edges + arrowheads (fixes overlap)
Render each edge as a bezier that bows; ctrl and resp between the same pair bow in
OPPOSITE directions so they never overlap. Add `markerEnd` arrowheads so direction is
obvious without reading the label. Works with any layout.
- Effort: low. High clarity-per-effort. Compose with A.

### C. Bidirectional edge merge
Collapse a ctrl+resp pair between two devices into ONE edge with arrowheads on both
ends and a combined label (`g1 ctrl+resp`); clicking it offers a choice of which
record to edit. Fewest lines on screen.
- Effort: medium. Trades per-edge directness for density; changes the edit UX.

### D. Radial hub layout
Selected device centred; linked devices on a ring around it. Short spokes, few
crossings. But Vue Flow handles are fixed to L/R sides (and keypads have per-button
rows), so ring nodes not left/right of centre would connect at awkward angles unless
we add top/bottom handles or switch to floating edges — significant rework.
- Effort: high. Best for very dense graphs; overkill now.

### E. Direction filter toggle (declutter switch)
A segmented control above the graph: **All / Controllers / Responders**. Instantly
halves the visible edges. Cheap, complements any option.
- Effort: low.

## Recommendation
**B + E now, A next** — curved/arrowed parallel edges and a direction filter are cheap
and immediately de-spaghetti the view; the directional two-column layout then removes
the wrap-around entirely. Defer C/D unless still cluttered after A/B/E.

## Files to touch
- `frontend/src/lib/graph.js` — node placement (A), edge curvature/markers (B).
- `frontend/src/components/DeviceNode.vue` — optional right-side input handle for A.
- `frontend/src/pages/LinkGraphPage.vue` — filter toggle (E); edge-type/marker wiring.
- `frontend/src/lib/graph.test?` — add unit tests for placement + edge routing.

## Verification
1. A pair with both ctrl+resp shows two clearly separated, arrowed lines.
2. No responder edge wraps around a node.
3. Filter toggle hides/shows the right edges; counts match.
4. Keypad per-button handles still line up.
5. Vitest green.
