// Scenes derived from the devices' link databases, plus planners that turn scene
// edits into record-level operations on the offline working copy. Pure and
// framework-free (unit-tested). See docs/scenes_design.md.
//
// In Insteon a scene IS a controller + group: the controller broadcasts the group,
// and every device holding a responder record (controller address, group) reacts
// at that record's level/ramp. The controller keeps one controller record per
// member for reliable cleanup messages.
import { isKeypad, KEYPAD_BUTTONS, levelToPct, rampLabel } from './insteon'

const HUB_MODELS = new Set(['2413U', '2448A7', 'modem'])
export const isHub = (model) => HUB_MODELS.has(model)
const up = (a) => String(a || '').toUpperCase()
const valid = (aldb) => (aldb?.records || []).filter((r) => r.is_valid !== false)
const buttonName = (v) => KEYPAD_BUTTONS.find((b) => b.value === v)?.label || null
export const sceneKey = (controllerAddr, group) => `${up(controllerAddr)}|${group}`

export const DEFAULT_RESPONDER = [255, 28, 1]
export const LED_BUTTONS = [3, 4, 5, 6] // keypad A–D: data3 selects the LED that follows
export const defaultController = (group) => [0, 0, group]

// ctx: { devices, aldbByName, sceneNames: {"AA.BB.CC|g": name} }
export function deriveScenes(ctx) {
  const byAddr = new Map(ctx.devices.map((d) => [up(d.address), d]))
  const names = ctx.sceneNames || {}
  const scenes = new Map()
  const scene = (caddr, group) => {
    const key = sceneKey(caddr, group)
    if (!scenes.has(key)) scenes.set(key, { key, controllerAddr: up(caddr), group, members: new Map() })
    return scenes.get(key)
  }
  // per member device: its (one) controller-side record and its responder records —
  // a keypad holds one responder record per button for the same scene (phase 7)
  const member = (s, addr) => {
    const a = up(addr)
    if (!s.members.has(a)) s.members.set(a, { addr: a, ctrl: null, ctrlRemoved: null, resps: [], respsRemoved: [] })
    return s.members.get(a)
  }
  for (const d of ctx.devices) {
    const aldb = ctx.aldbByName?.[d.name]
    if (!aldb?.loaded) continue
    for (const r of valid(aldb)) {
      if (r.is_controller) member(scene(d.address, r.group), r.addr).ctrl = r
      else member(scene(r.addr, r.group), d.address).resps.push(r)
    }
    for (const r of aldb.removed || []) {
      if (r.is_controller) member(scene(d.address, r.group), r.addr).ctrlRemoved = r
      else member(scene(r.addr, r.group), d.address).respsRemoved.push(r)
    }
  }
  // one member entry per responder record; a device with no responder record left is
  // one entry (controller-only = broken, or nothing = removing)
  const entries = (m) => {
    if (m.resps.length) {
      const live = new Set(m.resps.map((r) => r.data[2]))
      return [
        ...m.resps.map((resp) => ({ ...m, resp, removedResp: null })),
        ...m.respsRemoved.filter((r) => !live.has(r.data[2])).map((r) => ({ ...m, resp: null, removedResp: r, onlyRemoved: true })),
      ]
    }
    return [{ ...m, resp: null, removedResp: m.respsRemoved[0] || null }]
  }

  return [...scenes.values()].map((s) => {
    const cdev = byAddr.get(s.controllerAddr) || null
    const controllerLoaded = !!(cdev && ctx.aldbByName?.[cdev.name]?.loaded)
    const members = [...s.members.values()].flatMap(entries).map((m) => {
      const dev = byAddr.get(m.addr) || null
      const memberLoaded = !!(dev && ctx.aldbByName?.[dev.name]?.loaded)
      const removing = m.onlyRemoved || (!m.ctrl && !m.resp)
      let state
      if (removing) state = 'removing'
      else if (m.ctrl && m.resp) state = 'ok'
      else if (m.resp) state = controllerLoaded ? 'unconfirmed' : 'unknown'
      else state = memberLoaded ? 'broken' : 'unknown'
      const data = m.resp?.data || (removing ? m.removedResp?.data : null) || null
      return {
        id: `${m.addr}|${m.resp ? m.resp.data[2] : m.removedResp ? m.removedResp.data[2] : 'c'}`,
        name: dev?.name || m.addr,
        addr: m.addr,
        known: !!dev,
        model: dev?.model || null,
        hub: isHub(dev?.model),
        ctrl: m.ctrl,
        resp: m.resp,
        state,
        data,
        levelPct: data ? levelToPct(data[0]) : null,
        ramp: data ? rampLabel(data[1]) : null,
        button: data && dev && isKeypad(dev.model) ? buttonName(data[2]) : null,
        // a keypad responding with button A–D only drives that button's LED (phase 7)
        led: !!(data && dev && isKeypad(dev.model) && LED_BUTTONS.includes(data[2])),
        ledButton: data && dev && isKeypad(dev.model) && LED_BUTTONS.includes(data[2]) ? buttonName(data[2]) : null,
        ledOn: !!(data && data[0] > 0),
        pending: [m.ctrl?.status, m.resp?.status].some(Boolean) || !!(m.ctrlRemoved || m.removedResp),
      }
    }).sort((a, b) => a.name.localeCompare(b.name) || String(a.id).localeCompare(String(b.id)))

    const allLive = members.filter((m) => m.state !== 'removing')
    // the hub's own membership (it listening to the controller) is checked on the
    // Hub check page; it doesn't make a device scene "partly working" (phase 6)
    const nonHub = allLive.filter((m) => !m.hub)
    const live = nonHub.length ? nonHub : allLive
    const responding = live.filter((m) => m.state === 'ok' || m.state === 'unconfirmed')
    let health
    if (!live.length) health = 'deleting'
    else if (!responding.length && live.some((m) => m.state === 'broken')) health = 'dead'
    else if (live.every((m) => m.state === 'ok')) health = 'working'
    else health = 'partial'

    const controllerIsHub = isHub(cdev?.model)
    let kind = 'scene'
    if (controllerIsHub && s.group === 0) kind = 'hub-mgmt'
    else if (allLive.length && allLive.every((m) => m.hub)) kind = 'status'

    const btn = cdev && isKeypad(cdev.model) ? buttonName(s.group) : null
    const controller = cdev?.name || s.controllerAddr
    const trigger = controllerIsHub ? `Hub group ${s.group}` : btn ? `${controller} · ${btn}` : `${controller} · g${s.group}`
    return {
      key: s.key,
      controller,
      controllerAddr: s.controllerAddr,
      controllerKnown: !!cdev,
      controllerModel: cdev?.model || null,
      controllerIsHub,
      group: s.group,
      button: btn,
      name: names[s.key] || null,
      trigger,
      title: names[s.key] || trigger,
      members,
      health,
      kind,
      pending: members.filter((m) => m.pending).length,
      // a non-hub controller lists the hub but the hub has no responder record
      hubCantHear: !controllerIsHub && nonHub.length > 0 && allLive.some((m) => m.hub && m.state === 'broken'),
      runnable: controllerIsHub && s.group !== 0,
    }
  }).sort((a, b) => a.controller.localeCompare(b.controller) || a.group - b.group)
}

