// Link-graph acceptance tests — v0.2.0 (docs/graph_layout_design.md, A1–A14).
import { test, expect } from '@playwright/test'
import { mockApi, validRecords, linkedName, house } from './mock.js'

// Row of a handle on its node: Device row 0, then Load, A, B, C, D (DeviceNode.vue).
const ROW = { 1: 1, 3: 2, 4: 3, 5: 4, 6: 5 }
const handleRow = (h) => ROW[Number(String(h).split('-')[1])] || 0

let pageErrors
test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(String(e)))
  await mockApi(page)
})
test.afterEach(() => {
  expect(pageErrors, 'no uncaught errors in the page').toEqual([])
})

// expectedEdges: exact count to wait for, or null to just wait for the graph
// (bundling and pending ghosts make the count differ from the record count)
async function openDevice(page, name, expectedEdges = validRecords(name).length) {
  await page.goto(`/links?device=${encodeURIComponent(name)}`)
  if (expectedEdges === null) await expect(page.locator('g.link-edge').first()).toBeVisible()
  else await expect(page.locator('g.link-edge')).toHaveCount(expectedEdges)
  // edges are positioned once nodes are measured; wait until every path has length
  await expect.poll(() => page.$$eval('g.link-edge path.vue-flow__edge-path',
    (ps) => ps.every((p) => p.getTotalLength() > 0))).toBe(true)
}

// Everything the tests need about each rendered link, in one round trip.
function edgeData(page) {
  return page.$$eval('g.link-edge', (gs) => gs.map((g) => {
    const wrap = g.closest('.vue-flow__edge')
    const path = g.querySelector('path.vue-flow__edge-path')
    const len = path.getTotalLength()
    const ctm = path.getScreenCTM()
    const screen = (p) => { const q = new DOMPoint(p.x, p.y).matrixTransform(ctm); return { x: q.x, y: q.y } }
    const mid = path.getPointAtLength(len / 2)
    return {
      id: wrap.dataset.id,
      source: g.dataset.linkSource,
      target: g.dataset.linkTarget,
      sh: g.dataset.linkSh,
      th: g.dataset.linkTh,
      kind: g.dataset.linkKind,
      animated: wrap.classList.contains('animated'),
      markerEnd: path.getAttribute('marker-end'),
      mid: { x: mid.x, y: mid.y },
      midScreen: screen(mid),
      start: screen(path.getPointAtLength(0)),
      end: screen(path.getPointAtLength(len)),
    }
  }))
}

const nodeBoxes = (page) => page.$$eval('.vue-flow__node', (ns) => ns.map((n) => {
  const r = n.getBoundingClientRect()
  return { id: n.dataset.id, x: r.x, y: r.y, w: r.width, h: r.height }
}))

const animatedIds = (page) => page.$$eval('.vue-flow__edge.animated', (es) => es.map((e) => e.dataset.id))

test('A1 every link has an arrowhead that resolves to a marker', async ({ page }) => {
  for (const name of ['Kitchen Keypad', 'HUB']) {
    await openDevice(page, name, null)
    const edges = await edgeData(page)
    for (const e of edges) {
      const ref = /#([^'")]+)/.exec(e.markerEnd || '')
      expect(ref, `edge ${e.id} has marker-end`).not.toBeNull()
      const tag = await page.evaluate((id) => document.getElementById(id)?.tagName, ref[1])
      expect(tag, `marker ${ref[1]} exists`).toBe('marker')
    }
  }
})

