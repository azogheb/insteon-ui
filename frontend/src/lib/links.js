// Per-device link insights: table rows, reciprocity ("both ends") checks, summary
// counts, filters and CSV. Pure and framework-free (unit-tested); shared by the
// device details page and the device cards. See docs/device_insights_design.md.
//
// An Insteon link works only when BOTH devices hold a record for it: the controller
// a controller record (address B, group g) and the responder a responder record
// (address A, group g). A record whose partner is missing is a "one-sided" link.
import { isKeypad, KEYPAD_BUTTONS, levelToPct, rampLabel } from './insteon'
import { hubCheck } from './hub'

const HUB_MODELS = new Set(['2413U', '2448A7', 'modem'])
const isHub = (model) => HUB_MODELS.has(model)
const up = (a) => String(a || '').toUpperCase()
const keypadLabel = (v) => KEYPAD_BUTTONS.find((b) => b.value === v)?.label || null
const valid = (aldb) => (aldb?.records || []).filter((r) => r.is_valid !== false)

// ctx: { devices: [{name, address, model, product}], aldbByName: {name: aldb},
//        sceneNames: {"<controller addr>|<group>": name} }
function indexes(ctx) {
  const byName = new Map(ctx.devices.map((d) => [d.name, d]))
  const byAddr = new Map(ctx.devices.map((d) => [up(d.address), d]))
  return { byName, byAddr }
}

export function linkRows(name, ctx) {
  const { byName, byAddr } = indexes(ctx)
  const dev = byName.get(name)
  const aldb = ctx.aldbByName?.[name]
  if (!dev || !aldb?.loaded) return []
  const scenes = ctx.sceneNames || {}
  const all = [
    ...valid(aldb).map((r) => ({ r, status: r.status || null })),
    ...(aldb.removed || []).map((r) => ({ r, status: 'removed' })),
  ]
  const seen = new Map()
  // duplicate records (same address, group and role held twice) waste ALDB slots
  const keyCount = new Map()
  for (const { r, status } of all) {
    if (status === 'removed') continue
    // responders: data3 (the local button) is part of a record's identity (phase 7)
    const k = `${r.is_controller ? 'c' : `r${r.data?.[2]}`}:${up(r.addr)}:${r.group}`
    keyCount.set(k, (keyCount.get(k) || 0) + 1)
  }
  return all.map(({ r, status }) => {
    const ctrl = !!r.is_controller
    const other = byAddr.get(up(r.addr)) || null
    const otherName = other?.name || r.addr
    const otherAldb = other ? ctx.aldbByName?.[other.name] : null

    let partner = null
    let both = 'unknown'
    let bothText = other
      ? `${otherName}'s link database isn't loaded yet — read it to check this link.`
      : `${r.addr} isn't a configured device, so its side of the link can't be checked.`
    if (status === 'removed') {
      // being deleted on the next sync: whether the other end matches is moot
      both = 'n/a'
      bothText = 'This record is deleted from the device on the next sync.'
    } else if (other && otherAldb?.loaded) {
      partner = valid(otherAldb).find((x) =>
        up(x.addr) === up(dev.address) && x.group === r.group && !!x.is_controller === !ctrl) || null
      both = partner ? 'ok' : 'missing'
      bothText = partner
        ? `${otherName} holds the matching ${ctrl ? 'responder' : 'controller'} record.`
        : `${otherName} has no ${ctrl ? 'responder' : 'controller'} record for ${name} on group ${r.group}, `
          + `so this link ${ctrl ? `won't control ${otherName}` : `won't be triggered by ${otherName}`}.`
    }

    // the on-level / ramp live on the responder's record
    const lvl = ctrl ? partner?.data : r.data
    const controllerModel = ctrl ? dev.model : other?.model
    const key = `${ctrl ? 'c' : 'r'}:${up(r.addr)}:${r.group}:${r.data?.[2] ?? 0}${status === 'removed' ? ':x' : ''}`
    const n = seen.get(key) || 0
    seen.set(key, n + 1)
    return {
      id: `${key}#${n}`,
      controller: ctrl,
      direction: ctrl ? 'controls' : 'controlled by',
      other: otherName,
      otherAddr: r.addr,
      otherKnown: !!other,
      otherModel: other?.model || null,
      myButton: isKeypad(dev.model) ? keypadLabel(ctrl ? r.group : r.data?.[2]) : null,
      otherButton: other && isKeypad(other.model)
        ? (ctrl ? (partner ? keypadLabel(partner.data?.[2]) : null) : keypadLabel(r.group))
        : null,
      group: r.group,
      scene: scenes[`${ctrl ? up(dev.address) : up(r.addr)}|${r.group}`] || null,
      levelPct: lvl ? levelToPct(lvl[0]) : null,
      ramp: lvl ? rampLabel(lvl[1]) : null,
      levelOn: lvl ? (ctrl ? otherName : name) : null,
      both,
      bothText,
      status,
      hub: isHub(other?.model),
      duplicate: status !== 'removed' && keyCount.get(`${ctrl ? 'c' : `r${r.data?.[2]}`}:${up(r.addr)}:${r.group}`) > 1,
      record: r,
    }
  })
}