const responds = (m) => m.state === 'ok' || m.state === 'unconfirmed'
// Working (responding) non-hub members of a scene, as a comparable set; `except` is
// left out (a mirror may include the original scene's controller so its button follows).
const respondingSet = (s, except = null) => new Set(s.members
  .filter((m) => !m.hub && responds(m) && m.addr !== except).map((m) => m.addr))

// The hub scene that mirrors `scene` (same responding members, ignoring the original
// controller's own membership) — the only way the app can run a scene the hub
// doesn't control. A hub scene is its own mirror.
export function hubMirror(scene, scenes) {
  if (scene.runnable) return scene
  const want = respondingSet(scene)
  if (!want.size) return null
  return scenes.find((h) => {
    if (!h.runnable || h.health === 'deleting') return false
    const got = respondingSet(h, scene.controllerAddr)
    return got.size === want.size && [...want].every((a) => got.has(a))
  }) || null
}

// Does running `mirror` also drive the original controller's own button/load?
export function mirrorFollows(scene, mirror) {
  return !!mirror && mirror !== scene && mirror.members.some((m) => m.addr === scene.controllerAddr && responds(m))
}

// data the original controller uses when it follows its own scene: its button
// (keypad) or load (anything else) at full level.
const followData = (scene) => [255, 28, scene.button ? scene.group : 1]