test('A2 parallel links are separated and labels never overlap', async ({ page }) => {
  for (const name of ['Kitchen Keypad', 'Hall Keypad', 'HUB']) {
    await openDevice(page, name, null)
    const edges = await edgeData(page)
    // links on the same handle pair (either direction) would otherwise coincide
    const pairs = new Map()
    for (const e of edges) {
      const key = [`${e.source}/${e.sh}`, `${e.target}/${e.th}`].sort().join('|')
      pairs.set(key, [...(pairs.get(key) || []), e])
    }
    for (const list of [...pairs.values()].filter((l) => l.length > 1)) {
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const d = Math.hypot(list[i].mid.x - list[j].mid.x, list[i].mid.y - list[j].mid.y)
          expect(d, `${name}: ${list[i].id} vs ${list[j].id}`).toBeGreaterThanOrEqual(12)
        }
      }
    }
    // readability: no two visible labels overlap by more than a sliver
    const labels = await page.$$eval('g.link-edge .vue-flow__edge-textwrapper', (ws) => ws.map((w) => {
      const r = w.getBoundingClientRect()
      return { id: w.closest('.vue-flow__edge').dataset.id, x: r.x, y: r.y, w: r.width, h: r.height }
    }).filter((r) => r.w > 0))
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i]
        const b = labels[j]
        const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
        const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
        const frac = (ox * oy) / Math.min(a.w * a.h, b.w * b.h)
        expect(frac, `${name}: labels ${a.id} / ${b.id} overlap`).toBeLessThanOrEqual(0.15)
      }
    }
  }
})

test('A3 direction filter shows the right links and devices, and is remembered', async ({ page }) => {
  const name = 'Kitchen Keypad'
  const recs = validRecords(name)
  const ctrl = recs.filter((r) => r.is_controller)
  const resp = recs.filter((r) => !r.is_controller)
  const devicesFor = (rs) => new Set([name, ...rs.map(linkedName)]).size
  await openDevice(page, name)
  await expect(page.locator('.vue-flow__node')).toHaveCount(devicesFor(recs))

  await page.getByRole('button', { name: `Controllers ${ctrl.length}` }).click()
  await expect(page.locator('g.link-edge')).toHaveCount(ctrl.length)
  await expect(page.locator('g.link-edge[data-link-kind="resp"]')).toHaveCount(0)
  await expect(page.locator('.vue-flow__node')).toHaveCount(devicesFor(ctrl))
  await expect(page.getByTestId('link-count')).toHaveText(`${ctrl.length} of ${recs.length} links`)

  await page.getByRole('button', { name: `Responders ${resp.length}` }).click()
  await expect(page.locator('g.link-edge')).toHaveCount(resp.length)
  await expect(page.locator('g.link-edge[data-link-kind="ctrl"]')).toHaveCount(0)
  await expect(page.locator('.vue-flow__node')).toHaveCount(devicesFor(resp))

  await page.reload()
  await expect(page.locator('g.link-edge')).toHaveCount(resp.length)

  await page.getByRole('button', { name: `All ${recs.length}` }).click()
  await expect(page.locator('g.link-edge')).toHaveCount(recs.length)
  await expect(page.getByTestId('link-count')).toHaveText(`${recs.length} links`)
})

test('A4 only hovered, selected or focused links animate', async ({ page }) => {
  await openDevice(page, 'Kitchen Keypad')
  expect(await animatedIds(page)).toEqual([])

  // hover: pick an edge whose midpoint is not covered by another edge
  const edges = await edgeData(page)
  let target = null
  for (const e of edges) {
    const top = await page.evaluate(({ x, y }) =>
      document.elementFromPoint(x, y)?.closest('.vue-flow__edge')?.dataset.id, e.midScreen)
    if (top === e.id) { target = e; break }
  }
  expect(target, 'an uncovered edge to hover').not.toBeNull()
  await page.mouse.move(target.midScreen.x, target.midScreen.y)
  await expect.poll(() => animatedIds(page)).toEqual([target.id])

  // click keeps it animated after the pointer leaves
  await page.mouse.click(target.midScreen.x, target.midScreen.y)
  const pane = await page.locator('.vue-flow__pane').boundingBox()
  const empty = { x: pane.x + pane.width - 12, y: pane.y + pane.height - 12 }
  await page.mouse.move(empty.x, empty.y)
  await expect.poll(() => animatedIds(page)).toEqual([target.id])

  // clicking the empty canvas clears it
  await page.mouse.click(empty.x, empty.y)
  await expect.poll(() => animatedIds(page)).toEqual([])

  // clicking a linked device animates exactly that device's links
  const other = edges.find((e) => e.source !== 'Kitchen Keypad')?.source || edges[0].target
  await page.locator(`.vue-flow__node[data-id="${other}"] .dnode__title`).click()
  const expected = edges.filter((e) => e.source === other || e.target === other).map((e) => e.id).sort()
  await expect.poll(async () => (await animatedIds(page)).sort()).toEqual(expected)
})

