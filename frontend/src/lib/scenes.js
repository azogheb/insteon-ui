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
  const member = (s, addr) => {
    const a = up(addr)
    if (!s.members.has(a)) s.members.set(a, { addr: a, ctrl: null, resp: null, ctrlRemoved: null, respRemoved: null })
    return s.members.get(a)
  }
  for (const d of ctx.devices) {
    const aldb = ctx.aldbByName?.[d.name]
    if (!aldb?.loaded) continue
    for (const r of valid(aldb)) {
      if (r.is_controller) member(scene(d.address, r.group), r.addr).ctrl = r
      else member(scene(r.addr, r.group), d.address).resp = r
    }
    for (const r of aldb.removed || []) {
      if (r.is_controller) member(scene(d.address, r.group), r.addr).ctrlRemoved = r
      else member(scene(r.addr, r.group), d.address).respRemoved = r
    }
  }

  return [...scenes.values()].map((s) => {
    const cdev = byAddr.get(s.controllerAddr) || null
    const controllerLoaded = !!(cdev && ctx.aldbByName?.[cdev.name]?.loaded)
    const members = [...s.members.values()].map((m) => {
      const dev = byAddr.get(m.addr) || null
      const memberLoaded = !!(dev && ctx.aldbByName?.[dev.name]?.loaded)
      const removing = !m.ctrl && !m.resp
      let state
      if (removing) state = 'removing'
      else if (m.ctrl && m.resp) state = 'ok'
      else if (m.resp) state = controllerLoaded ? 'unconfirmed' : 'unknown'
      else state = memberLoaded ? 'broken' : 'unknown'
      const data = m.resp?.data || null
      return {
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
        pending: [m.ctrl?.status, m.resp?.status].some(Boolean) || !!(m.ctrlRemoved || m.respRemoved),
      }
    }).sort((a, b) => a.name.localeCompare(b.name))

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

// Working (responding) non-hub members of a scene, as a comparable set.
const respondingSet = (s) => new Set(s.members
  .filter((m) => !m.hub && (m.state === 'ok' || m.state === 'unconfirmed')).map((m) => m.addr))

// The hub scene that mirrors `scene` (same responding members) — the only way the
// app can run a scene the hub doesn't control. A hub scene is its own mirror.
export function hubMirror(scene, scenes) {
  if (scene.runnable) return scene
  const want = respondingSet(scene)
  if (!want.size) return null
  return scenes.find((h) => h.runnable && h.health !== 'deleting'
    && respondingSet(h).size === want.size && [...want].every((a) => respondingSet(h).has(a))) || null
}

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
const del = (device, address, group, isController) =>
  ({ op: 'delete', device, address: up(address), group, is_controller: isController })

export function planDeleteScene(scene) {
  const ops = []
  for (const m of scene.members) {
    if (m.ctrl) ops.push(del(scene.controller, m.addr, scene.group, true))
    if (m.resp && m.known) ops.push(del(m.name, scene.controllerAddr, scene.group, false))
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
export function planMirror(scene, hub, hubGroup) {
  const ops = []
  for (const m of scene.members) {
    if (m.hub || !m.known || !(m.state === 'ok' || m.state === 'unconfirmed')) continue
    ops.push(ctrlOp(hub.name, m.addr, hubGroup, defaultController(hubGroup)))
    ops.push(respOp(m.name, hub.address, hubGroup, [...m.data]))
  }
  return ops
}

// Scene editor: original (derived scene or null for a new one) vs edited
// { controller: {name, address}, group, members: [{ name, address, data }] }.
// Members are configured devices; unknown members of the original are kept as-is.
export function planSceneEdit(original, edited) {
  const ops = []
  const c = edited.controller
  const g = edited.group
  const want = new Map(edited.members.map((m) => [up(m.address), m]))

  if (original && up(original.controllerAddr) !== up(c.address)) {
    // a different controller is a different scene: delete the old one, build fresh
    return [...planDeleteScene(original), ...planSceneEdit(null, edited)]
  }
  const old = new Map((original?.members || []).filter((m) => m.state !== 'removing').map((m) => [m.addr, m]))
  const og = original ? original.group : g
  const moved = original && og !== g
  const origKey = (addr, isController) => ({ address: up(addr), group: og, is_controller: isController })

  // removed members: delete both records under the old key
  for (const [addr, m] of old) {
    if (want.has(addr) || !m.known) continue
    if (m.ctrl) ops.push(del(c.name, addr, og, true))
    if (m.resp) ops.push(del(m.name, c.address, og, false))
  }
  // unknown members can't be edited, only carried along on a move
  if (moved) {
    for (const [addr, m] of old) {
      if (m.known || !m.ctrl) continue
      ops.push(ctrlOp(c.name, addr, g, [...m.ctrl.data], origKey(addr, true)))
    }
  }
  for (const [addr, w] of want) {
    const m = old.get(addr)
    // controller record
    if (m?.ctrl) {
      if (moved) ops.push(ctrlOp(c.name, addr, g, [...m.ctrl.data], origKey(addr, true)))
    } else {
      ops.push(ctrlOp(c.name, addr, g, defaultController(g)))
    }
    // responder record
    const data = [...w.data]
    if (m?.resp) {
      const same = m.resp.data.every((v, i) => v === data[i])
      if (moved) ops.push(respOp(w.name, c.address, g, data, origKey(c.address, false)))
      else if (!same) ops.push(respOp(w.name, c.address, g, data))
    } else {
      ops.push(respOp(w.name, c.address, g, data))
    }
  }
  return ops
}
