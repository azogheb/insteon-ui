// Pure helpers to turn devices + a selected device's ALDB into a wiring graph.
// Framework-free so it can be unit-tested without mounting components.
// See docs/graph_layout_design.md (v0.2.0) for the reasoning behind each piece.
//
// Topology: the graph is an ego graph (selected device + direct neighbours), laid
// out in three facing columns. Neighbours that control the selected device sit on
// the left, devices it controls on the right; every handle faces the centre, so
// every edge crosses one empty gap and can never pass behind a node.
import { describeRecord, isKeypad, KEYPAD_BUTTONS } from './insteon'

export const COLORS = { ctrl: '#6366f1', resp: '#14b8a6', hub: '#94a3b8', removed: '#ef4444' }
export const NODE_TITLE = 34
export const NODE_ROW = 28
export const NODE_WIDTH = 200
export const COL_X = { left: 0, center: 440, right: 880 }
export const TOP = 40
export const GAP = 40
export const BUNDLE_SPREAD = 28

const HUB_MODELS = new Set(['2413U', '2448A7', 'modem'])
export const isHubModel = (model) => HUB_MODELS.has(model)

export function activeRecords(aldb) {
  return (aldb?.records || []).filter((r) => r.is_valid)
}

export function withNames(records, addrToName) {
  return records.map((r) => ({ ...r, name: addrToName[r.addr.toUpperCase()] || r.addr }))
}

// --- filters (#2 direction, #5 hub) ---------------------------------------------
export const FILTER_MODES = ['all', 'ctrl', 'resp']

export function filterRecords(records, mode) {
  if (mode === 'ctrl') return records.filter((r) => r.is_controller)
  if (mode === 'resp') return records.filter((r) => !r.is_controller)
  return records
}

// Drop records pointing at a hub. `hubAddrs` holds upper-cased addresses.
export function filterHub(records, show, hubAddrs) {
  if (show) return records
  return records.filter((r) => !hubAddrs.has(r.addr.toUpperCase()))
}

// --- handles ------------------------------------------------------------------------
// One handle per row per side: 'l' / 'r' for the Device row, 'l-<g>' / 'r-<g>' for
// a keypad button row. parseGroup/parseButton read the number after '-'.
export function sideHandle(side, keypad, group) {
  return keypad && KEYPAD_BUTTONS.some((b) => b.value === group) ? `${side}-${group}` : side
}

// Row index of a handle on its node: 0 = Device row, then KEYPAD_BUTTONS order.
export function handleRow(handle) {
  const g = Number(String(handle || '').split('-')[1])
  if (!Number.isFinite(g)) return 0
  const i = KEYPAD_BUTTONS.findIndex((b) => b.value === g)
  return i < 0 ? 0 : i + 1
}

function buttonOf(handle) {
  const g = Number(String(handle || '').split('-')[1])
  return KEYPAD_BUTTONS.find((b) => b.value === g)?.label || null
}

export function nodeHeight(model) {
  const rows = 1 + (isKeypad(model) ? KEYPAD_BUTTONS.length : 0)
  return NODE_TITLE + rows * NODE_ROW
}

// --- #3 side assignment -----------------------------------------------------------
// Controller-only neighbours (only responder records point at them) go left,
// controlled-only go right, two-way neighbours fill the shorter side (ties right).
export function assignSides(records) {
  const kinds = new Map()
  for (const r of records) {
    const k = kinds.get(r.name) || { ctrl: false, resp: false }
    if (r.is_controller) k.ctrl = true
    else k.resp = true
    kinds.set(r.name, k)
  }
  const sides = new Map()
  const count = { left: 0, right: 0 }
  const mixed = []
  kinds.forEach((k, name) => {
    if (k.ctrl && k.resp) return mixed.push(name)
    const side = k.ctrl ? 'right' : 'left'
    sides.set(name, side)
    count[side] += 1
  })
  mixed.sort((a, b) => a.localeCompare(b)).forEach((name) => {
    const side = count.left < count.right ? 'left' : 'right'
    sides.set(name, side)
    count[side] += 1
  })
  return sides
}

// Side of node `a` that faces node `b`, judged by horizontal centres ('r' on a tie).
// Links snap to the facing dots wherever the nodes are, including mid-drag.
export function facingSide(a, b) {
  return b.x + NODE_WIDTH / 2 >= a.x + NODE_WIDTH / 2 ? 'r' : 'l'
}