test('A5 each column follows keypad button order and nodes never overlap', async ({ page }) => {
  const sel = 'Kitchen Keypad'
  await openDevice(page, sel)
  const edges = await edgeData(page)
  const rows = new Map()
  for (const e of edges) {
    const other = e.source === sel ? e.target : e.source
    const row = handleRow(e.source === sel ? e.sh : e.th)
    rows.set(other, [...(rows.get(other) || []), row])
  }
  const boxes = await nodeBoxes(page)
  const center = boxes.find((b) => b.id === sel)
  const mean = (id) => rows.get(id).reduce((s, v) => s + v, 0) / rows.get(id).length
  for (const side of ['left', 'right']) {
    const column = boxes.filter((b) => b.id !== sel && (side === 'left' ? b.x < center.x : b.x > center.x))
      .sort((a, b) => a.y - b.y)
    const order = column.map((b) => mean(b.id))
    expect(order, `${side} column rows ${JSON.stringify(column.map((b) => [b.id, mean(b.id)]))}`)
      .toEqual([...order].sort((a, b) => a - b))
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]
      const b = boxes[j]
      const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
      expect(overlap, `${a.id} overlaps ${b.id}`).toBe(false)
    }
  }
})

test('A6 links start and end on their handles', async ({ page }) => {
  for (const name of ['Kitchen Keypad', 'Hall Keypad']) {
    await openDevice(page, name, null)
    const edges = await edgeData(page)
    for (const e of edges) {
      for (const [node, handle, pt] of [[e.source, e.sh, e.start], [e.target, e.th, e.end]]) {
        const box = await page.locator(
          `.vue-flow__handle[data-nodeid="${node}"][data-handleid="${handle}"]`).boundingBox()
        expect(box, `handle ${node}/${handle}`).not.toBeNull()
        const inside = pt.x >= box.x - 3 && pt.x <= box.x + box.width + 3
          && pt.y >= box.y - 3 && pt.y <= box.y + box.height + 3
        expect(inside, `${e.id} at ${node}/${handle}: ${JSON.stringify(pt)} vs ${JSON.stringify(box)}`).toBe(true)
      }
    }
  }
})

// --- phases 2–3 ---------------------------------------------------------------------

test('A7 no line passes behind a device', async ({ page }) => {
  for (const name of ['Kitchen Keypad', 'Hall Keypad', 'HUB']) {
    await openDevice(page, name, null)
    const boxes = await nodeBoxes(page)
    const hits = await page.$$eval('g.link-edge path.vue-flow__edge-path', (paths, bxs) => {
      const out = []
      for (const p of paths) {
        const ctm = p.getScreenCTM()
        const len = p.getTotalLength()
        for (let d = 0; d <= len; d += 4) {
          const q = new DOMPoint(p.getPointAtLength(d).x, p.getPointAtLength(d).y).matrixTransform(ctm)
          // 4px inset: an edge may touch a node's border where its handle sits
          const b = bxs.find((n) => q.x > n.x + 4 && q.x < n.x + n.w - 4 && q.y > n.y + 4 && q.y < n.y + n.h - 4)
          if (b) { out.push(`${p.closest('.vue-flow__edge').dataset.id} crosses ${b.id}`); break }
        }
      }
      return out
    }, boxes)
    expect(hits, name).toEqual([])
  }
})

