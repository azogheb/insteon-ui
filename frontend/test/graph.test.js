import { describe, it, expect } from 'vitest'
import {
  activeRecords, withNames, filterRecords, filterHub, sideHandle, handleRow, nodeHeight,
  assignSides, linkPath, assignOffsets, buildLinkEdges, rankRecords, facingSide, buildDeviceNodes,
  decorateEdges, highlightNodes, devicesWithoutHubLink, isHubModel,
  COLORS, COL_X, TOP, GAP, BUNDLE_SPREAD, steepScale, MAX_STEEP_SCALE, assignLabelPositions, LABEL_T, placeLabels, handlePoint, labelBox,
} from '../src/lib/graph.js'

const rec = (addr, group, ctrl, d3 = group, extra = {}) => ({
  addr, type: ctrl ? 0xe2 : 0xa2, group, data: [255, 28, d3], is_controller: ctrl, is_valid: true, ...extra,
})

// a small house: keypad `kp` is selected
const devices = [
  { name: 'kp', address: '11.22.33', model: '2487S' },
  { name: 'lamp', address: 'AA.BB.CC', model: '2477D', product: '2442-222' },
  { name: 'fan', address: 'DD.EE.FF', model: '2477D' },
  { name: 'kp2', address: '03.00.00', model: '2487S' },
  { name: 'HUB', address: '4C.07.49', model: '2413U' },
  { name: 'staged', address: '05.00.00', model: '2477D' },
]
const addrToName = Object.fromEntries(devices.map((d) => [d.address, d.name]))
const modelByAddr = Object.fromEntries(devices.map((d) => [d.address, d.model]))
const hubAddrs = new Set(['4C.07.49'])

function graph(records, { selected = 'kp', removed = [], sceneNames = {}, positions } = {}) {
  const named = withNames(records, addrToName)
  const namedRemoved = withNames(removed, addrToName)
  const sides = assignSides([...named, ...namedRemoved])
  const selectedModel = devices.find((d) => d.name === selected).model
  const edges = buildLinkEdges({
    selected, selectedModel, records: named, removed: namedRemoved, addrToName, modelByAddr, sides, sceneNames, positions,
  })
  return { named, sides, edges }
}

describe('records', () => {
  it('keeps only valid records and resolves names', () => {
    const aldb = { records: [rec('AA.BB.CC', 1, true), { ...rec('00.00.00', 0, false), is_valid: false }] }
    const recs = withNames(activeRecords(aldb), addrToName)
    expect(recs).toHaveLength(1)
    expect(recs[0].name).toBe('lamp')
  })
})

describe('#2/#5 filters', () => {
  const recs = [rec('AA.BB.CC', 1, true), rec('DD.EE.FF', 1, false), rec('4C.07.49', 1, true)]
  it('filters by direction', () => {
    expect(filterRecords(recs, 'all')).toBe(recs)
    expect(filterRecords(recs, 'ctrl')).toHaveLength(2)
    expect(filterRecords(recs, 'resp')).toHaveLength(1)
    expect(filterRecords(recs, 'bogus')).toBe(recs)
  })
  it('drops hub records only when hidden', () => {
    expect(filterHub(recs, true, hubAddrs)).toBe(recs)
    expect(filterHub(recs, false, hubAddrs).map((r) => r.addr)).toEqual(['AA.BB.CC', 'DD.EE.FF'])
  })
})

describe('handles and geometry helpers', () => {
  it('names one handle per row per side', () => {
    expect(sideHandle('l', true, 3)).toBe('l-3')
    expect(sideHandle('r', true, 99)).toBe('r')
    expect(sideHandle('r', false, 3)).toBe('r')
  })
  it('maps handles to node rows', () => {
    expect(handleRow('l')).toBe(0)
    expect(handleRow('r-1')).toBe(1)
    expect(handleRow('l-3')).toBe(2)
    expect(handleRow('r-6')).toBe(5)
    expect(handleRow('r-99')).toBe(0)
  })
  it('knows keypads are taller', () => {
    expect(nodeHeight('2477D')).toBe(62)
    expect(nodeHeight('2487S')).toBe(34 + 6 * 28)
  })
  it('recognises hub models', () => {
    expect(isHubModel('2413U')).toBe(true)
    expect(isHubModel('2477D')).toBe(false)
  })
})