// Column ranking from the records themselves (not the edges, which now depend on
// node positions): mean row of the selected node's handle each neighbour uses, and
// its share of responder records.
export function rankRecords(records, selectedModel) {
  const selKp = isKeypad(selectedModel)
  const acc = new Map()
  for (const r of records) {
    const row = handleRow(sideHandle('x', selKp, r.is_controller ? r.group : r.data[2]))
    const a = acc.get(r.name) || { sum: 0, n: 0, resp: 0 }
    a.sum += row
    a.n += 1
    if (!r.is_controller) a.resp += 1
    acc.set(r.name, a)
  }
  const rank = new Map()
  acc.forEach((a, name) => rank.set(name, { row: a.sum / a.n, resp: a.resp / a.n }))
  return rank
}

// --- #1/#3 edge geometry -------------------------------------------------------------
const r2 = (v) => Math.round(v * 100) / 100
const outward = (pos) => (pos === 'left' ? -1 : 1)

// Cubic bezier whose control points leave each handle on its own side by half the
// horizontal span, so both meet at the gap's middle x and the curve stays inside
// the gap. `offset` shifts the control points vertically only (never sideways into
// a node). At t=0.5 the curve runs along the chord, so a vertical shift v gives a
// perpendicular gap of v·cos(chord angle); scaling by 1/cos (capped at 3×) keeps
// the visible gap ≈ `offset` on steep links. The 4/3 makes the t=0.5 point — where
// the label sits — move by exactly the scaled offset.
export const MAX_STEEP_SCALE = 3
export function steepScale(sx, sy, tx, ty) {
  const cx = Math.abs(tx - sx)
  const len = Math.hypot(tx - sx, ty - sy)
  return cx === 0 ? MAX_STEEP_SCALE : Math.min(len / cx, MAX_STEEP_SCALE)
}
export function linkPath({ sx, sy, tx, ty, sourcePos = 'right', targetPos = 'left', offset = 0, labelT = 0.5 }) {
  const dx = Math.max(Math.abs(tx - sx) / 2, 30)
  const oy = offset * steepScale(sx, sy, tx, ty) * (4 / 3)
  const c1x = sx + outward(sourcePos) * dx
  const c1y = sy + oy
  const c2x = tx + outward(targetPos) * dx
  const c2y = ty + oy
  const t = labelT
  const u = 1 - t
  const at = (p0, p1, p2, p3) => u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3
  return {
    path: `M${r2(sx)},${r2(sy)} C${r2(c1x)},${r2(c1y)} ${r2(c2x)},${r2(c2y)} ${r2(tx)},${r2(ty)}`,
    labelX: r2(at(sx, c1x, c2x, tx)),
    labelY: r2(at(sy, c1y, c2y, ty)),
  }
}

// Where along its curve each edge's label sits. Labels at the middle stack up when
// several edges share an endpoint (the selected node's handles are shared by many),
// so put each label near the end whose handle fewer edges use; the middle only when
// both ends are equally shared. Edges on the same handle pair (non-zero offset)
// keep their label in the middle, where the offset separates them by design.
export const LABEL_T = { source: 0.22, middle: 0.5, target: 0.78 }
export function assignLabelPositions(edges) {
  const uses = new Map()
  const bump = (k) => uses.set(k, (uses.get(k) || 0) + 1)
  for (const e of edges) {
    bump(`${e.source}\u0001${e.sourceHandle}`)
    bump(`${e.target}\u0001${e.targetHandle}`)
  }
  return edges.map((e) => {
    const src = uses.get(`${e.source}\u0001${e.sourceHandle}`)
    const tgt = uses.get(`${e.target}\u0001${e.targetHandle}`)
    // offset links are designed to separate at the middle; near an end their shift
    // would push the label onto the neighbouring row's label
    const labelT = e.data.offset ? LABEL_T.middle
      : src < tgt ? LABEL_T.source : tgt < src ? LABEL_T.target : LABEL_T.middle
    return { ...e, data: { ...e.data, labelT } }
  })
}

// Spread edges that join the same two handles (in either direction) symmetrically
// around 0, controllers first.
export function assignOffsets(edges) {
  const groups = new Map()
  edges.forEach((e, idx) => {
    const key = [`${e.source}\u0001${e.sourceHandle}`, `${e.target}\u0001${e.targetHandle}`].sort().join('\u0000')
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push({ e, idx })
  })
  const out = edges.slice()
  groups.forEach((list) => {
    list.sort((a, b) => (b.e.data.controller - a.e.data.controller) || a.idx - b.idx)
    const n = list.length
    list.forEach(({ e, idx }, i) => {
      out[idx] = { ...e, data: { ...e.data, offset: (i - (n - 1) / 2) * BUNDLE_SPREAD } }
    })
  })
  return out
}