test('A8 facing columns: inputs left, outputs right, handles face the centre', async ({ page }) => {
  const sel = 'Kitchen Keypad'
  await openDevice(page, sel)
  const edges = await edgeData(page)
  const boxes = Object.fromEntries((await nodeBoxes(page)).map((b) => [b.id, b]))
  const kinds = new Map()
  for (const e of edges) {
    const other = e.source === sel ? e.target : e.source
    const k = kinds.get(other) || new Set()
    k.add(e.kind)
    kinds.set(other, k)
    const left = boxes[other].x < boxes[sel].x
    const otherHandle = e.source === sel ? e.th : e.sh
    const selHandle = e.source === sel ? e.sh : e.th
    expect(otherHandle.startsWith(left ? 'r' : 'l'), `${other} handle ${otherHandle}`).toBe(true)
    expect(selHandle.startsWith(left ? 'l' : 'r'), `${sel} handle ${selHandle}`).toBe(true)
  }
  for (const [other, k] of kinds) {
    if (k.size === 2) continue
    const left = boxes[other].x < boxes[sel].x
    // resp edge = the neighbour controls the selected device -> left
    expect(left, `${other} (${[...k]})`).toBe(k.has('resp'))
  }
})

test('A9 repeated links are bundled into one ×N edge with a record picker', async ({ page }) => {
  await openDevice(page, 'HUB', null)
  const bundle = page.locator('g.link-edge[data-link-source="HUB"][data-link-target="Bedrooms Hall"]')
  await expect(bundle).toHaveCount(1)
  await expect(bundle).toHaveAttribute('data-link-count', '3')
  await expect(bundle.locator('.vue-flow__edge-text')).toContainText('×3')
  await bundle.locator('.vue-flow__edge-text').click({ force: true })
  const picker = page.getByTestId('record-picker')
  await expect(picker).toBeVisible()
  await expect(picker.getByRole('button')).toHaveCount(3)
})

test('A10 hub links are dimmed, can be hidden, and the choice is remembered', async ({ page }) => {
  await openDevice(page, 'Kitchen Keypad')
  const hub = page.locator('g.link-edge[data-link-hub="1"]')
  expect(await hub.count()).toBeGreaterThan(0)
  const style = await hub.first().locator('path.vue-flow__edge-path')
    .evaluate((p) => ({ stroke: getComputedStyle(p).stroke, dash: getComputedStyle(p).strokeDasharray }))
  expect(style.stroke).toBe('rgb(148, 163, 184)')
  expect(style.dash).not.toBe('none')

  await page.getByRole('switch', { name: 'Hub links' }).click()
  await expect(hub).toHaveCount(0)
  await expect(page.locator('.vue-flow__node[data-id="HUB"]')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('g.link-edge').first()).toBeVisible()
  await expect(hub).toHaveCount(0)
  await page.getByRole('switch', { name: 'Hub links' }).click()
  await expect(page.locator('.vue-flow__node[data-id="HUB"]')).toHaveCount(1)
})

test('A11 hovering a device fades everything unrelated', async ({ page }) => {
  const sel = 'Kitchen Keypad'
  await openDevice(page, sel)
  const target = 'Kitchen Sink'
  await page.locator(`.vue-flow__node[data-id="${target}"] .dnode__title`).hover()
  const opacity = () => page.$$eval('.vue-flow__node', (ns) =>
    Object.fromEntries(ns.map((n) => [n.dataset.id, Number(getComputedStyle(n).opacity)])))
  await expect.poll(async () => (await opacity())['Dining Table']).toBeLessThan(0.5)
  const o = await opacity()
  expect(o[target]).toBe(1)
  expect(o[sel]).toBe(1)
  const edgeOpacity = await page.$$eval('g.link-edge', (gs) => gs.map((g) => ({
    touches: g.dataset.linkSource === 'Kitchen Sink' || g.dataset.linkTarget === 'Kitchen Sink',
    opacity: Number(getComputedStyle(g.querySelector('path.vue-flow__edge-path')).opacity),
  })))
  for (const e of edgeOpacity) {
    if (e.touches) expect(e.opacity).toBe(1)
    else expect(e.opacity).toBeLessThan(0.2)
  }
  const pane = await page.locator('.vue-flow__pane').boundingBox()
  await page.mouse.move(pane.x + pane.width / 2, pane.y + 8)
  await expect.poll(async () => Math.min(...Object.values(await opacity()))).toBe(1)
})