export function deviceSummary(name, ctx) {
  const { byName } = indexes(ctx)
  const dev = byName.get(name)
  const aldb = ctx.aldbByName?.[name]
  const loaded = !!aldb?.loaded
  const live = linkRows(name, ctx).filter((r) => r.status !== 'removed')
  const distinct = (rows) => new Set(rows.map((r) => r.other)).size
  const s = {
    loaded,
    links: live.length,
    controls: distinct(live.filter((r) => r.controller)),
    controlledBy: distinct(live.filter((r) => !r.controller)),
    // device-to-device only: hub links are judged by the hub check (phase 6)
    oneSided: live.filter((r) => r.both === 'missing' && !r.hub).length,
    hubIssues: (hubCheck(ctx).find((h) => h.name === name)?.issues) || 0,
    unknown: live.filter((r) => r.both === 'unknown').length,
    duplicates: live.filter((r) => r.duplicate).length,
    pending: aldb?.pending || 0,
    incomplete: loaded && aldb.complete === false,
    noHubLink: loaded && !!dev && !isHub(dev.model) && !live.some((r) => r.hub),
  }
  s.attention = s.oneSided > 0 || s.pending > 0 || s.incomplete || s.noHubLink || s.hubIssues > 0
  return s
}

// filters: { search, direction: 'all'|'ctrl'|'resp', oneSidedOnly, pendingOnly, hideHub, partner }
export function filterRows(rows, f = {}) {
  const q = (f.search || '').trim().toLowerCase()
  return rows.filter((r) => {
    if (f.direction === 'ctrl' && !r.controller) return false
    if (f.direction === 'resp' && r.controller) return false
    if (f.oneSidedOnly && r.both !== 'missing') return false
    if (f.pendingOnly && !r.status) return false
    if (f.hideHub && r.hub) return false
    if (f.partner && r.other !== f.partner) return false
    if (q) {
      const hay = [r.other, r.otherAddr, `g${r.group}`, r.scene, r.myButton, r.otherButton, r.status]
        .filter(Boolean).join(' ').toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
}

// Per-partner chips: link count and whether any of them is one-sided.
export function partners(rows) {
  const m = new Map()
  for (const r of rows) {
    if (r.status === 'removed') continue
    const p = m.get(r.other) || { name: r.other, count: 0, oneSided: 0, known: r.otherKnown }
    p.count += 1
    if (r.both === 'missing') p.oneSided += 1
    m.set(r.other, p)
  }
  return [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

const CSV_COLUMNS = [
  ['Direction', (r) => r.direction],
  ['Other device', (r) => r.other],
  ['Other address', (r) => r.otherAddr],
  ['This button', (r) => r.myButton || ''],
  ['Other button', (r) => r.otherButton || ''],
  ['Group', (r) => r.group],
  ['Scene', (r) => r.scene || ''],
  ['On-level %', (r) => (r.levelPct ?? '')],
  ['Ramp', (r) => r.ramp || ''],
  ['Level on', (r) => r.levelOn || ''],
  ['Both ends', (r) => ({ ok: 'reciprocated', missing: 'one-sided', unknown: 'unknown', 'n/a': 'n/a' }[r.both])],
  ['Status', (r) => r.status || 'synced'],
]

export function rowsToCsv(rows) {
  const cell = (v) => {
    const s = String(v ?? '')
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [CSV_COLUMNS.map(([h]) => h), ...rows.map((r) => CSV_COLUMNS.map(([, f]) => f(r)))]
    .map((line) => line.map(cell).join(','))
    .join('\n') + '\n'
}

// Default data for a new record, matching the graph's defaults: responder 100% /
// 0.5 s / button 1; controller [0, 0, group].
export function defaultData(isController, group) {
  return isController ? [0, 0, group] : [255, 28, 1]
}

// The record that would complete `key` ({address, group, is_controller}) held on
// device `name`: it lives on the other device, points back at `name`, same group,
// opposite role. Returns null when the other address isn't a configured device.
export function partnerOf(name, key, ctx) {
  const { byName, byAddr } = indexes(ctx)
  const me = byName.get(name)
  const other = byAddr.get(up(key.address))
  if (!me || !other) return null
  const aldb = ctx.aldbByName?.[other.name]
  const found = valid(aldb).find((x) => up(x.addr) === up(me.address) && x.group === key.group
    && !!x.is_controller === !key.is_controller) || null
  return {
    device: other.name,
    address: up(me.address),
    group: key.group,
    is_controller: !key.is_controller,
    exists: !!found,
    data: found ? [...found.data] : defaultData(!key.is_controller, key.group),
  }
}