export function freeHubGroup(scenes, hubAddr) {
  const used = new Set(scenes.filter((s) => s.controllerAddr === up(hubAddr)).map((s) => s.group))
  let g = 1
  while (used.has(g) && g < 255) g += 1
  return g
}

// --- planners: lists of record operations for PUT/DELETE /api/aldb/record ---------
// op: { op: 'upsert'|'delete', device, address, group, is_controller, data?, original? }
const ctrlOp = (controller, addr, group, data, original) =>
  ({ op: 'upsert', device: controller, address: up(addr), group, is_controller: true, data, ...(original ? { original } : {}) })
const respOp = (member, controllerAddr, group, data, original) =>
  ({ op: 'upsert', device: member, address: up(controllerAddr), group, is_controller: false, data, ...(original ? { original } : {}) })
const del = (device, address, group, isController, button) =>
  ({ op: 'delete', device, address: up(address), group, is_controller: isController, ...(isController ? {} : { button }) })

export function planDeleteScene(scene) {
  const ops = []
  const ctrlDone = new Set()
  for (const m of scene.members) {
    if (m.ctrl && !ctrlDone.has(m.addr)) { ctrlDone.add(m.addr); ops.push(del(scene.controller, m.addr, scene.group, true)) }
    if (m.resp && m.known) ops.push(del(m.name, scene.controllerAddr, scene.group, false, m.resp.data[2]))
  }
  return ops
}

export function planFixMember(scene, m) {
  if (m.state === 'broken' && m.known) return [respOp(m.name, scene.controllerAddr, scene.group, [...DEFAULT_RESPONDER])]
  if (m.state === 'unconfirmed') return [ctrlOp(scene.controller, m.addr, scene.group, defaultController(scene.group))]
  return []
}

// Make a non-hub scene runnable from the app: a hub scene on `hubGroup` with the
// same responding members at the same levels. The original scene is untouched.
// The original controller also responds to the copy (its button LED / load follows
// when the app runs it), unless it is the hub itself (phase 7).
export function planMirror(scene, hub, hubGroup) {
  const ops = []
  const ctrlDone = new Set()
  for (const m of scene.members) {
    if (m.hub || !m.known || !responds(m)) continue
    if (!ctrlDone.has(m.addr)) { ctrlDone.add(m.addr); ops.push(ctrlOp(hub.name, m.addr, hubGroup, defaultController(hubGroup))) }
    ops.push(respOp(m.name, hub.address, hubGroup, [...m.data]))
  }
  if (scene.controllerKnown && !scene.controllerIsHub && ops.length) ops.push(...planFollow(scene, hub, hubGroup))
  return ops
}

// Add the original controller to an existing hub copy so its button follows.
// `mirror` (the hub scene) tells whether the hub already holds its controller
// record; an existing one is left alone — rewriting it with default data is a
// pointless change the real hub refuses anyway.
export function planFollow(scene, hub, hubGroup, mirror = null) {
  const hasCtrl = !!mirror?.members.some((m) => m.addr === up(scene.controllerAddr) && m.ctrl)
  return [
    ...(hasCtrl ? [] : [ctrlOp(hub.name, scene.controllerAddr, hubGroup, defaultController(hubGroup))]),
    respOp(scene.controller, hub.address, hubGroup, followData(scene)),
  ]
}