test('A12 idle labels only add information; hover shows the full sentence', async ({ page }) => {
  const idle = () => page.$$eval('g.link-edge .vue-flow__edge-text', (ts) => ts.map((t) => t.textContent.trim()))
  const INFORMATIVE = /^(new|edited|removed)?\s*("[^"]+"(, "[^"]+")*)?\s*(×\d+)?$/
  await openDevice(page, 'Kitchen Keypad')
  // plain links: no label (the button name is already on the node row)
  expect(await idle()).toEqual([])

  const sink = page.locator('g.link-edge[data-link-target="Kitchen Sink"]')
  const pt = await sink.locator('path.vue-flow__edge-path').evaluate((p) => {
    const a = p.getPointAtLength(p.getTotalLength() * 0.4)
    const q = new DOMPoint(a.x, a.y).matrixTransform(p.getScreenCTM())
    return { x: q.x, y: q.y }
  })
  await page.mouse.move(pt.x, pt.y)
  await expect(sink.locator('.vue-flow__edge-text')).toContainText('Kitchen Keypad')
  await expect(sink.locator('.vue-flow__edge-text')).toContainText('→ Kitchen Sink')

  // HUB: bundles get ×N; every idle label is informative, none is a bare button/group
  await openDevice(page, 'HUB', null)
  const hubIdle = await idle()
  expect(hubIdle.some((l) => /×\d+/.test(l))).toBe(true)
  for (const l of hubIdle) expect(l, `label "${l}"`).toMatch(INFORMATIVE)

  // scene names: a scene on hub group 0 labels the hub's g0 links
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await mockApi(page, { scenes: [{ name: 'evening', group: 0, members: [] }] })
  await openDevice(page, 'HUB', null)
  expect((await idle()).some((l) => l.includes('"evening"'))).toBe(true)
})

test('A13 unsynced changes are dashed and moving; removed links are red ghosts', async ({ page }) => {
  const name = 'Kitchen Keypad'
  const base = house.aldb[name]
  const recs = base.records.map((r, i) => ({ ...r, status: i === 0 ? 'added' : i === 1 ? 'modified' : null }))
  const removed = [{ ...base.records[2], group: 99, status: 'removed' }]
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await mockApi(page, { aldb: { [name]: { ...base, pending: 3, records: recs, removed } } })
  await openDevice(page, name, null)
  const info = await page.$$eval('g.link-edge', (gs) => gs.map((g) => ({
    status: g.dataset.linkStatus,
    animated: g.closest('.vue-flow__edge').classList.contains('animated'),
    dash: getComputedStyle(g.querySelector('path.vue-flow__edge-path')).strokeDasharray,
    stroke: getComputedStyle(g.querySelector('path.vue-flow__edge-path')).stroke,
    label: g.querySelector('.vue-flow__edge-text')?.textContent || '',
  })))
  for (const st of ['added', 'modified']) {
    const e = info.find((x) => x.status === st)
    expect(e, st).toBeTruthy()
    expect(e.animated).toBe(true)
    expect(e.dash).not.toBe('none')
  }
  const ghost = info.find((x) => x.status === 'removed')
  expect(ghost).toBeTruthy()
  expect(ghost.stroke).toBe('rgb(239, 68, 68)')
  expect(ghost.label).toContain('removed')
  expect(info.filter((x) => !x.status).every((x) => !x.animated)).toBe(true)
  // the filter counts exclude the ghost
  await expect(page.getByRole('button', { name: `All ${recs.length}` })).toBeVisible()
})