describe('#3 assignSides', () => {
  it('puts controllers-of-selected left, controlled right, two-way on the shorter side', () => {
    const named = withNames([
      rec('AA.BB.CC', 1, true), // kp controls lamp -> right
      rec('DD.EE.FF', 1, false), // fan controls kp -> left
      rec('03.00.00', 3, true), rec('03.00.00', 3, false), // two-way, sides tied 1:1 -> right
      rec('4C.07.49', 1, true), rec('4C.07.49', 1, false), // two-way, right now longer -> left
    ], addrToName)
    const sides = assignSides(named)
    expect(sides.get('lamp')).toBe('right')
    expect(sides.get('fan')).toBe('left')
    expect(sides.get('HUB')).toBe('right')
    expect(sides.get('kp2')).toBe('left')
  })
})

describe('#3 linkPath stays in the gap', () => {
  it('leaves each handle on its own side', () => {
    expect(linkPath({ sx: 0, sy: 0, tx: 200, ty: 0 }).path).toBe('M0,0 C100,0 100,0 200,0')
    // leftward edge from a left-facing handle to a right-facing handle
    expect(linkPath({ sx: 200, sy: 0, tx: 0, ty: 50, sourcePos: 'left', targetPos: 'right' }).path)
      .toBe('M200,0 C100,0 100,50 0,50')
  })
  it('never leaves the horizontal span between the handles', () => {
    for (const [sx, tx, sp, tp] of [[0, 240, 'right', 'left'], [240, 0, 'left', 'right']]) {
      const { path } = linkPath({ sx, sy: 0, tx, ty: 800, sourcePos: sp, targetPos: tp, offset: 42 })
      const xs = path.match(/-?\d+(\.\d+)?,/g).map((v) => Number(v.slice(0, -1)))
      for (const x of xs) expect(x >= Math.min(sx, tx) && x <= Math.max(sx, tx)).toBe(true)
    }
  })
  it('offsets vertically only; a flat link moves its label by exactly `offset`', () => {
    const plain = linkPath({ sx: 0, sy: 0, tx: 200, ty: 0 })
    const bowed = linkPath({ sx: 0, sy: 0, tx: 200, ty: 0, offset: 28 })
    expect(bowed.labelX).toBe(plain.labelX)
    expect(bowed.labelY - plain.labelY).toBeCloseTo(28, 5)
  })
  it('scales the vertical shift on steep links so the perpendicular gap stays ≈ offset', () => {
    const plain = linkPath({ sx: 0, sy: 0, tx: 200, ty: 200 })
    const bowed = linkPath({ sx: 0, sy: 0, tx: 200, ty: 200, offset: 28 })
    const v = bowed.labelY - plain.labelY
    expect(v * Math.cos(Math.PI / 4)).toBeCloseTo(28, 1) // 45° chord
    expect(steepScale(0, 0, 10, 1000)).toBe(MAX_STEEP_SCALE)
    expect(steepScale(0, 0, 0, 10)).toBe(MAX_STEEP_SCALE)
  })
})

describe('label placement', () => {
  const e = (source, sh, target, th) => ({ source, sourceHandle: sh, target, targetHandle: th, data: {} })
  it('labels near the less-shared end; middle when equally shared', () => {
    const out = assignLabelPositions([
      e('hub', 'r', 'a', 'l'), e('hub', 'r', 'b', 'l'), // fan-out from hub.r (2 uses) -> near target
      e('kp', 'l-3', 'x', 'r'), e('kp', 'l-4', 'x', 'r'), // fan-in to x.r -> near source
      e('p', 'r', 'q', 'l'), // lone -> middle
      e('m', 'r', 'n', 'l'), e('n', 'l', 'm', 'r'), // two-way on one handle pair -> middle
    ])
    expect(out.map((x) => x.data.labelT)).toEqual([
      LABEL_T.target, LABEL_T.target, LABEL_T.source, LABEL_T.source, LABEL_T.middle, LABEL_T.middle, LABEL_T.middle])
  })
  it('prefers the neighbour end when the selected handle is busier', () => {
    const out = assignLabelPositions([
      e('nb', 'r', 'sel', 'l'), e('sel', 'l', 'nb', 'r'), e('x', 'r', 'sel', 'l'),
    ])
    expect(out[0].data.labelT).toBe(LABEL_T.source) // nb.r: 2 uses, sel.l: 3
    expect(out[1].data.labelT).toBe(LABEL_T.target)
  })
  it('keeps offset links labelled in the middle', () => {
    const o = (x) => ({ ...x, data: { offset: 14 } })
    const out = assignLabelPositions([o(e('nb', 'r', 'sel', 'l')), e('x', 'r', 'sel', 'l')])
    expect(out[0].data.labelT).toBe(LABEL_T.middle)
    expect(out[1].data.labelT).toBe(LABEL_T.source)
  })
  it('puts the label at the requested point of the curve', () => {
    const l = linkPath({ sx: 0, sy: 0, tx: 200, ty: 0, labelT: 0.22 })
    expect(l.labelX).toBeLessThan(100)
    expect(linkPath({ sx: 0, sy: 0, tx: 200, ty: 0, labelT: 0 })).toMatchObject({ labelX: 0, labelY: 0 })
  })
})