// --- #9 labels ---------------------------------------------------------------------
function controllerTag(model, handle, group, sceneName) {
  if (sceneName) return `"${sceneName}"`
  return (isKeypad(model) && buttonOf(handle)) || `g${group}`
}

// --- #1/#4/#5/#9/#10 edges --------------------------------------------------------------
// ctx: { selected, selectedModel, records, removed, addrToName, modelByAddr,
//        positions, sides, sceneNames }. sceneNames: {"<controller addr>|<group>": name}. Records are named (withNames). Removed
// records are the baseline links the next sync deletes; they become ghost edges.
// `positions` (name -> {x, y}) picks each end's facing side; without a position the
// neighbour's column from `sides` decides.
export function buildLinkEdges(ctx) {
  const { selected, selectedModel, addrToName, modelByAddr, positions = new Map(), sides = new Map(), sceneNames = {} } = ctx
  const addrOf = Object.fromEntries(Object.entries(addrToName).map(([a, n]) => [n, a.toUpperCase()]))
  const sceneName = (controllerName, group) => sceneNames[`${addrOf[controllerName] || controllerName}|${group}`]
  const selKp = isKeypad(selectedModel)
  const selIsHub = isHubModel(selectedModel)
  const all = [...(ctx.records || []), ...(ctx.removed || []).map((r) => ({ ...r, status: 'removed' }))]
  const bundles = new Map()
  for (const r of all) {
    const key = r.addr.toUpperCase()
    const linked = addrToName[key] || r.addr
    const linkedModel = modelByAddr[key]
    const linkedKp = isKeypad(linkedModel)
    const pSel = positions.get(selected)
    const pNb = positions.get(linked)
    let selSide
    let nbSide
    if (pSel && pNb) {
      selSide = facingSide(pSel, pNb)
      nbSide = facingSide(pNb, pSel)
    } else {
      const side = sides.get(linked) || 'right'
      selSide = side === 'left' ? 'l' : 'r'
      nbSide = side === 'left' ? 'r' : 'l'
    }
    const ctrl = r.is_controller
    const source = ctrl ? selected : linked
    const target = ctrl ? linked : selected
    const sourceHandle = ctrl ? sideHandle(selSide, selKp, r.group) : sideHandle(nbSide, linkedKp, r.group)
    const targetHandle = ctrl ? sideHandle(nbSide, linkedKp, r.group) : sideHandle(selSide, selKp, r.data[2])
    const status = r.status || null
    const bkey = [source, sourceHandle, target, targetHandle, ctrl ? 'c' : 'r', status || ''].join('\u0000')
    const id = `${ctrl ? 'c' : 'r'}:${key}:${r.group}:${r.data?.[2] ?? 0}${status === 'removed' ? ':x' : ''}`
    if (!bundles.has(bkey)) {
      bundles.set(bkey, {
        base: id, source, target, sourceHandle, targetHandle, ctrl, status, linked,
        linkedModel, hub: !selIsHub && isHubModel(linkedModel), records: [],
      })
    }
    bundles.get(bkey).records.push(r)
  }

  const seen = new Map()
  const edges = [...bundles.values()].map((b) => {
    const n = seen.get(b.base) || 0
    seen.set(b.base, n + 1)
    const color = b.status === 'removed' ? COLORS.removed : b.hub ? COLORS.hub : b.ctrl ? COLORS.ctrl : COLORS.resp
    const style = { stroke: color, strokeWidth: b.hub ? 1.5 : 2, opacity: b.status === 'removed' ? 0.55 : 0.85 }
    if (b.status === 'removed') style.strokeDasharray = '3 5'
    else if (b.status) style.strokeDasharray = '6 4'
    else if (b.hub) style.strokeDasharray = '4 4'

    const first = b.records[0]
    const ctrlName = b.source
    const respName = b.target
    const ctrlModel = b.ctrl ? selectedModel : b.linkedModel
    const respModel = b.ctrl ? b.linkedModel : selectedModel
    const tags = [...new Set(b.records.map((r) =>
      controllerTag(ctrlModel, b.sourceHandle, r.group, sceneName(ctrlName, r.group))))]
    const count = b.records.length
    // idle label only when it adds information: the button name is already printed
    // on the node row the link attaches to (phase 4)
    const scenes = [...new Set(b.records.map((r) => sceneName(ctrlName, r.group)).filter(Boolean))]
    const short = [
      b.status === 'removed' ? 'removed' : b.status === 'added' ? 'new' : b.status === 'modified' ? 'edited' : '',
      scenes.length ? scenes.map((n) => `"${n}"`).join(', ') : '',
      count > 1 ? `×${count}` : '',
    ].filter(Boolean).join(' ')
    const respBtn = isKeypad(respModel) ? buttonOf(b.targetHandle) : null
    const full = `${ctrlName} ${tags.join(', ')} → ${respName}${respBtn ? ` (${respBtn})` : ''}`
      + (count > 1 ? ` ×${count}` : '')
      + (b.status ? ` · ${b.status === 'added' ? 'new, not synced' : b.status === 'modified' ? 'edited, not synced' : 'removed on next sync'}` : '')

    return {
      id: `${b.base}#${n}`,
      type: 'link',
      source: b.source,
      target: b.target,
      sourceHandle: b.sourceHandle,
      targetHandle: b.targetHandle,
      animated: false,
      markerEnd: { type: 'arrowclosed', color, width: 18, height: 18 },
      style,
      data: {
        controller: b.ctrl,
        status: b.status,
        hub: b.hub,
        count,
        records: b.records,
        record: first,
        group: first.group,
        addr: first.addr,
        linked: b.linked,
        desc: describeRecord(first),
        summary: `${selected} ${b.ctrl ? 'controls' : 'responds to'} ${b.linked}`,
        labelShort: short,
        labelFull: full,
        baseStyle: style,
      },
    }
  })
  return assignLabelPositions(assignOffsets(edges))
}