test('A14 no-hub-link badge, product icons and legend', async ({ page }) => {
  await openDevice(page, 'Kitchen Keypad')
  await expect(page.locator('.vue-flow__node[data-id="China Cabinet"] .dnode__badge-nohub')).toBeVisible()
  await expect(page.locator('.vue-flow__node[data-id="Kitchen Sink"] .dnode__badge-nohub')).toHaveCount(0)
  await expect(page.locator('.vue-flow__node[data-id="Kitchen Counter"] .dnode__icon'))
    .toHaveAttribute('data-icon', 'tune')
  await expect(page.locator('.vue-flow__node[data-id="Kitchen Keypad"] .dnode__icon'))
    .toHaveAttribute('data-icon', 'dialpad')
  await expect(page.locator('.graph-legend')).not.toContainText('hub link') // collapsed by default
  await page.locator('.graph-legend__head').click()
  await expect(page.locator('.graph-legend')).toContainText('hub link')
  await expect(page.locator('.graph-legend')).toContainText('removed on next sync')
})

// --- phase 4 ------------------------------------------------------------------------

test('A15 links snap to the facing dots while a node is dragged across', async ({ page }) => {
  const sel = 'Kitchen Keypad'
  const nb = 'Kitchen Sink'
  await openDevice(page, sel)
  const edge = page.locator(`g.link-edge[data-link-source="${sel}"][data-link-target="${nb}"]`)
  await expect(edge).toHaveAttribute('data-link-sh', /^r/)
  await expect(edge).toHaveAttribute('data-link-th', /^l/)

  const selBox = await page.locator(`.vue-flow__node[data-id="${sel}"]`).boundingBox()
  const title = page.locator(`.vue-flow__node[data-id="${nb}"] .dnode__title`)
  const t = await title.boundingBox()
  const target = { x: selBox.x - 260, y: selBox.y + selBox.height + 60 } // left of and below the keypad
  await page.mouse.move(t.x + 20, t.y + t.height / 2)
  await page.mouse.down()
  const steps = 12
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(t.x + 20 + ((target.x - t.x) * i) / steps, t.y + t.height / 2 + ((target.y - t.y) * i) / steps)
  }
  // mid-drag (button still down): already switched to the facing dots
  await expect(edge).toHaveAttribute('data-link-sh', /^l/)
  await expect(edge).toHaveAttribute('data-link-th', /^r/)
  await page.mouse.up()
  await expect(edge).toHaveAttribute('data-link-sh', /^l/)

  // and the link stays out of both of its nodes
  const boxes = (await nodeBoxes(page)).filter((b) => b.id === sel || b.id === nb)
  const inside = await edge.locator('path.vue-flow__edge-path').evaluate((p, bxs) => {
    const ctm = p.getScreenCTM()
    const len = p.getTotalLength()
    for (let d = 0; d <= len; d += 4) {
      const q = new DOMPoint(p.getPointAtLength(d).x, p.getPointAtLength(d).y).matrixTransform(ctm)
      if (bxs.some((n) => q.x > n.x + 4 && q.x < n.x + n.w - 4 && q.y > n.y + 4 && q.y < n.y + n.h - 4)) return true
    }
    return false
  }, boxes)
  expect(inside).toBe(false)
})

test('A16 dots with no link are hidden, shown on node hover', async ({ page }) => {
  const sel = 'Kitchen Keypad'
  await openDevice(page, sel)
  const used = new Set((await edgeData(page)).flatMap((e) => [`${e.source}|${e.sh}`, `${e.target}|${e.th}`]))
  const handles = await page.$$eval('.vue-flow__handle', (hs) => hs.map((h) => ({
    key: `${h.dataset.nodeid}|${h.dataset.handleid}`, node: h.dataset.nodeid, opacity: Number(getComputedStyle(h).opacity),
  })))
  expect(handles.length).toBeGreaterThan(used.size)
  for (const h of handles) expect(h.opacity, h.key).toBe(used.has(h.key) ? 1 : 0)

  await page.locator(`.vue-flow__node[data-id="${sel}"] .dnode__title`).hover()
  await page.waitForTimeout(250) // opacity transition
  const hovered = await page.$$eval(`.vue-flow__handle[data-nodeid="${sel}"]`, (hs) =>
    hs.map((h) => Number(getComputedStyle(h).opacity)))
  expect(Math.min(...hovered)).toBeGreaterThan(0.3)
})