describe('#1 assignOffsets', () => {
  const e = (source, sh, target, th, controller) => ({ source, sourceHandle: sh, target, targetHandle: th, data: { controller } })
  it('leaves a lone edge centred', () => {
    expect(assignOffsets([e('a', 'r', 'b', 'l', true)])[0].data.offset).toBe(0)
  })
  it('spreads edges on the same handle pair, either direction, controllers first', () => {
    const out = assignOffsets([e('b', 'l', 'a', 'r', false), e('a', 'r', 'b', 'l', true)])
    expect(out[1].data.offset).toBe(-BUNDLE_SPREAD / 2)
    expect(out[0].data.offset).toBe(BUNDLE_SPREAD / 2)
  })
  it('does not offset edges on different handles of the same pair', () => {
    const out = assignOffsets([e('a', 'r-1', 'b', 'l', true), e('a', 'r-3', 'b', 'l', true)])
    expect(out.map((x) => x.data.offset)).toEqual([0, 0])
  })
})

describe('buildLinkEdges', () => {
  it('wires handles that face each other across the gap', () => {
    const { edges } = graph([rec('AA.BB.CC', 1, true), rec('DD.EE.FF', 2, false, 4)])
    const toLamp = edges.find((x) => x.target === 'lamp')
    expect(toLamp).toMatchObject({ source: 'kp', sourceHandle: 'r-1', targetHandle: 'l' })
    const fromFan = edges.find((x) => x.source === 'fan')
    expect(fromFan).toMatchObject({ sourceHandle: 'r', target: 'kp', targetHandle: 'l-4' })
  })
  it('uses the custom edge with an arrowhead in its colour, not animated', () => {
    const { edges } = graph([rec('AA.BB.CC', 1, true), rec('DD.EE.FF', 2, false)])
    for (const x of edges) {
      expect(x.type).toBe('link')
      expect(x.animated).toBe(false)
      expect(x.markerEnd).toMatchObject({ type: 'arrowclosed', color: x.style.stroke })
    }
  })
  it('has stable ids that do not depend on the filter', () => {
    const recs = [rec('AA.BB.CC', 1, true), rec('DD.EE.FF', 2, false)]
    const a = graph(recs).edges
    expect(graph(recs).edges.map((x) => x.id)).toEqual(a.map((x) => x.id))
    expect(graph(filterRecords(recs, 'ctrl')).edges[0].id).toBe(a.find((x) => x.data.controller).id)
  })

  it('#4 bundles records on identical handles into one ×N edge', () => {
    // selected HUB (not a keypad) → lamp (not a keypad): all three use the generic handles
    const g = graph([rec('AA.BB.CC', 0, true), rec('AA.BB.CC', 1, true), rec('AA.BB.CC', 2, true)], { selected: 'HUB' })
    expect(g.edges).toHaveLength(1)
    expect(g.edges[0].data.count).toBe(3)
    expect(g.edges[0].data.records.map((r) => r.group)).toEqual([0, 1, 2])
    expect(g.edges[0].data.labelShort).toBe('×3')
  })
  it('#4 keeps different keypad buttons as separate edges', () => {
    const { edges } = graph([rec('AA.BB.CC', 3, true), rec('AA.BB.CC', 4, true)])
    expect(edges).toHaveLength(2)
  })

  it('#5 dims hub edges unless the hub is selected', () => {
    const { edges } = graph([rec('4C.07.49', 1, true), rec('AA.BB.CC', 1, true)])
    const hub = edges.find((x) => x.target === 'HUB')
    expect(hub.data.hub).toBe(true)
    expect(hub.style).toMatchObject({ stroke: COLORS.hub, strokeWidth: 1.5, strokeDasharray: '4 4' })
    expect(hub.data.labelShort).toBe('')
    const fromHub = graph([rec('AA.BB.CC', 1, true)], { selected: 'HUB' }).edges[0]
    expect(fromHub.data.hub).toBe(false)
    expect(fromHub.style.stroke).toBe(COLORS.ctrl)
  })

  it('#9 idle labels only when informative; full sentence for active', () => {
    const { edges } = graph([rec('03.00.00', 3, true), rec('DD.EE.FF', 1, false, 4)])
    const toKp2 = edges.find((x) => x.target === 'kp2')
    expect(toKp2.data.labelShort).toBe('') // button A is printed on the node row already
    expect(toKp2.data.labelFull).toBe('kp A → kp2 (A)')
    const fromFan = edges.find((x) => x.source === 'fan')
    expect(fromFan.data.labelShort).toBe('')
    expect(fromFan.data.labelFull).toBe('fan g1 → kp (B)')
    const scene = graph([rec('AA.BB.CC', 20, true)], { selected: 'HUB', sceneNames: { '4C.07.49|20': 'movie' } })
    expect(scene.edges[0].data.labelShort).toBe('"movie"')
    // keypad scenes are named too (keyed by controller address + group)
    const kpScene = graph([rec('AA.BB.CC', 3, true)], { sceneNames: { '11.22.33|3': 'Evening' } })
    expect(kpScene.edges[0].data.labelShort).toBe('"Evening"')
    expect(kpScene.edges[0].data.labelFull).toBe('kp "Evening" → lamp')
    expect(scene.edges.every((x) => !/CTRL|RESP/.test(x.data.labelShort + x.data.labelFull))).toBe(true)
  })

  it('#10 styles pending and removed links', () => {
    const { edges } = graph(
      [rec('AA.BB.CC', 1, true, 1, { status: 'added' }), rec('DD.EE.FF', 1, false, 1, { status: 'modified' })],
      { removed: [rec('03.00.00', 3, true)] })
    const added = edges.find((x) => x.target === 'lamp')
    expect(added.data.status).toBe('added')
    expect(added.style.strokeDasharray).toBe('6 4')
    expect(added.data.labelShort).toBe('new')
    expect(edges.find((x) => x.source === 'fan').data.labelShort).toBe('edited')
    const ghost = edges.find((x) => x.data.status === 'removed')
    expect(ghost).toMatchObject({ target: 'kp2' })
    expect(ghost.style).toMatchObject({ stroke: COLORS.removed, strokeDasharray: '3 5' })
    expect(ghost.id.endsWith(':x#0')).toBe(true)
    expect(ghost.data.labelShort).toBe('removed')
    expect(ghost.data.labelFull).toContain('removed on next sync')
  })
})

