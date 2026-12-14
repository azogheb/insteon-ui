// Hub link sanity check: does the hub HEAR every device (status reporting) and
// CONTROL every device (group 0)? Plus planners that complete both relationships.
// Pure and framework-free (unit-tested). See docs/scenes_design.md, phase 6.
//
//  hearing, per group g the device sends (1; keypads 1 and 3–6):
//    device: controller record (hub, g)   +   hub: responder record (device, g)
//  control, group 0:
//    hub: controller record (device, 0)   +   device: responder record (hub, 0)
import { isKeypad, KEYPAD_BUTTONS } from './insteon'

const HUB_MODELS = new Set(['2413U', '2448A7', 'modem'])
const up = (a) => String(a || '').toUpperCase()
const valid = (aldb) => (aldb?.records || []).filter((r) => r.is_valid !== false)
const has = (aldb, addr, group, isController) =>
  valid(aldb).some((r) => up(r.addr) === up(addr) && r.group === group && !!r.is_controller === isController)

// default data, copied from the live network (see the design's table)
export const HUB_DATA = {
  hubResponder: () => [0, 0, 0],
  deviceController: (g) => [0, 0, g],
  hubController: () => [0, 0, 0],
  deviceResponder: () => [0, 28, 0],
}

export const sendGroups = (model) => (isKeypad(model) ? KEYPAD_BUTTONS.map((b) => b.value) : [1])
const groupLabel = (model, g) => (isKeypad(model) ? KEYPAD_BUTTONS.find((b) => b.value === g)?.label : null) || `g${g}`

export function findHub(devices) {
  return devices.find((d) => HUB_MODELS.has(d.model)) || null
}

// ctx: { devices, aldbByName } -> [{ name, address, model, loaded, hearing:[{group,label,state}],
//                                     control, issues }]
export function hubCheck(ctx) {
  const hub = findHub(ctx.devices)
  const hubAldb = hub ? ctx.aldbByName?.[hub.name] : null
  return ctx.devices.filter((d) => !HUB_MODELS.has(d.model)).map((d) => {
    const aldb = ctx.aldbByName?.[d.name]
    // an incomplete read (e.g. an i2CS device NAKing the hub with 0xFF because the hub
    // isn't in its link database) is not evidence of anything: don't judge or "fix" it
    const incomplete = !!aldb?.loaded && aldb.complete === false
    const loaded = !!(hub && aldb?.loaded && !incomplete && hubAldb?.loaded)
    const hearing = sendGroups(d.model).map((g) => {
      if (!loaded) return { group: g, label: groupLabel(d.model, g), state: 'unknown' }
      const dev = has(aldb, hub.address, g, true)
      const hubSide = has(hubAldb, d.address, g, false)
      const state = dev && hubSide ? 'ok' : dev ? 'deaf' : hubSide ? 'unconfirmed' : 'missing'
      return { group: g, label: groupLabel(d.model, g), state }
    })
    let control = 'unknown'
    if (loaded) {
      const hubSide = has(hubAldb, d.address, 0, true)
      const dev = has(aldb, hub.address, 0, false)
      control = hubSide && dev ? 'ok' : hubSide ? 'no-device-record' : dev ? 'no-hub-record' : 'missing'
    }
    const issues = hearing.filter((h) => h.state !== 'ok' && h.state !== 'unknown').length
      + (control !== 'ok' && control !== 'unknown' ? 1 : 0)
    return { name: d.name, address: up(d.address), model: d.model, loaded, incomplete, hearing, control, issues }
  })
}

const upsert = (device, address, group, isController, data) =>
  ({ op: 'upsert', device, address: up(address), group, is_controller: isController, data })

// Record operations that complete hearing (every send group) and control (group 0)
// for one device. Only missing records are added; existing ones are left alone.
export function planHubFix(name, ctx) {
  const hub = findHub(ctx.devices)
  const row = hubCheck(ctx).find((r) => r.name === name)
  if (!hub || !row || !row.loaded) return []
  const d = ctx.devices.find((x) => x.name === name)
  const ops = []
  for (const h of row.hearing) {
    if (h.state === 'deaf' || h.state === 'missing') ops.push(upsert(hub.name, d.address, h.group, false, HUB_DATA.hubResponder()))
    if (h.state === 'unconfirmed' || h.state === 'missing') ops.push(upsert(d.name, hub.address, h.group, true, HUB_DATA.deviceController(h.group)))
  }
  if (row.control === 'no-hub-record' || row.control === 'missing') ops.push(upsert(hub.name, d.address, 0, true, HUB_DATA.hubController()))
  if (row.control === 'no-device-record' || row.control === 'missing') ops.push(upsert(d.name, hub.address, 0, false, HUB_DATA.deviceResponder()))
  return ops
}

// "Link everything to the hub": every loaded device with issues, minus `skip`.
export function planHubFixAll(ctx, skip = []) {
  const skipSet = new Set(skip)
  return hubCheck(ctx).filter((r) => r.issues && !skipSet.has(r.name)).flatMap((r) => planHubFix(r.name, ctx))
}