// Scene editor: original (derived scene or null for a new one) vs edited
// { controller: {name, address}, group, members: [{ name, address, data }] }.
// Members are configured devices; a keypad may appear on several rows (its Load and
// button LEDs = one responder record each, keyed by data3). The controller holds one
// controller record per member DEVICE. Unknown members of the original are kept.
// A member with `keep: true` is an untouched row of the original: it stays in the
// scene, but nothing is planned for it (no silent "repair" of a broken/unconfirmed
// member with default data — the card's fix buttons and Hub check do that
// explicitly). It is only carried along when the scene moves to another group.
export function planSceneEdit(original, edited) {
  const ops = []
  const c = edited.controller
  const g = edited.group
  if (original && up(original.controllerAddr) !== up(c.address)) {
    // a different controller is a different scene: delete the old one, build fresh
    return [...planDeleteScene(original), ...planSceneEdit(null, edited)]
  }
  const og = original ? original.group : g
  const moved = !!original && og !== g
  const live = (original?.members || []).filter((m) => m.state !== 'removing')
  const rkey = (addr, data3) => `${up(addr)}|${data3}`
  const oldResp = new Map(live.filter((m) => m.resp).map((m) => [rkey(m.addr, m.resp.data[2]), m]))
  const oldCtrl = new Map(live.filter((m) => m.ctrl).map((m) => [m.addr, m]))
  const oldDev = new Map(live.map((m) => [m.addr, m]))
  const want = edited.members.map((w) => ({ ...w, address: up(w.address), data: [...w.data] }))
  const wantResp = new Map(want.map((w) => [rkey(w.address, w.data[2]), w]))
  const wantAddrs = new Set(want.map((w) => w.address))
  // devices with at least one edited (not kept) row: only they may gain records
  const touched = new Set(want.filter((w) => !w.keep).map((w) => w.address))
  const origKey = (addr, isController, button) =>
    ({ address: up(addr), group: og, is_controller: isController, ...(isController ? {} : { button }) })

  // 1. responder records no longer wanted (this device + button): delete
  for (const [k, m] of oldResp) {
    if (!wantResp.has(k) && m.known) ops.push(del(m.name, c.address, og, false, m.resp.data[2]))
  }
  // 2. controller records of devices no longer in the scene: delete
  for (const [addr, m] of oldCtrl) {
    if (!wantAddrs.has(addr) && m.known) ops.push(del(c.name, addr, og, true))
  }
  // 3. unknown members can't be edited, only carried along on a move
  if (moved) {
    for (const m of live) {
      if (!m.known && m.ctrl) ops.push(ctrlOp(c.name, m.addr, g, [...m.ctrl.data], origKey(m.addr, true)))
    }
  }
  // 4. controller record per wanted device
  for (const addr of wantAddrs) {
    const m = oldCtrl.get(addr)
    if (m) { if (moved) ops.push(ctrlOp(c.name, addr, g, [...m.ctrl.data], origKey(addr, true))) }
    else if (touched.has(addr)) ops.push(ctrlOp(c.name, addr, g, defaultController(g)))
  }
  // 5. responder record per wanted (device, button)
  for (const [k, w] of wantResp) {
    const m = oldResp.get(k)
    const name = w.name || oldDev.get(w.address)?.name
    if (m) {
      const same = m.resp.data.every((v, i) => v === w.data[i])
      if (moved) ops.push(respOp(name, c.address, g, w.data, origKey(c.address, false, m.resp.data[2])))
      else if (!same && !w.keep) ops.push(respOp(name, c.address, g, w.data))
    } else if (!w.keep) {
      ops.push(respOp(name, c.address, g, w.data))
    }
  }
  return ops
}