describe('#6/#8 decorateEdges + highlightNodes', () => {
  const { edges } = graph([rec('AA.BB.CC', 1, true), rec('DD.EE.FF', 1, false), rec('03.00.00', 3, true)])
  it('animates nothing when idle', () => {
    expect(decorateEdges(edges).some((x) => x.animated || x.data.dim)).toBe(false)
  })
  it('animates and thickens only the hovered edge, fading the rest', () => {
    const out = decorateEdges(edges, { hoveredEdge: edges[1].id })
    expect(out.filter((x) => x.animated).map((x) => x.id)).toEqual([edges[1].id])
    expect(out[1].style.strokeWidth).toBe(3)
    expect(out[0].style.opacity).toBe(0.12)
    expect(out[0].data.dim).toBe(true)
  })
  it('a hovered node activates its edges and fades the others', () => {
    const out = decorateEdges(edges, { hoveredNode: 'fan' })
    expect(out.filter((x) => x.data.active).map((x) => x.source)).toEqual(['fan'])
    expect(out.filter((x) => x.data.dim)).toHaveLength(2)
  })
  it('selected edge and focused node animate without fading anything', () => {
    expect(decorateEdges(edges, { selectedEdge: edges[0].id }).filter((x) => x.animated)).toHaveLength(1)
    const f = decorateEdges(edges, { focusNode: 'lamp' })
    expect(f.filter((x) => x.animated).map((x) => x.target)).toEqual(['lamp'])
    expect(f.some((x) => x.data.dim)).toBe(false)
  })
  it('pending edges always animate', () => {
    const p = graph([rec('AA.BB.CC', 1, true, 1, { status: 'added' })]).edges
    expect(decorateEdges(p)[0].animated).toBe(true)
  })
  it('does not compound styles across redraws', () => {
    const once = decorateEdges(edges, { hoveredEdge: edges[0].id })
    const twice = decorateEdges(once, { hoveredEdge: edges[0].id })
    expect(twice[0].style.strokeWidth).toBe(3)
  })
  it('keeps the hovered item and its neighbours bright', () => {
    expect(highlightNodes(edges, {})).toBeNull()
    expect([...highlightNodes(edges, { hoveredNode: 'fan' })].sort()).toEqual(['fan', 'kp'])
    expect([...highlightNodes(edges, { hoveredEdge: edges[0].id })].sort()).toEqual(['kp', 'lamp'])
  })
})