// --- #7 column ordering (rank from rankRecords) ---------------------------------
function compareRanked(rank) {
  return (a, b) => {
    const ra = rank.get(a.name)
    const rb = rank.get(b.name)
    if (!ra || !rb) return (ra ? 0 : 1) - (rb ? 0 : 1) || a.name.localeCompare(b.name)
    return ra.row - rb.row || ra.resp - rb.resp || a.name.localeCompare(b.name)
  }
}

function deviceNode(d, position, side, flags) {
  return {
    id: d.name,
    type: 'device',
    position,
    data: {
      label: d.name,
      address: d.address,
      model: d.model,
      product: d.product || null,
      isCenter: side === 'center',
      isKeypad: isKeypad(d.model),
      buttons: KEYPAD_BUTTONS,
      side,
      handleSides: ['l', 'r'], // every node can be dragged anywhere; links pick the facing dots
      noHubLink: !!flags?.noHubLink?.has(d.name),
    },
  }
}

// opts: { sides, rank, saved, noHubLink }. Each side column is stacked by real node
// height and ordered by rank; the selected node is centred against the taller
// column. A saved (dragged) position overrides the computed one.
export function buildDeviceNodes(selected, devices, opts = {}) {
  const { sides = new Map(), rank = new Map(), saved = {}, noHubLink = new Set() } = opts
  const sel = devices.find((d) => d.name === selected)
  if (!sel) return []
  const at = (name, def) => saved[name] || def
  const cols = { left: [], right: [] }
  devices.filter((d) => d.name !== selected)
    .forEach((d) => cols[sides.get(d.name) === 'left' ? 'left' : 'right'].push(d))
  const nodes = []
  const heights = {}
  for (const side of ['left', 'right']) {
    let y = TOP
    for (const d of cols[side].sort(compareRanked(rank))) {
      nodes.push(deviceNode(d, at(d.name, { x: COL_X[side], y }), side, { noHubLink }))
      y += nodeHeight(d.model) + GAP
    }
    heights[side] = cols[side].length ? y - GAP - TOP : 0
  }
  const tallest = Math.max(heights.left, heights.right)
  const selY = TOP + Math.max(0, Math.round((tallest - nodeHeight(sel.model)) / 2))
  return [deviceNode(sel, at(sel.name, { x: COL_X.center, y: selY }), 'center', { noHubLink }), ...nodes]
}

// --- label collision avoidance ------------------------------------------------------------
// Handle centre in flow coordinates, from the same geometry DeviceNode renders.
export function handlePoint(node, handle) {
  const right = String(handle || '').startsWith('r')
  return {
    x: node.position.x + (right ? NODE_WIDTH : 0),
    y: node.position.y + NODE_TITLE + handleRow(handle) * NODE_ROW + NODE_ROW / 2,
    pos: right ? 'right' : 'left',
  }
}