describe('#3/#7 buildDeviceNodes', () => {
  const recs = [
    rec('AA.BB.CC', 6, true), // lamp on D -> right
    rec('03.00.00', 1, true), // kp2 on Load -> right
    rec('DD.EE.FF', 1, false, 4), // fan into B -> left
    rec('4C.07.49', 1, false, 3), // HUB into A -> left
  ]
  const { sides, named } = graph(recs)
  const rank = rankRecords(named, '2487S')
  const nodes = buildDeviceNodes('kp', devices, { sides, rank, noHubLink: new Set(['lamp']) })
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]))

  it('places columns left / centre / right; every node has dots on both sides', () => {
    expect(byId.kp.data).toMatchObject({ side: 'center', handleSides: ['l', 'r'], isCenter: true })
    expect(byId.fan.position.x).toBe(COL_X.left)
    expect(byId.fan.data.handleSides).toEqual(['l', 'r'])
    expect(byId.lamp.position.x).toBe(COL_X.right)
    expect(byId.lamp.data.handleSides).toEqual(['l', 'r'])
    expect(byId.staged.position.x).toBe(COL_X.right)
  })
  it('orders each column by keypad row, unranked last', () => {
    const col = (side) => nodes.filter((n) => n.data.side === side).sort((a, b) => a.position.y - b.position.y).map((n) => n.id)
    expect(col('right')).toEqual(['kp2', 'lamp', 'staged'])
    expect(col('left')).toEqual(['HUB', 'fan'])
  })
  it('stacks by real height and centres the selected node on the taller column', () => {
    const right = nodes.filter((n) => n.data.side === 'right').sort((a, b) => a.position.y - b.position.y)
    expect(right[0].position.y).toBe(TOP)
    expect(right[1].position.y).toBe(TOP + nodeHeight('2487S') + GAP)
    const last = right[right.length - 1]
    const colH = last.position.y + nodeHeight(last.data.model) - TOP
    expect(Math.abs(byId.kp.position.y + nodeHeight('2487S') / 2 - (TOP + colH / 2))).toBeLessThanOrEqual(1)
  })
  it('carries product and the no-hub-link flag', () => {
    expect(byId.lamp.data).toMatchObject({ product: '2442-222', noHubLink: true })
    expect(byId.fan.data.noHubLink).toBe(false)
  })
  it('lets a saved (dragged) position win', () => {
    const n = buildDeviceNodes('kp', devices, { sides, rank, saved: { fan: { x: 9, y: 9 } } })
    expect(n.find((x) => x.id === 'fan').position).toEqual({ x: 9, y: 9 })
  })
  it('returns nothing for an unknown selection', () => {
    expect(buildDeviceNodes('missing', devices)).toEqual([])
  })
})

describe('#11 devicesWithoutHubLink', () => {
  it('flags loaded devices with no record for the hub, skipping the hub and unloaded ones', () => {
    const aldb = {
      lamp: { loaded: true, records: [rec('4C.07.49', 1, true)] },
      fan: { loaded: true, records: [] },
      kp2: { loaded: true, records: [rec('AA.BB.CC', 1, true)] },
      HUB: { loaded: true, records: [] },
      // kp, staged: not loaded
    }
    expect([...devicesWithoutHubLink(devices, aldb, hubAddrs)].sort()).toEqual(['fan', 'kp2'])
  })
})

describe('placeLabels', () => {
  const node = (id, x, y, model = '2477D') => ({ id, position: { x, y }, data: { model } })
  const edge = (id, source, sh, target, th, text, extra = {}) =>
    ({ id, source, sourceHandle: sh, target, targetHandle: th, data: { labelShort: text, labelT: 0.5, ...extra } })

  it('computes handle centres from node geometry', () => {
    expect(handlePoint(node('a', 0, 0), 'r')).toEqual({ x: 200, y: 48, pos: 'right' })
    expect(handlePoint(node('k', 440, 100, '2487S'), 'l-3')).toEqual({ x: 440, y: 100 + 34 + 2 * 28 + 14, pos: 'left' })
  })

  it('moves a label that would collide with one already placed', () => {
    const nodes = [node('a', 0, 0), node('b', 440, 0)]
    const two = [edge('e1', 'a', 'r', 'b', 'l', 'g0 ×2'), edge('e2', 'a', 'r', 'b', 'l', 'g1 ×2')]
    const out = placeLabels(two, nodes)
    const p = handlePoint(nodes[0], 'r')
    const q = handlePoint(nodes[1], 'l')
    const boxes = out.map((e) => {
      const l = linkPath({ sx: p.x, sy: p.y, tx: q.x, ty: q.y, labelT: e.data.labelT })
      return labelBox(e.data.labelShort, l.labelX, l.labelY)
    })
    expect(out[0].data.labelT).not.toBe(out[1].data.labelT)
    expect(boxes[0].x + boxes[0].w <= boxes[1].x || boxes[1].x + boxes[1].w <= boxes[0].x).toBe(true)
  })

  it('keeps the preferred spot when it is free and skips unlabeled edges', () => {
    const nodes = [node('a', 0, 0), node('b', 440, 0)]
    const out = placeLabels([edge('e1', 'a', 'r', 'b', 'l', 'A', { labelT: 0.22 }), edge('e2', 'a', 'r', 'b', 'l', '')], nodes)
    expect(out[0].data.labelT).toBe(0.22)
    expect(out[1].data.labelT).toBe(0.5)
  })
})

describe('phase 4: links snap to the facing dots', () => {
  it('facingSide compares horizontal centres', () => {
    expect(facingSide({ x: 440, y: 0 }, { x: 880, y: 0 })).toBe('r')
    expect(facingSide({ x: 440, y: 0 }, { x: 0, y: 300 })).toBe('l')
    expect(facingSide({ x: 440, y: 0 }, { x: 440, y: 300 })).toBe('r') // tie
  })
  it('a neighbour dragged across the selected node switches both ends', () => {
    const recs = [rec('AA.BB.CC', 1, true)]
    const right = graph(recs, { positions: new Map([['kp', { x: 440, y: 0 }], ['lamp', { x: 880, y: 0 }]]) }).edges[0]
    expect(right).toMatchObject({ sourceHandle: 'r-1', targetHandle: 'l' })
    const left = graph(recs, { positions: new Map([['kp', { x: 440, y: 0 }], ['lamp', { x: -300, y: 0 }]]) }).edges[0]
    expect(left).toMatchObject({ sourceHandle: 'l-1', targetHandle: 'r' })
  })
  it('falls back to the starting column without positions', () => {
    const e = graph([rec('DD.EE.FF', 1, false, 4)]).edges[0] // fan controls kp -> left column
    expect(e).toMatchObject({ sourceHandle: 'r', targetHandle: 'l-4' })
  })
  it('rankRecords uses the selected node row from group (ctrl) or button (resp)', () => {
    const named = withNames([rec('AA.BB.CC', 6, true), rec('DD.EE.FF', 1, false, 4)], addrToName)
    const rank = rankRecords(named, '2487S')
    expect(rank.get('lamp')).toEqual({ row: 5, resp: 0 })
    expect(rank.get('fan')).toEqual({ row: 3, resp: 1 })
    expect(rankRecords(named, '2477D').get('lamp').row).toBe(0)
  })
})