// Estimated label box (11px semibold text + 5px/3px padding), centred on (x, y).
export function labelBox(text, x, y) {
  const w = text.length * 6.6 + 10
  const h = 18
  return { x: x - w / 2, y: y - h / 2, w, h }
}
const overlaps = (a, b, m = 2) =>
  a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m

const T_CANDIDATES = [0.5, 0.36, 0.64, 0.22, 0.78, 0.29, 0.71, 0.43, 0.57, 0.15, 0.85]

// Greedy placement: each edge tries its preferred spot first, then the candidates
// nearest to it, and keeps the first whose box hits neither a node nor a label
// already placed. Offset (same-handle-pair) edges go first since they are the most
// constrained. If nothing fits, the preferred spot is kept.
export function placeLabels(edges, nodes) {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const obstacles = nodes.map((n) => ({
    x: n.position.x, y: n.position.y, w: NODE_WIDTH, h: nodeHeight(n.data.model),
  }))
  const placed = []
  const order = edges.map((e, i) => i)
    .sort((a, b) => Math.abs(edges[b].data.offset || 0) - Math.abs(edges[a].data.offset || 0) || a - b)
  const out = edges.slice()
  for (const i of order) {
    const e = edges[i]
    const text = e.data.labelShort
    const sn = byId.get(e.source)
    const tn = byId.get(e.target)
    if (!text || !sn || !tn) continue
    const s = handlePoint(sn, e.sourceHandle)
    const t = handlePoint(tn, e.targetHandle)
    const pref = e.data.labelT ?? 0.5
    const cands = [pref, ...T_CANDIDATES.filter((c) => c !== pref).sort((a, b) => Math.abs(a - pref) - Math.abs(b - pref))]
    let chosen = null
    for (const c of cands) {
      const p = linkPath({ sx: s.x, sy: s.y, tx: t.x, ty: t.y, sourcePos: s.pos, targetPos: t.pos, offset: e.data.offset || 0, labelT: c })
      const box = labelBox(text, p.labelX, p.labelY)
      if (!obstacles.some((o) => overlaps(box, o, 0)) && !placed.some((b) => overlaps(box, b))) {
        chosen = { t: c, box }
        break
      }
    }
    if (chosen) placed.push(chosen.box)
    out[i] = { ...e, data: { ...e.data, labelT: chosen ? chosen.t : pref } }
  }
  return out
}

// --- #6/#8/#10 decoration ------------------------------------------------------------------
// Active (hovered, selected, touching the focused or hovered node) edges are
// emphasised and show their full label; pending edges animate; while something is
// hovered, unrelated edges fade.
export function decorateEdges(edges, { hoveredEdge = null, hoveredNode = null, selectedEdge = null, focusNode = null } = {}) {
  const hovering = !!(hoveredEdge || hoveredNode)
  const touches = (e, n) => !!n && (e.source === n || e.target === n)
  return edges.map((e) => {
    const base = e.data.baseStyle || e.style
    const related = e.id === hoveredEdge || touches(e, hoveredNode)
    const active = related || e.id === selectedEdge || touches(e, focusNode)
    const dim = hovering && !related
    return {
      ...e,
      animated: active || !!e.data.status,
      style: { ...base, strokeWidth: base.strokeWidth + (active ? 1 : 0), opacity: dim ? 0.12 : active ? 1 : base.opacity },
      data: { ...e.data, active, dim },
    }
  })
}

// Nodes to keep bright while hovering (null = nothing hovered, no fading).
export function highlightNodes(edges, { hoveredEdge = null, hoveredNode = null } = {}) {
  if (!hoveredEdge && !hoveredNode) return null
  const keep = new Set(hoveredNode ? [hoveredNode] : [])
  for (const e of edges) {
    if (e.id === hoveredEdge || e.source === hoveredNode || e.target === hoveredNode) {
      keep.add(e.source)
      keep.add(e.target)
    }
  }
  return keep
}

// --- #11 no hub link ----------------------------------------------------------------------
// Devices whose loaded link database has no record pointing at the hub.
export function devicesWithoutHubLink(devices, aldbByName, hubAddrs) {
  const out = new Set()
  for (const d of devices) {
    if (isHubModel(d.model)) continue
    const a = aldbByName[d.name]
    if (!a?.loaded) continue
    const recs = activeRecords(a)
    if (!recs.some((r) => hubAddrs.has(r.addr.toUpperCase()))) out.add(d.name)
  }
  return out
}
